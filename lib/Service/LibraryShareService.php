<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Service;

use OCA\SheetMusic\Db\InternalLibrary;
use OCA\SheetMusic\Db\InternalSublibrary;
use OCA\SheetMusic\Db\LibraryMapper;
use OCA\SheetMusic\Db\SublibraryMapper;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\IURLGenerator;
use OCP\IUserManager;
use OCP\Share\IManager as IShareManager;
use OCP\Share\IShare;
use Psr\Log\LoggerInterface;

class LibraryShareService {
	public const ACCESS_NONE = 'none';
	public const ACCESS_READ = 'read';
	public const ACCESS_WRITE = 'write';
	public const ACCESS_ADMIN = 'admin';

	public const SUBLIBRARY_ID_OFFSET = 1_000_000;

	public function __construct(
		private LibraryMapper $libraryMapper,
		private IRootFolder $rootFolder,
		private ?IShareManager $shareManager = null,
		private ?IUserManager $userManager = null,
		private ?IURLGenerator $urlGenerator = null,
		private ?LoggerInterface $logger = null,
		private ?SublibraryMapper $sublibraryMapper = null,
		private ?LibraryShareManagementService $shareManagementService = null,
		private ?LibraryPublicTokenResolver $publicTokenResolver = null,
	) {
	}

	private function shareManagement(): LibraryShareManagementService {
		return $this->shareManagementService ??= new LibraryShareManagementService(
			$this->libraryMapper,
			$this->shareManager,
			$this->userManager,
			$this->urlGenerator,
			$this->logger,
			$this->sublibraryMapper,
		);
	}

	private function tokenResolver(): LibraryPublicTokenResolver {
		return $this->publicTokenResolver ??= new LibraryPublicTokenResolver(
			$this->libraryMapper,
			$this->rootFolder,
			$this->shareManager,
			$this->sublibraryMapper,
		);
	}

	public function ensureSublibraryFolderId(InternalSublibrary $sublib, ?InternalLibrary $library = null): ?int {
		if ($sublib->folderId !== null && $sublib->folderId > 0) {
			return $sublib->folderId;
		}
		if ($sublib->id === null) {
			return null;
		}

		$lib = $library ?? $this->libraryMapper->findById($sublib->libraryId);
		if ($lib === null) {
			return null;
		}

		try {
			$libFolder = $this->getLibraryFolderNode($lib);
			if ($libFolder === null) {
				return null;
			}

			if (!$libFolder->nodeExists('SubLibraries')) {
				$libFolder->newFolder('SubLibraries');
			}
			$subDirNode = $libFolder->get('SubLibraries');
			if (!($subDirNode instanceof Folder)) {
				return null;
			}

			if (!$subDirNode->nodeExists($sublib->slug)) {
				$subDirNode->newFolder($sublib->slug);
			}
			$folderNode = $subDirNode->get($sublib->slug);
			if ($folderNode instanceof Folder) {
				$folderId = $folderNode->getId();
				$sublib->folderId = $folderId;
				$this->sublibraryMapper?->updateFolderId($sublib->id, $folderId);
				return $folderId;
			}
		} catch (\Throwable $e) {
			$this->logger?->warning('Failed to ensure sublibrary folder: ' . $e->getMessage(), [
				'exception' => $e,
				'sublibraryId' => $sublib->id,
			]);
		}

		return null;
	}

	public function getSublibraryFolderNode(InternalSublibrary $sublib, ?InternalLibrary $library = null): ?Folder {
		$lib = $library ?? $this->libraryMapper->findById($sublib->libraryId);
		if ($lib === null) {
			return null;
		}

		$folderId = $this->ensureSublibraryFolderId($sublib, $lib);
		if ($folderId === null) {
			return null;
		}

		try {
			$userFolder = $this->rootFolder->getUserFolder($lib->userId);
			$nodes = $userFolder->getById($folderId);
			if (!empty($nodes) && $nodes[0] instanceof Folder) {
				return $nodes[0];
			}
		} catch (\Throwable) {
			// Ignore
		}

		return null;
	}

	public function ensureLibraryFolderId(InternalLibrary $library): ?int {
		if ($library->folderId !== null && $library->folderId > 0) {
			return $library->folderId;
		}
		if ($library->id === null) {
			return null;
		}

		try {
			$userFolder = $this->rootFolder->getUserFolder($library->userId);
			$libPath = $library->folderPath();

			$node = null;
			if ($libPath === '') {
				$node = $userFolder;
			} elseif ($userFolder->nodeExists($libPath)) {
				$node = $userFolder->get($libPath);
			}

			if ($node !== null) {
				$folderNode = $node instanceof Folder ? $node : $node->getParent();
				if ($folderNode !== null) {
					$folderId = $folderNode->getId();
					$library->folderId = $folderId;
					$this->libraryMapper->updateFolderId($library->id, $folderId);
					return $folderId;
				}
			}
		} catch (\Throwable $e) {
			$this->logger?->warning('Failed to resolve folderId for library: ' . $e->getMessage(), [
				'exception' => $e,
				'libraryId' => $library->id,
			]);
		}

		return null;
	}

	public function getAccess(string $userId, int|InternalLibrary $library): string {
		if (is_int($library) && $library >= self::SUBLIBRARY_ID_OFFSET) {
			$sublibId = $library - self::SUBLIBRARY_ID_OFFSET;
			$sublib = $this->sublibraryMapper?->findById($sublibId);
			if ($sublib === null) {
				return self::ACCESS_NONE;
			}
			$parentLib = $this->libraryMapper->findById($sublib->libraryId);
			if ($parentLib === null) {
				return self::ACCESS_NONE;
			}
			if ($parentLib->userId === $userId) {
				return self::ACCESS_ADMIN;
			}
			$folderId = $this->ensureSublibraryFolderId($sublib, $parentLib);
			if ($folderId === null) {
				return self::ACCESS_NONE;
			}
			try {
				$userFolder = $this->rootFolder->getUserFolder($userId);
				$nodes = $userFolder->getById($folderId);
				if (empty($nodes) || !$nodes[0]->isReadable()) {
					return self::ACCESS_NONE;
				}
				$node = $nodes[0];
				if ($node->isUpdateable() && $node->isCreatable()) {
					return self::ACCESS_WRITE;
				}
				return self::ACCESS_READ;
			} catch (\Throwable) {
				return self::ACCESS_NONE;
			}
		}

		if ($library instanceof InternalLibrary && $library->sublibraryId !== null) {
			if ($library->userId === $userId) {
				return self::ACCESS_ADMIN;
			}
			$folderId = $library->folderId;
			if ($folderId === null && $this->sublibraryMapper !== null) {
				$sub = $this->sublibraryMapper->findById($library->sublibraryId);
				$folderId = $sub ? $this->ensureSublibraryFolderId($sub, $library) : null;
			}
			if ($folderId === null) {
				return self::ACCESS_NONE;
			}
			try {
				$userFolder = $this->rootFolder->getUserFolder($userId);
				$nodes = $userFolder->getById($folderId);
				if (empty($nodes) || !$nodes[0]->isReadable()) {
					return self::ACCESS_NONE;
				}
				$node = $nodes[0];
				if ($node->isUpdateable() && $node->isCreatable()) {
					return self::ACCESS_WRITE;
				}
				return self::ACCESS_READ;
			} catch (\Throwable) {
				return self::ACCESS_NONE;
			}
		}

		$lib = is_int($library) ? $this->libraryMapper->findById($library) : $library;
		if ($lib === null || $lib->id === null) {
			return self::ACCESS_NONE;
		}

		// Owner has full admin access
		if ($lib->userId === $userId) {
			return self::ACCESS_ADMIN;
		}

		$folderId = $this->ensureLibraryFolderId($lib);
		if ($folderId === null) {
			return self::ACCESS_NONE;
		}

		try {
			$userFolder = $this->rootFolder->getUserFolder($userId);
			$nodes = $userFolder->getById($folderId);
			if (empty($nodes)) {
				return self::ACCESS_NONE;
			}
			$node = $nodes[0];
			if (!$node->isReadable()) {
				return self::ACCESS_NONE;
			}
			if ($node->isUpdateable() && $node->isCreatable()) {
				return self::ACCESS_WRITE;
			}
			return self::ACCESS_READ;
		} catch (\Throwable) {
			return self::ACCESS_NONE;
		}
	}

	public function canRead(string $userId, int|InternalLibrary $library): bool {
		$access = $this->getAccess($userId, $library);
		return $access !== self::ACCESS_NONE;
	}

	public function canWrite(string $userId, int|InternalLibrary $library): bool {
		$access = $this->getAccess($userId, $library);
		return $access === self::ACCESS_WRITE || $access === self::ACCESS_ADMIN;
	}

	public function isOwner(string $userId, int|InternalLibrary $library): bool {
		$access = $this->getAccess($userId, $library);
		return $access === self::ACCESS_ADMIN;
	}

	public function getParentLibraryId(int $libraryId): int {
		if ($libraryId >= self::SUBLIBRARY_ID_OFFSET && $this->sublibraryMapper !== null) {
			$sublib = $this->sublibraryMapper->findById($libraryId - self::SUBLIBRARY_ID_OFFSET);
			if ($sublib !== null) {
				return (int)$sublib->libraryId;
			}
		}
		return $libraryId;
	}

	private function buildSublibraryLibrary(
		InternalLibrary $parentLib,
		InternalSublibrary $sub,
		string $path,
		int $folderId,
		bool $isShared,
		string $ownerId,
		string $permission,
		bool $canWrite,
	): InternalLibrary {
		$shared = clone $parentLib;
		$shared->id = self::SUBLIBRARY_ID_OFFSET + (int)$sub->id;
		$shared->path = $path;
		$shared->sublibraryId = $sub->id;
		$shared->sublibraryName = $sub->name;
		$shared->folderId = $folderId;
		$shared->isShared = $isShared;
		$shared->ownerId = $ownerId;
		$shared->ownerDisplayName = $this->getDisplayName($ownerId);
		$shared->permission = $permission;
		$shared->canWrite = $canWrite;
		return $shared;
	}

	public function getAccessibleLibrary(string $userId, int $libraryId): ?InternalLibrary {
		if ($libraryId >= self::SUBLIBRARY_ID_OFFSET) {
			$sublibId = $libraryId - self::SUBLIBRARY_ID_OFFSET;
			$sublib = $this->sublibraryMapper?->findById($sublibId);
			if ($sublib === null) {
				return null;
			}
			$lib = $this->libraryMapper->findById($sublib->libraryId);
			if ($lib === null) {
				return null;
			}

			if ($lib->userId === $userId) {
				$this->ensureSublibraryFolderId($sublib, $lib);
				return $this->buildSublibraryLibrary(
					$lib,
					$sublib,
					$lib->path . ' / ' . $sublib->name,
					(int)$sublib->folderId,
					false,
					$userId,
					self::ACCESS_ADMIN,
					true,
				);
			}

			$folderId = $this->ensureSublibraryFolderId($sublib, $lib);
			if ($folderId === null) {
				return null;
			}

			try {
				$userFolder = $this->rootFolder->getUserFolder($userId);
				$nodes = $userFolder->getById($folderId);
				if (empty($nodes) || !$nodes[0]->isReadable()) {
					return null;
				}
				$node = $nodes[0];
				$canWrite = $node->isUpdateable() && $node->isCreatable();
				$rel = $userFolder->getRelativePath($node->getPath());

				return $this->buildSublibraryLibrary(
					$lib,
					$sublib,
					'/' . ltrim($rel, '/'),
					$folderId,
					true,
					$lib->userId,
					$canWrite ? self::ACCESS_WRITE : self::ACCESS_READ,
					$canWrite,
				);
			} catch (\Throwable) {
				return null;
			}
		}

		$lib = $this->libraryMapper->findById($libraryId);
		if ($lib === null) {
			return null;
		}

		$access = $this->getAccess($userId, $lib);
		if ($access === self::ACCESS_NONE) {
			return null;
		}

		if ($lib->userId === $userId) {
			$lib->isShared = false;
			$lib->ownerId = $userId;
			$lib->ownerDisplayName = $this->getDisplayName($userId);
			$lib->permission = self::ACCESS_ADMIN;
			$lib->canWrite = true;
			$this->ensureLibraryFolderId($lib);
			return $lib;
		}

		$shared = clone $lib;
		$shared->isShared = true;
		$shared->ownerId = $lib->userId;
		$shared->ownerDisplayName = $this->getDisplayName($lib->userId);
		$shared->permission = $access;
		$shared->canWrite = ($access === self::ACCESS_WRITE);

		try {
			$userFolder = $this->rootFolder->getUserFolder($userId);
			$folderId = $this->ensureLibraryFolderId($lib);
			if ($folderId !== null) {
				$nodes = $userFolder->getById($folderId);
				if (!empty($nodes)) {
					$rel = $userFolder->getRelativePath($nodes[0]->getPath());
					$shared->path = '/' . ltrim($rel, '/');
				}
			}
		} catch (\Throwable) {
			// Fallback to original path
		}

		return $shared;
	}

	/**
	 * @return list<InternalLibrary>
	 */
	public function getAccessibleLibraries(string $userId): array {
		$result = [];
		$handledIds = [];

		// 1. Owned libraries
		$owned = $this->libraryMapper->findAllForUser($userId);
		$userDisplayName = $this->getDisplayName($userId);
		foreach ($owned as $lib) {
			$this->ensureLibraryFolderId($lib);
			$lib->isShared = false;
			$lib->ownerId = $userId;
			$lib->ownerDisplayName = $userDisplayName;
			$lib->permission = self::ACCESS_ADMIN;
			$lib->canWrite = true;
			$result[] = $lib;
			if ($lib->id !== null) {
				$handledIds[$lib->id] = true;
			}
		}

		// 2. Shared libraries
		try {
			$foreignLibraries = $this->libraryMapper->findAllNotOwnedBy($userId);
			$userFolder = $this->rootFolder->getUserFolder($userId);

			foreach ($foreignLibraries as $fLib) {
				if ($fLib->id === null || isset($handledIds[$fLib->id])) {
					continue;
				}

				$folderId = $this->ensureLibraryFolderId($fLib);
				if ($folderId === null) {
					continue;
				}

				$nodes = $userFolder->getById($folderId);
				if (empty($nodes)) {
					continue;
				}

				$node = $nodes[0];
				if (!$node->isReadable()) {
					continue;
				}

				$canWrite = $node->isUpdateable() && $node->isCreatable();
				$permission = $canWrite ? self::ACCESS_WRITE : self::ACCESS_READ;
				$rel = $userFolder->getRelativePath($node->getPath());

				$shared = clone $fLib;
				$shared->path = '/' . ltrim($rel, '/');
				$shared->isShared = true;
				$shared->ownerId = $fLib->userId;
				$shared->ownerDisplayName = $this->getDisplayName($fLib->userId);
				$shared->permission = $permission;
				$shared->canWrite = $canWrite;

				$result[] = $shared;
				$handledIds[$fLib->id] = true;
			}
		} catch (\Throwable $e) {
			$this->logger?->warning('Error querying shared libraries for user: ' . $e->getMessage(), [
				'exception' => $e,
				'userId' => $userId,
			]);
		}

		// 3. Shared sub-libraries
		try {
			if ($this->sublibraryMapper !== null) {
				$foreignSublibraries = $this->sublibraryMapper->findAllNotOwnedBy($userId);
				$userFolder = $this->rootFolder->getUserFolder($userId);

				foreach ($foreignSublibraries as $fSub) {
					if ($fSub->id === null || $fSub->folderId === null) {
						continue;
					}

					$syntheticId = self::SUBLIBRARY_ID_OFFSET + (int)$fSub->id;
					if (isset($handledIds[$syntheticId])) {
						continue;
					}

					$parentLib = $this->libraryMapper->findById($fSub->libraryId);
					if ($parentLib === null) {
						continue;
					}

					// If the entire parent library is already accessible to the user, skip sublibrary
					if (isset($handledIds[$parentLib->id])) {
						continue;
					}

					$nodes = $userFolder->getById($fSub->folderId);
					if (empty($nodes) || !$nodes[0]->isReadable()) {
						continue;
					}

					$node = $nodes[0];
					$canWrite = $node->isUpdateable() && $node->isCreatable();
					$permission = $canWrite ? self::ACCESS_WRITE : self::ACCESS_READ;
					$rel = $userFolder->getRelativePath($node->getPath());

					$sharedSub = $this->buildSublibraryLibrary(
						$parentLib,
						$fSub,
						'/' . ltrim($rel, '/'),
						$fSub->folderId,
						true,
						$parentLib->userId,
						$permission,
						$canWrite,
					);

					$result[] = $sharedSub;
					$handledIds[$syntheticId] = true;
				}
			}
		} catch (\Throwable $e) {
			$this->logger?->warning('Error querying shared sub-libraries for user: ' . $e->getMessage(), [
				'exception' => $e,
				'userId' => $userId,
			]);
		}

		return $result;
	}

	public function findSharedLibraryByFolderPath(string $userId, string $folderPath): ?InternalLibrary {
		return $this->tokenResolver()->findSharedLibraryByFolderPath(
			$userId,
			$folderPath,
			fn (string $uid): string => $this->getDisplayName($uid),
			fn (InternalLibrary $parent, InternalSublibrary $sub, string $path, int $folderId, bool $isShared, string $ownerId, string $perm, bool $canWrite): InternalLibrary => $this->buildSublibraryLibrary($parent, $sub, $path, $folderId, $isShared, $ownerId, $perm, $canWrite),
		);
	}

	/**
	 * @return array{library: InternalLibrary, sublibrary?: InternalSublibrary, token: string, share: IShare}|null
	 */
	public function findLibraryByPublicToken(string $token): ?array {
		return $this->tokenResolver()->findLibraryByPublicToken(
			$token,
			fn (string $uid): string => $this->getDisplayName($uid),
			fn (InternalLibrary $parent, InternalSublibrary $sub, string $path, int $folderId, bool $isShared, string $ownerId, string $perm, bool $canWrite): InternalLibrary => $this->buildSublibraryLibrary($parent, $sub, $path, $folderId, $isShared, $ownerId, $perm, $canWrite),
		);
	}

	/**
	 * @return list<array<string, mixed>>
	 */
	public function getShares(int $libraryId, string $userId): array {
		return $this->shareManagement()->getShares(
			$libraryId,
			$userId,
			fn (InternalLibrary $lib): ?Folder => $this->getLibraryFolderNode($lib),
		);
	}

	/**
	 * Returns an overview of all shares for a library, including main library shares and all sublibrary shares.
	 *
	 * @return array{
	 *     library: array{id: int, name: string, path: string, shares: list<array<string, mixed>>},
	 *     sublibraries: list<array{id: int, name: string, slug: string, filters: array<string, mixed>, shares: list<array<string, mixed>>}>
	 * }
	 */
	public function getAllSharesOverview(int $libraryId, string $userId): array {
		return $this->shareManagement()->getAllSharesOverview(
			$libraryId,
			$userId,
			fn (InternalLibrary $lib): ?Folder => $this->getLibraryFolderNode($lib),
			fn (InternalSublibrary $sub, InternalLibrary $lib): ?Folder => $this->getSublibraryFolderNode($sub, $lib),
		);
	}

	/**
	 * @return array<string, mixed>
	 */
	public function createShare(
		int $libraryId,
		string $userId,
		int $shareType,
		string $shareWith,
		string $permission,
		?string $password = null,
	): array {
		return $this->shareManagement()->createShare(
			$libraryId,
			$userId,
			$shareType,
			$shareWith,
			$permission,
			$password,
			fn (InternalLibrary $lib): ?Folder => $this->getLibraryFolderNode($lib),
		);
	}

	/**
	 * @return array<string, mixed>
	 */
	public function updateShare(int $libraryId, string $userId, int|string $shareId, string $permission): array {
		return $this->shareManagement()->updateShare($libraryId, $userId, $shareId, $permission);
	}

	public function deleteShare(int $libraryId, string $userId, int|string $shareId): void {
		$this->shareManagement()->deleteShare($libraryId, $userId, $shareId);
	}

	/**
	 * @return array{sublibrary: InternalSublibrary, library: InternalLibrary}|null
	 */
	public function findSublibraryByFolderId(int $folderId): ?array {
		return $this->tokenResolver()->findSublibraryByFolderId($folderId);
	}

	/**
	 * @return array{sublibrary: InternalSublibrary, library: InternalLibrary, token: string, share: IShare}|null
	 */
	public function findSublibraryByPublicToken(string $token): ?array {
		return $this->tokenResolver()->findSublibraryByPublicToken($token);
	}

	/**
	 * @return list<array<string, mixed>>
	 */
	public function getSublibraryShares(int $libraryId, int $sublibraryId, string $userId): array {
		return $this->shareManagement()->getSublibraryShares(
			$libraryId,
			$sublibraryId,
			$userId,
			fn (InternalSublibrary $sub, InternalLibrary $lib): ?Folder => $this->getSublibraryFolderNode($sub, $lib),
		);
	}

	/**
	 * @return array<string, mixed>
	 */
	public function createSublibraryShare(
		int $libraryId,
		int $sublibraryId,
		string $userId,
		int $shareType,
		string $shareWith,
		string $permission,
		?string $password = null,
	): array {
		return $this->shareManagement()->createSublibraryShare(
			$libraryId,
			$sublibraryId,
			$userId,
			$shareType,
			$shareWith,
			$permission,
			$password,
			fn (InternalSublibrary $sub, InternalLibrary $lib): ?Folder => $this->getSublibraryFolderNode($sub, $lib),
		);
	}

	/**
	 * @return array<string, mixed>
	 */
	public function updateSublibraryShare(
		int $libraryId,
		int $sublibraryId,
		string $userId,
		int|string $shareId,
		string $permission,
	): array {
		return $this->shareManagement()->updateSublibraryShare($libraryId, $sublibraryId, $userId, $shareId, $permission);
	}

	public function deleteSublibraryShare(
		int $libraryId,
		int $sublibraryId,
		string $userId,
		int|string $shareId,
	): void {
		$this->shareManagement()->deleteSublibraryShare($libraryId, $sublibraryId, $userId, $shareId);
	}

	private function getLibraryFolderNode(InternalLibrary $lib): ?Folder {
		try {
			$userFolder = $this->rootFolder->getUserFolder($lib->userId);
			$libPath = $lib->folderPath();

			if ($libPath === '') {
				return $userFolder;
			}
			if ($userFolder->nodeExists($libPath)) {
				$node = $userFolder->get($libPath);
				return $node instanceof Folder ? $node : $node->getParent();
			}
		} catch (\Throwable) {
			// Ignore
		}
		return null;
	}

	private function getDisplayName(string $userId): string {
		if ($this->userManager !== null) {
			$user = $this->userManager->get($userId);
			if ($user !== null) {
				return $user->getDisplayName();
			}
		}
		return $userId;
	}
}
