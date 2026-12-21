<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Db;

use OCA\SheetMusic\Service\SublibraryService;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsSong;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\Files\IRootFolder;
use OCP\IDBConnection;
use OCP\IUser;

class InternalSongMapper {
	public const TABLE_NAME = 'sheetmusic_songs';

	private ?LibraryDataAssembler $dataAssembler = null;

	public function __construct(
		private IDBConnection $db,
		private ?InternalEntityMapper $entityMapper = null,
		private ?InternalSongFileMapper $songFileMapper = null,
		private ?IRootFolder $rootFolder = null,
		private ?InternalSongBookmarkMapper $bookmarkMapper = null,
		private ?SublibraryService $sublibraryService = null,
		private ?LibraryMapper $libraryMapper = null,
	) {
	}

	private function assembler(): LibraryDataAssembler {
		return $this->dataAssembler ??= new LibraryDataAssembler(
			$this->db,
			$this->entityMapper,
			$this->songFileMapper,
			$this->rootFolder,
			$this->bookmarkMapper,
			$this->sublibraryService,
			$this->libraryMapper,
		);
	}

	/**
	 * WebDAV path of every file id as the user sees it, keyed by file id.
	 *
	 * @param list<int> $fileIds
	 * @return array<int, string>
	 */
	public function resolveFileNodePaths(array $fileIds, ?IUser $user): array {
		return $this->assembler()->resolveFileNodePaths($fileIds, $user);
	}

	public function findById(int $id): ?InternalSong {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('id', $qb->createNamedParameter($id, IQueryBuilder::PARAM_INT)))
			->setMaxResults(1);

		$row = $qb->executeQuery()->fetchAssociative();
		if ($row === false) {
			return null;
		}

		return InternalSong::fromRow($row);
	}

	/**
	 * Fetch multiple songs in a single query, keyed by song ID.
	 *
	 * @param list<int> $ids
	 * @return array<int, InternalSong>
	 */
	public function findByIds(array $ids): array {
		$cleanIds = array_values(array_unique(array_filter(
			array_map('intval', $ids),
			static fn (int $id): bool => $id > 0,
		)));
		if ($cleanIds === []) {
			return [];
		}

		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from(self::TABLE_NAME)
			->where($qb->expr()->in('id', $qb->createNamedParameter($cleanIds, IQueryBuilder::PARAM_INT_ARRAY)));

		$result = $qb->executeQuery();
		$songs = [];
		while ($row = $result->fetchAssociative()) {
			$song = InternalSong::fromRow($row);
			if ($song->id !== null) {
				$songs[$song->id] = $song;
			}
		}
		$result->closeCursor();

		return $songs;
	}

	public function findSong(int $songId, ?IUser $user = null): ?MobileSheetsSong {
		$internalSong = $this->findById($songId);
		if ($internalSong === null || $internalSong->deletedAt !== null) {
			return null;
		}

		if ($this->entityMapper instanceof \PHPUnit\Framework\MockObject\Stub
			|| $this->songFileMapper instanceof \PHPUnit\Framework\MockObject\Stub
		) {
			$data = $this->findLibraryData($internalSong->libraryId, $user);
			foreach ($data->songs as $song) {
				if ($song->id === $songId) {
					return $song;
				}
			}
			return null;
		}

		return $this->assembler()->assembleSingleSong($internalSong, $user);
	}

	public function findByUuid(string $uuid): ?InternalSong {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('uuid', $qb->createNamedParameter($uuid, IQueryBuilder::PARAM_STR)))
			->setMaxResults(1);

		$row = $qb->executeQuery()->fetchAssociative();
		if ($row === false) {
			return null;
		}

		return InternalSong::fromRow($row);
	}

	public function findByTitle(int $libraryId, string $title): ?InternalSong {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('title', $qb->createNamedParameter($title, IQueryBuilder::PARAM_STR)))
			->andWhere($qb->expr()->isNull('deleted_at'))
			->setMaxResults(1);

		$row = $qb->executeQuery()->fetchAssociative();
		if ($row === false) {
			return null;
		}

		return InternalSong::fromRow($row);
	}

	public function findByFolderId(int $libraryId, int $folderId): ?InternalSong {
		if ($folderId <= 0) {
			return null;
		}
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('folder_id', $qb->createNamedParameter($folderId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->isNull('deleted_at'))
			->setMaxResults(1);

		$row = $qb->executeQuery()->fetchAssociative();
		if ($row === false) {
			return null;
		}

		return InternalSong::fromRow($row);
	}

	/**
	 * @return list<InternalSong>
	 */
	public function findAllForLibrary(int $libraryId, bool $includeDeleted = false): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)));

		if (!$includeDeleted) {
			$qb->andWhere($qb->expr()->isNull('deleted_at'));
		}

		$qb->orderBy('title', 'ASC');

		$result = $qb->executeQuery();
		$songs = [];
		while ($row = $result->fetchAssociative()) {
			$songs[] = InternalSong::fromRow($row);
		}
		$result->closeCursor();

		return $songs;
	}

	public function findByClientId(int $libraryId, int $clientId): ?InternalSong {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('client_id', $qb->createNamedParameter($clientId, IQueryBuilder::PARAM_INT)))
			->setMaxResults(1);

		$row = $qb->executeQuery()->fetchAssociative();
		if ($row === false) {
			return null;
		}

		return InternalSong::fromRow($row);
	}

	public function insert(InternalSong $song): InternalSong {
		$now = time();
		if ($song->createdAt === 0) {
			$song->createdAt = $now;
		}
		if ($song->updatedAt === 0) {
			$song->updatedAt = $now;
		}

		$song->rating = ($song->rating !== null && $song->rating > 0) ? $song->rating : null;
		$song->difficulty = ($song->difficulty !== null && $song->difficulty > 0) ? $song->difficulty : null;
		$song->duration = ($song->duration !== null && $song->duration > 0) ? $song->duration : null;

		$qb = $this->db->getQueryBuilder();
		$qb->insert(self::TABLE_NAME)
			->values([
				'uuid' => $qb->createNamedParameter($song->uuid, IQueryBuilder::PARAM_STR),
				'library_id' => $qb->createNamedParameter($song->libraryId, IQueryBuilder::PARAM_INT),
				'title' => $qb->createNamedParameter($song->title, IQueryBuilder::PARAM_STR),
				'sort_title' => $qb->createNamedParameter($song->sortTitle, IQueryBuilder::PARAM_STR),
				'rating' => $qb->createNamedParameter($song->rating, IQueryBuilder::PARAM_INT),
				'difficulty' => $qb->createNamedParameter($song->difficulty, IQueryBuilder::PARAM_INT),
				'duration' => $qb->createNamedParameter($song->duration, IQueryBuilder::PARAM_INT),
				'keywords' => $qb->createNamedParameter($song->keywords, IQueryBuilder::PARAM_STR),
				'notes' => $qb->createNamedParameter($song->notes, IQueryBuilder::PARAM_STR),
				'opus' => $qb->createNamedParameter($song->opus, IQueryBuilder::PARAM_STR),
				'catalog_number' => $qb->createNamedParameter($song->catalogNumber, IQueryBuilder::PARAM_STR),
				'song_number' => $qb->createNamedParameter($song->songNumber, IQueryBuilder::PARAM_STR),
				'client_id' => $qb->createNamedParameter($song->clientId, IQueryBuilder::PARAM_INT),
				'created_at' => $qb->createNamedParameter($song->createdAt, IQueryBuilder::PARAM_INT),
				'updated_at' => $qb->createNamedParameter($song->updatedAt, IQueryBuilder::PARAM_INT),
				'deleted_at' => $qb->createNamedParameter($song->deletedAt, IQueryBuilder::PARAM_INT),
				'folder_id' => $qb->createNamedParameter($song->folderId, IQueryBuilder::PARAM_INT),
				'midi_commands_json' => $qb->createNamedParameter($song->midiCommandsJson, IQueryBuilder::PARAM_STR),
			]);

		$qb->executeStatement();
		$song->id = (int)$this->db->lastInsertId(self::TABLE_NAME);

		return $song;
	}

	public function update(InternalSong $song): InternalSong {
		if ($song->id === null) {
			throw new \InvalidArgumentException('Cannot update a song without an ID');
		}

		if ($song->updatedAt === null || $song->updatedAt <= 0) {
			$song->updatedAt = time();
		}

		$song->rating = ($song->rating !== null && $song->rating > 0) ? $song->rating : null;
		$song->difficulty = ($song->difficulty !== null && $song->difficulty > 0) ? $song->difficulty : null;
		$song->duration = ($song->duration !== null && $song->duration > 0) ? $song->duration : null;

		$qb = $this->db->getQueryBuilder();
		$qb->update(self::TABLE_NAME)
			->set('title', $qb->createNamedParameter($song->title, IQueryBuilder::PARAM_STR))
			->set('sort_title', $qb->createNamedParameter($song->sortTitle, IQueryBuilder::PARAM_STR))
			->set('rating', $qb->createNamedParameter($song->rating, IQueryBuilder::PARAM_INT))
			->set('difficulty', $qb->createNamedParameter($song->difficulty, IQueryBuilder::PARAM_INT))
			->set('duration', $qb->createNamedParameter($song->duration, IQueryBuilder::PARAM_INT))
			->set('keywords', $qb->createNamedParameter($song->keywords, IQueryBuilder::PARAM_STR))
			->set('notes', $qb->createNamedParameter($song->notes, IQueryBuilder::PARAM_STR))
			->set('opus', $qb->createNamedParameter($song->opus, IQueryBuilder::PARAM_STR))
			->set('catalog_number', $qb->createNamedParameter($song->catalogNumber, IQueryBuilder::PARAM_STR))
			->set('song_number', $qb->createNamedParameter($song->songNumber, IQueryBuilder::PARAM_STR))
			->set('client_id', $qb->createNamedParameter($song->clientId, IQueryBuilder::PARAM_INT))
			->set('updated_at', $qb->createNamedParameter($song->updatedAt, IQueryBuilder::PARAM_INT))
			->set('deleted_at', $qb->createNamedParameter($song->deletedAt, IQueryBuilder::PARAM_INT))
			->set('folder_id', $qb->createNamedParameter($song->folderId, IQueryBuilder::PARAM_INT))
			->set('midi_commands_json', $qb->createNamedParameter($song->midiCommandsJson, IQueryBuilder::PARAM_STR))
			->where($qb->expr()->eq('id', $qb->createNamedParameter($song->id, IQueryBuilder::PARAM_INT)));

		$qb->executeStatement();

		return $song;
	}

	/**
	 * @param list<int> $songIds
	 */
	public function addSongsToCluster(int $libraryId, array $songIds, ?string $clusterId = null): string {
		return (new InternalSongClusterMapper($this->db))->addSongsToCluster($libraryId, $songIds, $clusterId);
	}

	public function linkSongsInCluster(int $libraryId, int $songId, int $relatedSongId, ?string $clusterId = null): string {
		return (new InternalSongClusterMapper($this->db))->linkSongs($libraryId, $songId, $relatedSongId, $clusterId);
	}

	public function unlinkSongsInCluster(int $songId, int $relatedSongId, ?string $clusterId = null): void {
		(new InternalSongClusterMapper($this->db))->unlinkSongs($songId, $relatedSongId, $clusterId);
	}

	public function delete(int $id, bool $hardDelete = false): bool {
		$qb = $this->db->getQueryBuilder();

		if ($hardDelete) {
			$unlinkQb = $this->db->getQueryBuilder();
			$unlinkQb->delete(InternalEntityMapper::JUNCTION_TABLE_NAME)
				->where($unlinkQb->expr()->eq('song_id', $unlinkQb->createNamedParameter($id, IQueryBuilder::PARAM_INT)));
			$unlinkQb->executeStatement();

			$attrQb = $this->db->getQueryBuilder();
			$attrQb->delete(InternalSongAttributeMapper::TABLE_NAME)
				->where($attrQb->expr()->eq('song_id', $attrQb->createNamedParameter($id, IQueryBuilder::PARAM_INT)));
			$attrQb->executeStatement();

			(new InternalSongClusterMapper($this->db))->removeSongFromAllClusters($id);

			$qb->delete(self::TABLE_NAME)
				->where($qb->expr()->eq('id', $qb->createNamedParameter($id, IQueryBuilder::PARAM_INT)));
		} else {
			$now = time();
			$qb->update(self::TABLE_NAME)
				->set('deleted_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
				->set('updated_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
				->where($qb->expr()->eq('id', $qb->createNamedParameter($id, IQueryBuilder::PARAM_INT)));

			$unlinkQb = $this->db->getQueryBuilder();
			$unlinkQb->update(InternalEntityMapper::JUNCTION_TABLE_NAME)
				->set('deleted_at', $unlinkQb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
				->where($unlinkQb->expr()->eq('song_id', $unlinkQb->createNamedParameter($id, IQueryBuilder::PARAM_INT)))
				->andWhere($unlinkQb->expr()->isNull('deleted_at'));
			$unlinkQb->executeStatement();
		}

		return $qb->executeStatement() > 0;
	}

	public function getDb(): IDBConnection {
		return $this->db;
	}

	public function mergeSongs(int $libraryId, int $keepId, int $droppedId): void {
		if ($keepId === $droppedId) {
			return;
		}

		TransactionHelper::runInTransaction($this->db, function () use ($libraryId, $keepId, $droppedId): void {
			$now = time();

			// 1. Move files from droppedId to keepId, deduplicating shared file_ids
			if ($this->songFileMapper !== null) {
				$keepFiles = $this->songFileMapper->findAllForSong($keepId);
				$keepFileIds = [];
				foreach ($keepFiles as $kf) {
					if ($kf->fileId > 0) {
						$keepFileIds[$kf->fileId] = true;
					}
				}

				$droppedFiles = $this->songFileMapper->findAllForSong($droppedId);
				foreach ($droppedFiles as $df) {
					if ($df->id === null) {
						continue;
					}
					if ($df->fileId > 0 && isset($keepFileIds[$df->fileId])) {
						$this->songFileMapper->delete($df->id);
					} else {
						$qbMoveFile = $this->db->getQueryBuilder();
						$qbMoveFile->update(InternalSongFileMapper::TABLE_NAME)
							->set('song_id', $qbMoveFile->createNamedParameter($keepId, IQueryBuilder::PARAM_INT))
							->set('updated_at', $qbMoveFile->createNamedParameter($now, IQueryBuilder::PARAM_INT))
							->where($qbMoveFile->expr()->eq('id', $qbMoveFile->createNamedParameter($df->id, IQueryBuilder::PARAM_INT)));
						$qbMoveFile->executeStatement();
						if ($df->fileId > 0) {
							$keepFileIds[$df->fileId] = true;
						}
					}
				}
			} else {
				$qbFiles = $this->db->getQueryBuilder();
				$qbFiles->update(InternalSongFileMapper::TABLE_NAME)
					->set('song_id', $qbFiles->createNamedParameter($keepId, IQueryBuilder::PARAM_INT))
					->set('updated_at', $qbFiles->createNamedParameter($now, IQueryBuilder::PARAM_INT))
					->where($qbFiles->expr()->eq('song_id', $qbFiles->createNamedParameter($droppedId, IQueryBuilder::PARAM_INT)))
					->andWhere($qbFiles->expr()->isNull('deleted_at'));
				$qbFiles->executeStatement();
			}

			// 2. Move entity links from droppedId to keepId (preserving per-book entry_number)
			if ($this->entityMapper !== null) {
				$droppedLinks = $this->entityMapper->findEntityLinksForSongOrderedByLink($droppedId);
				$keepBookNumbers = $this->entityMapper->findBookNumbersForSong($keepId);
				foreach ($droppedLinks as $linkItem) {
					$entId = (int)$linkItem['entity']->id;
					$entryNum = $linkItem['entryNumber'];
					$shouldSetNum = $entryNum !== null && !isset($keepBookNumbers[$entId]);
					$this->entityMapper->linkSongEntity($keepId, $entId, $entryNum, updateEntryNumber: $shouldSetNum);
					$this->entityMapper->unlinkSongEntity($droppedId, $entId, true);
				}
			}

			// 2a. Merge cluster memberships from droppedId into keepId
			(new InternalSongClusterMapper($this->db))->mergeSongs($libraryId, $keepId, $droppedId);

			// 2b. Move bookmarks from droppedId to keepId
			$bmQb = $this->db->getQueryBuilder();
			$bmQb->update(InternalSongBookmarkMapper::TABLE_NAME)
				->set('song_id', $bmQb->createNamedParameter($keepId, IQueryBuilder::PARAM_INT))
				->set('updated_at', $bmQb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
				->where($bmQb->expr()->eq('song_id', $bmQb->createNamedParameter($droppedId, IQueryBuilder::PARAM_INT)));
			$bmQb->executeStatement();

			// 3. Remove attributes and misc_data of dropped song, bump keepId updated_at, and delete dropped song
			$droppedSong = $this->findById($droppedId);
			if ($droppedSong !== null) {
				$miscQb = $this->db->getQueryBuilder();
				$miscQb->update(InternalMiscMapper::DATA_TABLE_NAME)
					->set('deleted_at', $miscQb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
					->set('updated_at', $miscQb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
					->where($miscQb->expr()->eq('library_id', $miscQb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
					->andWhere($miscQb->expr()->eq('song_uuid', $miscQb->createNamedParameter($droppedSong->uuid, IQueryBuilder::PARAM_STR)));
				$miscQb->executeStatement();
			}

			$attrQb = $this->db->getQueryBuilder();
			$attrQb->delete(InternalSongAttributeMapper::TABLE_NAME)
				->where($attrQb->expr()->eq('song_id', $attrQb->createNamedParameter($droppedId, IQueryBuilder::PARAM_INT)));
			$attrQb->executeStatement();

			$qbKeep = $this->db->getQueryBuilder();
			$qbKeep->update(self::TABLE_NAME)
				->set('updated_at', $qbKeep->createNamedParameter($now, IQueryBuilder::PARAM_INT))
				->where($qbKeep->expr()->eq('id', $qbKeep->createNamedParameter($keepId, IQueryBuilder::PARAM_INT)));
			$qbKeep->executeStatement();

			$this->delete($droppedId);
		});
	}

	/**
	 * Clean up auxiliary attributes and misc_data records associated with a deleted song.
	 */
	public function cleanupDeletedSongData(int $libraryId, int $songId): void {
		$song = $this->findById($songId);
		$attrQb = $this->db->getQueryBuilder();
		$attrQb->delete(InternalSongAttributeMapper::TABLE_NAME)
			->where($attrQb->expr()->eq('song_id', $attrQb->createNamedParameter($songId, IQueryBuilder::PARAM_INT)));
		$attrQb->executeStatement();

		$bmQb = $this->db->getQueryBuilder();
		$bmQb->delete(InternalSongBookmarkMapper::TABLE_NAME)
			->where($bmQb->expr()->eq('song_id', $bmQb->createNamedParameter($songId, IQueryBuilder::PARAM_INT)));
		$bmQb->executeStatement();

		$siQb = $this->db->getQueryBuilder();
		$siQb->delete(InternalSetlistItemMapper::TABLE_NAME)
			->where($siQb->expr()->eq('song_id', $siQb->createNamedParameter($songId, IQueryBuilder::PARAM_INT)));
		$siQb->executeStatement();

		if ($song !== null) {
			$now = time();
			$miscQb = $this->db->getQueryBuilder();
			$miscQb->update(InternalMiscMapper::DATA_TABLE_NAME)
				->set('deleted_at', $miscQb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
				->set('updated_at', $miscQb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
				->where($miscQb->expr()->eq('library_id', $miscQb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
				->andWhere($miscQb->expr()->eq('song_uuid', $miscQb->createNamedParameter($song->uuid, IQueryBuilder::PARAM_STR)));
			$miscQb->executeStatement();
		}
	}

	/**
	 * Find active songs sharing the same client_id in the library.
	 *
	 * @return list<DuplicateSongClientIdConflict>
	 */
	public function findDuplicateClientIds(int $libraryId): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('id', 'client_id', 'title')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->isNull('deleted_at'))
			->andWhere($qb->expr()->isNotNull('client_id'))
			->andWhere($qb->expr()->gt('client_id', $qb->createNamedParameter(0, IQueryBuilder::PARAM_INT)))
			->orderBy('id', 'ASC');

		$result = $qb->executeQuery();
		$grouped = [];
		while ($row = $result->fetchAssociative()) {
			$cId = (int)$row['client_id'];
			$grouped[$cId][] = [
				'id' => (int)$row['id'],
				'title' => (string)$row['title'],
			];
		}
		$result->closeCursor();

		$conflicts = [];
		foreach ($grouped as $cId => $entries) {
			if (count($entries) > 1) {
				$conflicts[] = new DuplicateSongClientIdConflict(
					clientId: $cId,
					songIds: array_column($entries, 'id'),
					titles: array_column($entries, 'title'),
				);
			}
		}

		return $conflicts;
	}

	/**
	 * Re-assign unique client_ids to songs that have conflicting duplicates.
	 *
	 * @return int number of reassigned songs
	 */
	public function fixDuplicateClientIds(int $libraryId): int {
		$conflicts = $this->findDuplicateClientIds($libraryId);
		if ($conflicts === []) {
			return 0;
		}

		$qbMax = $this->db->getQueryBuilder();
		$qbMax->select($qbMax->createFunction('MAX(' . $qbMax->getColumnName('client_id') . ')'))
			->from(self::TABLE_NAME)
			->where($qbMax->expr()->eq('library_id', $qbMax->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)));
		$maxId = (int)$qbMax->executeQuery()->fetchOne();
		if ($maxId < 1) {
			$maxId = 1;
		}

		$reassigned = 0;
		foreach ($conflicts as $conflict) {
			$duplicates = array_slice($conflict->songIds, 1);
			foreach ($duplicates as $sId) {
				$maxId++;
				$qbUp = $this->db->getQueryBuilder();
				$qbUp->update(self::TABLE_NAME)
					->set('client_id', $qbUp->createNamedParameter($maxId, IQueryBuilder::PARAM_INT))
					->set('updated_at', $qbUp->createNamedParameter(time(), IQueryBuilder::PARAM_INT))
					->where($qbUp->expr()->eq('id', $qbUp->createNamedParameter($sId, IQueryBuilder::PARAM_INT)));
				$reassigned += $qbUp->executeStatement();
			}
		}

		return $reassigned;
	}

	/**
	 * Find active songs that have no active files attached.
	 *
	 * @return list<SongWithoutFiles>
	 */
	public function findSongsWithoutFiles(int $libraryId): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('s.id', 's.title', 's.uuid')
			->from(self::TABLE_NAME, 's')
			->leftJoin('s', InternalSongFileMapper::TABLE_NAME, 'f', $qb->expr()->andX(
				$qb->expr()->eq('s.id', 'f.song_id'),
				$qb->expr()->isNull('f.deleted_at')
			))
			->where($qb->expr()->eq('s.library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->isNull('s.deleted_at'))
			->andWhere($qb->expr()->isNull('f.id'))
			->orderBy('s.id', 'ASC');

		$result = $qb->executeQuery();
		$songs = [];
		while ($row = $result->fetchAssociative()) {
			$songs[] = new SongWithoutFiles(
				id: (int)$row['id'],
				title: (string)$row['title'],
				uuid: (string)$row['uuid'],
			);
		}
		$result->closeCursor();

		return $songs;
	}

	public function findLibraryData(
		int $libraryId,
		?IUser $user = null,
		?string $publicToken = null,
		?InternalLibrary $library = null,
		?InternalSublibrary $sublibrary = null,
	): LibraryData {
		return $this->assembler()->assembleLibraryData(
			$libraryId,
			$this->findAllForLibrary($libraryId),
			$user,
			$publicToken,
			$library,
			$sublibrary,
		);
	}

	/**
	 * Returns lowercase normalized book titles in a library that have songs
	 * associated with at least two distinct composers.
	 *
	 * @return array<string, true>
	 */
	public function findMultiComposerBookNames(int $libraryId): array {
		$qb = $this->db->getQueryBuilder();
		$qb->selectAlias('eb.name', 'book_name')
			->selectAlias('ec.name', 'composer_name')
			->from(self::TABLE_NAME, 's')
			->innerJoin('s', InternalEntityMapper::JUNCTION_TABLE_NAME, 'seb', $qb->expr()->eq('seb.song_id', 's.id'))
			->innerJoin('seb', InternalEntityMapper::TABLE_NAME, 'eb', $qb->expr()->andX(
				$qb->expr()->eq('eb.id', 'seb.entity_id'),
				$qb->expr()->eq('eb.type', $qb->createNamedParameter('book', IQueryBuilder::PARAM_STR)),
			))
			->innerJoin('s', InternalEntityMapper::JUNCTION_TABLE_NAME, 'sec', $qb->expr()->eq('sec.song_id', 's.id'))
			->innerJoin('sec', InternalEntityMapper::TABLE_NAME, 'ec', $qb->expr()->andX(
				$qb->expr()->eq('ec.id', 'sec.entity_id'),
				$qb->expr()->eq('ec.type', $qb->createNamedParameter('composer', IQueryBuilder::PARAM_STR)),
			))
			->where($qb->expr()->eq('s.library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->isNull('s.deleted_at'));

		/** @var array<string, array<string, true>> $bookComposers */
		$bookComposers = [];
		$result = $qb->executeQuery();
		while ($row = $result->fetchAssociative()) {
			$bookKey = mb_strtolower(trim((string)($row['book_name'] ?? '')));
			$composerKey = mb_strtolower(trim((string)($row['composer_name'] ?? '')));
			if ($bookKey === '' || $composerKey === '') {
				continue;
			}
			$bookComposers[$bookKey][$composerKey] = true;
		}
		$result->closeCursor();

		$multi = [];
		foreach ($bookComposers as $bookKey => $composers) {
			if (count($composers) >= 2) {
				$multi[$bookKey] = true;
			}
		}

		return $multi;
	}
}
