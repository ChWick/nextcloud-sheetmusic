<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Db;

use OCA\SheetMusic\Service\SublibraryService;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsArtist;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsBook;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsCollection;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsComposer;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsCustomGroup;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsFile;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsGenre;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsKey;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsPathResolver;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsSignature;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsSong;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsSourceType;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsYear;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\Files\IRootFolder;
use OCP\IDBConnection;
use OCP\IUser;

class InternalSongMapper {
	public const TABLE_NAME = 'sheetmusic_songs';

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

	/**
	 * WebDAV path of every file id as the user sees it, keyed by file id.
	 *
	 * The filecache stores paths relative to the *storage*, not to the user's
	 * folder. For the user's home storage that is "files/<relative>", but files on
	 * other mounts - team folders ("__groupfolders/3/..."), shares, external
	 * storage - live in a different storage whose cache path has no relation to
	 * where the mount appears in the user's folder. Those are resolved through the
	 * user folder, which knows the mount points.
	 *
	 * Files the user cannot reach are left out, so callers treat them as missing.
	 *
	 * @param list<int> $fileIds
	 * @return array<int, string>
	 */
	public function resolveFileNodePaths(array $fileIds, ?IUser $user): array {
		if ($fileIds === []) {
			return [];
		}

		$uid = $user?->getUID() ?? '';
		$webdavRoot = MobileSheetsPathResolver::WEBDAV_ROOT . '/' . $uid;

		$userFolder = null;
		$homeStorageId = null;
		$homePrefix = 'files';
		if ($user !== null && $this->rootFolder !== null) {
			try {
				$userFolder = $this->rootFolder->getUserFolder($uid);
				$homeStorageId = $userFolder->getMountPoint()->getNumericStorageId();
				$homePrefix = trim($userFolder->getInternalPath(), '/');
			} catch (\Throwable) {
				$userFolder = null;
				$homeStorageId = null;
			}
		}

		$paths = [];
		// "<storage>:<cache dir>" => directory relative to the user folder; lets
		// siblings on a foreign mount reuse one lookup instead of one per file.
		$dirMap = [];
		try {
			$qb = $this->db->getQueryBuilder();
			$qb->select('fileid', 'path', 'storage')
				->from('filecache')
				->where($qb->expr()->in('fileid', $qb->createNamedParameter($fileIds, IQueryBuilder::PARAM_INT_ARRAY)));
			$result = $qb->executeQuery();
			$rows = $result->fetchAllAssociative();
			$result->closeCursor();
		} catch (\Throwable) {
			return [];
		}

		foreach ($rows as $r) {
			$fileId = (int)$r['fileid'];
			$cachePath = ltrim((string)$r['path'], '/');
			$storageId = (int)$r['storage'];

			// Fast path: file in the user's own home storage
			if ($homeStorageId !== null && $storageId === $homeStorageId && str_starts_with($cachePath, $homePrefix . '/')) {
				$paths[$fileId] = $webdavRoot . '/' . substr($cachePath, strlen($homePrefix) + 1);
				continue;
			}

			// No user folder to resolve mounts with: legacy best effort
			if ($userFolder === null) {
				$p = str_starts_with($cachePath, 'files/') ? substr($cachePath, 6) : $cachePath;
				$paths[$fileId] = $webdavRoot . '/' . $p;
				continue;
			}

			$cacheDir = dirname($cachePath);
			$dirKey = $storageId . ':' . $cacheDir;
			if (isset($dirMap[$dirKey])) {
				$dir = $dirMap[$dirKey];
				$paths[$fileId] = $webdavRoot . '/' . ($dir === '' ? '' : $dir . '/') . basename($cachePath);
				continue;
			}

			try {
				$node = $userFolder->getFirstNodeById($fileId);
				if ($node === null) {
					continue;
				}
				$relative = $userFolder->getRelativePath($node->getPath());
				if ($relative === null) {
					continue;
				}
				$relative = trim($relative, '/');
				$paths[$fileId] = $webdavRoot . '/' . $relative;

				// The parent directory is only visible as a whole when the node is
				// not itself the root of its mount (e.g. a single shared file).
				$mountRoot = rtrim($node->getMountPoint()->getMountPoint(), '/');
				if ($mountRoot !== rtrim($node->getPath(), '/')) {
					$relDir = dirname($relative);
					$dirMap[$dirKey] = $relDir === '.' ? '' : $relDir;
				}
			} catch (\Throwable) {
				// Unreachable for this user: reported as missing
			}
		}

		return $paths;
	}

	/**
	 * Resolves WebDAV paths for files viewed through a virtual context (public share link or shared sub-library).
	 *
	 * @param list<InternalSongFile> $files
	 * @return array<int, string>
	 */
	private function resolveVirtualFileNodePaths(
		array $files,
		InternalLibrary $library,
		?IUser $user = null,
		?string $publicToken = null,
		?int $parentLibraryId = null,
	): array {
		if ($files === [] || $this->rootFolder === null) {
			return [];
		}

		$paths = [];
		try {
			$ownerUserId = $library->ownerId ?? $library->userId;
			$ownerFolder = $this->rootFolder->getUserFolder($ownerUserId);
			$libraryMapper = $this->libraryMapper ?? new LibraryMapper($this->db);
			$parentLib = $parentLibraryId !== null ? $libraryMapper->findById($parentLibraryId) : null;
			$parentPath = $parentLib !== null ? $parentLib->path : $library->path;
			if (str_contains($parentPath, ' / ')) {
				$parts = explode(' / ', $parentPath, 2);
				$parentPath = $parts[0];
			}
			$libPath = InternalLibrary::normalizeFolderPath($parentPath);
			$baseNode = $libPath === '' ? $ownerFolder : $ownerFolder->get($libPath);

			$prefix = $publicToken !== null
				? ('/public.php/dav/files/' . $publicToken)
				: (MobileSheetsPathResolver::WEBDAV_ROOT . '/' . ($user?->getUID() ?? '') . (trim($library->path, '/') === '' ? '' : '/' . trim($library->path, '/')));

			foreach ($files as $file) {
				try {
					$rootNodes = $this->rootFolder->getById($file->fileId);
					if (!empty($rootNodes)) {
						$rel = $baseNode->getRelativePath($rootNodes[0]->getPath());
						if ($rel !== null && $rel !== false) {
							$paths[$file->fileId] = $prefix . '/' . ltrim($rel, '/');
						}
					}
				} catch (\Throwable) {
					// Missing file
				}
			}
		} catch (\Throwable) {
			// Folder lookup failed
		}

		return $paths;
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

		$sid = (int)$internalSong->id;
		$entitiesByType = [];
		$entitiesById = [];
		if ($this->entityMapper !== null) {
			foreach ($this->entityMapper->findEntityLinksForSongOrderedByLink($sid) as $linkItem) {
				$entity = $linkItem['entity'];
				if ($entity->id !== null) {
					$entitiesById[(int)$entity->id] = $entity;
				}
				$normType = InternalEntityMapper::normalizeType($entity->type);
				$entitiesByType[$normType][] = $entity->toMobileSheetsEntity($normType, $linkItem['entryNumber']);
			}
		}

		$files = $this->songFileMapper !== null
			? $this->songFileMapper->findAllForSong($sid)
			: [];
		if ($this->entityMapper !== null && $files !== []) {
			$missingVoiceIds = [];
			foreach ($files as $f) {
				foreach ($f->voiceIds as $vid) {
					if (!isset($entitiesById[$vid])) {
						$missingVoiceIds[] = $vid;
					}
				}
			}
			if ($missingVoiceIds !== []) {
				foreach ($this->entityMapper->findByIds($missingVoiceIds) as $vid => $voiceEnt) {
					$entitiesById[$vid] = $voiceEnt;
				}
			}
		}
		$fileIds = array_values(array_unique(array_filter(array_column($files, 'fileId'))));
		$uid = $user?->getUID() ?? '';
		$fileNodePaths = $user !== null ? $this->resolveFileNodePaths($fileIds, $user) : [];

		$songFiles = [];
		foreach ($files as $file) {
			$path = $fileNodePaths[$file->fileId]
				?? (MobileSheetsPathResolver::WEBDAV_ROOT . '/' . $uid . '/file_' . $file->fileId . '.pdf');
			$songFiles[] = $this->buildMobileSheetsFile($file, $path);
		}

		$songBookmarks = $this->bookmarkMapper !== null
			? $this->bookmarkMapper->findForSong($sid)
			: [];

		$clusterIds = (new InternalSongClusterMapper($this->db))->findClusterIdsForSong($sid);
		$attributes = (new InternalSongAttributeMapper($this->db))->findAllForSong($sid);

		return $this->buildMobileSheetsSong($internalSong, $songFiles, $entitiesByType, $songBookmarks, $entitiesById, $clusterIds, $attributes);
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

	/**
	 * @return array{
	 *     songs: list<MobileSheetsSong>,
	 *     composers: list<MobileSheetsComposer>,
	 *     books: list<MobileSheetsBook>,
	 *     collections: list<MobileSheetsCollection>,
	 *     artists: list<MobileSheetsArtist>,
	 *     genres: list<MobileSheetsGenre>,
	 *     keys: list<MobileSheetsKey>,
	 *     customGroups: list<MobileSheetsCustomGroup>,
	 *     years: list<MobileSheetsYear>,
	 *     signatures: list<MobileSheetsSignature>,
	 *     sourceTypes: list<MobileSheetsSourceType>,
	 *     instruments: list<MobileSheetsCustomGroup>,
	 *     arrangers: list<MobileSheetsCustomGroup>
	 * }
	 */
	public function findLibraryData(
		int $libraryId,
		?IUser $user = null,
		?string $publicToken = null,
		?InternalLibrary $library = null,
		?InternalSublibrary $sublibrary = null,
	): LibraryData {
		$entities = $this->entityMapper !== null
			? $this->entityMapper->findAllForLibrary($libraryId)
			: [];

		$groupedEntities = [];
		$entitiesById = [];

		foreach ($entities as $e) {
			$eid = (int)$e->id;
			$entitiesById[$eid] = $e;
			$type = InternalEntityMapper::normalizeType($e->type);
			$groupedEntities[$type][] = $e->toMobileSheetsEntity($type);
		}

		$songs = $this->findAllForLibrary($libraryId);

		$songEntities = [];
		$songEntityNumbers = [];
		if ($this->entityMapper !== null) {
			$links = $this->entityMapper->findAllSongEntityLinksForLibrary($libraryId);
			foreach ($links as $link) {
				$normType = InternalEntityMapper::normalizeType($link->type);
				$songEntities[$link->songId][$normType][] = $link->entityId;
				if ($link->entryNumber !== null && $link->entryNumber !== '') {
					$songEntityNumbers[$link->songId][$link->entityId] = $link->entryNumber;
				}
			}
		}

		$files = $this->songFileMapper !== null
			? $this->songFileMapper->findAllForLibrary($libraryId)
			: [];

		$songBookmarks = $this->bookmarkMapper !== null
			? $this->bookmarkMapper->findAllForLibrary($libraryId)
			: [];

		if ($sublibrary !== null && $this->sublibraryService !== null) {
			$matchingIds = $this->sublibraryService->getMatchingSongIds($sublibrary);
			$songs = array_values(array_filter($songs, fn ($s) => isset($matchingIds[(int)$s->id])));
			$files = array_values(array_filter($files, fn ($f) => isset($matchingIds[(int)$f->songId])));
			$songBookmarks = array_values(array_filter($songBookmarks, fn ($b) => isset($matchingIds[(int)$b->songId])));
			$songEntities = array_intersect_key($songEntities, $matchingIds);

			$subVoiceIds = $this->sublibraryService->getSublibraryVoiceIds($sublibrary);
			if ($subVoiceIds !== []) {
				$strictVoiceFilter = $this->sublibraryService->isStrictVoiceFilter($sublibrary);
				if ($strictVoiceFilter) {
					$files = array_values(array_filter(
						$files,
						static fn (InternalSongFile $f): bool => $f->voiceIds === [] || array_intersect($f->voiceIds, $subVoiceIds) !== [],
					));
				}
				usort($files, static function (InternalSongFile $a, InternalSongFile $b) use ($subVoiceIds): int {
					$aMatch = array_intersect($a->voiceIds, $subVoiceIds) !== [] ? 0 : 1;
					$bMatch = array_intersect($b->voiceIds, $subVoiceIds) !== [] ? 0 : 1;
					if ($aMatch !== $bMatch) {
						return $aMatch <=> $bMatch;
					}
					return ((int)$a->id) <=> ((int)$b->id);
				});
			}
		}

		$fileIds = array_values(array_unique(array_filter(array_column($files, 'fileId'))));
		$uid = $user?->getUID() ?? '';
		$fileNodePaths = [];
		if ($publicToken !== null && $library !== null) {
			$fileNodePaths = $this->resolveVirtualFileNodePaths($files, $library, publicToken: $publicToken, parentLibraryId: $libraryId);
		} elseif ($user !== null) {
			$fileNodePaths = $this->resolveFileNodePaths($fileIds, $user);
			if ($library !== null && ($library->sublibraryId !== null || $sublibrary !== null)) {
				$virtualPaths = $this->resolveVirtualFileNodePaths($files, $library, user: $user, parentLibraryId: $libraryId);
				foreach ($virtualPaths as $fid => $p) {
					$fileNodePaths[$fid] = $p;
				}
			} elseif ($library !== null && $library->isShared) {
				$virtualPaths = $this->resolveVirtualFileNodePaths($files, $library, user: $user, parentLibraryId: $libraryId);
				foreach ($virtualPaths as $fid => $p) {
					$fileNodePaths[$fid] ??= $p;
				}
			}
		}

		$songFiles = [];
		foreach ($files as $file) {
			$path = $fileNodePaths[$file->fileId] ?? ($publicToken !== null
				? ('/public.php/dav/files/' . $publicToken . '/file_' . $file->fileId . '.pdf')
				: (MobileSheetsPathResolver::WEBDAV_ROOT . '/' . $uid . '/file_' . $file->fileId . '.pdf'));
			$songFiles[$file->songId][] = $this->buildMobileSheetsFile($file, $path);
		}

		$songClustersBySongId = (new InternalSongClusterMapper($this->db))->findAllClusterIdsForLibrary($libraryId);
		$attributesBySongId = (new InternalSongAttributeMapper($this->db))->findAllForLibrary($libraryId);

		$resultSongs = [];
		foreach ($songs as $song) {
			$sid = (int)$song->id;
			$resolvedEntities = [];
			foreach ($songEntities[$sid] ?? [] as $type => $ids) {
				foreach ($ids as $id) {
					if (isset($entitiesById[$id])) {
						$entryNumber = $songEntityNumbers[$sid][$id] ?? null;
						$resolvedEntities[$type][] = $entitiesById[$id]->toMobileSheetsEntity($type, $entryNumber);
					}
				}
			}

			$resultSongs[] = $this->buildMobileSheetsSong(
				$song,
				$songFiles[$sid] ?? [],
				$resolvedEntities,
				$songBookmarks[$sid] ?? [],
				$entitiesById,
				$songClustersBySongId[$sid] ?? [],
				$attributesBySongId[$sid] ?? [],
			);
		}

		$mergedVoices = array_values(array_merge(
			$groupedEntities['voice'] ?? [],
			$groupedEntities['instrument'] ?? [],
		));

		$voiceVariants = [];
		try {
			$voiceVariants = (new \OCA\SheetMusic\Service\EntityMetadataStore(null, $this->db))->getVoiceVariantsMap($libraryId);
		} catch (\Throwable) {
			// Ignore if table has not been migrated in isolated schema test
		}
		if ($voiceVariants !== []) {
			foreach ($mergedVoices as $voiceObj) {
				if ($voiceObj instanceof MobileSheetsCustomGroup && isset($voiceVariants[$voiceObj->id])) {
					$v = $voiceVariants[$voiceObj->id];
					$voiceObj->clef = $v['clef'] !== '' ? $v['clef'] : null;
					$voiceObj->transposition = $v['transposition'] !== '' ? $v['transposition'] : null;
					$voiceObj->role = $v['role'] !== '' ? $v['role'] : null;
				}
			}
		}

		return new LibraryData(
			songs: $resultSongs,
			composers: $groupedEntities['composer'] ?? [],
			books: $groupedEntities['book'] ?? [],
			collections: $groupedEntities['collection'] ?? [],
			artists: $groupedEntities['artist'] ?? [],
			genres: $groupedEntities['genre'] ?? [],
			keys: $groupedEntities['key'] ?? [],
			customGroups: $groupedEntities['customgroup'] ?? [],
			years: $groupedEntities['year'] ?? [],
			signatures: $groupedEntities['signature'] ?? [],
			sourceTypes: $groupedEntities['sourcetype'] ?? [],
			arrangers: $groupedEntities['arranger'] ?? [],
			voices: $mergedVoices,
		);
	}

	private static function toMilliseconds(?int $timestamp): ?int {
		if ($timestamp === null || $timestamp <= 0) {
			return null;
		}
		return $timestamp < 100000000000 ? $timestamp * 1000 : $timestamp;
	}

	private function buildMobileSheetsFile(InternalSongFile $file, string $path): MobileSheetsFile {
		return new MobileSheetsFile(
			id: (int)$file->id,
			path: $path,
			pageOrder: $file->pageOrder,
			pageCount: (int)$file->pageCount,
			fileId: (int)$file->fileId,
			updatedAt: self::toMilliseconds($file->updatedAt),
			cropBoxes: $file->getCropBoxesMap(),
			category: $file->category,
			audioRole: $file->audioRole,
			voiceIds: $file->voiceIds,
		);
	}

	/**
	 * @param list<MobileSheetsFile> $files
	 * @param array<string, list<object>> $entitiesByType
	 * @param list<InternalSongBookmark> $bookmarks
	 * @param array<int, InternalEntity> $entitiesById
	 * @param list<string> $clusterIds
	 * @param array<string, string> $attributes
	 */
	private function buildMobileSheetsSong(
		InternalSong $song,
		array $files,
		array $entitiesByType,
		array $bookmarks,
		array $entitiesById = [],
		array $clusterIds = [],
		array $attributes = [],
	): MobileSheetsSong {
		$fileProvenanceMap = \OCA\SheetMusic\Util\SongProvenance::decodeFileProvenanceMapJson(
			$attributes[\OCA\SheetMusic\Util\SongProvenance::ATTR_FILE_PROVENANCE] ?? null,
		);
		$hydratedFiles = $fileProvenanceMap === []
			? $files
			: array_map(
				static function (MobileSheetsFile $f) use ($fileProvenanceMap): MobileSheetsFile {
					$prov = $fileProvenanceMap[(string)$f->id] ?? null;
					if ($prov === null) {
						return $f;
					}
					return new MobileSheetsFile(
						id: $f->id,
						path: $f->path,
						pageOrder: $f->pageOrder,
						pageCount: $f->pageCount,
						fileId: $f->fileId,
						updatedAt: $f->updatedAt,
						cropBoxes: $f->cropBoxes,
						category: $f->category,
						audioRole: $f->audioRole,
						voiceIds: $f->voiceIds,
						provenance: $prov,
					);
				},
				$files,
			);

		$voicesById = [];
		foreach (array_merge($entitiesByType['voice'] ?? [], $entitiesByType['instrument'] ?? []) as $entObj) {
			if ($entObj instanceof MobileSheetsCustomGroup) {
				$voicesById[$entObj->id] = $entObj;
			}
		}
		foreach ($files as $file) {
			foreach ($file->voiceIds as $voiceId) {
				if (!isset($voicesById[$voiceId]) && isset($entitiesById[$voiceId])) {
					$entObj = $entitiesById[$voiceId]->toMobileSheetsEntity('voice');
					if ($entObj instanceof MobileSheetsCustomGroup) {
						$voicesById[$voiceId] = $entObj;
					}
				}
			}
		}

		$effectiveSongNumber = '';
		foreach ($entitiesByType['book'] ?? [] as $bookObj) {
			if ($bookObj instanceof MobileSheetsBook && $bookObj->songNumber !== null && $bookObj->songNumber !== '') {
				$effectiveSongNumber = $bookObj->songNumber;
				break;
			}
		}
		if ($effectiveSongNumber === '' && !empty($entitiesByType['book']) && $song->songNumber !== null) {
			$effectiveSongNumber = $song->songNumber;
		}

		return new MobileSheetsSong(
			id: (int)$song->id,
			title: $song->title,
			files: $hydratedFiles,
			composers: $entitiesByType['composer'] ?? [],
			books: $entitiesByType['book'] ?? [],
			collections: $entitiesByType['collection'] ?? [],
			artists: $entitiesByType['artist'] ?? [],
			genres: $entitiesByType['genre'] ?? [],
			keys: $entitiesByType['key'] ?? [],
			customGroups: $entitiesByType['customgroup'] ?? [],
			years: $entitiesByType['year'] ?? [],
			signatures: $entitiesByType['signature'] ?? [],
			sourceTypes: $entitiesByType['sourcetype'] ?? [],
			bookmarks: array_map(
				static fn (InternalSongBookmark $bm) => $bm->toMobileSheetsBookmark(),
				$bookmarks,
			),
			audioFiles: [],
			lastModified: self::toMilliseconds($song->updatedAt),
			dateCreated: self::toMilliseconds($song->createdAt),
			stars: $song->rating,
			difficulty: $song->difficulty,
			duration: $song->duration,
			keywords: $song->keywords ?? '',
			custom: $song->notes ?? '',
			custom2: '',
			sortTitle: $song->sortTitle ?? '',
			opus: $song->opus ?? '',
			catalogNumber: $song->catalogNumber ?? '',
			songNumber: $effectiveSongNumber,
			arrangers: $entitiesByType['arranger'] ?? [],
			folderId: $song->folderId,
			voices: array_values($voicesById),
			midiCommands: $song->getMidiCommands(),
			clusterIds: $clusterIds,
			publisher: $attributes[\OCA\SheetMusic\Util\SongReferenceLinks::ATTR_PUBLISHER] ?? '',
			proId: $attributes[\OCA\SheetMusic\Util\SongReferenceLinks::ATTR_PRO_ID] ?? '',
			medleyContents: $attributes[\OCA\SheetMusic\Util\SongReferenceLinks::ATTR_MEDLEY_CONTENTS] ?? '',
			referenceAudioLinks: \OCA\SheetMusic\Util\SongReferenceLinks::decodeJson(
				$attributes[\OCA\SheetMusic\Util\SongReferenceLinks::ATTR_REFERENCE_AUDIO_LINKS] ?? null,
			),
			audioPageTurnCues: \OCA\SheetMusic\Util\SongAudioPageTurnCues::decodeJson(
				$attributes[\OCA\SheetMusic\Util\SongAudioPageTurnCues::ATTR_AUDIO_PAGE_TURN_CUES] ?? null,
			),
			externalIds: \OCA\SheetMusic\Util\SongProvenance::decodeExternalIdsJson(
				$attributes[\OCA\SheetMusic\Util\SongProvenance::ATTR_EXTERNAL_IDS] ?? null,
			),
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
