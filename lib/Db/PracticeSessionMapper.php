<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Db;

use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

class PracticeSessionMapper {
	public const TABLE_NAME = 'sheetmusic_practice_sessions';

	public function __construct(
		private IDBConnection $db,
	) {
	}

	/**
	 * @return list<array<string, mixed>>
	 */
	public function findForUserLibrary(string $userId, int $libraryId, int $limit = 1000): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('user_id', $qb->createNamedParameter($userId)))
			->andWhere($qb->expr()->eq('library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->orderBy('ended_at', 'DESC')
			->setMaxResults(max(1, min(2000, $limit)));

		$result = $qb->executeQuery();
		$sessions = [];
		while ($row = $result->fetchAssociative()) {
			$sessions[] = $this->formatRow($row);
		}
		$result->closeCursor();

		return array_reverse($sessions);
	}

	/**
	 * @param array<string, mixed> $input
	 * @return array<string, mixed>
	 */
	public function insert(string $userId, int $libraryId, array $input): array {
		$songId = max(0, (int)($input['songId'] ?? 0));
		$songTitle = mb_substr(trim((string)($input['songTitle'] ?? '')), 0, 255);
		$setlistId = isset($input['setlistId']) && $input['setlistId'] !== null ? (int)$input['setlistId'] : null;
		$setlistName = isset($input['setlistName']) && $input['setlistName'] !== null
			? mb_substr(trim((string)$input['setlistName']), 0, 255)
			: null;
		$startedAt = (int)($input['startedAt'] ?? (time() * 1000));
		$endedAt = (int)($input['endedAt'] ?? (time() * 1000));
		$durationSeconds = max(1, (int)($input['durationSeconds'] ?? 1));
		$tempoBpm = isset($input['tempoBpm']) && $input['tempoBpm'] !== null && (int)$input['tempoBpm'] > 0
			? max(20, min(320, (int)$input['tempoBpm']))
			: null;
		$notes = isset($input['notes']) && $input['notes'] !== null && trim((string)$input['notes']) !== ''
			? mb_substr(trim((string)$input['notes']), 0, 1000)
			: null;

		$qb = $this->db->getQueryBuilder();
		$qb->insert(self::TABLE_NAME)
			->values([
				'user_id' => $qb->createNamedParameter($userId),
				'library_id' => $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT),
				'song_id' => $qb->createNamedParameter($songId, IQueryBuilder::PARAM_INT),
				'song_title' => $qb->createNamedParameter($songTitle),
				'setlist_id' => $qb->createNamedParameter($setlistId, $setlistId === null ? IQueryBuilder::PARAM_NULL : IQueryBuilder::PARAM_INT),
				'setlist_name' => $qb->createNamedParameter($setlistName, $setlistName === null ? IQueryBuilder::PARAM_NULL : IQueryBuilder::PARAM_STR),
				'started_at' => $qb->createNamedParameter($startedAt, IQueryBuilder::PARAM_INT),
				'ended_at' => $qb->createNamedParameter($endedAt, IQueryBuilder::PARAM_INT),
				'duration_seconds' => $qb->createNamedParameter($durationSeconds, IQueryBuilder::PARAM_INT),
				'tempo_bpm' => $qb->createNamedParameter($tempoBpm, $tempoBpm === null ? IQueryBuilder::PARAM_NULL : IQueryBuilder::PARAM_INT),
				'notes' => $qb->createNamedParameter($notes, $notes === null ? IQueryBuilder::PARAM_NULL : IQueryBuilder::PARAM_STR),
			])
			->executeStatement();

		$id = (int)$this->db->lastInsertId(self::TABLE_NAME);

		return [
			'id' => (string)$id,
			'songId' => $songId,
			'songTitle' => $songTitle,
			'setlistId' => $setlistId,
			'setlistName' => $setlistName,
			'startedAt' => $startedAt,
			'endedAt' => $endedAt,
			'durationSeconds' => $durationSeconds,
			'tempoBpm' => $tempoBpm,
			'notes' => $notes,
		];
	}

	public function deleteById(string $userId, int $libraryId, int $sessionId): void {
		$qb = $this->db->getQueryBuilder();
		$qb->delete(self::TABLE_NAME)
			->where($qb->expr()->eq('user_id', $qb->createNamedParameter($userId)))
			->andWhere($qb->expr()->eq('library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('id', $qb->createNamedParameter($sessionId, IQueryBuilder::PARAM_INT)))
			->executeStatement();
	}

	public function getTodayDurationSeconds(string $userId, int $libraryId, int $dayStartMs): int {
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->createFunction('COALESCE(SUM(duration_seconds), 0) AS total_seconds'))
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('user_id', $qb->createNamedParameter($userId)))
			->andWhere($qb->expr()->eq('library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->gte('ended_at', $qb->createNamedParameter($dayStartMs, IQueryBuilder::PARAM_INT)));

		$row = $qb->executeQuery()->fetchAssociative();
		return is_array($row) ? max(0, (int)($row['total_seconds'] ?? 0)) : 0;
	}

	/**
	 * @param array<string, mixed> $row
	 * @return array<string, mixed>
	 */
	private function formatRow(array $row): array {
		return [
			'id' => (string)$row['id'],
			'songId' => (int)$row['song_id'],
			'songTitle' => (string)($row['song_title'] ?? ''),
			'setlistId' => $row['setlist_id'] !== null ? (int)$row['setlist_id'] : null,
			'setlistName' => $row['setlist_name'] !== null ? (string)$row['setlist_name'] : null,
			'startedAt' => (int)$row['started_at'],
			'endedAt' => (int)$row['ended_at'],
			'durationSeconds' => (int)$row['duration_seconds'],
			'tempoBpm' => isset($row['tempo_bpm']) && $row['tempo_bpm'] !== null ? (int)$row['tempo_bpm'] : null,
			'notes' => isset($row['notes']) && $row['notes'] !== null ? (string)$row['notes'] : null,
		];
	}
}
