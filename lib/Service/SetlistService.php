<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Service;

use OCA\SheetMusic\Db\InternalEntity;
use OCA\SheetMusic\Db\InternalEntityMapper;
use OCA\SheetMusic\Db\InternalSetlistFile;
use OCA\SheetMusic\Db\InternalSetlistFileMapper;
use OCA\SheetMusic\Db\InternalSetlistItem;
use OCA\SheetMusic\Db\InternalSetlistItemMapper;
use OCA\SheetMusic\Db\InternalSongBookmarkMapper;
use OCA\SheetMusic\Db\InternalSongMapper;
use OCA\SheetMusic\Db\LibraryMapper;
use OCA\SheetMusic\Util\SongSortingUtil;
use OCP\Files\IRootFolder;
use OCP\IUser;
use Psr\Log\LoggerInterface;

class SetlistService {
	public const SETLISTS_DIR = 'SetLists';
	/** @var list<string> */
	public const ALLOWED_FILE_EXTENSIONS = ['pdf', 'docx', 'xlsx'];

	public function __construct(
		private LibraryMapper $libraryMapper,
		private InternalEntityMapper $internalEntityMapper,
		private InternalSetlistItemMapper $internalSetlistItemMapper,
		private InternalSongMapper $internalSongMapper,
		private InternalSongBookmarkMapper $internalSongBookmarkMapper,
		private LoggerInterface $logger,
		private ?LibraryService $libraryService = null,
		private ?InternalSetlistFileMapper $internalSetlistFileMapper = null,
		private ?IRootFolder $rootFolder = null,
		private ?SublibraryService $sublibraryService = null,
		private ?EntityMetadataStore $entityMetadataStore = null,
		private ?SetlistFileService $setlistFileService = null,
		private ?SetlistQueryService $setlistQueryService = null,
	) {
	}

	private function fileService(): SetlistFileService {
		return $this->setlistFileService ??= new SetlistFileService(
			$this->libraryMapper,
			$this->internalEntityMapper,
			$this->logger,
			$this->internalSetlistFileMapper,
			$this->rootFolder,
		);
	}

	private function queryService(): SetlistQueryService {
		return $this->setlistQueryService ??= new SetlistQueryService(
			$this->internalEntityMapper,
			$this->internalSetlistItemMapper,
			$this->internalSetlistFileMapper,
			$this->sublibraryService,
			$this->entityMetadataStore,
		);
	}

	/**
	 * @return list<array<string, mixed>>|null
	 */
	public function getSetlists(IUser $user, int $libraryId): ?array {
		$library = $this->findUserLibrary($user, $libraryId);
		if ($library === null) {
			return null;
		}
		$canWrite = $this->libraryService === null
			|| $this->libraryService->canWriteLibrary($user->getUID(), $library);

		return $this->queryService()->listSetlists($libraryId, $this->resolveTargetLibraryId($libraryId), $canWrite);
	}

	/**
	 * @return list<array<string, mixed>>
	 */
	public function getSetlistsForPublicToken(int $libraryId): array {
		return $this->queryService()->listSetlists($libraryId, $this->resolveTargetLibraryId($libraryId), false);
	}

	/**
	 * @return array<string, mixed>|null
	 */
	public function getSetlistForPublicToken(int $libraryId, int $id): ?array {
		$setlist = $this->findActiveSetlist($libraryId, $id);
		if ($setlist === null) {
			return null;
		}

		return $this->queryService()->getSetlistDetail($setlist, $libraryId, $this->resolveTargetLibraryId($libraryId), $id, false);
	}

	/**
	 * @return array<string, mixed>|null
	 */
	public function getSetlist(IUser $user, int $libraryId, int $id): ?array {
		$library = $this->findUserLibrary($user, $libraryId);
		if ($library === null) {
			return null;
		}
		$canWrite = $this->libraryService === null
			|| $this->libraryService->canWriteLibrary($user->getUID(), $library);

		$setlist = $this->findActiveSetlist($libraryId, $id);
		if ($setlist === null) {
			return null;
		}

		return $this->queryService()->getSetlistDetail($setlist, $libraryId, $this->resolveTargetLibraryId($libraryId), $id, $canWrite);
	}

	/**
	 * Update draft visibility and/or linked physical binder/book for a setlist.
	 *
	 * @return array{isDraft: bool, referenceBookId: ?int}|null
	 */
	public function updateSetlistMeta(
		IUser $user,
		int $libraryId,
		int $id,
		?bool $isDraft = null,
		?int $referenceBookId = null,
		bool $clearReferenceBook = false,
	): ?array {
		$library = $this->findUserLibrary($user, $libraryId);
		if ($library === null) {
			return null;
		}
		if ($this->libraryService !== null && !$this->libraryService->canWriteLibrary($user->getUID(), $library)) {
			return null;
		}
		$setlist = $this->findActiveSetlist($libraryId, $id);
		if ($setlist === null || $this->entityMetadataStore === null) {
			return null;
		}
		$targetLibraryId = $this->resolveTargetLibraryId($libraryId);
		return $this->entityMetadataStore->updateSetlistMeta(
			$targetLibraryId,
			$id,
			$isDraft,
			$referenceBookId,
			$clearReferenceBook,
		);
	}

	public function createSetlist(IUser $user, int $libraryId, string $name): ?InternalEntity {
		$name = trim($name);
		if ($name === '' || $this->findUserWritableLibrary($user, $libraryId) === null) {
			return null;
		}

		$targetLibraryId = $this->resolveTargetLibraryId($libraryId);
		$now = time();
		$setlist = new InternalEntity(
			id: null,
			uuid: InternalEntity::generateUuid(),
			libraryId: $targetLibraryId,
			type: 'setlist',
			name: $name,
			sortBy: SongSortingUtil::MODE_MANUAL,
			ascending: 1,
			createdAt: $now,
			updatedAt: $now,
		);

		$created = $this->internalEntityMapper->insert($setlist);
		$this->libraryMapper->touch($targetLibraryId);

		return $created;
	}

	public function updateSetlist(
		IUser $user,
		int $libraryId,
		int $id,
		?string $name = null,
		?int $sortBy = null,
		?int $ascending = null,
	): ?InternalEntity {
		if ($this->findUserWritableLibrary($user, $libraryId) === null) {
			return null;
		}

		$setlist = $this->findActiveSetlist($libraryId, $id);
		if ($setlist === null) {
			return null;
		}

		$changed = false;
		if ($name !== null) {
			$name = trim($name);
			if ($name !== '' && $name !== $setlist->name) {
				$setlist->name = $name;
				$changed = true;
			}
		}

		if ($sortBy !== null && $sortBy !== $setlist->sortBy) {
			$setlist->sortBy = $sortBy;
			$changed = true;
		}

		if ($ascending !== null && $ascending !== $setlist->ascending) {
			$setlist->ascending = $ascending;
			$changed = true;
		}

		if ($changed) {
			$targetLibraryId = $this->resolveTargetLibraryId($libraryId);
			$setlist->updatedAt = time();
			$this->internalEntityMapper->update($setlist);
			$this->libraryMapper->touch($targetLibraryId);
		}

		return $setlist;
	}

	public function deleteSetlist(IUser $user, int $libraryId, int $id): bool {
		if ($this->findUserWritableLibrary($user, $libraryId) === null) {
			return false;
		}

		$targetLibraryId = $this->resolveTargetLibraryId($libraryId);
		$setlist = $this->internalEntityMapper->findById($id);
		if ($setlist === null || $setlist->libraryId !== $targetLibraryId || $setlist->type !== 'setlist') {
			return false;
		}

		$this->internalSetlistItemMapper->deleteForSetlist($id);
		$this->internalSetlistFileMapper?->deleteForSetlist($id);
		$this->deleteSetlistStorageFolder($targetLibraryId, $id);
		$this->internalEntityMapper->delete($id);
		$this->libraryMapper->touch($targetLibraryId);

		return true;
	}

	public function addItem(
		IUser $user,
		int $libraryId,
		int $setlistId,
		int $songId,
		?int $bookmarkId = null,
		?int $position = null,
		?int $preferredFileId = null,
	): ?InternalSetlistItem {
		if ($this->findUserWritableLibrary($user, $libraryId) === null) {
			return null;
		}

		$setlist = $this->findActiveSetlist($libraryId, $setlistId);
		if ($setlist === null) {
			return null;
		}

		$targetLibraryId = $this->resolveTargetLibraryId($libraryId);
		$song = $this->internalSongMapper->findById($songId);
		if ($song === null || $song->libraryId !== $targetLibraryId || $song->deletedAt !== null) {
			return null;
		}

		if ($bookmarkId !== null) {
			$bm = $this->internalSongBookmarkMapper->findById($bookmarkId);
			if ($bm === null || $bm->songId !== $songId) {
				return null;
			}
		}

		if ($position === null) {
			$position = $this->internalSetlistItemMapper->getNextPosition($setlistId);
		}

		$now = time();
		$item = new InternalSetlistItem(
			id: null,
			setlistId: $setlistId,
			songId: $songId,
			bookmarkId: $bookmarkId,
			position: $position,
			createdAt: $now,
			updatedAt: $now,
			preferredFileId: ($preferredFileId !== null && $preferredFileId > 0) ? $preferredFileId : null,
		);

		$inserted = $this->internalSetlistItemMapper->insert($item);

		// Touch setlist and library
		$setlist->updatedAt = $now;
		$this->internalEntityMapper->update($setlist);
		$this->libraryMapper->touch($targetLibraryId);

		return $this->internalSetlistItemMapper->findById((int)$inserted->id);
	}

	public function updateItem(
		IUser $user,
		int $libraryId,
		int $setlistId,
		int $itemId,
		?int $bookmarkId = null,
		bool $hasBookmarkParam = true,
		?int $preferredFileId = null,
		bool $hasPreferredFileParam = false,
		?int $songId = null,
		bool $hasSongParam = false,
	): ?InternalSetlistItem {
		if ($this->findUserWritableLibrary($user, $libraryId) === null) {
			return null;
		}

		$setlist = $this->findActiveSetlist($libraryId, $setlistId);
		if ($setlist === null) {
			return null;
		}

		$item = $this->internalSetlistItemMapper->findById($itemId);
		if ($item === null || $item->setlistId !== $setlistId) {
			return null;
		}

		$changed = false;
		if ($hasSongParam && $songId !== null && $songId !== $item->songId) {
			$targetLibraryId = $this->resolveTargetLibraryId($libraryId);
			$newSong = $this->internalSongMapper->findById($songId);
			if ($newSong === null || $newSong->libraryId !== $targetLibraryId || $newSong->deletedAt !== null) {
				return null;
			}
			$item->songId = $songId;
			if (!$hasBookmarkParam) {
				$item->bookmarkId = null;
			}
			if (!$hasPreferredFileParam) {
				$item->preferredFileId = null;
			}
			$changed = true;
		}

		if ($hasBookmarkParam) {
			if ($bookmarkId !== null) {
				$bm = $this->internalSongBookmarkMapper->findById($bookmarkId);
				if ($bm === null || $bm->songId !== $item->songId) {
					return null;
				}
			}
			if ($item->bookmarkId !== $bookmarkId) {
				$item->bookmarkId = $bookmarkId;
				$changed = true;
			}
		}

		if ($hasPreferredFileParam) {
			$cleanPref = ($preferredFileId !== null && $preferredFileId > 0) ? $preferredFileId : null;
			if ($item->preferredFileId !== $cleanPref) {
				$item->preferredFileId = $cleanPref;
				$changed = true;
			}
		}

		if ($changed) {
			$targetLibraryId = $this->resolveTargetLibraryId($libraryId);
			$now = time();
			$item->updatedAt = $now;
			$this->internalSetlistItemMapper->update($item);

			// Touch setlist and library
			$setlist->updatedAt = $now;
			$this->internalEntityMapper->update($setlist);
			$this->libraryMapper->touch($targetLibraryId);
		}

		return $this->internalSetlistItemMapper->findById($itemId);
	}

	public function removeItem(IUser $user, int $libraryId, int $setlistId, int $itemId): bool {
		if ($this->findUserWritableLibrary($user, $libraryId) === null) {
			return false;
		}

		$item = $this->internalSetlistItemMapper->findById($itemId);
		if ($item === null || $item->setlistId !== $setlistId) {
			return false;
		}

		$targetLibraryId = $this->resolveTargetLibraryId($libraryId);
		$this->internalSetlistItemMapper->delete($itemId);

		$now = time();
		$setlist = $this->internalEntityMapper->findById($setlistId);
		if ($setlist !== null) {
			$setlist->updatedAt = $now;
			$this->internalEntityMapper->update($setlist);
		}
		$this->libraryMapper->touch($targetLibraryId);

		return true;
	}

	/**
	 * @param list<int> $itemIds
	 */
	public function reorderItems(IUser $user, int $libraryId, int $setlistId, array $itemIds): bool {
		if ($this->findUserWritableLibrary($user, $libraryId) === null) {
			return false;
		}

		$targetLibraryId = $this->resolveTargetLibraryId($libraryId);
		$setlist = $this->internalEntityMapper->findById($setlistId);
		if ($setlist === null || $setlist->libraryId !== $targetLibraryId || $setlist->type !== 'setlist') {
			return false;
		}

		$this->internalSetlistItemMapper->reorder($setlistId, $itemIds);

		$now = time();
		$setlist->updatedAt = $now;
		$this->internalEntityMapper->update($setlist);
		$this->libraryMapper->touch($targetLibraryId);

		return true;
	}

	private function resolveTargetLibraryId(int $libraryId): int {
		if ($this->libraryService !== null) {
			return $this->libraryService->getTargetLibraryId($libraryId);
		}
		if ($this->sublibraryService !== null && $libraryId >= LibraryShareService::SUBLIBRARY_ID_OFFSET) {
			$sub = $this->sublibraryService->getSublibrary($libraryId - LibraryShareService::SUBLIBRARY_ID_OFFSET);
			if ($sub !== null) {
				return $sub->libraryId;
			}
		}
		return $libraryId;
	}

	private function findUserLibrary(IUser $user, int $libraryId): ?\OCA\SheetMusic\Db\InternalLibrary {
		if ($this->libraryService !== null) {
			return $this->libraryService->getAccessibleLibrary($user->getUID(), $libraryId);
		}
		return $this->libraryMapper->findForUser($user->getUID(), $libraryId);
	}

	private function findUserWritableLibrary(IUser $user, int $libraryId): ?\OCA\SheetMusic\Db\InternalLibrary {
		if ($this->libraryService !== null) {
			if (!$this->libraryService->canWriteLibrary($user->getUID(), $libraryId)) {
				return null;
			}
			return $this->libraryService->getAccessibleLibrary($user->getUID(), $libraryId);
		}
		return $this->libraryMapper->findForUser($user->getUID(), $libraryId);
	}

	private function findActiveSetlist(int $libraryId, int $setlistId): ?InternalEntity {
		$targetLibraryId = $this->resolveTargetLibraryId($libraryId);
		$setlist = $this->internalEntityMapper->findById($setlistId);
		if ($setlist === null || $setlist->libraryId !== $targetLibraryId || $setlist->type !== 'setlist' || $setlist->deletedAt !== null) {
			return null;
		}
		return $setlist;
	}

	/**
	 * @return list<InternalSetlistFile>|null
	 */
	public function getSetlistFiles(IUser $user, int $libraryId, int $setlistId): ?array {
		if ($this->findUserLibrary($user, $libraryId) === null) {
			return null;
		}
		if ($this->findActiveSetlist($libraryId, $setlistId) === null) {
			return null;
		}

		return $this->fileService()->listForSetlist($setlistId);
	}

	/**
	 * @return list<InternalSetlistFile>|null
	 */
	public function getSetlistFilesForPublicToken(int $libraryId, int $setlistId): ?array {
		if ($this->findActiveSetlist($libraryId, $setlistId) === null) {
			return null;
		}

		return $this->fileService()->listForSetlist($setlistId);
	}

	/**
	 * @param array<string, mixed>|null $fileInfo
	 */
	public function addSetlistFile(IUser $user, int $libraryId, int $setlistId, ?array $fileInfo): ?InternalSetlistFile {
		if ($this->internalSetlistFileMapper === null || $this->rootFolder === null) {
			throw new \RuntimeException('Setlist file storage is not configured');
		}
		if ($this->findUserWritableLibrary($user, $libraryId) === null) {
			return null;
		}
		$setlist = $this->findActiveSetlist($libraryId, $setlistId);
		if ($setlist === null) {
			return null;
		}

		return $this->fileService()->addUploadedFile($this->resolveTargetLibraryId($libraryId), $setlist, $setlistId, $fileInfo);
	}

	public function attachNextcloudSetlistFile(
		IUser $user,
		int $libraryId,
		int $setlistId,
		string $sourcePath,
		string $action = 'copy',
	): ?InternalSetlistFile {
		if ($this->internalSetlistFileMapper === null || $this->rootFolder === null) {
			throw new \RuntimeException('Setlist file storage is not configured');
		}
		if ($sourcePath === '') {
			throw new \InvalidArgumentException('Source path cannot be empty');
		}
		if (!in_array($action, ['copy', 'move'], true)) {
			throw new \InvalidArgumentException('Invalid action. Allowed actions: copy, move');
		}
		if ($this->findUserWritableLibrary($user, $libraryId) === null) {
			return null;
		}
		$setlist = $this->findActiveSetlist($libraryId, $setlistId);
		if ($setlist === null) {
			return null;
		}

		return $this->fileService()->attachNextcloudFile(
			$user,
			$this->resolveTargetLibraryId($libraryId),
			$setlist,
			$setlistId,
			$sourcePath,
			$action,
		);
	}

	/**
	 * @return array{file: InternalSetlistFile, content: string}|null
	 */
	public function getSetlistFileContent(IUser $user, int $libraryId, int $setlistId, int $fileId): ?array {
		if ($this->findUserLibrary($user, $libraryId) === null) {
			return null;
		}
		if ($this->findActiveSetlist($libraryId, $setlistId) === null) {
			return null;
		}
		return $this->fileService()->loadFileContent($this->resolveTargetLibraryId($libraryId), $setlistId, $fileId);
	}

	/**
	 * @return array{file: InternalSetlistFile, content: string}|null
	 */
	public function getSetlistFileContentForPublicToken(int $libraryId, int $setlistId, int $fileId): ?array {
		if ($this->findActiveSetlist($libraryId, $setlistId) === null) {
			return null;
		}
		return $this->fileService()->loadFileContent($this->resolveTargetLibraryId($libraryId), $setlistId, $fileId);
	}

	public function resolveSetlistFileOcId(
		IUser $user,
		int $libraryId,
		int $setlistId,
		int $fileId,
		bool $requireWrite = false,
	): ?int {
		$library = $requireWrite
			? $this->findUserWritableLibrary($user, $libraryId)
			: $this->findUserLibrary($user, $libraryId);
		if ($library === null || $this->findActiveSetlist($libraryId, $setlistId) === null) {
			return null;
		}
		return $this->fileService()->resolveOcFileId($this->resolveTargetLibraryId($libraryId), $setlistId, $fileId);
	}

	public function resolveSetlistFileOcIdForPublicToken(int $libraryId, int $setlistId, int $fileId): ?int {
		if ($this->findActiveSetlist($libraryId, $setlistId) === null) {
			return null;
		}
		return $this->fileService()->resolveOcFileId($this->resolveTargetLibraryId($libraryId), $setlistId, $fileId);
	}

	public function deleteSetlistFile(IUser $user, int $libraryId, int $setlistId, int $fileId): bool {
		if ($this->findUserWritableLibrary($user, $libraryId) === null) {
			return false;
		}
		$setlist = $this->findActiveSetlist($libraryId, $setlistId);
		if ($setlist === null) {
			return false;
		}

		return $this->fileService()->deleteFile($this->resolveTargetLibraryId($libraryId), $setlist, $setlistId, $fileId);
	}

	private function deleteSetlistStorageFolder(int $targetLibraryId, int $setlistId): void {
		$this->fileService()->deleteStorageFolder($targetLibraryId, $setlistId);
	}
}
