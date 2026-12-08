<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Migration;

use Closure;
use OCA\SheetMusic\Db\InternalEntity;
use OCP\DB\ISchemaWrapper;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\DB\Types;
use OCP\IDBConnection;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

class Version1020Date20261208144000 extends SimpleMigrationStep {
	/** @var list<array{id: int, library_id: int, parent_song_id: int}> */
	private array $legacyParentLinks = [];

	public function __construct(
		private ?IDBConnection $db = null,
	) {
	}

	#[\Override]
	public function preSchemaChange(IOutput $output, Closure $schemaClosure, array $options): void {
		if ($this->db === null) {
			return;
		}
		try {
			/** @var ISchemaWrapper $schema */
			$schema = $schemaClosure();
			if (!$schema->hasTable('sheetmusic_songs') || !$schema->getTable('sheetmusic_songs')->hasColumn('parent_song_id')) {
				return;
			}
			$qb = $this->db->getQueryBuilder();
			$qb->select('id', 'library_id', 'parent_song_id')
				->from('sheetmusic_songs')
				->where($qb->expr()->isNotNull('parent_song_id'))
				->andWhere($qb->expr()->isNull('deleted_at'));
			foreach ($qb->executeQuery()->fetchAllAssociative() as $row) {
				$pid = (int)$row['parent_song_id'];
				if ($pid > 0) {
					$this->legacyParentLinks[] = [
						'id' => (int)$row['id'],
						'library_id' => (int)$row['library_id'],
						'parent_song_id' => $pid,
					];
				}
			}
		} catch (\Throwable) {
			// Best-effort read before schema drop
		}
	}

	#[\Override]
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();

		if (!$schema->hasTable('sheetmusic_song_clusters')) {
			$table = $schema->createTable('sheetmusic_song_clusters');
			$table->addColumn('id', Types::BIGINT, [
				'autoincrement' => true,
				'notnull' => true,
				'unsigned' => true,
			]);
			$table->addColumn('library_id', Types::BIGINT, [
				'notnull' => true,
				'unsigned' => true,
			]);
			$table->addColumn('cluster_id', Types::STRING, [
				'length' => 36,
				'notnull' => true,
			]);
			$table->addColumn('song_id', Types::BIGINT, [
				'notnull' => true,
				'unsigned' => true,
			]);
			$table->addColumn('created_at', Types::BIGINT, [
				'notnull' => true,
				'default' => 0,
			]);
			$table->setPrimaryKey(['id']);
			$table->addUniqueIndex(['cluster_id', 'song_id'], 'sm_sc_cluster_song_uniq');
			$table->addIndex(['library_id'], 'sm_sc_library_idx');
			$table->addIndex(['song_id'], 'sm_sc_song_idx');
			$table->addIndex(['cluster_id'], 'sm_sc_cluster_idx');
		}

		if ($schema->hasTable('sheetmusic_songs')) {
			$songsTable = $schema->getTable('sheetmusic_songs');
			if ($songsTable->hasIndex('sm_songs_parent_idx')) {
				$songsTable->dropIndex('sm_songs_parent_idx');
			}
			if ($songsTable->hasColumn('parent_song_id')) {
				$songsTable->dropColumn('parent_song_id');
			}
			if ($songsTable->hasColumn('parent_relation_label')) {
				$songsTable->dropColumn('parent_relation_label');
			}
		}

		return $schema;
	}

	#[\Override]
	public function postSchemaChange(IOutput $output, Closure $schemaClosure, array $options): void {
		if ($this->db === null || $this->legacyParentLinks === []) {
			return;
		}

		try {
			// Group legacy parent_song_id edges into connected components per library
			/** @var array<int, array<int, list<int>>> $adjByLib */
			$adjByLib = [];
			foreach ($this->legacyParentLinks as $edge) {
				$libId = $edge['library_id'];
				$a = $edge['id'];
				$b = $edge['parent_song_id'];
				if ($a === $b) {
					continue;
				}
				$adjByLib[$libId][$a][] = $b;
				$adjByLib[$libId][$b][] = $a;
			}

			$now = time();
			foreach ($adjByLib as $libId => $adj) {
				$visited = [];
				foreach (array_keys($adj) as $startNode) {
					if (isset($visited[$startNode])) {
						continue;
					}
					$component = [];
					$queue = [$startNode];
					$visited[$startNode] = true;
					while ($queue !== []) {
						$curr = array_shift($queue);
						$component[] = $curr;
						foreach ($adj[$curr] ?? [] as $neighbor) {
							if (!isset($visited[$neighbor])) {
								$visited[$neighbor] = true;
								$queue[] = $neighbor;
							}
						}
					}
					if (count($component) < 2) {
						continue;
					}
					$clusterId = InternalEntity::generateUuid();
					foreach ($component as $songId) {
						$qb = $this->db->getQueryBuilder();
						$qb->insert('sheetmusic_song_clusters')
							->values([
								'library_id' => $qb->createNamedParameter($libId, IQueryBuilder::PARAM_INT),
								'cluster_id' => $qb->createNamedParameter($clusterId, IQueryBuilder::PARAM_STR),
								'song_id' => $qb->createNamedParameter($songId, IQueryBuilder::PARAM_INT),
								'created_at' => $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT),
							]);
						$qb->executeStatement();
					}
				}
			}
		} catch (\Throwable) {
			// Best-effort backfill
		}
	}
}
