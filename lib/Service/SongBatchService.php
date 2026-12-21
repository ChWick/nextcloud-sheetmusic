<?php

declare(strict_types=1);

namespace OCA\SheetMusic\Service;

use OCA\SheetMusic\Db\InternalSong;
use OCA\SheetMusic\Db\InternalSongBookmarkMapper;
use OCA\SheetMusic\Db\InternalSongFileMapper;
use OCA\SheetMusic\Db\InternalSongHistory;
use OCA\SheetMusic\Db\InternalSongMapper;
use OCA\SheetMusic\Db\LibraryMapper;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\IUser;
use Psr\Log\LoggerInterface;

/**
 * Handles batch update and batch deletion operations across multiple songs in a library.
 */
class SongBatchService {
	public function __construct(
		private LibraryService $libraryService,
		private SongFileService $songFileService,
		private InternalSongMapper $internalSongMapper,
		private InternalSongFileMapper $internalSongFileMapper,
		private LibraryMapper $libraryMapper,
		private IRootFolder $rootFolder,
		private LoggerInterface $logger,
		private ?SongHistoryService $songHistoryService = null,
		private ?InternalSongBookmarkMapper $internalSongBookmarkMapper = null,
	) {
	}

	/**
	 * @param list<int> $songIds
	 * @param array<string, mixed> $entityMap
	 * @param array<string, mixed>|null $scalars
	 * @param callable(InternalSong, string): void $recordInitialHistoryIfMissing
	 * @param callable(int, array<string, mixed>): void $setSongEntities
	 * @param callable(IUser, int, int, ?bool, ?string, ?Folder): void $syncSongFilesAfterUpdate
	 */
	public function batchUpdateSongs(
		IUser $user,
		int $libraryId,
		array $songIds,
		array $entityMap,
		?array $scalars,
		?string $progressId,
		callable $recordInitialHistoryIfMissing,
		callable $setSongEntities,
		callable $syncSongFilesAfterUpdate,
	): ?int {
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
			$cleanIds = array_values(array_map('intval', $songIds));
			$initialSongsById = $this->internalSongMapper->findByIds($cleanIds);

			foreach ($cleanIds as $index => $sid) {
				$current = $index + 1;
				$song = $initialSongsById[$sid] ?? null;
				if ($song === null || $song->libraryId !== $targetLibraryId) {
					continue;
				}
				if ($progressId !== null) {
					$detail = $song->title !== ''
						? "Updating song $current of $total: {$song->title}"
						: "Updating song $current of $total";
					$this->libraryService->updateProgress($progressId, 'batch-update', $current, $total, $detail);
				}
				$recordInitialHistoryIfMissing($song, $user->getUID());
				$setSongEntities($sid, $entityMap);
				$song = $this->internalSongMapper->findById($sid);
				if ($song !== null) {
					if (!empty($scalars)) {
						$this->applyBatchScalarUpdates($song, $scalars);
					}
					$song->updatedAt = time();
					$this->internalSongMapper->update($song);
					$this->songHistoryService?->recordSnapshot($song, InternalSongHistory::ACTION_UPDATED, $user->getUID());
				}
				$syncSongFilesAfterUpdate($user, $sid, $targetLibraryId, $autoPaths, $preset, $targetFolder);
			}
			$this->libraryMapper->touch($targetLibraryId);
			if ($progressId !== null) {
				$this->libraryService->updateProgress($progressId, 'finalizing', $total, $total, 'Finalizing…');
			}

			return $targetLibraryId;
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
	 * @param list<int> $songIds
	 */
	public function batchDeleteSongs(IUser $user, int $libraryId, array $songIds, bool $deleteFiles = true): ?int {
		$targetLibraryId = $this->libraryService->resolveWritableLibraryId($user->getUID(), $libraryId);
		if ($targetLibraryId === null) {
			return null;
		}
		if ($songIds === []) {
			return $targetLibraryId;
		}

		try {
			$cleanIds = array_values(array_unique(array_filter(
				array_map('intval', $songIds),
				static fn (int $id): bool => $id > 0,
			)));
			$songsById = $this->internalSongMapper->findByIds($cleanIds);

			if ($deleteFiles) {
				$filesBySongId = $this->internalSongFileMapper->findAllForSongs($cleanIds);
				$userFolder = $this->rootFolder->getUserFolder($user->getUID());
				foreach ($cleanIds as $songId) {
					$songRecord = $songsById[$songId] ?? null;
					if ($songRecord !== null && $songRecord->libraryId !== $targetLibraryId) {
						continue;
					}
					$files = $filesBySongId[$songId] ?? [];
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
			foreach ($cleanIds as $songId) {
				$song = $songsById[$songId] ?? null;
				if ($song !== null && $song->libraryId !== $targetLibraryId) {
					continue;
				}
				if ($song !== null) {
					$this->songHistoryService?->recordSnapshot($song, InternalSongHistory::ACTION_DELETED, $user->getUID());
				}
				$this->internalSongFileMapper->deleteAllForSong($songId);
				$this->internalSongBookmarkMapper?->deleteForSong($songId);
				$this->internalSongMapper->cleanupDeletedSongData($targetLibraryId, $songId);
				$this->internalSongMapper->delete($songId);
			}
			$this->libraryMapper->touch($targetLibraryId);

			return $targetLibraryId;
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
	 * Apply scalar field updates from a batch update payload onto an InternalSong.
	 *
	 * @param array<string, mixed> $scalars
	 */
	public function applyBatchScalarUpdates(InternalSong $song, array $scalars): void {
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
}
