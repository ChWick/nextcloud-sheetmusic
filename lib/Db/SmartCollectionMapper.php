<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Db;

use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

class SmartCollectionMapper {
	public const TABLE_NAME = 'sheetmusic_smart_collections';

	public function __construct(
		private IDBConnection $db,
	) {
	}

	/**
	 * @return list<array<string, mixed>>
	 */
	public function findForUserLibrary(string $userId, int $libraryId): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('user_id', $qb->createNamedParameter($userId)))
			->andWhere($qb->expr()->eq('library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->orderBy('created_at', 'ASC')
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
	 * @param array<string, mixed> $input
	 * @return array<string, mixed>
	 */
	public function upsert(string $userId, int $libraryId, array $input): array {
		$clientId = mb_substr(trim((string)($input['id'] ?? '')), 0, 64);
		if ($clientId === '') {
			$clientId = 'smart-' . bin2hex(random_bytes(6));
		}
		$name = mb_substr(trim((string)($input['name'] ?? '')), 0, 255);
		$matchMode = ($input['matchMode'] ?? 'all') === 'any' ? 'any' : 'all';
		$rules = is_array($input['rules'] ?? null) ? array_values($input['rules']) : [];
		$filterQuery = is_array($input['filterQuery'] ?? null) && !empty($input['filterQuery'])
			? $input['filterQuery']
			: null;

		$rulesJson = json_encode($rules, JSON_THROW_ON_ERROR);
		$filterQueryJson = $filterQuery !== null ? json_encode($filterQuery, JSON_THROW_ON_ERROR) : null;
		$now = time();

		$existingQb = $this->db->getQueryBuilder();
		$existingQb->select('id')
			->from(self::TABLE_NAME)
			->where($existingQb->expr()->eq('user_id', $existingQb->createNamedParameter($userId)))
			->andWhere($existingQb->expr()->eq('library_id', $existingQb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($existingQb->expr()->eq('client_id', $existingQb->createNamedParameter($clientId)))
			->setMaxResults(1);
		$existing = $existingQb->executeQuery()->fetchAssociative();

		if ($existing !== false) {
			$qb = $this->db->getQueryBuilder();
			$qb->update(self::TABLE_NAME)
				->set('name', $qb->createNamedParameter($name))
				->set('match_mode', $qb->createNamedParameter($matchMode))
				->set('rules_json', $qb->createNamedParameter($rulesJson))
				->set('filter_query_json', $qb->createNamedParameter($filterQueryJson, $filterQueryJson === null ? IQueryBuilder::PARAM_NULL : IQueryBuilder::PARAM_STR))
				->set('updated_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
				->where($qb->expr()->eq('id', $qb->createNamedParameter((int)$existing['id'], IQueryBuilder::PARAM_INT)))
				->executeStatement();
		} else {
			$qb = $this->db->getQueryBuilder();
			$qb->insert(self::TABLE_NAME)
				->values([
					'client_id' => $qb->createNamedParameter($clientId),
					'user_id' => $qb->createNamedParameter($userId),
					'library_id' => $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT),
					'name' => $qb->createNamedParameter($name),
					'match_mode' => $qb->createNamedParameter($matchMode),
					'rules_json' => $qb->createNamedParameter($rulesJson),
					'filter_query_json' => $qb->createNamedParameter($filterQueryJson, $filterQueryJson === null ? IQueryBuilder::PARAM_NULL : IQueryBuilder::PARAM_STR),
					'created_at' => $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT),
					'updated_at' => $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT),
				])
				->executeStatement();
		}

		$result = [
			'id' => $clientId,
			'name' => $name,
			'matchMode' => $matchMode,
			'rules' => $rules,
		];
		if ($filterQuery !== null) {
			$result['filterQuery'] = $filterQuery;
		}
		return $result;
	}

	public function deleteByClientId(string $userId, int $libraryId, string $clientId): void {
		$qb = $this->db->getQueryBuilder();
		$qb->delete(self::TABLE_NAME)
			->where($qb->expr()->eq('user_id', $qb->createNamedParameter($userId)))
			->andWhere($qb->expr()->eq('library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('client_id', $qb->createNamedParameter($clientId)))
			->executeStatement();
	}

	/**
	 * @param array<string, mixed> $row
	 * @return array<string, mixed>
	 */
	private function formatRow(array $row): array {
		$rules = json_decode((string)($row['rules_json'] ?? '[]'), true);
		$filterQuery = $row['filter_query_json'] !== null
			? json_decode((string)$row['filter_query_json'], true)
			: null;

		$out = [
			'id' => (string)$row['client_id'],
			'name' => (string)$row['name'],
			'matchMode' => ($row['match_mode'] ?? 'all') === 'any' ? 'any' : 'all',
			'rules' => is_array($rules) ? $rules : [],
		];
		if (is_array($filterQuery) && !empty($filterQuery)) {
			$out['filterQuery'] = $filterQuery;
		}
		return $out;
	}
}
