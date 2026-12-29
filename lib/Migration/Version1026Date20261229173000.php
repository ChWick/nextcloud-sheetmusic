<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Migration;

use Closure;
use OCP\DB\ISchemaWrapper;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\DB\Types;
use OCP\IDBConnection;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

/**
 * Adds structured metadata for Works (opera / musical / song cycle / collection):
 * - sheetmusic_work_meta: work_type, opus, catalog_number, alt_titles per work entity.
 * - sheetmusic_work_composers: many-to-many default composer links per work entity.
 *
 * Safely backfills unambiguous work composers and uniform work-level opus/catalog numbers
 * from existing linked songs without mixing composers on multi-composer works.
 */
class Version1026Date20261229173000 extends SimpleMigrationStep {
	public function __construct(
		private ?IDBConnection $db = null,
	) {
	}

	#[\Override]
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();

		if (!$schema->hasTable('sheetmusic_work_meta')) {
			$table = $schema->createTable('sheetmusic_work_meta');
			$table->addColumn('id', Types::BIGINT, [
				'autoincrement' => true,
				'notnull' => true,
				'unsigned' => true,
			]);
			$table->addColumn('library_id', Types::BIGINT, [
				'notnull' => true,
			]);
			$table->addColumn('work_id', Types::BIGINT, [
				'notnull' => true,
			]);
			$table->addColumn('work_type', Types::STRING, [
				'length' => 32,
				'notnull' => true,
				'default' => '',
			]);
			$table->addColumn('opus', Types::STRING, [
				'length' => 128,
				'notnull' => true,
				'default' => '',
			]);
			$table->addColumn('catalog_number', Types::STRING, [
				'length' => 128,
				'notnull' => true,
				'default' => '',
			]);
			$table->addColumn('alt_titles', Types::STRING, [
				'length' => 255,
				'notnull' => true,
				'default' => '',
			]);
			$table->addColumn('updated_at', Types::BIGINT, [
				'notnull' => true,
				'default' => 0,
			]);
			$table->setPrimaryKey(['id']);
			$table->addUniqueIndex(['library_id', 'work_id'], 'sm_wm_lib_work_uniq');
			$table->addIndex(['library_id'], 'sm_wm_lib_idx');
		}

		if (!$schema->hasTable('sheetmusic_work_composers')) {
			$table = $schema->createTable('sheetmusic_work_composers');
			$table->addColumn('id', Types::BIGINT, [
				'autoincrement' => true,
				'notnull' => true,
				'unsigned' => true,
			]);
			$table->addColumn('library_id', Types::BIGINT, [
				'notnull' => true,
			]);
			$table->addColumn('work_id', Types::BIGINT, [
				'notnull' => true,
			]);
			$table->addColumn('composer_id', Types::BIGINT, [
				'notnull' => true,
			]);
			$table->setPrimaryKey(['id']);
			$table->addUniqueIndex(['work_id', 'composer_id'], 'sm_wc_work_comp_uniq');
			$table->addIndex(['library_id'], 'sm_wc_lib_idx');
			$table->addIndex(['composer_id'], 'sm_wc_comp_idx');
		}

		return $schema;
	}

	#[\Override]
	public function postSchemaChange(IOutput $output, Closure $schemaClosure, array $options): void {
		if ($this->db === null) {
			return;
		}
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();
		if (
			!$schema->hasTable('sheetmusic_entities')
			|| !$schema->hasTable('sheetmusic_song_entities')
			|| !$schema->hasTable('sheetmusic_songs')
			|| !$schema->hasTable('sheetmusic_work_meta')
			|| !$schema->hasTable('sheetmusic_work_composers')
		) {
			return;
		}

		$now = time();
		$worksQb = $this->db->getQueryBuilder();
		$works = $worksQb->select('id', 'library_id')
			->from('sheetmusic_entities')
			->where($worksQb->expr()->eq('type', $worksQb->createNamedParameter('work')))
			->andWhere($worksQb->expr()->isNull('deleted_at'))
			->orderBy('id', 'ASC')
			->executeQuery()
			->fetchAllAssociative();

		foreach ($works as $workRow) {
			$workId = (int)$workRow['id'];
			$libraryId = (int)$workRow['library_id'];
			if ($workId <= 0 || $libraryId <= 0) {
				continue;
			}

			$songsQb = $this->db->getQueryBuilder();
			$songRows = $songsQb->select('s.id', 's.opus', 's.catalog_number')
				->from('sheetmusic_song_entities', 'se')
				->innerJoin('se', 'sheetmusic_songs', 's', $songsQb->expr()->eq('se.song_id', 's.id'))
				->where($songsQb->expr()->eq('se.entity_id', $songsQb->createNamedParameter($workId, IQueryBuilder::PARAM_INT)))
				->andWhere($songsQb->expr()->isNull('se.deleted_at'))
				->andWhere($songsQb->expr()->isNull('s.deleted_at'))
				->executeQuery()
				->fetchAllAssociative();

			if ($songRows === []) {
				continue;
			}

			$songIds = array_values(array_unique(array_map(static fn (array $r): int => (int)$r['id'], $songRows)));

			// 1. Backfill unambiguous work_composers (only if all songs with composers share the exact same composer set)
			$this->backfillWorkComposers($libraryId, $workId, $songIds);

			// 2. Promote uniform opus / catalog_number to work_meta when >= 2 songs all agree
			if (count($songIds) >= 2) {
				$this->backfillUniformWorkCatalog($libraryId, $workId, $songRows, $now);
			}
		}
	}

	/**
	 * @param list<int> $songIds
	 */
	private function backfillWorkComposers(int $libraryId, int $workId, array $songIds): void {
		if ($this->db === null || $songIds === []) {
			return;
		}

		$compQb = $this->db->getQueryBuilder();
		$rows = $compQb->select('se.song_id', 'se.entity_id')
			->from('sheetmusic_song_entities', 'se')
			->innerJoin('se', 'sheetmusic_entities', 'e', $compQb->expr()->eq('se.entity_id', 'e.id'))
			->where($compQb->expr()->in('se.song_id', $compQb->createNamedParameter($songIds, IQueryBuilder::PARAM_INT_ARRAY)))
			->andWhere($compQb->expr()->eq('e.type', $compQb->createNamedParameter('composer')))
			->andWhere($compQb->expr()->isNull('se.deleted_at'))
			->andWhere($compQb->expr()->isNull('e.deleted_at'))
			->executeQuery()
			->fetchAllAssociative();

		/** @var array<int, list<int>> $bySong */
		$bySong = [];
		foreach ($rows as $row) {
			$sid = (int)$row['song_id'];
			$cid = (int)$row['entity_id'];
			if ($cid > 0) {
				$bySong[$sid][] = $cid;
			}
		}

		if ($bySong === []) {
			return;
		}

		$sharedSet = null;
		foreach ($bySong as $cids) {
			$unique = array_values(array_unique($cids));
			sort($unique);
			if ($sharedSet === null) {
				$sharedSet = $unique;
			} elseif ($sharedSet !== $unique) {
				// Multi-composer work with differing per-song composers — do NOT mix
				return;
			}
		}

		if ($sharedSet === null || $sharedSet === []) {
			return;
		}

		foreach ($sharedSet as $composerId) {
			$chk = $this->db->getQueryBuilder();
			$exists = $chk->select('id')
				->from('sheetmusic_work_composers')
				->where($chk->expr()->eq('work_id', $chk->createNamedParameter($workId, IQueryBuilder::PARAM_INT)))
				->andWhere($chk->expr()->eq('composer_id', $chk->createNamedParameter($composerId, IQueryBuilder::PARAM_INT)))
				->setMaxResults(1)
				->executeQuery()
				->fetchOne();

			if ($exists !== false) {
				continue;
			}

			$ins = $this->db->getQueryBuilder();
			$ins->insert('sheetmusic_work_composers')
				->values([
					'library_id' => $ins->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT),
					'work_id' => $ins->createNamedParameter($workId, IQueryBuilder::PARAM_INT),
					'composer_id' => $ins->createNamedParameter($composerId, IQueryBuilder::PARAM_INT),
				])
				->executeStatement();
		}
	}

	/**
	 * @param list<array<string, mixed>> $songRows
	 */
	private function backfillUniformWorkCatalog(int $libraryId, int $workId, array $songRows, int $now): void {
		if ($this->db === null) {
			return;
		}

		$uniformOpus = $this->extractUniformNonEmpty($songRows, 'opus');
		$uniformCatalog = $this->extractUniformNonEmpty($songRows, 'catalog_number');

		if ($uniformOpus === '' && $uniformCatalog === '') {
			return;
		}

		$chk = $this->db->getQueryBuilder();
		$existing = $chk->select('id', 'opus', 'catalog_number')
			->from('sheetmusic_work_meta')
			->where($chk->expr()->eq('library_id', $chk->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($chk->expr()->eq('work_id', $chk->createNamedParameter($workId, IQueryBuilder::PARAM_INT)))
			->setMaxResults(1)
			->executeQuery()
			->fetchAssociative();

		$promotedOpus = false;
		$promotedCatalog = false;

		if ($existing !== false) {
			$nextOpus = trim((string)($existing['opus'] ?? ''));
			$nextCatalog = trim((string)($existing['catalog_number'] ?? ''));
			if ($nextOpus === '' && $uniformOpus !== '') {
				$nextOpus = $uniformOpus;
				$promotedOpus = true;
			}
			if ($nextCatalog === '' && $uniformCatalog !== '') {
				$nextCatalog = $uniformCatalog;
				$promotedCatalog = true;
			}
			if ($promotedOpus || $promotedCatalog) {
				$up = $this->db->getQueryBuilder();
				$up->update('sheetmusic_work_meta')
					->set('opus', $up->createNamedParameter($nextOpus))
					->set('catalog_number', $up->createNamedParameter($nextCatalog))
					->set('updated_at', $up->createNamedParameter($now, IQueryBuilder::PARAM_INT))
					->where($up->expr()->eq('id', $up->createNamedParameter((int)$existing['id'], IQueryBuilder::PARAM_INT)))
					->executeStatement();
			}
		} else {
			$promotedOpus = $uniformOpus !== '';
			$promotedCatalog = $uniformCatalog !== '';
			$ins = $this->db->getQueryBuilder();
			$ins->insert('sheetmusic_work_meta')
				->values([
					'library_id' => $ins->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT),
					'work_id' => $ins->createNamedParameter($workId, IQueryBuilder::PARAM_INT),
					'work_type' => $ins->createNamedParameter(''),
					'opus' => $ins->createNamedParameter($uniformOpus),
					'catalog_number' => $ins->createNamedParameter($uniformCatalog),
					'alt_titles' => $ins->createNamedParameter(''),
					'updated_at' => $ins->createNamedParameter($now, IQueryBuilder::PARAM_INT),
				])
				->executeStatement();
		}

		if (!$promotedOpus && !$promotedCatalog) {
			return;
		}

		$songIds = array_values(array_unique(array_map(static fn (array $r): int => (int)$r['id'], $songRows)));
		$updSongs = $this->db->getQueryBuilder();
		$updSongs->update('sheetmusic_songs');
		if ($promotedOpus) {
			$updSongs->set('opus', $updSongs->createNamedParameter(null, IQueryBuilder::PARAM_NULL));
		}
		if ($promotedCatalog) {
			$updSongs->set('catalog_number', $updSongs->createNamedParameter(null, IQueryBuilder::PARAM_NULL));
		}
		$updSongs->where($updSongs->expr()->in('id', $updSongs->createNamedParameter($songIds, IQueryBuilder::PARAM_INT_ARRAY)))
			->executeStatement();
	}

	/**
	 * Returns the trimmed value if EVERY row has the exact same non-empty value (case-insensitive),
	 * otherwise returns ''.
	 *
	 * @param list<array<string, mixed>> $rows
	 */
	private function extractUniformNonEmpty(array $rows, string $column): string {
		$first = null;
		$firstNorm = null;
		foreach ($rows as $row) {
			$val = trim((string)($row[$column] ?? ''));
			if ($val === '') {
				return '';
			}
			$norm = mb_strtolower($val);
			if ($firstNorm === null) {
				$first = $val;
				$firstNorm = $norm;
			} elseif ($firstNorm !== $norm) {
				return '';
			}
		}
		return $first ?? '';
	}
}
