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
 * v0.3.0 schema & taxonomy cleanup:
 * - Drops obsolete MobileSheets WebDAV sync tables and mobilesheets_sync_enabled column.
 * - Creates sheetmusic_song_versions and copies data from sheetmusic_song_clusters.
 * - Migrates entity types: collection -> book (deduplicated), customgroup -> tag, sourcetype -> versionlabel.
 * - Remaps filter keys in sheetmusic_sublibraries and sheetmusic_smart_collections.
 */
class Version1024Date20261222160000 extends SimpleMigrationStep {
	public function __construct(
		private ?IDBConnection $db = null,
	) {
	}

	#[\Override]
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();

		foreach (['sheetmusic_annotation_sync', 'sheetmusic_misc_schema', 'sheetmusic_misc_data'] as $obsoleteTable) {
			if ($schema->hasTable($obsoleteTable)) {
				$schema->dropTable($obsoleteTable);
			}
		}

		if ($schema->hasTable('sheetmusic_libraries')) {
			$libTable = $schema->getTable('sheetmusic_libraries');
			if ($libTable->hasColumn('mobilesheets_sync_enabled')) {
				$libTable->dropColumn('mobilesheets_sync_enabled');
			}
		}

		if (!$schema->hasTable('sheetmusic_song_versions')) {
			$table = $schema->createTable('sheetmusic_song_versions');
			$table->addColumn('id', Types::BIGINT, [
				'autoincrement' => true,
				'notnull' => true,
				'unsigned' => true,
			]);
			$table->addColumn('library_id', Types::BIGINT, [
				'notnull' => true,
			]);
			$table->addColumn('version_group_id', Types::STRING, [
				'length' => 64,
				'notnull' => true,
			]);
			$table->addColumn('song_id', Types::BIGINT, [
				'notnull' => true,
			]);
			$table->addColumn('created_at', Types::BIGINT, [
				'notnull' => true,
				'default' => 0,
			]);
			$table->setPrimaryKey(['id']);
			$table->addUniqueIndex(['version_group_id', 'song_id'], 'sm_sv_group_song_uniq');
			$table->addIndex(['library_id'], 'sm_sv_lib_idx');
			$table->addIndex(['song_id'], 'sm_sv_song_idx');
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

		$this->copySongClustersToVersions($schema);
		$this->migrateEntityTypes($schema);
		$this->migrateSublibraryFilters($schema);
		$this->migrateSmartCollectionFilters($schema);
	}

	private function copySongClustersToVersions(ISchemaWrapper $schema): void {
		if ($this->db === null || !$schema->hasTable('sheetmusic_song_clusters') || !$schema->hasTable('sheetmusic_song_versions')) {
			return;
		}

		$qb = $this->db->getQueryBuilder();
		$rows = $qb->select('library_id', 'cluster_id', 'song_id', 'created_at')
			->from('sheetmusic_song_clusters')
			->orderBy('id', 'ASC')
			->executeQuery()
			->fetchAllAssociative();

		foreach ($rows as $row) {
			$groupId = (string)$row['cluster_id'];
			$songId = (int)$row['song_id'];
			$chk = $this->db->getQueryBuilder();
			$exists = $chk->select('id')
				->from('sheetmusic_song_versions')
				->where($chk->expr()->eq('version_group_id', $chk->createNamedParameter($groupId)))
				->andWhere($chk->expr()->eq('song_id', $chk->createNamedParameter($songId, IQueryBuilder::PARAM_INT)))
				->setMaxResults(1)
				->executeQuery()
				->fetchOne();

			if ($exists !== false) {
				continue;
			}

			$ins = $this->db->getQueryBuilder();
			$ins->insert('sheetmusic_song_versions')
				->values([
					'library_id' => $ins->createNamedParameter((int)$row['library_id'], IQueryBuilder::PARAM_INT),
					'version_group_id' => $ins->createNamedParameter($groupId),
					'song_id' => $ins->createNamedParameter($songId, IQueryBuilder::PARAM_INT),
					'created_at' => $ins->createNamedParameter((int)$row['created_at'], IQueryBuilder::PARAM_INT),
				])
				->executeStatement();
		}
	}

	private function migrateEntityTypes(ISchemaWrapper $schema): void {
		if ($this->db === null || !$schema->hasTable('sheetmusic_entities')) {
			return;
		}

		$typeMap = [
			'collection' => 'book',
			'customgroup' => 'tag',
			'sourcetype' => 'versionlabel',
		];

		foreach ($typeMap as $oldType => $newType) {
			$qb = $this->db->getQueryBuilder();
			$oldRows = $qb->select('id', 'library_id', 'name', 'deleted_at')
				->from('sheetmusic_entities')
				->where($qb->expr()->eq('type', $qb->createNamedParameter($oldType)))
				->orderBy('id', 'ASC')
				->executeQuery()
				->fetchAllAssociative();

			if ($oldRows === []) {
				continue;
			}

			// Index existing target-type entities by libraryId + lower(name)
			$targetQb = $this->db->getQueryBuilder();
			$targetRows = $targetQb->select('id', 'library_id', 'name')
				->from('sheetmusic_entities')
				->where($targetQb->expr()->eq('type', $targetQb->createNamedParameter($newType)))
				->andWhere($targetQb->expr()->isNull('deleted_at'))
				->executeQuery()
				->fetchAllAssociative();

			/** @var array<string, int> $existingTargets */
			$existingTargets = [];
			foreach ($targetRows as $tr) {
				$key = (int)$tr['library_id'] . ':' . mb_strtolower(trim((string)$tr['name']));
				$existingTargets[$key] = (int)$tr['id'];
			}

			foreach ($oldRows as $row) {
				$oldId = (int)$row['id'];
				$libId = (int)$row['library_id'];
				$normName = mb_strtolower(trim((string)$row['name']));
				$key = $libId . ':' . $normName;
				$isDeleted = $row['deleted_at'] !== null;

				if (!$isDeleted && isset($existingTargets[$key])) {
					$targetId = $existingTargets[$key];
					$this->repointSongEntityLinks($oldId, $targetId);
					$del = $this->db->getQueryBuilder();
					$del->delete('sheetmusic_entities')
						->where($del->expr()->eq('id', $del->createNamedParameter($oldId, IQueryBuilder::PARAM_INT)))
						->executeStatement();
				} else {
					$upd = $this->db->getQueryBuilder();
					$upd->update('sheetmusic_entities')
						->set('type', $upd->createNamedParameter($newType))
						->where($upd->expr()->eq('id', $upd->createNamedParameter($oldId, IQueryBuilder::PARAM_INT)))
						->executeStatement();
					if (!$isDeleted) {
						$existingTargets[$key] = $oldId;
					}
				}
			}
		}
	}

	private function repointSongEntityLinks(int $fromEntityId, int $toEntityId): void {
		if ($this->db === null) {
			return;
		}

		$qb = $this->db->getQueryBuilder();
		$links = $qb->select('id', 'song_id', 'entry_number')
			->from('sheetmusic_song_entities')
			->where($qb->expr()->eq('entity_id', $qb->createNamedParameter($fromEntityId, IQueryBuilder::PARAM_INT)))
			->executeQuery()
			->fetchAllAssociative();

		foreach ($links as $link) {
			$linkId = (int)$link['id'];
			$songId = (int)$link['song_id'];
			$chk = $this->db->getQueryBuilder();
			$exists = $chk->select('id')
				->from('sheetmusic_song_entities')
				->where($chk->expr()->eq('song_id', $chk->createNamedParameter($songId, IQueryBuilder::PARAM_INT)))
				->andWhere($chk->expr()->eq('entity_id', $chk->createNamedParameter($toEntityId, IQueryBuilder::PARAM_INT)))
				->setMaxResults(1)
				->executeQuery()
				->fetchOne();

			if ($exists !== false) {
				$del = $this->db->getQueryBuilder();
				$del->delete('sheetmusic_song_entities')
					->where($del->expr()->eq('id', $del->createNamedParameter($linkId, IQueryBuilder::PARAM_INT)))
					->executeStatement();
			} else {
				$upd = $this->db->getQueryBuilder();
				$upd->update('sheetmusic_song_entities')
					->set('entity_id', $upd->createNamedParameter($toEntityId, IQueryBuilder::PARAM_INT))
					->where($upd->expr()->eq('id', $upd->createNamedParameter($linkId, IQueryBuilder::PARAM_INT)))
					->executeStatement();
			}
		}
	}

	private function migrateSublibraryFilters(ISchemaWrapper $schema): void {
		if ($this->db === null || !$schema->hasTable('sheetmusic_sublibraries')) {
			return;
		}

		$qb = $this->db->getQueryBuilder();
		$rows = $qb->select('id', 'filters_json')
			->from('sheetmusic_sublibraries')
			->executeQuery()
			->fetchAllAssociative();

		$keyMap = [
			'collection' => 'book',
			'customgroup' => 'tag',
			'sourcetype' => 'versionlabel',
		];

		foreach ($rows as $row) {
			$raw = (string)($row['filters_json'] ?? '');
			$decoded = json_decode($raw, true);
			if (!is_array($decoded)) {
				continue;
			}

			$changed = false;
			foreach ($keyMap as $oldKey => $newKey) {
				if (!array_key_exists($oldKey, $decoded)) {
					continue;
				}
				$oldVal = $decoded[$oldKey];
				unset($decoded[$oldKey]);
				$changed = true;

				if (isset($decoded[$newKey]) && is_array($decoded[$newKey]) && is_array($oldVal)) {
					$decoded[$newKey] = array_values(array_unique(array_merge($decoded[$newKey], $oldVal)));
				} elseif (!isset($decoded[$newKey])) {
					$decoded[$newKey] = $oldVal;
				}
			}

			if ($changed) {
				$upd = $this->db->getQueryBuilder();
				$upd->update('sheetmusic_sublibraries')
					->set('filters_json', $upd->createNamedParameter((string)json_encode($decoded)))
					->where($upd->expr()->eq('id', $upd->createNamedParameter((int)$row['id'], IQueryBuilder::PARAM_INT)))
					->executeStatement();
			}
		}
	}

	private function migrateSmartCollectionFilters(ISchemaWrapper $schema): void {
		if ($this->db === null || !$schema->hasTable('sheetmusic_smart_collections')) {
			return;
		}

		$qb = $this->db->getQueryBuilder();
		$rows = $qb->select('id', 'filter_query_json')
			->from('sheetmusic_smart_collections')
			->executeQuery()
			->fetchAllAssociative();

		$keyMap = [
			'collections' => 'books',
			'customgroups' => 'tags',
			'sourcetypes' => 'versionlabels',
		];

		foreach ($rows as $row) {
			$raw = (string)($row['filter_query_json'] ?? '');
			if ($raw === '') {
				continue;
			}
			$decoded = json_decode($raw, true);
			if (!is_array($decoded)) {
				continue;
			}

			$changed = false;
			foreach ($keyMap as $oldKey => $newKey) {
				if (!array_key_exists($oldKey, $decoded)) {
					continue;
				}
				$oldVal = (string)$decoded[$oldKey];
				unset($decoded[$oldKey]);
				$changed = true;

				if ($oldVal === '') {
					continue;
				}
				if (isset($decoded[$newKey]) && (string)$decoded[$newKey] !== '') {
					$parts = array_unique(array_filter(array_merge(
						explode(',', (string)$decoded[$newKey]),
						explode(',', $oldVal),
					), static fn (string $v): bool => $v !== ''));
					$decoded[$newKey] = implode(',', $parts);
				} else {
					$decoded[$newKey] = $oldVal;
				}
			}

			if ($changed) {
				$upd = $this->db->getQueryBuilder();
				$upd->update('sheetmusic_smart_collections')
					->set('filter_query_json', $upd->createNamedParameter((string)json_encode($decoded)))
					->where($upd->expr()->eq('id', $upd->createNamedParameter((int)$row['id'], IQueryBuilder::PARAM_INT)))
					->executeStatement();
			}
		}
	}
}
