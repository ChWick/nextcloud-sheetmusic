<?php

declare(strict_types=1);

namespace OCA\SheetMusic\Service;

use OCA\SheetMusic\Db\InternalEntity;
use OCA\SheetMusic\Db\InternalEntityMapper;
use OCA\SheetMusic\Db\InternalSong;
use OCA\SheetMusic\Db\InternalSongAttributeMapper;
use OCA\SheetMusic\Db\InternalSongBookmark;
use OCA\SheetMusic\Db\InternalSongBookmarkMapper;
use OCA\SheetMusic\Db\InternalSongFileMapper;
use OCA\SheetMusic\Db\InternalSongHistory;
use OCA\SheetMusic\Db\InternalSongMapper;
use OCA\SheetMusic\Db\LibraryData;
use OCA\SheetMusic\Db\LibraryMapper;
use OCA\SheetMusic\Util\SongReferenceLinks;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\IUser;
use Psr\Log\LoggerInterface;

class SongService {
	public function __construct(
		private LibraryService $libraryService,
		private SongFileService $songFileService,
		private FileManager $fileManager,
		private LoggerInterface $logger,
		private InternalSongMapper $internalSongMapper,
		private InternalEntityMapper $internalEntityMapper,
		private InternalSongFileMapper $internalSongFileMapper,
		private LibraryMapper $libraryMapper,
		private IRootFolder $rootFolder,
		private ?LibraryIntegrityService $libraryIntegrityService = null,
		private ?SongHistoryService $songHistoryService = null,
		private ?InternalSongBookmarkMapper $internalSongBookmarkMapper = null,
		private ?LibraryShareService $libraryShareService = null,
		private ?SublibraryService $sublibraryService = null,
		private ?InternalSongAttributeMapper $internalSongAttributeMapper = null,
	) {
	}

	public function getSongs(IUser $user, int $libraryId): ?LibraryData {
		$library = $this->libraryService->getAccessibleLibrary($user->getUID(), $libraryId);
		if ($library === null || !$this->libraryService->canReadLibrary($user->getUID(), $library)) {
			return null;
		}

		$sublibrary = null;
		$targetLibraryId = $libraryId;
		if ($library->sublibraryId !== null && $this->sublibraryService !== null) {
			$sublibrary = $this->sublibraryService->getSublibrary($library->sublibraryId);
			$targetLibraryId = (int)($sublibrary?->libraryId ?? $libraryId);
		} elseif ($libraryId >= LibraryShareService::SUBLIBRARY_ID_OFFSET && $this->sublibraryService !== null) {
			$sublibrary = $this->sublibraryService->getSublibrary($libraryId - LibraryShareService::SUBLIBRARY_ID_OFFSET);
			if ($sublibrary !== null) {
				$targetLibraryId = (int)$sublibrary->libraryId;
			}
		}

		try {
			return $this->internalSongMapper->findLibraryData($targetLibraryId, $user, null, $library, $sublibrary);
		} catch (\Throwable $e) {
			$this->logger->error('Could not load songs from SheetMusic library', [
				'exception' => $e,
				'libraryId' => $libraryId,
				'userId' => $user->getUID(),
			]);

			throw $e;
		}
	}

	public function getSongsForPublicToken(string $publicToken, int $libraryId): ?LibraryData {
		$info = $this->libraryShareService?->findLibraryByPublicToken($publicToken);
		if ($info === null || (int)$info['library']->id !== $libraryId) {
			return null;
		}

		$library = $info['library'];
		$sublibrary = $info['sublibrary'] ?? null;
		$targetLibraryId = ($sublibrary !== null) ? (int)$sublibrary->libraryId : $libraryId;
		try {
			return $this->internalSongMapper->findLibraryData(
				$targetLibraryId,
				null,
				$publicToken,
				$library,
				$sublibrary,
			);
		} catch (\Throwable $e) {
			$this->logger->error('Could not load songs for public token', [
				'exception' => $e,
				'libraryId' => $libraryId,
				'publicToken' => $publicToken,
			]);

			throw $e;
		}
	}

	public function createSong(
		IUser $user,
		int $libraryId,
		string $title,
		array $composerIds = [],
		array $bookIds = [],
		array $collectionIds = [],
		array $artistIds = [],
		array $genreIds = [],
		array $keyIds = [],
		array $customGroupIds = [],
		array $yearIds = [],
		array $signatureIds = [],
		array $sourceTypeIds = [],
		?int $stars = null,
		?int $difficulty = null,
		?int $duration = null,
		string $keywords = '',
		string $custom = '',
		string $custom2 = '',
		string $sortTitle = '',
		array $bookmarks = [],
		array $audioFiles = [],
		string $opus = '',
		string $catalogNumber = '',
		string $songNumber = '',
		array $instrumentIds = [],
		array $arrangerIds = [],
		?array $midiCommands = null,
		?array $bookNumbers = null,
		?string $publisher = null,
		?string $proId = null,
		?string $medleyContents = null,
		?array $referenceAudioLinks = null,
	): ?LibraryData {
		$title = trim($title);
		if ($title === '') {
			return null;
		}

		$targetLibraryId = $this->libraryService->resolveWritableLibraryId($user->getUID(), $libraryId);
		if ($targetLibraryId === null) {
			return null;
		}
		$sublibrary = null;
		if ($libraryId >= LibraryShareService::SUBLIBRARY_ID_OFFSET && $this->sublibraryService !== null) {
			$sublibrary = $this->sublibraryService->getSublibrary($libraryId - LibraryShareService::SUBLIBRARY_ID_OFFSET);
		}

		try {
			$normalizedBookNumbers = $this->normalizeBookNumbersMap($bookNumbers);
			$effectiveSongNumber = $this->resolvePrimaryBookNumber($bookIds, $normalizedBookNumbers, $songNumber);

			$now = time();
			$song = new InternalSong(
				id: null,
				uuid: InternalEntity::generateUuid(),
				libraryId: $targetLibraryId,
				title: $title,
				createdAt: $now,
				updatedAt: $now,
			);
			$this->applySongMetadata($song, $title, $sortTitle, $stars, $difficulty, $duration, $keywords, $custom, $opus, $catalogNumber, $effectiveSongNumber, $midiCommands);
			$createdSong = $this->internalSongMapper->insert($song);
			$songId = (int)$createdSong->id;

			$this->setSongEntities($songId, $this->buildEntityMap(
				$composerIds,
				$bookIds,
				$collectionIds,
				$artistIds,
				$genreIds,
				$keyIds,
				$customGroupIds,
				$yearIds,
				$signatureIds,
				$sourceTypeIds,
				$instrumentIds,
				$arrangerIds,
			), $normalizedBookNumbers);

			$this->syncExtendedAttributes($songId, $publisher, $proId, $medleyContents, $referenceAudioLinks);

			if ($sublibrary !== null && $this->sublibraryService !== null) {
				$this->sublibraryService->ensureSongMatchesSublibrary($sublibrary, $songId);
			}

			if ($this->internalSongBookmarkMapper !== null && !empty($bookmarks)) {
				$this->internalSongBookmarkMapper->setBookmarksForSong($songId, $bookmarks);
			}

			try {
				$this->songFileService->ensureSongFolderForSong($user, $targetLibraryId, $songId);
			} catch (\Throwable) {
				// Best-effort when creating a song on a virtual library without a backing folder yet
			}

			$this->libraryMapper->touch($targetLibraryId);

			$this->songHistoryService?->recordSnapshot($createdSong, InternalSongHistory::ACTION_CREATED, $user->getUID());

			$data = $this->getLibraryDataForResponse($user, $libraryId, $targetLibraryId);
			$data->createdSongId = $songId;

			return $data;
		} catch (\Throwable $e) {
			$this->logger->error('Could not create song in SheetMusic library', [
				'exception' => $e,
				'libraryId' => $libraryId,
				'title' => $title,
			]);
			throw $e;
		}
	}

	public function updateSong(
		IUser $user,
		int $songId,
		int $libraryId,
		string $title,
		array $composerIds = [],
		array $bookIds = [],
		array $collectionIds = [],
		array $artistIds = [],
		array $genreIds = [],
		array $keyIds = [],
		array $customGroupIds = [],
		array $yearIds = [],
		array $signatureIds = [],
		array $sourceTypeIds = [],
		?int $stars = null,
		?int $difficulty = null,
		?int $duration = null,
		string $keywords = '',
		string $custom = '',
		string $custom2 = '',
		string $sortTitle = '',
		array $bookmarks = [],
		array $audioFiles = [],
		string $opus = '',
		string $catalogNumber = '',
		string $songNumber = '',
		array $instrumentIds = [],
		array $arrangerIds = [],
		?array $midiCommands = null,
		?array $bookNumbers = null,
		?string $publisher = null,
		?string $proId = null,
		?string $medleyContents = null,
		?array $referenceAudioLinks = null,
	): ?LibraryData {
		if ($title === '') {
			return null;
		}

		$targetLibraryId = $this->libraryService->resolveWritableLibraryId($user->getUID(), $libraryId);
		if ($targetLibraryId === null) {
			return null;
		}

		try {
			$song = $this->internalSongMapper->findById($songId);
			if ($song !== null && $song->libraryId === $targetLibraryId) {
				$this->recordInitialHistoryIfMissing($song, $user->getUID());

				$normalizedBookNumbers = $this->normalizeBookNumbersMap($bookNumbers);
				$effectiveSongNumber = $this->resolvePrimaryBookNumber($bookIds, $normalizedBookNumbers, $songNumber);

				$this->applySongMetadata($song, $title, $sortTitle, $stars, $difficulty, $duration, $keywords, $custom, $opus, $catalogNumber, $effectiveSongNumber, $midiCommands);
				$song->updatedAt = time();
				$this->internalSongMapper->update($song);

				$this->setSongEntities($songId, $this->buildEntityMap(
					$composerIds,
					$bookIds,
					$collectionIds,
					$artistIds,
					$genreIds,
					$keyIds,
					$customGroupIds,
					$yearIds,
					$signatureIds,
					$sourceTypeIds,
					$instrumentIds,
					$arrangerIds,
				), $normalizedBookNumbers);

				if ($this->internalSongBookmarkMapper !== null) {
					$this->internalSongBookmarkMapper->setBookmarksForSong($songId, $bookmarks);
				}

				$this->syncExtendedAttributes($songId, $publisher, $proId, $medleyContents, $referenceAudioLinks);

				$this->libraryMapper->touch($targetLibraryId);

				$this->syncSongFilesAfterUpdate($user, $songId, $targetLibraryId);

				$this->songHistoryService?->recordSnapshot($song, InternalSongHistory::ACTION_UPDATED, $user->getUID());

				return $this->getLibraryDataForResponse($user, $libraryId, $targetLibraryId);
			}

			return null;
		} catch (\Throwable $e) {
			$this->logger->error('Could not update song in SheetMusic library', [
				'exception' => $e,
				'libraryId' => $libraryId,
				'songId' => $songId,
			]);
			throw $e;
		}
	}

	public function batchUpdateSongs(
		IUser $user,
		int $libraryId,
		array $songIds,
		?array $composers = null,
		?array $books = null,
		?array $collections = null,
		?array $artists = null,
		?array $genres = null,
		?array $keys = null,
		?array $customGroups = null,
		?array $years = null,
		?array $signatures = null,
		?array $sourceTypes = null,
		?array $instruments = null,
		?array $arrangers = null,
		?array $scalars = null,
		?string $progressId = null,
	): ?LibraryData {
		if (empty($songIds)) {
			return null;
		}

		$targetLibraryId = $this->libraryService->resolveWritableLibraryId($user->getUID(), $libraryId);
		if ($targetLibraryId === null) {
			return null;
		}
		$total = count($songIds);
		if ($progressId !== null) {
			$this->libraryService->startProgress($progressId, 'Updating songs…');
		}

		try {
			['autoPaths' => $autoPaths, 'preset' => $preset, 'targetFolder' => $targetFolder] = $this->songFileService->resolveSyncContext($user, $targetLibraryId);

			foreach (array_values($songIds) as $index => $songId) {
				$current = $index + 1;
				$sid = (int)$songId;
				$song = $this->internalSongMapper->findById($sid);
				if ($song === null || $song->libraryId !== $targetLibraryId) {
					continue;
				}
				if ($progressId !== null) {
					$detail = $song->title !== ''
						? "Updating song $current of $total: {$song->title}"
						: "Updating song $current of $total";
					$this->libraryService->updateProgress($progressId, 'batch-update', $current, $total, $detail);
				}
				$this->recordInitialHistoryIfMissing($song, $user->getUID());
				$this->setSongEntities($sid, $this->buildEntityMap(
					$composers,
					$books,
					$collections,
					$artists,
					$genres,
					$keys,
					$customGroups,
					$years,
					$signatures,
					$sourceTypes,
					$instruments,
					$arrangers,
				));
				$song = $this->internalSongMapper->findById($sid);
				if ($song !== null) {
					if (!empty($scalars)) {
						$this->applyBatchScalarUpdates($song, $scalars);
					}
					$song->updatedAt = time();
					$this->internalSongMapper->update($song);
					$this->songHistoryService?->recordSnapshot($song, InternalSongHistory::ACTION_UPDATED, $user->getUID());
				}
				$this->syncSongFilesAfterUpdate($user, $sid, $targetLibraryId, $autoPaths, $preset, $targetFolder);
			}
			$this->libraryMapper->touch($targetLibraryId);
			if ($progressId !== null) {
				$this->libraryService->updateProgress($progressId, 'finalizing', $total, $total, 'Finalizing…');
			}

			$data = $this->getLibraryDataForResponse($user, $libraryId, $targetLibraryId);
			if ($progressId !== null) {
				$this->libraryService->completeProgress($progressId, 'Batch update complete');
			}

			return $data;
		} catch (\Throwable $e) {
			if ($progressId !== null) {
				$this->libraryService->failProgress($progressId, $e->getMessage());
			}
			$this->logger->error('Could not batch update songs in SheetMusic library', [
				'exception' => $e,
				'libraryId' => $libraryId,
				'songIds' => $songIds,
			]);
			throw $e;
		}
	}

	/**
	 * Ensure an initial history baseline snapshot exists before applying edits.
	 */
	private function recordInitialHistoryIfMissing(InternalSong $song, string $userId): void {
		if ($song->id !== null && $this->songHistoryService !== null && !$this->songHistoryService->hasHistory($song->id)) {
			$this->songHistoryService->recordSnapshot(
				$song,
				InternalSongHistory::ACTION_CREATED,
				$userId,
				summary: 'Initial revision before edits'
			);
		}
	}

	/**
	 * Build the entity-type => IDs map expected by {@see setSongEntities()}.
	 *
	 * @return array<string, list<int>|null>
	 */
	private function buildEntityMap(
		?array $composers,
		?array $books,
		?array $collections,
		?array $artists,
		?array $genres,
		?array $keys,
		?array $customGroups,
		?array $years,
		?array $signatures,
		?array $sourceTypes,
		?array $instruments,
		?array $arrangers,
	): array {
		return [
			'composer' => $composers,
			'book' => $books,
			'collection' => $collections,
			'artist' => $artists,
			'genre' => $genres,
			'key' => $keys,
			'customgroup' => $customGroups,
			'year' => $years,
			'signature' => $signatures,
			'sourcetype' => $sourceTypes,
			'instrument' => $instruments,
			'arranger' => $arrangers,
		];
	}

	/**
	 * Regenerate file paths (when autoPaths is enabled and a naming rule is active)
	 * and sync PDF metadata (when autoPdfMetadata is enabled) for a song.
	 */
	public function syncSongFilesAfterUpdate(
		IUser $user,
		int $songId,
		int $targetLibraryId,
		?bool $autoPaths = null,
		?string $preset = null,
		?Folder $targetFolder = null,
	): void {
		$this->songFileService->syncSongFiles($user, $songId, $targetLibraryId, $autoPaths, $preset, $targetFolder);
	}

	/**
	 * Regenerate file paths and sync PDF metadata for multiple songs using a shared library context.
	 *
	 * @param list<int> $songIds
	 */
	public function syncMultipleSongFilesAfterUpdate(
		IUser $user,
		array $songIds,
		int $targetLibraryId,
	): void {
		$this->songFileService->syncMultipleSongFiles($user, $songIds, $targetLibraryId);
	}

	/**
	 * Apply scalar field updates from a batch update payload onto an InternalSong.
	 *
	 * @param array<string, mixed> $scalars
	 */
	private function applyBatchScalarUpdates(InternalSong $song, array $scalars): void {
		$stringMap = [
			'opus' => 'opus',
			'catalogNumber' => 'catalogNumber',
			'songNumber' => 'songNumber',
			'keywords' => 'keywords',
			'custom' => 'notes',
		];
		foreach ($stringMap as $payloadKey => $prop) {
			if (array_key_exists($payloadKey, $scalars)) {
				$trimmed = trim((string)($scalars[$payloadKey] ?? ''));
				$song->{$prop} = $trimmed !== '' ? $trimmed : null;
			}
		}

		$intMap = [
			'stars' => 'rating',
			'difficulty' => 'difficulty',
			'duration' => 'duration',
		];
		foreach ($intMap as $payloadKey => $prop) {
			if (array_key_exists($payloadKey, $scalars)) {
				$raw = $scalars[$payloadKey];
				$val = ($raw !== null && $raw !== '') ? (int)$raw : 0;
				$song->{$prop} = $val > 0 ? $val : null;
			}
		}
	}

	public function deleteSong(IUser $user, int $songId, int $libraryId, bool $deleteFiles = true): ?LibraryData {
		$targetLibraryId = $this->libraryService->resolveWritableLibraryId($user->getUID(), $libraryId);
		if ($targetLibraryId === null) {
			return null;
		}
		$song = $this->internalSongMapper->findById($songId);
		if ($song === null || $song->libraryId !== $targetLibraryId) {
			return null;
		}
		return $this->batchDeleteSongs($user, $libraryId, [$songId], $deleteFiles);
	}

	/**
	 * @param list<int> $songIds
	 * @return array<string, mixed>|null
	 */
	public function batchDeleteSongs(IUser $user, int $libraryId, array $songIds, bool $deleteFiles = true): ?LibraryData {
		$targetLibraryId = $this->libraryService->resolveWritableLibraryId($user->getUID(), $libraryId);
		if ($targetLibraryId === null) {
			return null;
		}
		if ($songIds === []) {
			return $this->getLibraryDataForResponse($user, $libraryId, $targetLibraryId);
		}

		try {
			if ($deleteFiles) {
				$userFolder = $this->rootFolder->getUserFolder($user->getUID());
				foreach ($songIds as $songId) {
					$songId = (int)$songId;
					$songRecord = $this->internalSongMapper->findById($songId);
					$files = $this->internalSongFileMapper->findAllForSong($songId);
					foreach ($files as $file) {
						try {
							$nodes = $userFolder->getById($file->fileId);
							if (!empty($nodes)) {
								$nodes[0]->delete();
							}
						} catch (\Throwable) {
						}
					}
					if ($songRecord !== null && $songRecord->folderId !== null && $songRecord->folderId > 0) {
						try {
							$fNodes = $userFolder->getById($songRecord->folderId);
							if (!empty($fNodes) && $fNodes[0] instanceof Folder && count($fNodes[0]->getDirectoryListing()) === 0) {
								$fNodes[0]->delete();
							}
						} catch (\Throwable) {
						}
					}
				}
			}
			foreach ($songIds as $songId) {
				$songId = (int)$songId;
				$song = $this->internalSongMapper->findById($songId);
				if ($song !== null) {
					$this->songHistoryService?->recordSnapshot($song, InternalSongHistory::ACTION_DELETED, $user->getUID());
				}
				$this->internalSongFileMapper->deleteAllForSong($songId);
				$this->internalSongBookmarkMapper?->deleteForSong($songId);
				$this->internalSongMapper->cleanupDeletedSongData($targetLibraryId, $songId);
				$this->internalSongMapper->delete($songId);
			}
			$this->libraryMapper->touch($targetLibraryId);

			return $this->getLibraryDataForResponse($user, $libraryId, $targetLibraryId);
		} catch (\Throwable $e) {
			$this->logger->error('Could not batch delete songs from SheetMusic library', [
				'exception' => $e,
				'libraryId' => $libraryId,
				'songIds' => $songIds,
			]);

			throw $e;
		}
	}

	/**
	 * Merge song $droppedId into song $keepId.
	 *
	 * All entity relations, files, bookmarks, and audio files from $droppedId
	 * are re-pointed to $keepId (with de-duplication for relation tables).
	 * The Songs row for $keepId is then overwritten with the fields supplied
	 * in $merged. The $droppedId Songs row is deleted.
	 *
	 * @param array{
	 *     title: string,
	 *     composerIds?: list<int>,
	 *     bookIds?: list<int>,
	 *     collectionIds?: list<int>,
	 *     artistIds?: list<int>,
	 *     genreIds?: list<int>,
	 *     keyIds?: list<int>,
	 *     customGroupIds?: list<int>,
	 *     yearIds?: list<int>,
	 *     signatureIds?: list<int>,
	 *     sourceTypeIds?: list<int>,
	 *     stars?: int,
	 *     difficulty?: int,
	 *     duration?: int,
	 *     keywords?: string,
	 *     custom?: string,
	 *     custom2?: string,
	 *     sortTitle?: string,
	 * } $merged
	 */
	public function mergeSong(IUser $user, int $libraryId, int $keepId, int $droppedId, array $merged): ?LibraryData {
		$targetLibraryId = $this->libraryService->resolveWritableLibraryId($user->getUID(), $libraryId);
		if ($targetLibraryId === null) {
			return null;
		}
		try {
			$this->internalSongMapper->mergeSongs($targetLibraryId, $keepId, $droppedId);
			if (!empty($merged['title'])) {
				$this->updateSongFromData($user, $libraryId, ['id' => $keepId] + $merged);
			} else {
				$this->syncSongFilesAfterUpdate($user, $keepId, $targetLibraryId);
			}
			$this->libraryMapper->touch($targetLibraryId);

			return $this->getLibraryDataForResponse($user, $libraryId, $targetLibraryId);
		} catch (\Throwable $e) {
			$this->logger->error('Could not merge songs in SheetMusic library', [
				'exception' => $e,
				'libraryId' => $libraryId,
				'keepId' => $keepId,
				'droppedId' => $droppedId,
			]);

			throw $e;
		}
	}

	private function applySongMetadata(
		InternalSong $song,
		string $title,
		string $sortTitle,
		?int $stars,
		?int $difficulty,
		?int $duration,
		string $keywords,
		string $custom,
		string $opus,
		string $catalogNumber,
		string $songNumber,
		?array $midiCommands = null,
	): void {
		$song->title = $title;
		$song->sortTitle = $sortTitle !== '' ? $sortTitle : null;
		$song->rating = ($stars !== null && $stars > 0) ? $stars : null;
		$song->difficulty = ($difficulty !== null && $difficulty > 0) ? $difficulty : null;
		$song->duration = ($duration !== null && $duration > 0) ? $duration : null;
		$song->keywords = $keywords !== '' ? $keywords : null;
		$song->notes = $custom !== '' ? $custom : null;
		$song->opus = $opus !== '' ? $opus : null;
		$song->catalogNumber = $catalogNumber !== '' ? $catalogNumber : null;
		$song->songNumber = $songNumber !== '' ? $songNumber : null;
		if ($midiCommands !== null) {
			$sanitized = InternalSong::sanitizeMidiCommands($midiCommands);
			$song->midiCommandsJson = $sanitized !== [] ? (string)json_encode($sanitized) : null;
		}
	}

	/**
	 * Resolve conflicts for keeping two separate songs.
	 * Detaches requested files, updates metadata for both songs, and verifies via LibraryIntegrityService
	 * that no duplicate physical paths or naming rule conflicts remain between them.
	 */
	public function resolveBothSongs(IUser $user, int $libraryId, array $songAData, array $songBData): LibraryData|array|null {
		$songAId = (int)($songAData['id'] ?? 0);
		$songBId = (int)($songBData['id'] ?? 0);
		if ($songAId <= 0 || $songBId <= 0) {
			return ['error' => 'Invalid song IDs provided for conflict resolution.'];
		}

		try {
			// 1. Detach files requested for Song A & B
			$this->detachRequestedFiles($user, $libraryId, $songAId, $songAData);
			$this->detachRequestedFiles($user, $libraryId, $songBId, $songBData);

			// 2. Update Song A & B metadata
			$this->updateSongFromData($user, $libraryId, $songAData);
			$this->updateSongFromData($user, $libraryId, $songBData);

			// 3. Server-side audit check: Verify that no duplicate file path issues remain between song A & song B
			if ($this->libraryIntegrityService !== null) {
				$issues = $this->libraryIntegrityService->checkIntegrity($libraryId, $user->getUID());
				foreach ($issues as $issue) {
					if ($issue->type === IntegrityIssue::TYPE_DUPLICATE_FILE_PATH) {
						$issueSongIds = $issue->details['songIds'] ?? [];
						if (in_array($songAId, $issueSongIds, true) && in_array($songBId, $issueSongIds, true)) {
							return ['error' => 'Conflict cannot be resolved: Song A and Song B still share the same physical file or path in storage. Adapt titles or detach shared files.'];
						}
					}
				}
			}

			return $this->getSongs($user, $libraryId);
		} catch (\Throwable $e) {
			$this->logger->error('Could not resolve both songs in SheetMusic library', [
				'exception' => $e,
				'libraryId' => $libraryId,
				'songAId' => $songAId,
				'songBId' => $songBId,
			]);

			throw $e;
		}
	}

	/**
	 * @param array<string, mixed> $songData
	 */
	private function detachRequestedFiles(IUser $user, int $libraryId, int $songId, array $songData): void {
		if (!empty($songData['detachFileIds']) && is_array($songData['detachFileIds'])) {
			foreach ($songData['detachFileIds'] as $fileId) {
				$this->songFileService->deleteSongFile($user, $libraryId, $songId, (int)$fileId);
			}
		}
	}

	/**
	 * @param array<string, mixed> $songData
	 */
	private function updateSongFromData(IUser $user, int $libraryId, array $songData): void {
		$songId = (int)($songData['id'] ?? 0);
		$bookmarks = array_key_exists('bookmarks', $songData) && is_array($songData['bookmarks'])
			? $songData['bookmarks']
			: array_map(
				static fn (InternalSongBookmark $b): array => [
					'id' => $b->id,
					'name' => $b->name,
					'pageNum' => $b->pageNum,
					'endPage' => $b->endPage,
					'position' => $b->position,
					'showInLibrary' => $b->showInLibrary ? 1 : 0,
				],
				$this->internalSongBookmarkMapper !== null ? $this->internalSongBookmarkMapper->findForSong($songId) : [],
			);
		$this->updateSong(
			$user,
			$songId,
			$libraryId,
			(string)($songData['title'] ?? ''),
			array_map('intval', $songData['composerIds'] ?? []),
			array_map('intval', $songData['bookIds'] ?? []),
			array_map('intval', $songData['collectionIds'] ?? []),
			array_map('intval', $songData['artistIds'] ?? []),
			array_map('intval', $songData['genreIds'] ?? []),
			array_map('intval', $songData['keyIds'] ?? []),
			array_map('intval', $songData['customGroupIds'] ?? []),
			array_map('intval', $songData['yearIds'] ?? []),
			array_map('intval', $songData['signatureIds'] ?? []),
			array_map('intval', $songData['sourceTypeIds'] ?? []),
			isset($songData['stars']) && (int)$songData['stars'] > 0 ? (int)$songData['stars'] : null,
			isset($songData['difficulty']) && (int)$songData['difficulty'] > 0 ? (int)$songData['difficulty'] : null,
			isset($songData['duration']) && (int)$songData['duration'] > 0 ? (int)$songData['duration'] : null,
			(string)($songData['keywords'] ?? ''),
			(string)($songData['custom'] ?? ''),
			(string)($songData['custom2'] ?? ''),
			(string)($songData['sortTitle'] ?? ''),
			$bookmarks,
			$songData['audioFiles'] ?? [],
			(string)($songData['opus'] ?? ''),
			(string)($songData['catalogNumber'] ?? ''),
			(string)($songData['songNumber'] ?? ''),
			array_map('intval', $songData['instrumentIds'] ?? []),
			array_map('intval', $songData['arrangerIds'] ?? []),
			null,
			isset($songData['bookNumbers']) && is_array($songData['bookNumbers']) ? $songData['bookNumbers'] : null,
		);
	}

	/**
	 * Persist optional extended orchestra & reference audio attributes without clobbering
	 * omitted fields on partial updates.
	 *
	 * @param array<mixed>|null $referenceAudioLinks
	 */
	private function syncExtendedAttributes(
		int $songId,
		?string $publisher,
		?string $proId,
		?string $medleyContents,
		?array $referenceAudioLinks,
	): void {
		if ($this->internalSongAttributeMapper === null) {
			return;
		}
		$scalarAttrs = [
			SongReferenceLinks::ATTR_PUBLISHER => $publisher,
			SongReferenceLinks::ATTR_PRO_ID => $proId,
			SongReferenceLinks::ATTR_MEDLEY_CONTENTS => $medleyContents,
		];
		foreach ($scalarAttrs as $key => $value) {
			if ($value === null) {
				continue;
			}
			$trimmed = trim($value);
			if ($trimmed === '') {
				$this->internalSongAttributeMapper->removeAttribute($songId, $key);
			} else {
				$this->internalSongAttributeMapper->setAttribute($songId, $key, $trimmed);
			}
		}
		if ($referenceAudioLinks !== null) {
			$sanitized = SongReferenceLinks::sanitizeList($referenceAudioLinks);
			if ($sanitized === []) {
				$this->internalSongAttributeMapper->removeAttribute($songId, SongReferenceLinks::ATTR_REFERENCE_AUDIO_LINKS);
			} else {
				$this->internalSongAttributeMapper->setAttribute(
					$songId,
					SongReferenceLinks::ATTR_REFERENCE_AUDIO_LINKS,
					json_encode($sanitized, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
				);
			}
		}
	}

	/**
	 * @param array<int|string, mixed>|null $bookNumbers
	 * @return array<int, ?string>|null
	 */
	private function normalizeBookNumbersMap(?array $bookNumbers): ?array {
		if ($bookNumbers === null) {
			return null;
		}
		$clean = [];
		foreach ($bookNumbers as $bookId => $num) {
			$intBookId = (int)$bookId;
			if ($intBookId <= 0) {
				continue;
			}
			$str = $num !== null ? trim((string)$num) : '';
			$clean[$intBookId] = $str !== '' ? $str : null;
		}
		return $clean;
	}

	/**
	 * Resolve the primary book number (for MobileSheets sync / legacy song_number column).
	 * If a song has no books, it has no song number.
	 *
	 * @param array<int|string> $bookIds
	 * @param array<int, ?string>|null $bookNumbers
	 */
	private function resolvePrimaryBookNumber(array $bookIds, ?array $bookNumbers, string $fallbackSongNumber): string {
		$intBookIds = array_values(array_filter(array_map('intval', $bookIds), static fn (int $id): bool => $id > 0));
		if ($intBookIds === []) {
			return '';
		}
		if ($bookNumbers !== null) {
			foreach ($intBookIds as $bid) {
				$num = $bookNumbers[$bid] ?? null;
				if ($num !== null && $num !== '') {
					return $num;
				}
			}
			return '';
		}
		return trim($fallbackSongNumber);
	}

	/**
	 * Associate a song with multiple entity types. Skips null entries.
	 * Supports both a plain list of IDs or an update spec with action ('add', 'remove', 'replace') and ids.
	 *
	 * @param array<string, array<int|string>|array{action: string, ids: array<int|string>}|null> $entitiesByType
	 * @param array<int, ?string>|null $bookNumbers
	 */
	private function setSongEntities(int $songId, array $entitiesByType, ?array $bookNumbers = null): void {
		foreach ($entitiesByType as $type => $spec) {
			if ($spec === null) {
				continue;
			}
			$typeStr = (string)$type;
			$entryNums = $typeStr === 'book' ? $bookNumbers : null;
			if (is_array($spec) && isset($spec['action'], $spec['ids']) && is_array($spec['ids'])) {
				$action = (string)$spec['action'];
				$targetIds = array_map('intval', $spec['ids']);
				if ($action === 'replace') {
					$this->internalEntityMapper->setSongEntitiesForType($songId, $typeStr, $targetIds, $entryNums);
				} elseif ($action === 'add' || $action === 'remove') {
					$currentIds = $this->internalEntityMapper->findEntityIdsForSong($songId, $typeStr);
					$newIds = $action === 'add'
						? array_values(array_unique(array_merge($currentIds, $targetIds)))
						: array_values(array_diff($currentIds, $targetIds));
					$this->internalEntityMapper->setSongEntitiesForType($songId, $typeStr, $newIds, $entryNums);
				}
			} else {
				$this->internalEntityMapper->setSongEntitiesForType($songId, $typeStr, array_map('intval', (array)$spec), $entryNums);
			}
		}
	}

	public function linkRelatedSongs(
		IUser $user,
		int $libraryId,
		int $songId,
		int $relatedSongId,
		?string $clusterId = null,
	): ?LibraryData {
		if ($songId <= 0 || $relatedSongId <= 0 || $songId === $relatedSongId) {
			return null;
		}

		$targetLibraryId = $this->libraryService->resolveWritableLibraryId($user->getUID(), $libraryId);
		if ($targetLibraryId === null) {
			return null;
		}

		$songA = $this->internalSongMapper->findById($songId);
		$songB = $this->internalSongMapper->findById($relatedSongId);
		if ($songA === null || $songB === null
			|| $songA->libraryId !== $targetLibraryId || $songB->libraryId !== $targetLibraryId
			|| $songA->deletedAt !== null || $songB->deletedAt !== null
		) {
			return null;
		}

		$this->internalSongMapper->linkSongsInCluster($targetLibraryId, $songId, $relatedSongId, $clusterId);
		$this->libraryMapper->touch($targetLibraryId);

		return $this->getLibraryDataForResponse($user, $libraryId, $targetLibraryId);
	}

	/**
	 * Add multiple songs into a new cluster (when $clusterId is null) or an existing cluster.
	 *
	 * @param list<int> $songIds
	 */
	public function batchClusterSongs(
		IUser $user,
		int $libraryId,
		array $songIds,
		?string $clusterId = null,
	): ?LibraryData {
		$resolvedCluster = ($clusterId !== null && trim($clusterId) !== '') ? trim($clusterId) : null;
		$uniqueIds = array_values(array_unique(array_filter(
			array_map(static fn ($id): int => (int)$id, $songIds),
			static fn (int $id): bool => $id > 0,
		)));
		$minRequired = $resolvedCluster === null ? 2 : 1;
		if (count($uniqueIds) < $minRequired) {
			return null;
		}

		$targetLibraryId = $this->libraryService->resolveWritableLibraryId($user->getUID(), $libraryId);
		if ($targetLibraryId === null) {
			return null;
		}

		foreach ($uniqueIds as $songId) {
			$song = $this->internalSongMapper->findById($songId);
			if ($song === null || $song->libraryId !== $targetLibraryId || $song->deletedAt !== null) {
				return null;
			}
		}

		$this->internalSongMapper->addSongsToCluster($targetLibraryId, $uniqueIds, $resolvedCluster);
		$this->libraryMapper->touch($targetLibraryId);

		return $this->getLibraryDataForResponse($user, $libraryId, $targetLibraryId);
	}

	public function unlinkRelatedSongs(
		IUser $user,
		int $libraryId,
		int $songId,
		int $relatedSongId,
		?string $clusterId = null,
	): ?LibraryData {
		if ($songId <= 0 || $relatedSongId <= 0) {
			return null;
		}

		$targetLibraryId = $this->libraryService->resolveWritableLibraryId($user->getUID(), $libraryId);
		if ($targetLibraryId === null) {
			return null;
		}

		$songA = $this->internalSongMapper->findById($songId);
		if ($songA === null || $songA->libraryId !== $targetLibraryId || $songA->deletedAt !== null) {
			return null;
		}

		$this->internalSongMapper->unlinkSongsInCluster($songId, $relatedSongId, $clusterId);
		$this->libraryMapper->touch($targetLibraryId);

		return $this->getLibraryDataForResponse($user, $libraryId, $targetLibraryId);
	}

	public function setBookmarkPageForFile(
		IUser $user,
		int $libraryId,
		int $songId,
		int $bookmarkId,
		int $songFileId,
		?int $pageNum,
		?int $endPage = null,
	): ?LibraryData {
		$targetLibraryId = $this->libraryService->resolveWritableLibraryId($user->getUID(), $libraryId);
		if ($targetLibraryId === null || $this->internalSongBookmarkMapper === null) {
			return null;
		}

		$song = $this->internalSongMapper->findById($songId);
		if ($song === null || $song->libraryId !== $targetLibraryId) {
			return null;
		}

		$bookmark = $this->internalSongBookmarkMapper->findById($bookmarkId);
		if ($bookmark === null || $bookmark->songId !== $songId) {
			return null;
		}

		$file = $this->internalSongFileMapper->findById($songFileId);
		if ($file === null || $file->songId !== $songId) {
			return null;
		}

		$this->internalSongBookmarkMapper->setBookmarkPageForFile($bookmarkId, $songFileId, $pageNum, $endPage);
		$this->libraryMapper->touch($targetLibraryId);

		return $this->getLibraryDataForResponse($user, $libraryId, $targetLibraryId);
	}

	private function getLibraryDataForResponse(IUser $user, int $libraryId, int $targetLibraryId): LibraryData {
		return $this->getSongs($user, $libraryId)
			?? $this->internalSongMapper->findLibraryData($targetLibraryId, $user);
	}
}
