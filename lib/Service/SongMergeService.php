<?php

declare(strict_types=1);

namespace OCA\SheetMusic\Service;

use OCA\SheetMusic\Db\InternalSongMapper;
use OCA\SheetMusic\Db\LibraryMapper;
use OCP\IUser;
use Psr\Log\LoggerInterface;

/**
 * Coordinates merging two songs and resolving duplicate-song conflicts while keeping both.
 */
class SongMergeService {
	public function __construct(
		private LibraryService $libraryService,
		private SongFileService $songFileService,
		private InternalSongMapper $internalSongMapper,
		private LibraryMapper $libraryMapper,
		private LoggerInterface $logger,
		private ?LibraryIntegrityService $libraryIntegrityService = null,
	) {
	}

	/**
	 * @param array<string, mixed> $merged
	 * @param callable(IUser, int, array<string, mixed>): void $updateSongFromData
	 * @param callable(IUser, int, int): void $syncSongFilesAfterUpdate
	 */
	public function mergeSong(
		IUser $user,
		int $libraryId,
		int $keepId,
		int $droppedId,
		array $merged,
		callable $updateSongFromData,
		callable $syncSongFilesAfterUpdate,
	): ?int {
		$targetLibraryId = $this->libraryService->resolveWritableLibraryId($user->getUID(), $libraryId);
		if ($targetLibraryId === null) {
			return null;
		}
		try {
			$this->internalSongMapper->mergeSongs($targetLibraryId, $keepId, $droppedId);
			if (!empty($merged['title'])) {
				$updateSongFromData($user, $libraryId, ['id' => $keepId] + $merged);
			} else {
				$syncSongFilesAfterUpdate($user, $keepId, $targetLibraryId);
			}
			$this->libraryMapper->touch($targetLibraryId);

			return $targetLibraryId;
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

	/**
	 * @param array<string, mixed> $songAData
	 * @param array<string, mixed> $songBData
	 * @param callable(IUser, int, array<string, mixed>): void $updateSongFromData
	 * @return array{error: string}|null Returns an error array on conflict/invalid input, or null on success.
	 */
	public function resolveBothSongs(
		IUser $user,
		int $libraryId,
		array $songAData,
		array $songBData,
		callable $updateSongFromData,
	): ?array {
		$songAId = (int)($songAData['id'] ?? 0);
		$songBId = (int)($songBData['id'] ?? 0);
		if ($songAId <= 0 || $songBId <= 0) {
			return ['error' => 'Invalid song IDs provided for conflict resolution.'];
		}

		try {
			$this->detachRequestedFiles($user, $libraryId, $songAId, $songAData);
			$this->detachRequestedFiles($user, $libraryId, $songBId, $songBData);

			$updateSongFromData($user, $libraryId, $songAData);
			$updateSongFromData($user, $libraryId, $songBData);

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

			return null;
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
}
