<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Service;

use OCA\SheetMusic\Service\PublicDomain\TimeSignatureNormalizer;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/**
 * Normalized persistence store for structured time signatures (`sheetmusic_song_signatures`).
 *
 * Each song may have an ordered list of time signatures where `sort_order = 0` is the
 * Main Time Signature and `sort_order >= 1` are optional Secondary Time Signatures
 * (e.g. for meter changes or medleys).
 */
class SongTimeSignatureStore {
	public const TABLE_NAME = 'sheetmusic_song_signatures';

	public function __construct(
		private IDBConnection $db,
	) {
	}

	/**
	 * @return array<int, list<array{id: int, numerator: ?int, denominator: ?int, symbol: string, customLabel: string, sortOrder: int, name: string}>>
	 */
	public function getSignaturesMapForLibrary(int $libraryId): array {
		$qb = $this->db->getQueryBuilder();
		$rows = $qb->select('id', 'song_id', 'numerator', 'denominator', 'symbol', 'custom_label', 'sort_order')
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
	 * @return list<array{id: int, numerator: ?int, denominator: ?int, symbol: string, customLabel: string, sortOrder: int, name: string}>
	 */
	public function getSignaturesForSong(int $songId): array {
		if ($songId <= 0) {
			return [];
		}
		$qb = $this->db->getQueryBuilder();
		$rows = $qb->select('id', 'song_id', 'numerator', 'denominator', 'symbol', 'custom_label', 'sort_order')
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
	 * Replaces the ordered list of structured time signatures for a song.
	 *
	 * @param list<array<string, mixed>|string> $signatures
	 * @return list<array{numerator: ?int, denominator: ?int, symbol: string, customLabel: string, name: string}>
	 */
	public function setSignaturesForSong(int $libraryId, int $songId, array $signatures): array {
		$normalized = self::normalizeSignatureList($signatures);

		$this->deleteForSong($songId);

		$now = time();
		foreach ($normalized as $index => $entry) {
			$ins = $this->db->getQueryBuilder();
			$ins->insert(self::TABLE_NAME)
				->values([
					'library_id' => $ins->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT),
					'song_id' => $ins->createNamedParameter($songId, IQueryBuilder::PARAM_INT),
					'numerator' => $entry['numerator'] !== null
						? $ins->createNamedParameter($entry['numerator'], IQueryBuilder::PARAM_INT)
						: $ins->createNamedParameter(null, IQueryBuilder::PARAM_NULL),
					'denominator' => $entry['denominator'] !== null
						? $ins->createNamedParameter($entry['denominator'], IQueryBuilder::PARAM_INT)
						: $ins->createNamedParameter(null, IQueryBuilder::PARAM_NULL),
					'symbol' => $ins->createNamedParameter($entry['symbol']),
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
	 * @param list<array<string, mixed>|string> $signatures
	 * @return list<array{numerator: ?int, denominator: ?int, symbol: string, customLabel: string, name: string}>
	 */
	public static function normalizeSignatureList(array $signatures): array {
		$out = [];
		$seen = [];
		foreach ($signatures as $item) {
			$entry = self::normalizeSingleSignature($item);
			if ($entry === null || $entry['name'] === '') {
				continue;
			}
			$dedupKey = self::identityKey($entry);
			if (isset($seen[$dedupKey])) {
				continue;
			}
			$seen[$dedupKey] = true;
			$out[] = $entry;
		}
		return $out;
	}

	/**
	 * @param array{numerator: ?int, denominator: ?int, symbol: string, customLabel: string, name: string} $entry
	 */
	public static function identityKey(array $entry): string {
		if ($entry['symbol'] === 'common' || $entry['symbol'] === 'cut') {
			return 'sym:' . $entry['symbol'];
		}
		if ($entry['customLabel'] !== '') {
			return 'custom:' . strtolower($entry['customLabel']);
		}
		if ($entry['symbol'] === 'free') {
			return 'sym:free';
		}
		if ($entry['numerator'] !== null && $entry['denominator'] !== null) {
			return 'frac:' . $entry['numerator'] . '/' . $entry['denominator'];
		}
		return 'name:' . strtolower($entry['name']);
	}

	/**
	 * @param array<string, mixed>|string $item
	 * @return array{numerator: ?int, denominator: ?int, symbol: string, customLabel: string, name: string}|null
	 */
	private static function normalizeSingleSignature(array|string $item): ?array {
		if (is_string($item)) {
			$parsed = TimeSignatureNormalizer::parse($item);
			if ($parsed['canonicalName'] === '') {
				return null;
			}
			return [
				'numerator' => $parsed['numerator'],
				'denominator' => $parsed['denominator'],
				'symbol' => $parsed['symbol'],
				'customLabel' => mb_substr($parsed['customLabel'], 0, 128),
				'name' => $parsed['canonicalName'],
			];
		}

		$symbol = TimeSignatureNormalizer::sanitizeSymbol((string)($item['symbol'] ?? ''));
		if ($symbol === 'common') {
			return ['numerator' => 4, 'denominator' => 4, 'symbol' => 'common', 'customLabel' => '', 'name' => 'C'];
		}
		if ($symbol === 'cut') {
			return ['numerator' => 2, 'denominator' => 2, 'symbol' => 'cut', 'customLabel' => '', 'name' => '¢'];
		}

		$custom = mb_substr(trim((string)($item['customLabel'] ?? $item['custom_label'] ?? '')), 0, 128);
		$hasNum = array_key_exists('numerator', $item) && $item['numerator'] !== null && $item['numerator'] !== '';
		$hasDen = array_key_exists('denominator', $item) && $item['denominator'] !== null && $item['denominator'] !== '';
		if ($hasNum && $hasDen) {
			$num = max(1, min(32, (int)$item['numerator']));
			$den = TimeSignatureNormalizer::sanitizeDenominator((int)$item['denominator']);
			if ($den !== null) {
				$name = TimeSignatureNormalizer::formatCanonical($num, $den, '', $custom);
				return [
					'numerator' => $num,
					'denominator' => $den,
					'symbol' => '',
					'customLabel' => $custom === ($num . '/' . $den) ? '' : $custom,
					'name' => $name,
				];
			}
		}

		if ($symbol === 'free') {
			return [
				'numerator' => null,
				'denominator' => null,
				'symbol' => 'free',
				'customLabel' => $custom === 'Free' ? '' : $custom,
				'name' => $custom !== '' ? $custom : 'Free',
			];
		}

		if ($custom !== '') {
			$parsed = TimeSignatureNormalizer::parse($custom);
			return [
				'numerator' => $parsed['numerator'],
				'denominator' => $parsed['denominator'],
				'symbol' => $parsed['symbol'],
				'customLabel' => mb_substr($parsed['customLabel'], 0, 128),
				'name' => $parsed['canonicalName'],
			];
		}

		$name = trim((string)($item['name'] ?? ''));
		if ($name !== '') {
			$parsed = TimeSignatureNormalizer::parse($name);
			if ($parsed['canonicalName'] === '') {
				return null;
			}
			return [
				'numerator' => $parsed['numerator'],
				'denominator' => $parsed['denominator'],
				'symbol' => $parsed['symbol'],
				'customLabel' => mb_substr($parsed['customLabel'], 0, 128),
				'name' => $parsed['canonicalName'],
			];
		}

		return null;
	}

	/**
	 * @param array<string, mixed> $row
	 * @return array{id: int, numerator: ?int, denominator: ?int, symbol: string, customLabel: string, sortOrder: int, name: string}|null
	 */
	private function hydrateRow(array $row): ?array {
		$num = $row['numerator'] !== null ? max(1, min(32, (int)$row['numerator'])) : null;
		$den = $row['denominator'] !== null ? TimeSignatureNormalizer::sanitizeDenominator((int)$row['denominator']) : null;
		$symbol = TimeSignatureNormalizer::sanitizeSymbol((string)($row['symbol'] ?? ''));
		$customLabel = trim((string)($row['custom_label'] ?? ''));
		$name = TimeSignatureNormalizer::formatCanonical($num, $den, $symbol, $customLabel);
		if ($name === '') {
			return null;
		}
		return [
			'id' => (int)$row['id'],
			'numerator' => $num,
			'denominator' => $den,
			'symbol' => $symbol,
			'customLabel' => $customLabel,
			'sortOrder' => (int)($row['sort_order'] ?? 0),
			'name' => $name,
		];
	}
}
