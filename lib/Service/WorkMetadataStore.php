<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Service;

use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/**
 * Normalized persistence store for Work metadata (`sheetmusic_work_meta`)
 * and per-work default composers (`sheetmusic_work_composers`).
 */
class WorkMetadataStore {
	public const META_TABLE_NAME = 'sheetmusic_work_meta';
	public const COMPOSERS_TABLE_NAME = 'sheetmusic_work_composers';
	public const ALLOWED_WORK_TYPES = ['', 'opera', 'musical', 'song_cycle', 'oratorio', 'collection', 'other'];

	public function __construct(
		private IDBConnection $db,
	) {
	}

	/**
	 * @return array<int, array{workType: string, opus: string, catalogNumber: string, altTitles: string, composerIds: list<int>}>
	 */
	public function getWorksMetaMap(int $libraryId): array {
		$out = [];

		$metaQb = $this->db->getQueryBuilder();
		$metaRows = $metaQb->select('work_id', 'work_type', 'opus', 'catalog_number', 'alt_titles')
			->from(self::META_TABLE_NAME)
			->where($metaQb->expr()->eq('library_id', $metaQb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->executeQuery()
			->fetchAllAssociative();

		foreach ($metaRows as $row) {
			$wid = (int)$row['work_id'];
			if ($wid <= 0) {
				continue;
			}
			$out[$wid] = [
				'workType' => $this->sanitizeWorkType((string)($row['work_type'] ?? '')),
				'opus' => trim((string)($row['opus'] ?? '')),
				'catalogNumber' => trim((string)($row['catalog_number'] ?? '')),
				'altTitles' => trim((string)($row['alt_titles'] ?? '')),
				'composerIds' => [],
			];
		}

		$compQb = $this->db->getQueryBuilder();
		$compRows = $compQb->select('work_id', 'composer_id')
			->from(self::COMPOSERS_TABLE_NAME)
			->where($compQb->expr()->eq('library_id', $compQb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->orderBy('id', 'ASC')
			->executeQuery()
			->fetchAllAssociative();

		foreach ($compRows as $row) {
			$wid = (int)$row['work_id'];
			$cid = (int)$row['composer_id'];
			if ($wid <= 0 || $cid <= 0) {
				continue;
			}
			if (!isset($out[$wid])) {
				$out[$wid] = [
					'workType' => '',
					'opus' => '',
					'catalogNumber' => '',
					'altTitles' => '',
					'composerIds' => [],
				];
			}
			if (!in_array($cid, $out[$wid]['composerIds'], true)) {
				$out[$wid]['composerIds'][] = $cid;
			}
		}

		return $out;
	}

	/**
	 * @return array{workType: string, opus: string, catalogNumber: string, altTitles: string, composerIds: list<int>}
	 */
	public function getWorkMeta(int $libraryId, int $workId): array {
		$empty = [
			'workType' => '',
			'opus' => '',
			'catalogNumber' => '',
			'altTitles' => '',
			'composerIds' => [],
		];
		if ($workId <= 0) {
			return $empty;
		}

		$metaQb = $this->db->getQueryBuilder();
		$metaRow = $metaQb->select('work_type', 'opus', 'catalog_number', 'alt_titles')
			->from(self::META_TABLE_NAME)
			->where($metaQb->expr()->eq('library_id', $metaQb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($metaQb->expr()->eq('work_id', $metaQb->createNamedParameter($workId, IQueryBuilder::PARAM_INT)))
			->setMaxResults(1)
			->executeQuery()
			->fetchAssociative();

		$result = $metaRow !== false ? [
			'workType' => $this->sanitizeWorkType((string)($metaRow['work_type'] ?? '')),
			'opus' => trim((string)($metaRow['opus'] ?? '')),
			'catalogNumber' => trim((string)($metaRow['catalog_number'] ?? '')),
			'altTitles' => trim((string)($metaRow['alt_titles'] ?? '')),
			'composerIds' => [],
		] : $empty;

		$compQb = $this->db->getQueryBuilder();
		$compRows = $compQb->select('composer_id')
			->from(self::COMPOSERS_TABLE_NAME)
			->where($compQb->expr()->eq('library_id', $compQb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($compQb->expr()->eq('work_id', $compQb->createNamedParameter($workId, IQueryBuilder::PARAM_INT)))
			->orderBy('id', 'ASC')
			->executeQuery()
			->fetchAllAssociative();

		foreach ($compRows as $row) {
			$cid = (int)$row['composer_id'];
			if ($cid > 0 && !in_array($cid, $result['composerIds'], true)) {
				$result['composerIds'][] = $cid;
			}
		}

		return $result;
	}

	/**
	 * @param array<string, mixed> $meta
	 * @return array{workType: string, opus: string, catalogNumber: string, altTitles: string, composerIds: list<int>}
	 */
	public function setWorkMeta(int $libraryId, int $workId, array $meta): array {
		$current = $this->getWorkMeta($libraryId, $workId);

		$workType = array_key_exists('workType', $meta)
			? $this->sanitizeWorkType((string)($meta['workType'] ?? ''))
			: $current['workType'];
		$opus = array_key_exists('opus', $meta)
			? mb_substr(trim((string)($meta['opus'] ?? '')), 0, 128)
			: $current['opus'];
		$catalogNumber = array_key_exists('catalogNumber', $meta)
			? mb_substr(trim((string)($meta['catalogNumber'] ?? '')), 0, 128)
			: $current['catalogNumber'];
		$altTitles = array_key_exists('altTitles', $meta)
			? mb_substr(trim((string)($meta['altTitles'] ?? '')), 0, 255)
			: $current['altTitles'];

		$composerIds = $current['composerIds'];
		if (array_key_exists('composerIds', $meta)) {
			$rawIds = is_array($meta['composerIds']) ? $meta['composerIds'] : [];
			$composerIds = array_values(array_unique(array_filter(
				array_map('intval', $rawIds),
				static fn (int $id): bool => $id > 0,
			)));
		}

		// Persist scalar meta row (or delete when all fields are empty)
		if ($workType === '' && $opus === '' && $catalogNumber === '' && $altTitles === '') {
			$delMeta = $this->db->getQueryBuilder();
			$delMeta->delete(self::META_TABLE_NAME)
				->where($delMeta->expr()->eq('library_id', $delMeta->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
				->andWhere($delMeta->expr()->eq('work_id', $delMeta->createNamedParameter($workId, IQueryBuilder::PARAM_INT)))
				->executeStatement();
		} else {
			$now = time();
			$chk = $this->db->getQueryBuilder();
			$existingId = $chk->select('id')
				->from(self::META_TABLE_NAME)
				->where($chk->expr()->eq('library_id', $chk->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
				->andWhere($chk->expr()->eq('work_id', $chk->createNamedParameter($workId, IQueryBuilder::PARAM_INT)))
				->setMaxResults(1)
				->executeQuery()
				->fetchOne();

			if ($existingId !== false) {
				$up = $this->db->getQueryBuilder();
				$up->update(self::META_TABLE_NAME)
					->set('work_type', $up->createNamedParameter($workType))
					->set('opus', $up->createNamedParameter($opus))
					->set('catalog_number', $up->createNamedParameter($catalogNumber))
					->set('alt_titles', $up->createNamedParameter($altTitles))
					->set('updated_at', $up->createNamedParameter($now, IQueryBuilder::PARAM_INT))
					->where($up->expr()->eq('id', $up->createNamedParameter((int)$existingId, IQueryBuilder::PARAM_INT)))
					->executeStatement();
			} else {
				$ins = $this->db->getQueryBuilder();
				$ins->insert(self::META_TABLE_NAME)
					->values([
						'library_id' => $ins->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT),
						'work_id' => $ins->createNamedParameter($workId, IQueryBuilder::PARAM_INT),
						'work_type' => $ins->createNamedParameter($workType),
						'opus' => $ins->createNamedParameter($opus),
						'catalog_number' => $ins->createNamedParameter($catalogNumber),
						'alt_titles' => $ins->createNamedParameter($altTitles),
						'updated_at' => $ins->createNamedParameter($now, IQueryBuilder::PARAM_INT),
					])
					->executeStatement();
			}
		}

		// Sync sheetmusic_work_composers when composerIds was provided
		if (array_key_exists('composerIds', $meta)) {
			$delComp = $this->db->getQueryBuilder();
			$delComp->delete(self::COMPOSERS_TABLE_NAME)
				->where($delComp->expr()->eq('work_id', $delComp->createNamedParameter($workId, IQueryBuilder::PARAM_INT)))
				->executeStatement();

			foreach ($composerIds as $cid) {
				$insComp = $this->db->getQueryBuilder();
				$insComp->insert(self::COMPOSERS_TABLE_NAME)
					->values([
						'library_id' => $insComp->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT),
						'work_id' => $insComp->createNamedParameter($workId, IQueryBuilder::PARAM_INT),
						'composer_id' => $insComp->createNamedParameter($cid, IQueryBuilder::PARAM_INT),
					])
					->executeStatement();
			}
		}

		return [
			'workType' => $workType,
			'opus' => $opus,
			'catalogNumber' => $catalogNumber,
			'altTitles' => $altTitles,
			'composerIds' => $composerIds,
		];
	}

	public function deleteForWork(int $workId): void {
		$delMeta = $this->db->getQueryBuilder();
		$delMeta->delete(self::META_TABLE_NAME)
			->where($delMeta->expr()->eq('work_id', $delMeta->createNamedParameter($workId, IQueryBuilder::PARAM_INT)))
			->executeStatement();

		$delComp = $this->db->getQueryBuilder();
		$delComp->delete(self::COMPOSERS_TABLE_NAME)
			->where($delComp->expr()->eq('work_id', $delComp->createNamedParameter($workId, IQueryBuilder::PARAM_INT)))
			->executeStatement();
	}

	public function deleteForComposer(int $composerId): void {
		$delComp = $this->db->getQueryBuilder();
		$delComp->delete(self::COMPOSERS_TABLE_NAME)
			->where($delComp->expr()->eq('composer_id', $delComp->createNamedParameter($composerId, IQueryBuilder::PARAM_INT)))
			->executeStatement();
	}

	/**
	 * Merge metadata and composer links from duplicate works into $keepWorkId,
	 * preserving non-empty fields on $keepWorkId and filling blanks from duplicates.
	 *
	 * @param list<int> $duplicateWorkIds
	 */
	public function mergeWorks(int $libraryId, int $keepWorkId, array $duplicateWorkIds): void {
		$keepMeta = $this->getWorkMeta($libraryId, $keepWorkId);
		$mergedComposers = $keepMeta['composerIds'];
		$workType = $keepMeta['workType'];
		$opus = $keepMeta['opus'];
		$catalogNumber = $keepMeta['catalogNumber'];
		$altTitles = $keepMeta['altTitles'];

		foreach ($duplicateWorkIds as $dupId) {
			if ($dupId === $keepWorkId || $dupId <= 0) {
				continue;
			}
			$dupMeta = $this->getWorkMeta($libraryId, $dupId);
			if ($workType === '' && $dupMeta['workType'] !== '') {
				$workType = $dupMeta['workType'];
			}
			if ($opus === '' && $dupMeta['opus'] !== '') {
				$opus = $dupMeta['opus'];
			}
			if ($catalogNumber === '' && $dupMeta['catalogNumber'] !== '') {
				$catalogNumber = $dupMeta['catalogNumber'];
			}
			if ($altTitles === '' && $dupMeta['altTitles'] !== '') {
				$altTitles = $dupMeta['altTitles'];
			}
			foreach ($dupMeta['composerIds'] as $cid) {
				if (!in_array($cid, $mergedComposers, true)) {
					$mergedComposers[] = $cid;
				}
			}
			$this->deleteForWork($dupId);
		}

		$this->setWorkMeta($libraryId, $keepWorkId, [
			'workType' => $workType,
			'opus' => $opus,
			'catalogNumber' => $catalogNumber,
			'altTitles' => $altTitles,
			'composerIds' => $mergedComposers,
		]);
	}

	/**
	 * Repoint work_composers rows when duplicate composers are merged into $keepComposerId.
	 *
	 * @param list<int> $duplicateComposerIds
	 */
	public function mergeComposers(int $keepComposerId, array $duplicateComposerIds): void {
		foreach ($duplicateComposerIds as $dupId) {
			if ($dupId === $keepComposerId || $dupId <= 0) {
				continue;
			}
			$qb = $this->db->getQueryBuilder();
			$rows = $qb->select('id', 'work_id')
				->from(self::COMPOSERS_TABLE_NAME)
				->where($qb->expr()->eq('composer_id', $qb->createNamedParameter($dupId, IQueryBuilder::PARAM_INT)))
				->executeQuery()
				->fetchAllAssociative();

			foreach ($rows as $row) {
				$rowId = (int)$row['id'];
				$workId = (int)$row['work_id'];
				$chk = $this->db->getQueryBuilder();
				$exists = $chk->select('id')
					->from(self::COMPOSERS_TABLE_NAME)
					->where($chk->expr()->eq('work_id', $chk->createNamedParameter($workId, IQueryBuilder::PARAM_INT)))
					->andWhere($chk->expr()->eq('composer_id', $chk->createNamedParameter($keepComposerId, IQueryBuilder::PARAM_INT)))
					->setMaxResults(1)
					->executeQuery()
					->fetchOne();

				if ($exists !== false) {
					$del = $this->db->getQueryBuilder();
					$del->delete(self::COMPOSERS_TABLE_NAME)
						->where($del->expr()->eq('id', $del->createNamedParameter($rowId, IQueryBuilder::PARAM_INT)))
						->executeStatement();
				} else {
					$up = $this->db->getQueryBuilder();
					$up->update(self::COMPOSERS_TABLE_NAME)
						->set('composer_id', $up->createNamedParameter($keepComposerId, IQueryBuilder::PARAM_INT))
						->where($up->expr()->eq('id', $up->createNamedParameter($rowId, IQueryBuilder::PARAM_INT)))
						->executeStatement();
				}
			}
		}
	}

	/**
	 * Find orphan rows in sheetmusic_work_meta and sheetmusic_work_composers whose referenced
	 * work or composer entity is missing or deleted.
	 *
	 * @return array{metaIds: list<int>, composerLinkIds: list<int>}
	 */
	public function findOrphanWorkMeta(int $libraryId): array {
		$metaQb = $this->db->getQueryBuilder();
		$metaRows = $metaQb->select('wm.id')
			->from(self::META_TABLE_NAME, 'wm')
			->leftJoin('wm', 'sheetmusic_entities', 'e', $metaQb->expr()->andX(
				$metaQb->expr()->eq('wm.work_id', 'e.id'),
				$metaQb->expr()->eq('e.type', $metaQb->createNamedParameter('work')),
				$metaQb->expr()->isNull('e.deleted_at'),
			))
			->where($metaQb->expr()->eq('wm.library_id', $metaQb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($metaQb->expr()->isNull('e.id'))
			->executeQuery()
			->fetchAllAssociative();

		$compQb = $this->db->getQueryBuilder();
		$compRows = $compQb->select('wc.id')
			->from(self::COMPOSERS_TABLE_NAME, 'wc')
			->leftJoin('wc', 'sheetmusic_entities', 'w', $compQb->expr()->andX(
				$compQb->expr()->eq('wc.work_id', 'w.id'),
				$compQb->expr()->eq('w.type', $compQb->createNamedParameter('work')),
				$compQb->expr()->isNull('w.deleted_at'),
			))
			->leftJoin('wc', 'sheetmusic_entities', 'c', $compQb->expr()->andX(
				$compQb->expr()->eq('wc.composer_id', 'c.id'),
				$compQb->expr()->eq('c.type', $compQb->createNamedParameter('composer')),
				$compQb->expr()->isNull('c.deleted_at'),
			))
			->where($compQb->expr()->eq('wc.library_id', $compQb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($compQb->expr()->orX(
				$compQb->expr()->isNull('w.id'),
				$compQb->expr()->isNull('c.id'),
			))
			->executeQuery()
			->fetchAllAssociative();

		return [
			'metaIds' => array_values(array_map(static fn (array $r): int => (int)$r['id'], $metaRows)),
			'composerLinkIds' => array_values(array_map(static fn (array $r): int => (int)$r['id'], $compRows)),
		];
	}

	public function removeOrphanWorkMeta(int $libraryId): int {
		$orphans = $this->findOrphanWorkMeta($libraryId);
		$removed = 0;

		if ($orphans['metaIds'] !== []) {
			$del = $this->db->getQueryBuilder();
			$removed += $del->delete(self::META_TABLE_NAME)
				->where($del->expr()->in('id', $del->createNamedParameter($orphans['metaIds'], IQueryBuilder::PARAM_INT_ARRAY)))
				->executeStatement();
		}

		if ($orphans['composerLinkIds'] !== []) {
			$del = $this->db->getQueryBuilder();
			$removed += $del->delete(self::COMPOSERS_TABLE_NAME)
				->where($del->expr()->in('id', $del->createNamedParameter($orphans['composerLinkIds'], IQueryBuilder::PARAM_INT_ARRAY)))
				->executeStatement();
		}

		return $removed;
	}

	private function sanitizeWorkType(string $raw): string {
		$val = strtolower(trim($raw));
		return in_array($val, self::ALLOWED_WORK_TYPES, true) ? $val : '';
	}
}
