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

class Version1018Date20261208100000 extends SimpleMigrationStep {
	public function __construct(
		private ?IDBConnection $db = null,
	) {
	}

	#[\Override]
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();

		if ($schema->hasTable('sheetmusic_song_entities')) {
			$seTable = $schema->getTable('sheetmusic_song_entities');
			if (!$seTable->hasColumn('entry_number')) {
				$seTable->addColumn('entry_number', Types::STRING, [
					'length' => 64,
					'notnull' => false,
				]);
			}
		}

		if ($schema->hasTable('sheetmusic_songs')) {
			$songsTable = $schema->getTable('sheetmusic_songs');
			if (!$songsTable->hasColumn('parent_song_id')) {
				$songsTable->addColumn('parent_song_id', Types::BIGINT, [
					'notnull' => false,
					'unsigned' => true,
				]);
			}
			if (!$songsTable->hasIndex('sm_songs_parent_idx')) {
				$songsTable->addIndex(['parent_song_id'], 'sm_songs_parent_idx');
			}
		}

		return $schema;
	}

	#[\Override]
	public function postSchemaChange(IOutput $output, Closure $schemaClosure, array $options): void {
		if ($this->db === null) {
			return;
		}

		$this->backfillBookEntryNumbers();
	}

	/**
	 * Migrate legacy song-level song_number values onto the first active book link
	 * of each song that does not yet have a per-book entry_number.
	 */
	private function backfillBookEntryNumbers(): void {
		if ($this->db === null) {
			return;
		}

		try {
			$qb = $this->db->getQueryBuilder();
			$qb->select('id', 'song_number')
				->from('sheetmusic_songs')
				->where($qb->expr()->isNotNull('song_number'))
				->andWhere($qb->expr()->neq('song_number', $qb->createNamedParameter('', IQueryBuilder::PARAM_STR)))
				->andWhere($qb->expr()->isNull('deleted_at'));
			$songs = $qb->executeQuery()->fetchAllAssociative();

			foreach ($songs as $songRow) {
				$songId = (int)$songRow['id'];
				$songNumber = trim((string)$songRow['song_number']);
				if ($songNumber === '') {
					continue;
				}

				$qbLinks = $this->db->getQueryBuilder();
				$qbLinks->select('se.id', 'se.entry_number')
					->from('sheetmusic_song_entities', 'se')
					->innerJoin('se', 'sheetmusic_entities', 'e', $qbLinks->expr()->eq('se.entity_id', 'e.id'))
					->where($qbLinks->expr()->eq('se.song_id', $qbLinks->createNamedParameter($songId, IQueryBuilder::PARAM_INT)))
					->andWhere($qbLinks->expr()->eq('e.type', $qbLinks->createNamedParameter('book', IQueryBuilder::PARAM_STR)))
					->andWhere($qbLinks->expr()->isNull('se.deleted_at'))
					->andWhere($qbLinks->expr()->isNull('e.deleted_at'))
					->orderBy('se.id', 'ASC');
				$links = $qbLinks->executeQuery()->fetchAllAssociative();

				if ($links === []) {
					continue;
				}

				$alreadyHasNumber = false;
				foreach ($links as $link) {
					if (isset($link['entry_number']) && trim((string)$link['entry_number']) !== '') {
						$alreadyHasNumber = true;
						break;
					}
				}

				if (!$alreadyHasNumber) {
					$firstLinkId = (int)$links[0]['id'];
					$up = $this->db->getQueryBuilder();
					$up->update('sheetmusic_song_entities')
						->set('entry_number', $up->createNamedParameter($songNumber, IQueryBuilder::PARAM_STR))
						->where($up->expr()->eq('id', $up->createNamedParameter($firstLinkId, IQueryBuilder::PARAM_INT)))
						->executeStatement();
				}
			}
		} catch (\Throwable) {
			// Best-effort backfill
		}
	}
}
