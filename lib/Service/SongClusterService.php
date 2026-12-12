<?php

declare(strict_types=1);

namespace OCA\SheetMusic\Service;

use OCA\SheetMusic\Db\InternalSongBookmarkMapper;
use OCA\SheetMusic\Db\InternalSongFileMapper;
use OCA\SheetMusic\Db\InternalSongMapper;
use OCA\SheetMusic\Db\LibraryMapper;
use OCP\IUser;

/**
 * Manages related-song cluster membership and per-file bookmark page mappings.
 */
class SongClusterService {
	public function __construct(
		private LibraryService $libraryService,
		private InternalSongMapper $internalSongMapper,
		private InternalSongFileMapper $internalSongFileMapper,
		private LibraryMapper $libraryMapper,
		private ?InternalSongBookmarkMapper $internalSongBookmarkMapper = null,
	) {
	}

	public function linkRelatedSongs(
		IUser $user,
		int $libraryId,
		int $songId,
		int $relatedSongId,
		?string $clusterId = null,
	): ?int {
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

		return $targetLibraryId;
	}

	/**
	 * @param list<int> $songIds
	 */
	public function batchClusterSongs(
		IUser $user,
		int $libraryId,
		array $songIds,
		?string $clusterId = null,
	): ?int {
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

		return $targetLibraryId;
	}

	public function unlinkRelatedSongs(
		IUser $user,
		int $libraryId,
		int $songId,
		int $relatedSongId,
		?string $clusterId = null,
	): ?int {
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

		return $targetLibraryId;
	}

	public function setBookmarkPageForFile(
		IUser $user,
		int $libraryId,
		int $songId,
		int $bookmarkId,
		int $songFileId,
		?int $pageNum,
		?int $endPage = null,
	): ?int {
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

		return $targetLibraryId;
	}
}
