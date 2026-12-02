<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Migration;

use Closure;
use OCA\SheetMusic\Util\SongFileClassifier;
use OCP\DB\ISchemaWrapper;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\DB\Types;
use OCP\IDBConnection;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

class Version1016Date20261129120000 extends SimpleMigrationStep {
	public function __construct(
		private ?IDBConnection $db = null,
	) {
	}

	#[\Override]
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();

		if ($schema->hasTable('sheetmusic_songs')) {
			$songsTable = $schema->getTable('sheetmusic_songs');
			if (!$songsTable->hasColumn('folder_id')) {
				$songsTable->addColumn('folder_id', Types::BIGINT, [
					'notnull' => false,
				]);
			}
			if (!$songsTable->hasColumn('midi_commands_json')) {
				$songsTable->addColumn('midi_commands_json', Types::TEXT, [
					'notnull' => false,
				]);
			}
			if (!$songsTable->hasIndex('sm_songs_lib_folder_idx')) {
				$songsTable->addIndex(['library_id', 'folder_id'], 'sm_songs_lib_folder_idx');
			}
		}

		if ($schema->hasTable('sheetmusic_song_files')) {
			$filesTable = $schema->getTable('sheetmusic_song_files');
			if (!$filesTable->hasColumn('category')) {
				$filesTable->addColumn('category', Types::STRING, [
					'length' => 24,
					'notnull' => true,
					'default' => 'score',
				]);
			}
			if (!$filesTable->hasColumn('audio_role')) {
				$filesTable->addColumn('audio_role', Types::STRING, [
					'length' => 24,
					'notnull' => false,
				]);
			}
		}

		if (!$schema->hasTable('sheetmusic_song_file_voices')) {
			$fvTable = $schema->createTable('sheetmusic_song_file_voices');
			$fvTable->addColumn('id', Types::BIGINT, [
				'autoincrement' => true,
				'notnull' => true,
			]);
			$fvTable->addColumn('song_file_id', Types::BIGINT, [
				'notnull' => true,
			]);
			$fvTable->addColumn('voice_id', Types::BIGINT, [
				'notnull' => true,
			]);
			$fvTable->addColumn('created_at', Types::BIGINT, [
				'notnull' => true,
				'default' => 0,
			]);
			$fvTable->setPrimaryKey(['id']);
			$fvTable->addUniqueIndex(['song_file_id', 'voice_id'], 'sm_file_voice_uniq_idx');
			$fvTable->addIndex(['voice_id'], 'sm_file_voice_vid_idx');
		}

		if ($schema->hasTable('sheetmusic_setlist_items')) {
			$siTable = $schema->getTable('sheetmusic_setlist_items');
			if (!$siTable->hasColumn('preferred_file_id')) {
				$siTable->addColumn('preferred_file_id', Types::BIGINT, [
					'notnull' => false,
				]);
			}
		}

		return $schema;
	}

	#[\Override]
	public function postSchemaChange(IOutput $output, Closure $schemaClosure, array $options): void {
		if ($this->db === null) {
			return;
		}

		$this->backfillSongFileCategories();
		$this->migrateInstrumentsToFileVoices();
	}

	private function backfillSongFileCategories(): void {
		if ($this->db === null) {
			return;
		}

		try {
			$qb = $this->db->getQueryBuilder();
			$qb->select('f.id', 'f.type', 'fc.path')
				->from('sheetmusic_song_files', 'f')
				->leftJoin('f', 'filecache', 'fc', $qb->expr()->eq('f.file_id', 'fc.fileid'));
			$rows = $qb->executeQuery()->fetchAllAssociative();

			foreach ($rows as $row) {
				$id = (int)$row['id'];
				$path = isset($row['path']) && $row['path'] !== null ? (string)$row['path'] : '';
				if ($path !== '') {
					$classified = SongFileClassifier::classifyPath($path);
					$up = $this->db->getQueryBuilder();
					$up->update('sheetmusic_song_files')
						->set('type', $up->createNamedParameter($classified['type'], IQueryBuilder::PARAM_INT))
						->set('category', $up->createNamedParameter($classified['category'], IQueryBuilder::PARAM_STR))
						->set('audio_role', $up->createNamedParameter($classified['audioRole'], IQueryBuilder::PARAM_STR))
						->where($up->expr()->eq('id', $up->createNamedParameter($id, IQueryBuilder::PARAM_INT)))
						->executeStatement();
				}
			}
		} catch (\Throwable) {
			// Ignore backfill errors on isolated test schemas without filecache
		}
	}

	private function migrateInstrumentsToFileVoices(): void {
		if ($this->db === null) {
			return;
		}

		$now = time();
		try {
			// Find all active song -> instrument links and copy them onto each song's active score files
			$qbLinks = $this->db->getQueryBuilder();
			$qbLinks->select('se.song_id', 'se.entity_id')
				->from('sheetmusic_song_entities', 'se')
				->innerJoin('se', 'sheetmusic_entities', 'e', $qbLinks->expr()->eq('se.entity_id', 'e.id'))
				->where($qbLinks->expr()->in('e.type', $qbLinks->createNamedParameter(['instrument', 'voice'], IQueryBuilder::PARAM_STR_ARRAY)))
				->andWhere($qbLinks->expr()->isNull('se.deleted_at'))
				->andWhere($qbLinks->expr()->isNull('e.deleted_at'));
			$links = $qbLinks->executeQuery()->fetchAllAssociative();

			foreach ($links as $link) {
				$songId = (int)$link['song_id'];
				$voiceId = (int)$link['entity_id'];

				$qbFiles = $this->db->getQueryBuilder();
				$qbFiles->select('id')
					->from('sheetmusic_song_files')
					->where($qbFiles->expr()->eq('song_id', $qbFiles->createNamedParameter($songId, IQueryBuilder::PARAM_INT)))
					->andWhere($qbFiles->expr()->eq('category', $qbFiles->createNamedParameter('score', IQueryBuilder::PARAM_STR)))
					->andWhere($qbFiles->expr()->isNull('deleted_at'));
				$fileRows = $qbFiles->executeQuery()->fetchAllAssociative();

				foreach ($fileRows as $fileRow) {
					$songFileId = (int)$fileRow['id'];
					$qbCheck = $this->db->getQueryBuilder();
					$qbCheck->select('id')
						->from('sheetmusic_song_file_voices')
						->where($qbCheck->expr()->eq('song_file_id', $qbCheck->createNamedParameter($songFileId, IQueryBuilder::PARAM_INT)))
						->andWhere($qbCheck->expr()->eq('voice_id', $qbCheck->createNamedParameter($voiceId, IQueryBuilder::PARAM_INT)))
						->setMaxResults(1);
					if ($qbCheck->executeQuery()->fetchOne() === false) {
						$qbIns = $this->db->getQueryBuilder();
						$qbIns->insert('sheetmusic_song_file_voices')
							->values([
								'song_file_id' => $qbIns->createNamedParameter($songFileId, IQueryBuilder::PARAM_INT),
								'voice_id' => $qbIns->createNamedParameter($voiceId, IQueryBuilder::PARAM_INT),
								'created_at' => $qbIns->createNamedParameter($now, IQueryBuilder::PARAM_INT),
							])
							->executeStatement();
					}
				}
			}

			// Upgrade existing 'instrument' entities to 'voice'
			$qbUp = $this->db->getQueryBuilder();
			$qbUp->update('sheetmusic_entities')
				->set('type', $qbUp->createNamedParameter('voice', IQueryBuilder::PARAM_STR))
				->where($qbUp->expr()->eq('type', $qbUp->createNamedParameter('instrument', IQueryBuilder::PARAM_STR)))
				->executeStatement();
		} catch (\Throwable) {
			// Best-effort migration
		}
	}
}
