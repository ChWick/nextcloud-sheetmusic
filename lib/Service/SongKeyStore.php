<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Service;

use OCA\SheetMusic\Service\PublicDomain\MusicalKeyNormalizer;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/**
 * Normalized persistence store for structured musical keys (`sheetmusic_song_keys`).
 *
 * Each song may have an ordered list of keys where `sort_order = 0` is the Main Key
 * and `sort_order >= 1` are optional Secondary Key(s) (e.g. for medleys or modulations).
 */
class SongKeyStore {
	public const TABLE_NAME = 'sheetmusic_song_keys';

	public function __construct(
		private IDBConnection $db,
	) {
	}

	/**
	 * @return array<int, list<array{id: int, accidentals: ?int, mode: string, customLabel: string, sortOrder: int, name: string}>>
	 */
	public function getKeysMapForLibrary(int $libraryId): array {
		$qb = $this->db->getQueryBuilder();
		$rows = $qb->select('id', 'song_id', 'accidentals', 'mode', 'custom_label', 'sort_order')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->orderBy('song_id', 'ASC')
			->addOrderBy('sort_order', 'ASC')
			->addOrderBy('id', 'ASC')
			->executeQuery()
			->fetchAllAssociative();

		$out = [];
		foreach ($rows as $row) {
			$sid = (int)$row['song_id'];
			if ($sid <= 0) {
				continue;
			}
			$entry = $this->hydrateRow($row);
			if ($entry !== null) {
				$out[$sid][] = $entry;
			}
		}

		return $out;
	}

	/**
	 * @return list<array{id: int, accidentals: ?int, mode: string, customLabel: string, sortOrder: int, name: string}>
	 */
	public function getKeysForSong(int $songId): array {
		if ($songId <= 0) {
			return [];
		}
		$qb = $this->db->getQueryBuilder();
		$rows = $qb->select('id', 'song_id', 'accidentals', 'mode', 'custom_label', 'sort_order')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('song_id', $qb->createNamedParameter($songId, IQueryBuilder::PARAM_INT)))
			->orderBy('sort_order', 'ASC')
			->addOrderBy('id', 'ASC')
			->executeQuery()
			->fetchAllAssociative();

		$out = [];
		foreach ($rows as $row) {
			$entry = $this->hydrateRow($row);
			if ($entry !== null) {
				$out[] = $entry;
			}
		}

		return $out;
	}

	/**
	 * Replaces the ordered list of structured keys for a song.
	 *
	 * Accepts either structured key payloads (`accidentals`, `mode`, `customLabel`)
	 * or string/name fallbacks which are parsed via `MusicalKeyNormalizer::parse()`.
	 *
	 * @param list<array<string, mixed>|string> $keys
	 * @return list<array{accidentals: ?int, mode: string, customLabel: string, name: string}>
	 */
	public function setKeysForSong(int $libraryId, int $songId, array $keys): array {
		$normalized = self::normalizeKeyList($keys);

		$this->deleteForSong($songId);

		$now = time();
		foreach ($normalized as $index => $entry) {
			$ins = $this->db->getQueryBuilder();
			$ins->insert(self::TABLE_NAME)
				->values([
					'library_id' => $ins->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT),
					'song_id' => $ins->createNamedParameter($songId, IQueryBuilder::PARAM_INT),
					'accidentals' => $entry['accidentals'] !== null
						? $ins->createNamedParameter($entry['accidentals'], IQueryBuilder::PARAM_INT)
						: $ins->createNamedParameter(null, IQueryBuilder::PARAM_NULL),
					'mode' => $ins->createNamedParameter($entry['mode']),
					'custom_label' => $ins->createNamedParameter($entry['customLabel']),
					'sort_order' => $ins->createNamedParameter($index, IQueryBuilder::PARAM_INT),
					'updated_at' => $ins->createNamedParameter($now, IQueryBuilder::PARAM_INT),
				])
				->executeStatement();
		}

		return $normalized;
	}

	public function deleteForSong(int $songId): void {
		if ($songId <= 0) {
			return;
		}
		$qb = $this->db->getQueryBuilder();
		$qb->delete(self::TABLE_NAME)
			->where($qb->expr()->eq('song_id', $qb->createNamedParameter($songId, IQueryBuilder::PARAM_INT)))
			->executeStatement();
	}

	/**
	 * @param list<int> $songIds
	 */
	public function deleteForSongs(array $songIds): void {
		$cleanIds = array_values(array_unique(array_filter(array_map('intval', $songIds), static fn (int $id): bool => $id > 0)));
		if ($cleanIds === []) {
			return;
		}
		$qb = $this->db->getQueryBuilder();
		$qb->delete(self::TABLE_NAME)
			->where($qb->expr()->in('song_id', $qb->createNamedParameter($cleanIds, IQueryBuilder::PARAM_INT_ARRAY)))
			->executeStatement();
	}

	/**
	 * Normalizes & deduplicates an ordered list of key inputs while preserving order.
	 *
	 * @param list<array<string, mixed>|string> $keys
	 * @return list<array{accidentals: ?int, mode: string, customLabel: string, name: string}>
	 */
	public static function normalizeKeyList(array $keys): array {
		$out = [];
		$seen = [];
		foreach ($keys as $item) {
			$entry = self::normalizeSingleKey($item);
			if ($entry === null || $entry['name'] === '') {
				continue;
			}
			$dedupKey = $entry['accidentals'] !== null
				? ('sig:' . $entry['accidentals'] . ':' . $entry['mode'])
				: ('custom:' . strtolower($entry['customLabel']));
			if (isset($seen[$dedupKey])) {
				continue;
			}
			$seen[$dedupKey] = true;
			$out[] = $entry;
		}
		return $out;
	}

	/**
	 * @param array<string, mixed>|string $item
	 * @return array{accidentals: ?int, mode: string, customLabel: string, name: string}|null
	 */
	private static function normalizeSingleKey(array|string $item): ?array {
		if (is_string($item)) {
			$parsed = MusicalKeyNormalizer::parse($item);
			if ($parsed['canonicalName'] === '') {
				return null;
			}
			return [
				'accidentals' => $parsed['accidentals'],
				'mode' => $parsed['mode'],
				'customLabel' => mb_substr($parsed['customLabel'], 0, 128),
				'name' => $parsed['canonicalName'],
			];
		}

		$hasStructuredAcc = array_key_exists('accidentals', $item) && $item['accidentals'] !== null && $item['accidentals'] !== '';
		if ($hasStructuredAcc) {
			$acc = max(-7, min(7, (int)$item['accidentals']));
			$mode = MusicalKeyNormalizer::sanitizeMode((string)($item['mode'] ?? ''));
			if ($mode === '') {
				$mode = 'major';
			}
			return [
				'accidentals' => $acc,
				'mode' => $mode,
				'customLabel' => '',
				'name' => MusicalKeyNormalizer::formatCanonical($acc, $mode),
			];
		}

		$custom = trim((string)($item['customLabel'] ?? $item['custom_label'] ?? ''));
		if ($custom !== '') {
			$parsed = MusicalKeyNormalizer::parse($custom);
			return [
				'accidentals' => $parsed['accidentals'],
				'mode' => $parsed['mode'],
				'customLabel' => mb_substr($parsed['customLabel'], 0, 128),
				'name' => $parsed['canonicalName'],
			];
		}

		$name = trim((string)($item['name'] ?? ''));
		if ($name !== '') {
			$parsed = MusicalKeyNormalizer::parse($name);
			if ($parsed['canonicalName'] === '') {
				return null;
			}
			return [
				'accidentals' => $parsed['accidentals'],
				'mode' => $parsed['mode'],
				'customLabel' => mb_substr($parsed['customLabel'], 0, 128),
				'name' => $parsed['canonicalName'],
			];
		}

		return null;
	}

	/**
	 * @param array<string, mixed> $row
	 * @return array{id: int, accidentals: ?int, mode: string, customLabel: string, sortOrder: int, name: string}|null
	 */
	private function hydrateRow(array $row): ?array {
		$acc = $row['accidentals'] !== null ? max(-7, min(7, (int)$row['accidentals'])) : null;
		$mode = MusicalKeyNormalizer::sanitizeMode((string)($row['mode'] ?? ''));
		$customLabel = trim((string)($row['custom_label'] ?? ''));
		$name = MusicalKeyNormalizer::formatCanonical($acc, $mode, $customLabel);
		if ($name === '') {
			return null;
		}
		return [
			'id' => (int)$row['id'],
			'accidentals' => $acc,
			'mode' => $acc !== null ? ($mode !== '' ? $mode : 'major') : '',
			'customLabel' => $acc === null ? $customLabel : '',
			'sortOrder' => (int)($row['sort_order'] ?? 0),
			'name' => $name,
		];
	}
}
