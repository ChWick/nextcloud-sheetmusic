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
use OCP\Share\IManager as IShareManager;
use OCP\Share\IShare;

/**
 * Resolves shared libraries and sub-libraries by public share token, folder ID, or user folder path.
 */
class LibraryPublicTokenResolver {
	public function __construct(
		private LibraryMapper $libraryMapper,
		private IRootFolder $rootFolder,
		private ?IShareManager $shareManager = null,
		private ?SublibraryMapper $sublibraryMapper = null,
	) {
	}

	/**
	 * @param callable(string): string $getDisplayName
	 * @param callable(InternalLibrary, InternalSublibrary, string, int, bool, string, string, bool): InternalLibrary $buildSublibraryLibrary
	 */
	public function findSharedLibraryByFolderPath(
		string $userId,
		string $folderPath,
		callable $getDisplayName,
		callable $buildSublibraryLibrary,
	): ?InternalLibrary {
		try {
			$userFolder = $this->rootFolder->getUserFolder($userId);
			$clean = trim($folderPath, '/');
			if ($clean === '') {
				$node = $userFolder;
			} elseif ($userFolder->nodeExists($clean)) {
				$node = $userFolder->get($clean);
			} else {
				return null;
			}

			if (!($node instanceof Folder)) {
				return null;
			}

			$folderId = $node->getId();
			$lib = $this->libraryMapper->findByFolderId($folderId);
			if ($lib !== null && $lib->userId !== $userId) {
				if (!$node->isReadable()) {
					return null;
				}

				$canWrite = $node->isUpdateable() && $node->isCreatable();
				$shared = clone $lib;
				$shared->path = '/' . $clean;
				$shared->isShared = true;
				$shared->ownerId = $lib->userId;
				$shared->ownerDisplayName = $getDisplayName($lib->userId);
				$shared->permission = $canWrite ? LibraryShareService::ACCESS_WRITE : LibraryShareService::ACCESS_READ;
				$shared->canWrite = $canWrite;
				return $shared;
			}

			if ($this->sublibraryMapper !== null) {
				$sub = $this->sublibraryMapper->findByFolderId($folderId);
				if ($sub !== null) {
					$parentLib = $this->libraryMapper->findById($sub->libraryId);
					if ($parentLib !== null && $parentLib->userId !== $userId) {
						if (!$node->isReadable()) {
							return null;
						}

						$canWrite = $node->isUpdateable() && $node->isCreatable();
						return $buildSublibraryLibrary(
							$parentLib,
							$sub,
							'/' . $clean,
							$folderId,
							true,
							$parentLib->userId,
							$canWrite ? LibraryShareService::ACCESS_WRITE : LibraryShareService::ACCESS_READ,
							$canWrite,
						);
					}
				}
			}

			return null;
		} catch (\Throwable) {
			return null;
		}
	}

	/**
	 * @param callable(string): string $getDisplayName
	 * @param callable(InternalLibrary, InternalSublibrary, string, int, bool, string, string, bool): InternalLibrary $buildSublibraryLibrary
	 * @return array{library: InternalLibrary, sublibrary?: InternalSublibrary, token: string, share: IShare}|null
	 */
	public function findLibraryByPublicToken(
		string $token,
		callable $getDisplayName,
		callable $buildSublibraryLibrary,
	): ?array {
		if ($this->shareManager === null) {
			return null;
		}

		try {
			$share = $this->shareManager->getShareByToken($token);
			if ($share === null) {
				return null;
			}

			$node = $share->getNode();
			if (!($node instanceof Folder)) {
				return null;
			}

			$folderId = $node->getId();
			$lib = $this->libraryMapper->findByFolderId($folderId);
			if ($lib === null) {
				$target = '/' . trim($share->getTarget(), '/');
				$lib = $this->libraryMapper->findByPathForUser($share->getSharedBy(), $target);
				if ($lib !== null && $lib->folderId === null && $lib->id !== null) {
					$this->libraryMapper->updateFolderId($lib->id, $folderId);
					$lib->folderId = $folderId;
				}
			}

			if ($lib === null && $this->sublibraryMapper !== null) {
				$sub = $this->sublibraryMapper->findByFolderId($folderId);
				if ($sub !== null) {
					$parentLib = $this->libraryMapper->findById((int)$sub->libraryId);
					if ($parentLib !== null) {
						$shared = $buildSublibraryLibrary(
							$parentLib,
							$sub,
							$parentLib->path . ' / ' . $sub->name,
							$folderId,
							true,
							$parentLib->userId,
							LibraryShareService::ACCESS_READ,
							false,
						);

						return [
							'library' => $shared,
							'sublibrary' => $sub,
							'token' => $token,
							'share' => $share,
						];
					}
				}
			}

			if ($lib === null) {
				return null;
			}

			$shared = clone $lib;
			$shared->path = '/' . trim($share->getTarget(), '/');
			$shared->isShared = true;
			$shared->ownerId = $lib->userId;
			$shared->ownerDisplayName = $getDisplayName($lib->userId);
			$shared->permission = LibraryShareService::ACCESS_READ;
			$shared->canWrite = false;

			return [
				'library' => $shared,
				'token' => $token,
				'share' => $share,
			];
		} catch (\Throwable) {
			return null;
		}
	}

	/**
	 * @return array{sublibrary: InternalSublibrary, library: InternalLibrary}|null
	 */
	public function findSublibraryByFolderId(int $folderId): ?array {
		if ($this->sublibraryMapper === null) {
			return null;
		}

		$sublib = $this->sublibraryMapper->findByFolderId($folderId);
		if ($sublib === null) {
			return null;
		}

		$lib = $this->libraryMapper->findById($sublib->libraryId);
		if ($lib === null) {
			return null;
		}

		return [
			'sublibrary' => $sublib,
			'library' => $lib,
		];
	}

	/**
	 * @return array{sublibrary: InternalSublibrary, library: InternalLibrary, token: string, share: IShare}|null
	 */
	public function findSublibraryByPublicToken(string $token): ?array {
		if ($this->shareManager === null) {
			return null;
		}

		try {
			$share = $this->shareManager->getShareByToken($token);
			if ($share === null) {
				return null;
			}

			$node = $share->getNode();
			if (!($node instanceof Folder)) {
				return null;
			}

			$info = $this->findSublibraryByFolderId($node->getId());
			if ($info === null) {
				return null;
			}

			return [
				'sublibrary' => $info['sublibrary'],
				'library' => $info['library'],
				'token' => $token,
				'share' => $share,
			];
		} catch (\Throwable) {
			return null;
		}
	}
}
