<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Db;

use OCA\SheetMusic\Service\BookMetadataStore;
use OCA\SheetMusic\Service\EntityMetadataStore;
use OCA\SheetMusic\Service\PublicDomain\MusicalKeyNormalizer;
use OCA\SheetMusic\Service\PublicDomain\TimeSignatureNormalizer;
use OCA\SheetMusic\Service\SongKeyStore;
use OCA\SheetMusic\Service\SongTimeSignatureStore;
use OCA\SheetMusic\Service\SublibraryService;
use OCA\SheetMusic\Service\WorkMetadataStore;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsBook;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsCustomGroup;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsFile;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsKey;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsPathResolver;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsSignature;
use OCA\SheetMusic\Util\SongAudioPageTurnCues;
use OCA\SheetMusic\Util\SongProvenance;
use OCA\SheetMusic\Util\SongReferenceLinks;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\Files\IRootFolder;
use OCP\IDBConnection;
use OCP\IUser;

/**
 * Assembles hydrated `LibraryData` and `Song` / `MobileSheetsFile` DTOs
 * from internal DB records and resolves user/public WebDAV mount paths.
 */
class LibraryDataAssembler {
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

			if ($homeStorageId !== null && $storageId === $homeStorageId && str_starts_with($cachePath, $homePrefix . '/')) {
				$paths[$fileId] = $webdavRoot . '/' . substr($cachePath, strlen($homePrefix) + 1);
				continue;
			}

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
	 * Hydrate a single active song record into a `Song` DTO.
	 */
	public function assembleSingleSong(InternalSong $internalSong, ?IUser $user = null): Song {
		$sid = (int)$internalSong->id;
		$entitiesByType = [];
		$entitiesById = [];
		$workMetaMap = $this->loadWorkMetaMap($internalSong->libraryId);
		$bookMetaMap = $this->loadBookMetaMap($internalSong->libraryId);
		if ($this->entityMapper !== null) {
			foreach ($this->entityMapper->findEntityLinksForSongOrderedByLink($sid) as $linkItem) {
				$entity = $linkItem['entity'];
				if ($entity->id !== null) {
					$entitiesById[(int)$entity->id] = $entity;
				}
				$normType = InternalEntityMapper::normalizeType($entity->type);
				$dto = $entity->toMobileSheetsEntity($normType, $linkItem['entryNumber']);
				if ($normType === 'work' && $dto instanceof MobileSheetsCustomGroup) {
					$this->applyWorkMeta($dto, $workMetaMap);
				} elseif ($normType === 'book' && $dto instanceof MobileSheetsBook) {
					$this->applyBookMeta($dto, $bookMetaMap);
				}
				$entitiesByType[$normType][] = $dto;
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
		$structuredKeys = $this->loadSongKeys($sid);
		$entitiesByType['key'] = $this->resolveSongKeyDtos($structuredKeys, $entitiesByType['key'] ?? [], []);
		$structuredSignatures = $this->loadSongSignatures($sid);
		$entitiesByType['signature'] = $this->resolveSongSignatureDtos($structuredSignatures, $entitiesByType['signature'] ?? [], []);

		return $this->buildMobileSheetsSong(
			$internalSong,
			$songFiles,
			$entitiesByType,
			$songBookmarks,
			$entitiesById,
			$clusterIds,
			$attributes,
		);
	}

	/**
	 * Hydrate full `LibraryData` for a library (optionally filtered by sublibrary or virtual share).
	 *
	 * @param list<InternalSong> $songs
	 */
	public function assembleLibraryData(
		int $libraryId,
		array $songs,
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
		$workMetaMap = $this->loadWorkMetaMap($libraryId);
		$bookMetaMap = $this->loadBookMetaMap($libraryId);

		foreach ($entities as $e) {
			$eid = (int)$e->id;
			$entitiesById[$eid] = $e;
			$type = InternalEntityMapper::normalizeType($e->type);
			$dto = $e->toMobileSheetsEntity($type);
			if ($type === 'work' && $dto instanceof MobileSheetsCustomGroup) {
				$this->applyWorkMeta($dto, $workMetaMap);
			} elseif ($type === 'book' && $dto instanceof MobileSheetsBook) {
				$this->applyBookMeta($dto, $bookMetaMap);
			}
			$groupedEntities[$type][] = $dto;
		}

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
			$songs = array_values(array_filter($songs, static fn (InternalSong $s): bool => isset($matchingIds[(int)$s->id])));
			$files = array_values(array_filter($files, static fn (InternalSongFile $f): bool => isset($matchingIds[(int)$f->songId])));
			$songBookmarks = array_values(array_filter($songBookmarks, static fn (InternalSongBookmark $b): bool => isset($matchingIds[(int)$b->songId])));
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
		$songKeysMap = $this->loadLibrarySongKeysMap($libraryId);
		$songSignaturesMap = $this->loadLibrarySongSignaturesMap($libraryId);

		$keyEntityIdByName = [];
		foreach ($groupedEntities['key'] ?? [] as $kObj) {
			if ($kObj instanceof MobileSheetsKey) {
				$normName = MusicalKeyNormalizer::normalize($kObj->name);
				if ($normName !== '' && !isset($keyEntityIdByName[strtolower($normName)])) {
					$keyEntityIdByName[strtolower($normName)] = $kObj->id;
				}
			}
		}

		$sigEntityIdByName = [];
		foreach ($groupedEntities['signature'] ?? [] as $sObj) {
			if ($sObj instanceof MobileSheetsSignature) {
				$normName = TimeSignatureNormalizer::normalize($sObj->name);
				if ($normName !== '' && !isset($sigEntityIdByName[strtolower($normName)])) {
					$sigEntityIdByName[strtolower($normName)] = $sObj->id;
				}
			}
		}

		$resultSongs = [];
		foreach ($songs as $song) {
			$sid = (int)$song->id;
			$resolvedEntities = [];
			foreach ($songEntities[$sid] ?? [] as $type => $ids) {
				foreach ($ids as $id) {
					if (isset($entitiesById[$id])) {
						$entryNumber = $songEntityNumbers[$sid][$id] ?? null;
						$dto = $entitiesById[$id]->toMobileSheetsEntity($type, $entryNumber);
						if ($type === 'work' && $dto instanceof MobileSheetsCustomGroup) {
							$this->applyWorkMeta($dto, $workMetaMap);
						} elseif ($type === 'book' && $dto instanceof MobileSheetsBook) {
							$this->applyBookMeta($dto, $bookMetaMap);
						}
						$resolvedEntities[$type][] = $dto;
					}
				}
			}
			$resolvedEntities['key'] = $this->resolveSongKeyDtos(
				$songKeysMap[$sid] ?? [],
				$resolvedEntities['key'] ?? [],
				$keyEntityIdByName,
			);
			$resolvedEntities['signature'] = $this->resolveSongSignatureDtos(
				$songSignaturesMap[$sid] ?? [],
				$resolvedEntities['signature'] ?? [],
				$sigEntityIdByName,
			);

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
			$voiceVariants = (new EntityMetadataStore(null, $this->db))->getVoiceVariantsMap($libraryId);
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

		$enrichedLibraryKeys = $this->enrichAndSortLibraryKeys($groupedEntities['key'] ?? [], $resultSongs);
		$enrichedLibrarySignatures = $this->enrichAndSortLibrarySignatures($groupedEntities['signature'] ?? [], $resultSongs);

		return new LibraryData(
			songs: $resultSongs,
			composers: $groupedEntities['composer'] ?? [],
			books: $groupedEntities['book'] ?? [],
			works: $groupedEntities['work'] ?? [],
			artists: $groupedEntities['artist'] ?? [],
			genres: $groupedEntities['genre'] ?? [],
			keys: $enrichedLibraryKeys,
			tags: $groupedEntities['tag'] ?? [],
			years: $groupedEntities['year'] ?? [],
			signatures: $enrichedLibrarySignatures,
			versionLabels: $groupedEntities['versionlabel'] ?? [],
			arrangers: $groupedEntities['arranger'] ?? [],
			voices: $mergedVoices,
		);
	}

	/**
	 * @return array<int, array{workType: string, opus: string, catalogNumber: string, altTitles: string, composerIds: list<int>}>
	 */
	private function loadWorkMetaMap(int $libraryId): array {
		try {
			return (new WorkMetadataStore($this->db))->getWorksMetaMap($libraryId);
		} catch (\Throwable) {
			// Ignore if table has not been migrated in isolated schema test
			return [];
		}
	}

	/**
	 * @param array<int, array{workType: string, opus: string, catalogNumber: string, altTitles: string, composerIds: list<int>}> $workMetaMap
	 */
	private function applyWorkMeta(MobileSheetsCustomGroup $workObj, array $workMetaMap): void {
		if (!isset($workMetaMap[$workObj->id])) {
			return;
		}
		$meta = $workMetaMap[$workObj->id];
		$workObj->workType = $meta['workType'] !== '' ? $meta['workType'] : null;
		$workObj->opus = $meta['opus'] !== '' ? $meta['opus'] : null;
		$workObj->catalogNumber = $meta['catalogNumber'] !== '' ? $meta['catalogNumber'] : null;
		$workObj->altTitles = $meta['altTitles'] !== '' ? $meta['altTitles'] : null;
		$workObj->composerIds = $meta['composerIds'] !== [] ? $meta['composerIds'] : null;
	}

	/**
	 * @return array<int, array{publisher: string, edition: string, editor: string, isbn: string}>
	 */
	private function loadBookMetaMap(int $libraryId): array {
		try {
			return (new BookMetadataStore($this->db))->getBooksMetaMap($libraryId);
		} catch (\Throwable) {
			return [];
		}
	}

	/**
	 * @param array<int, array{publisher: string, edition: string, editor: string, isbn: string}> $bookMetaMap
	 */
	private function applyBookMeta(MobileSheetsBook $bookObj, array $bookMetaMap): void {
		if (!isset($bookMetaMap[$bookObj->id])) {
			return;
		}
		$meta = $bookMetaMap[$bookObj->id];
		$bookObj->publisher = $meta['publisher'] !== '' ? $meta['publisher'] : null;
		$bookObj->edition = $meta['edition'] !== '' ? $meta['edition'] : null;
		$bookObj->editor = $meta['editor'] !== '' ? $meta['editor'] : null;
		$bookObj->isbn = $meta['isbn'] !== '' ? $meta['isbn'] : null;
	}

	/**
	 * @return array<int, list<array{id: int, accidentals: ?int, mode: string, customLabel: string, sortOrder: int, name: string}>>
	 */
	private function loadLibrarySongKeysMap(int $libraryId): array {
		try {
			return (new SongKeyStore($this->db))->getKeysMapForLibrary($libraryId);
		} catch (\Throwable) {
			return [];
		}
	}

	/**
	 * @return list<array{id: int, accidentals: ?int, mode: string, customLabel: string, sortOrder: int, name: string}>
	 */
	private function loadSongKeys(int $songId): array {
		try {
			return (new SongKeyStore($this->db))->getKeysForSong($songId);
		} catch (\Throwable) {
			return [];
		}
	}

	/**
	 * Resolves a song's ordered `MobileSheetsKey` DTOs, preferring structured `sheetmusic_song_keys`
	 * rows (index 0 = primary/main key, 1+ = secondary keys) and falling back to parsed legacy key entities.
	 *
	 * @param list<array{id: int, accidentals: ?int, mode: string, customLabel: string, sortOrder: int, name: string}> $structuredKeys
	 * @param list<mixed> $legacyKeyDtos
	 * @param array<string, int> $keyEntityIdByName
	 * @return list<MobileSheetsKey>
	 */
	private function resolveSongKeyDtos(array $structuredKeys, array $legacyKeyDtos, array $keyEntityIdByName): array {
		$legacyIdByName = $keyEntityIdByName;
		foreach ($legacyKeyDtos as $dto) {
			if ($dto instanceof MobileSheetsKey) {
				$norm = strtolower(MusicalKeyNormalizer::normalize($dto->name));
				if ($norm !== '' && !isset($legacyIdByName[$norm])) {
					$legacyIdByName[$norm] = $dto->id;
				}
			}
		}

		if ($structuredKeys !== []) {
			$out = [];
			foreach ($structuredKeys as $idx => $row) {
				$normKey = strtolower($row['name']);
				$resolvedId = $legacyIdByName[$normKey] ?? $row['id'];
				$out[] = new MobileSheetsKey(
					id: $resolvedId,
					name: $row['name'],
					accidentals: $row['accidentals'],
					mode: $row['mode'],
					customLabel: $row['customLabel'],
					isPrimary: $idx === 0,
				);
			}
			return $out;
		}

		$out = [];
		foreach ($legacyKeyDtos as $idx => $dto) {
			if (!$dto instanceof MobileSheetsKey) {
				continue;
			}
			$parsed = MusicalKeyNormalizer::parse($dto->name);
			$out[] = new MobileSheetsKey(
				id: $dto->id,
				name: $parsed['canonicalName'] !== '' ? $parsed['canonicalName'] : $dto->name,
				accidentals: $parsed['accidentals'],
				mode: $parsed['mode'],
				customLabel: $parsed['customLabel'],
				isPrimary: $idx === 0,
			);
		}
		return $out;
	}

	/**
	 * Enriches library-level key entities with structured metadata and sorts them musically (Circle of Fifths).
	 *
	 * @param list<mixed> $libraryKeys
	 * @param list<Song> $songs
	 * @return list<MobileSheetsKey>
	 */
	private function enrichAndSortLibraryKeys(array $libraryKeys, array $songs): array {
		$byKey = [];
		foreach ($libraryKeys as $kObj) {
			if (!$kObj instanceof MobileSheetsKey) {
				continue;
			}
			$parsed = MusicalKeyNormalizer::parse($kObj->name);
			$canonical = $parsed['canonicalName'] !== '' ? $parsed['canonicalName'] : $kObj->name;
			$dedup = $parsed['accidentals'] !== null
				? ('sig:' . $parsed['accidentals'] . ':' . $parsed['mode'])
				: ('custom:' . strtolower($canonical));
			if (!isset($byKey[$dedup])) {
				$byKey[$dedup] = new MobileSheetsKey(
					id: $kObj->id,
					name: $canonical,
					accidentals: $parsed['accidentals'],
					mode: $parsed['mode'],
					customLabel: $parsed['customLabel'],
					isPrimary: true,
				);
			}
		}

		foreach ($songs as $song) {
			foreach ($song->keys as $kObj) {
				if (!$kObj instanceof MobileSheetsKey) {
					continue;
				}
				$dedup = $kObj->accidentals !== null
					? ('sig:' . $kObj->accidentals . ':' . $kObj->mode)
					: ('custom:' . strtolower($kObj->name));
				if (!isset($byKey[$dedup])) {
					$byKey[$dedup] = new MobileSheetsKey(
						id: $kObj->id,
						name: $kObj->name,
						accidentals: $kObj->accidentals,
						mode: $kObj->mode,
						customLabel: $kObj->customLabel,
						isPrimary: true,
					);
				}
			}
		}

		$list = array_values($byKey);
		usort($list, static fn (MobileSheetsKey $a, MobileSheetsKey $b): int => MusicalKeyNormalizer::compareStructured(
			['accidentals' => $a->accidentals, 'mode' => $a->mode, 'customLabel' => $a->customLabel, 'name' => $a->name],
			['accidentals' => $b->accidentals, 'mode' => $b->mode, 'customLabel' => $b->customLabel, 'name' => $b->name],
		));
		return $list;
	}

	/**
	 * @return array<int, list<array{id: int, numerator: ?int, denominator: ?int, symbol: string, customLabel: string, sortOrder: int, name: string}>>
	 */
	private function loadLibrarySongSignaturesMap(int $libraryId): array {
		try {
			return (new SongTimeSignatureStore($this->db))->getSignaturesMapForLibrary($libraryId);
		} catch (\Throwable) {
			return [];
		}
	}

	/**
	 * @return list<array{id: int, numerator: ?int, denominator: ?int, symbol: string, customLabel: string, sortOrder: int, name: string}>
	 */
	private function loadSongSignatures(int $songId): array {
		try {
			return (new SongTimeSignatureStore($this->db))->getSignaturesForSong($songId);
		} catch (\Throwable) {
			return [];
		}
	}

	/**
	 * @param list<array{id: int, numerator: ?int, denominator: ?int, symbol: string, customLabel: string, sortOrder: int, name: string}> $structuredSignatures
	 * @param list<mixed> $legacySigDtos
	 * @param array<string, int> $sigEntityIdByName
	 * @return list<MobileSheetsSignature>
	 */
	private function resolveSongSignatureDtos(array $structuredSignatures, array $legacySigDtos, array $sigEntityIdByName): array {
		$legacyIdByName = $sigEntityIdByName;
		foreach ($legacySigDtos as $dto) {
			if ($dto instanceof MobileSheetsSignature) {
				$norm = strtolower(TimeSignatureNormalizer::normalize($dto->name));
				if ($norm !== '' && !isset($legacyIdByName[$norm])) {
					$legacyIdByName[$norm] = $dto->id;
				}
			}
		}

		if ($structuredSignatures !== []) {
			$out = [];
			foreach ($structuredSignatures as $idx => $row) {
				$normKey = strtolower($row['name']);
				$resolvedId = $legacyIdByName[$normKey] ?? $row['id'];
				$out[] = new MobileSheetsSignature(
					id: $resolvedId,
					name: $row['name'],
					numerator: $row['numerator'],
					denominator: $row['denominator'],
					symbol: $row['symbol'],
					customLabel: $row['customLabel'],
					isPrimary: $idx === 0,
				);
			}
			return $out;
		}

		$out = [];
		foreach ($legacySigDtos as $idx => $dto) {
			if (!$dto instanceof MobileSheetsSignature) {
				continue;
			}
			$parsed = TimeSignatureNormalizer::parse($dto->name);
			$out[] = new MobileSheetsSignature(
				id: $dto->id,
				name: $parsed['canonicalName'] !== '' ? $parsed['canonicalName'] : $dto->name,
				numerator: $parsed['numerator'],
				denominator: $parsed['denominator'],
				symbol: $parsed['symbol'],
				customLabel: $parsed['customLabel'],
				isPrimary: $idx === 0,
			);
		}
		return $out;
	}

	/**
	 * @param list<mixed> $librarySignatures
	 * @param list<Song> $songs
	 * @return list<MobileSheetsSignature>
	 */
	private function enrichAndSortLibrarySignatures(array $librarySignatures, array $songs): array {
		$bySig = [];
		foreach ($librarySignatures as $sObj) {
			if (!$sObj instanceof MobileSheetsSignature) {
				continue;
			}
			$parsed = TimeSignatureNormalizer::parse($sObj->name);
			$canonical = $parsed['canonicalName'] !== '' ? $parsed['canonicalName'] : $sObj->name;
			$dedup = SongTimeSignatureStore::identityKey([
				'numerator' => $parsed['numerator'],
				'denominator' => $parsed['denominator'],
				'symbol' => $parsed['symbol'],
				'customLabel' => $parsed['customLabel'],
				'name' => $canonical,
			]);
			if (!isset($bySig[$dedup])) {
				$bySig[$dedup] = new MobileSheetsSignature(
					id: $sObj->id,
					name: $canonical,
					numerator: $parsed['numerator'],
					denominator: $parsed['denominator'],
					symbol: $parsed['symbol'],
					customLabel: $parsed['customLabel'],
					isPrimary: true,
				);
			}
		}

		foreach ($songs as $song) {
			foreach ($song->signatures as $sObj) {
				if (!$sObj instanceof MobileSheetsSignature) {
					continue;
				}
				$dedup = SongTimeSignatureStore::identityKey([
					'numerator' => $sObj->numerator,
					'denominator' => $sObj->denominator,
					'symbol' => $sObj->symbol,
					'customLabel' => $sObj->customLabel,
					'name' => $sObj->name,
				]);
				if (!isset($bySig[$dedup])) {
					$bySig[$dedup] = new MobileSheetsSignature(
						id: $sObj->id,
						name: $sObj->name,
						numerator: $sObj->numerator,
						denominator: $sObj->denominator,
						symbol: $sObj->symbol,
						customLabel: $sObj->customLabel,
						isPrimary: true,
					);
				}
			}
		}

		$list = array_values($bySig);
		usort($list, static fn (MobileSheetsSignature $a, MobileSheetsSignature $b): int => TimeSignatureNormalizer::compareStructured(
			['numerator' => $a->numerator, 'denominator' => $a->denominator, 'symbol' => $a->symbol, 'customLabel' => $a->customLabel, 'name' => $a->name],
			['numerator' => $b->numerator, 'denominator' => $b->denominator, 'symbol' => $b->symbol, 'customLabel' => $b->customLabel, 'name' => $b->name],
		));
		return $list;
	}

	/**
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
	): Song {
		$fileProvenanceMap = SongProvenance::decodeFileProvenanceMapJson(
			$attributes[SongProvenance::ATTR_FILE_PROVENANCE] ?? null,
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

		return new Song(
			id: (int)$song->id,
			title: $song->title,
			files: $hydratedFiles,
			composers: $entitiesByType['composer'] ?? [],
			books: $entitiesByType['book'] ?? [],
			works: $entitiesByType['work'] ?? [],
			artists: $entitiesByType['artist'] ?? [],
			genres: $entitiesByType['genre'] ?? [],
			keys: $entitiesByType['key'] ?? [],
			tags: $entitiesByType['tag'] ?? [],
			years: $entitiesByType['year'] ?? [],
			signatures: $entitiesByType['signature'] ?? [],
			versionLabels: $entitiesByType['versionlabel'] ?? [],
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
			publisher: $attributes[SongReferenceLinks::ATTR_PUBLISHER] ?? '',
			proId: $attributes[SongReferenceLinks::ATTR_PRO_ID] ?? '',
			medleyContents: $attributes[SongReferenceLinks::ATTR_MEDLEY_CONTENTS] ?? '',
			referenceAudioLinks: SongReferenceLinks::decodeJson(
				$attributes[SongReferenceLinks::ATTR_REFERENCE_AUDIO_LINKS] ?? null,
			),
			audioPageTurnCues: SongAudioPageTurnCues::decodeJson(
				$attributes[SongAudioPageTurnCues::ATTR_AUDIO_PAGE_TURN_CUES] ?? null,
			),
			externalIds: SongProvenance::decodeExternalIdsJson(
				$attributes[SongProvenance::ATTR_EXTERNAL_IDS] ?? null,
			),
		);
	}
}
