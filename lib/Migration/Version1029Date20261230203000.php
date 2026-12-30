<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Migration;

use Closure;
use OCA\SheetMusic\Service\PublicDomain\TimeSignatureNormalizer;
use OCA\SheetMusic\Service\SongTimeSignatureStore;
use OCP\DB\ISchemaWrapper;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\DB\Types;
use OCP\IDBConnection;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

/**
 * Adds structured time signature persistence (`sheetmusic_song_signatures`) storing
 * numerator (1..32), denominator (1/2/4/8/16/32), symbol (''/common/cut/free),
 * optional custom label (e.g. additive meters "3+2+2/8"), and sort_order
 * (0 = main time signature, 1+ = optional secondary time signatures),
 * and backfills existing `signature` entity links.
 */
class Version1029Date20261230203000 extends SimpleMigrationStep {
	public function __construct(
		private IDBConnection $db,
	) {
	}

	#[\Override]
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();

		if (!$schema->hasTable('sheetmusic_song_signatures')) {
			$table = $schema->createTable('sheetmusic_song_signatures');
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
			$table->addColumn('numerator', Types::SMALLINT, [
				'notnull' => false,
				'default' => null,
			]);
			$table->addColumn('denominator', Types::SMALLINT, [
				'notnull' => false,
				'default' => null,
			]);
			$table->addColumn('symbol', Types::STRING, [
				'length' => 16,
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
			$table->addIndex(['library_id'], 'sm_ss_lib_idx');
			$table->addIndex(['song_id'], 'sm_ss_song_idx');
			$table->addIndex(['library_id', 'numerator', 'denominator'], 'sm_ss_meter_idx');
		}

		return $schema;
	}

	#[\Override]
	public function postSchemaChange(IOutput $output, Closure $schemaClosure, array $options): void {
		$existingSongIds = [];
		try {
			$existQb = $this->db->getQueryBuilder();
			$rows = $existQb->selectDistinct('song_id')
				->from('sheetmusic_song_signatures')
				->executeQuery()
				->fetchAllAssociative();
			foreach ($rows as $row) {
				$existingSongIds[(int)$row['song_id']] = true;
			}
		} catch (\Throwable) {
			return;
		}

		$qb = $this->db->getQueryBuilder();
		$links = $qb->select('s.library_id', 'se.song_id', 'e.name')
			->from('sheetmusic_song_entities', 'se')
			->innerJoin('se', 'sheetmusic_entities', 'e', $qb->expr()->eq('se.entity_id', 'e.id'))
			->innerJoin('se', 'sheetmusic_songs', 's', $qb->expr()->eq('se.song_id', 's.id'))
			->where($qb->expr()->eq('e.type', $qb->createNamedParameter('signature')))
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
				$parsed = TimeSignatureNormalizer::parse($rawName);
				if ($parsed['canonicalName'] === '') {
					continue;
				}
				$dedupKey = SongTimeSignatureStore::identityKey([
					'numerator' => $parsed['numerator'],
					'denominator' => $parsed['denominator'],
					'symbol' => $parsed['symbol'],
					'customLabel' => $parsed['customLabel'],
					'name' => $parsed['canonicalName'],
				]);
				if (isset($seen[$dedupKey])) {
					continue;
				}
				$seen[$dedupKey] = true;

				$ins = $this->db->getQueryBuilder();
				$ins->insert('sheetmusic_song_signatures')
					->values([
						'library_id' => $ins->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT),
						'song_id' => $ins->createNamedParameter($songId, IQueryBuilder::PARAM_INT),
						'numerator' => $parsed['numerator'] !== null
							? $ins->createNamedParameter($parsed['numerator'], IQueryBuilder::PARAM_INT)
							: $ins->createNamedParameter(null, IQueryBuilder::PARAM_NULL),
						'denominator' => $parsed['denominator'] !== null
							? $ins->createNamedParameter($parsed['denominator'], IQueryBuilder::PARAM_INT)
							: $ins->createNamedParameter(null, IQueryBuilder::PARAM_NULL),
						'symbol' => $ins->createNamedParameter($parsed['symbol']),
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
