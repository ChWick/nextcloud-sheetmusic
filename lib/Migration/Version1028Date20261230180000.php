<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Migration;

use Closure;
use OCA\SheetMusic\Service\PublicDomain\MusicalKeyNormalizer;
use OCP\DB\ISchemaWrapper;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\DB\Types;
use OCP\IDBConnection;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

/**
 * Adds structured musical key persistence (`sheetmusic_song_keys`) storing
 * key signature accidentals (-7..+7), diatonic mode (major/minor/dorian/phrygian/
 * lydian/mixolydian/locrian), optional custom label, and sort_order (0 = main key,
 * 1+ = optional secondary keys), and backfills existing `key` entity links.
 */
class Version1028Date20261230180000 extends SimpleMigrationStep {
	public function __construct(
		private IDBConnection $db,
	) {
	}

	#[\Override]
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();

		if (!$schema->hasTable('sheetmusic_song_keys')) {
			$table = $schema->createTable('sheetmusic_song_keys');
			$table->addColumn('id', Types::BIGINT, [
				'autoincrement' => true,
				'notnull' => true,
				'unsigned' => true,
			]);
			$table->addColumn('library_id', Types::BIGINT, [
				'notnull' => true,
			]);
			$table->addColumn('song_id', Types::BIGINT, [
				'notnull' => true,
			]);
			$table->addColumn('accidentals', Types::SMALLINT, [
				'notnull' => false,
				'default' => null,
			]);
			$table->addColumn('mode', Types::STRING, [
				'length' => 32,
				'notnull' => true,
				'default' => '',
			]);
			$table->addColumn('custom_label', Types::STRING, [
				'length' => 128,
				'notnull' => true,
				'default' => '',
			]);
			$table->addColumn('sort_order', Types::INTEGER, [
				'notnull' => true,
				'default' => 0,
			]);
			$table->addColumn('updated_at', Types::BIGINT, [
				'notnull' => true,
				'default' => 0,
			]);
			$table->setPrimaryKey(['id']);
			$table->addIndex(['library_id'], 'sm_sk_lib_idx');
			$table->addIndex(['song_id'], 'sm_sk_song_idx');
			$table->addIndex(['library_id', 'accidentals', 'mode'], 'sm_sk_acc_mode_idx');
		}

		return $schema;
	}

	#[\Override]
	public function postSchemaChange(IOutput $output, Closure $schemaClosure, array $options): void {
		// Load songs that already have structured key rows so re-running is idempotent
		$existingSongIds = [];
		try {
			$existQb = $this->db->getQueryBuilder();
			$rows = $existQb->selectDistinct('song_id')
				->from('sheetmusic_song_keys')
				->executeQuery()
				->fetchAllAssociative();
			foreach ($rows as $row) {
				$existingSongIds[(int)$row['song_id']] = true;
			}
		} catch (\Throwable) {
			return;
		}

		// Read existing song -> key entity links ordered deterministically so the first becomes Main Key (sort_order = 0)
		$qb = $this->db->getQueryBuilder();
		$links = $qb->select('s.library_id', 'se.song_id', 'e.name')
			->from('sheetmusic_song_entities', 'se')
			->innerJoin('se', 'sheetmusic_entities', 'e', $qb->expr()->eq('se.entity_id', 'e.id'))
			->innerJoin('se', 'sheetmusic_songs', 's', $qb->expr()->eq('se.song_id', 's.id'))
			->where($qb->expr()->eq('e.type', $qb->createNamedParameter('key')))
			->orderBy('se.song_id', 'ASC')
			->addOrderBy('se.entity_id', 'ASC')
			->executeQuery()
			->fetchAllAssociative();

		$bySong = [];
		foreach ($links as $row) {
			$songId = (int)$row['song_id'];
			if ($songId <= 0 || isset($existingSongIds[$songId])) {
				continue;
			}
			$bySong[$songId]['libraryId'] = (int)$row['library_id'];
			$bySong[$songId]['names'][] = (string)$row['name'];
		}

		$now = time();
		foreach ($bySong as $songId => $info) {
			$libraryId = $info['libraryId'];
			$seen = [];
			$sortOrder = 0;
			foreach ($info['names'] as $rawName) {
				$parsed = MusicalKeyNormalizer::parse($rawName);
				if ($parsed['canonicalName'] === '') {
					continue;
				}
				$dedupKey = $parsed['accidentals'] !== null
					? ('sig:' . $parsed['accidentals'] . ':' . $parsed['mode'])
					: ('custom:' . strtolower($parsed['customLabel']));
				if (isset($seen[$dedupKey])) {
					continue;
				}
				$seen[$dedupKey] = true;

				$ins = $this->db->getQueryBuilder();
				$ins->insert('sheetmusic_song_keys')
					->values([
						'library_id' => $ins->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT),
						'song_id' => $ins->createNamedParameter($songId, IQueryBuilder::PARAM_INT),
						'accidentals' => $parsed['accidentals'] !== null
							? $ins->createNamedParameter($parsed['accidentals'], IQueryBuilder::PARAM_INT)
							: $ins->createNamedParameter(null, IQueryBuilder::PARAM_NULL),
						'mode' => $ins->createNamedParameter($parsed['mode']),
						'custom_label' => $ins->createNamedParameter(mb_substr($parsed['customLabel'], 0, 128)),
						'sort_order' => $ins->createNamedParameter($sortOrder, IQueryBuilder::PARAM_INT),
						'updated_at' => $ins->createNamedParameter($now, IQueryBuilder::PARAM_INT),
					])
					->executeStatement();
				$sortOrder++;
			}
		}
	}
}
