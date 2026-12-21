<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Db;

use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

class MidiPresetMapper {
	public const TABLE_NAME = 'sheetmusic_midi_presets';
	private const MAX_PRESETS = 200;

	public function __construct(
		private IDBConnection $db,
	) {
	}

	/**
	 * @return list<array<string, mixed>>
	 */
	public function findForUser(string $userId): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('user_id', $qb->createNamedParameter($userId)))
			->orderBy('sort_order', 'ASC')
			->addOrderBy('id', 'ASC');

		$result = $qb->executeQuery();
		$items = [];
		while ($row = $result->fetchAssociative()) {
			$items[] = $this->formatRow($row);
		}
		$result->closeCursor();

		return $items;
	}

	/**
	 * Replace all saved MIDI presets for a user with the sanitized list.
	 *
	 * @param array<mixed> $rawPresets
	 * @return list<array<string, mixed>>
	 */
	public function replaceForUser(string $userId, array $rawPresets): array {
		$sanitized = self::sanitizePresets(array_slice($rawPresets, 0, self::MAX_PRESETS));
		$now = time();

		TransactionHelper::runInTransaction($this->db, function () use ($userId, $sanitized, $now): void {
			$delQb = $this->db->getQueryBuilder();
			$delQb->delete(self::TABLE_NAME)
				->where($delQb->expr()->eq('user_id', $delQb->createNamedParameter($userId)))
				->executeStatement();

			foreach ($sanitized as $sortOrder => $preset) {
				$data2 = isset($preset['data2']) ? (int)$preset['data2'] : null;
				$bankMsb = isset($preset['bankMsb']) ? (int)$preset['bankMsb'] : null;
				$bankLsb = isset($preset['bankLsb']) ? (int)$preset['bankLsb'] : null;
				$rawHex = isset($preset['rawHex']) ? (string)$preset['rawHex'] : null;

				$insQb = $this->db->getQueryBuilder();
				$insQb->insert(self::TABLE_NAME)
					->values([
						'user_id' => $insQb->createNamedParameter($userId),
						'client_id' => $insQb->createNamedParameter(mb_substr((string)$preset['id'], 0, 64)),
						'label' => $insQb->createNamedParameter(mb_substr((string)$preset['label'], 0, 255)),
						'type' => $insQb->createNamedParameter((string)$preset['type']),
						'channel' => $insQb->createNamedParameter((int)$preset['channel'], IQueryBuilder::PARAM_INT),
						'data1' => $insQb->createNamedParameter((int)$preset['data1'], IQueryBuilder::PARAM_INT),
						'data2' => $insQb->createNamedParameter($data2, $data2 === null ? IQueryBuilder::PARAM_NULL : IQueryBuilder::PARAM_INT),
						'bank_msb' => $insQb->createNamedParameter($bankMsb, $bankMsb === null ? IQueryBuilder::PARAM_NULL : IQueryBuilder::PARAM_INT),
						'bank_lsb' => $insQb->createNamedParameter($bankLsb, $bankLsb === null ? IQueryBuilder::PARAM_NULL : IQueryBuilder::PARAM_INT),
						'raw_hex' => $insQb->createNamedParameter($rawHex, $rawHex === null ? IQueryBuilder::PARAM_NULL : IQueryBuilder::PARAM_STR),
						'sort_order' => $insQb->createNamedParameter($sortOrder, IQueryBuilder::PARAM_INT),
						'created_at' => $insQb->createNamedParameter($now, IQueryBuilder::PARAM_INT),
						'updated_at' => $insQb->createNamedParameter($now, IQueryBuilder::PARAM_INT),
					])
					->executeStatement();
			}
		});

		return $sanitized;
	}

	/**
	 * @param array<mixed> $raw
	 * @return list<array<string, mixed>>
	 */
	public static function sanitizePresets(array $raw): array {
		$commands = InternalSong::sanitizeMidiCommands($raw);
		$presets = [];
		$seenIds = [];
		foreach ($commands as $idx => $cmd) {
			$id = mb_substr((string)$cmd['id'], 0, 64);
			if ($id === '' || isset($seenIds[$id])) {
				$id = 'preset_' . ($idx + 1);
			}
			$seenIds[$id] = true;

			$preset = [
				'id' => $id,
				'label' => $cmd['label'] !== '' ? $cmd['label'] : strtoupper((string)$cmd['type']),
				'type' => $cmd['type'],
				'channel' => $cmd['channel'],
				'data1' => $cmd['data1'],
			];
			if (isset($cmd['data2'])) {
				$preset['data2'] = $cmd['data2'];
			}
			if (isset($cmd['bankMsb'])) {
				$preset['bankMsb'] = $cmd['bankMsb'];
			}
			if (isset($cmd['bankLsb'])) {
				$preset['bankLsb'] = $cmd['bankLsb'];
			}
			if (isset($cmd['rawHex'])) {
				$preset['rawHex'] = $cmd['rawHex'];
			}
			$presets[] = $preset;
		}
		return $presets;
	}

	/**
	 * @param array<string, mixed> $row
	 * @return array<string, mixed>
	 */
	private function formatRow(array $row): array {
		$preset = [
			'id' => (string)$row['client_id'],
			'label' => (string)$row['label'],
			'type' => (string)$row['type'],
			'channel' => (int)$row['channel'],
			'data1' => (int)$row['data1'],
		];
		if ($row['data2'] !== null) {
			$preset['data2'] = (int)$row['data2'];
		}
		if ($row['bank_msb'] !== null) {
			$preset['bankMsb'] = (int)$row['bank_msb'];
		}
		if ($row['bank_lsb'] !== null) {
			$preset['bankLsb'] = (int)$row['bank_lsb'];
		}
		if ($row['raw_hex'] !== null && (string)$row['raw_hex'] !== '') {
			$preset['rawHex'] = (string)$row['raw_hex'];
		}
		return $preset;
	}
}
