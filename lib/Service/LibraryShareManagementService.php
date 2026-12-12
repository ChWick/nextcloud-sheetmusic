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
use OCA\SheetMusic\Exception\SecurityException;
use OCP\Constants;
use OCP\Files\Folder;
use OCP\IURLGenerator;
use OCP\IUserManager;
use OCP\Share\IManager as IShareManager;
use OCP\Share\IShare;
use Psr\Log\LoggerInterface;

/**
 * Handles CRUD operations and serialization for Nextcloud shares on libraries and sub-libraries.
 */
class LibraryShareManagementService {
	public function __construct(
		private LibraryMapper $libraryMapper,
		private ?IShareManager $shareManager = null,
		private ?IUserManager $userManager = null,
		private ?IURLGenerator $urlGenerator = null,
		private ?LoggerInterface $logger = null,
		private ?SublibraryMapper $sublibraryMapper = null,
	) {
	}

	/**
	 * @param callable(InternalLibrary): ?Folder $resolveLibraryFolder
	 * @return list<array<string, mixed>>
	 */
	public function getShares(int $libraryId, string $userId, callable $resolveLibraryFolder): array {
		$lib = $this->requireOwnedLibrary($libraryId, $userId);
		if ($this->shareManager === null) {
			return [];
		}

		$node = $resolveLibraryFolder($lib);
		if ($node === null) {
			return [];
		}

		return $this->listSharesForNode($userId, $node, ['libraryId' => $libraryId], 'library');
	}

	/**
	 * @param callable(InternalLibrary): ?Folder $resolveLibraryFolder
	 * @param callable(InternalSublibrary, InternalLibrary): ?Folder $resolveSublibraryFolder
	 * @return array{
	 *     library: array{id: int, name: string, path: string, shares: list<array<string, mixed>>},
	 *     sublibraries: list<array{id: int, name: string, slug: string, filters: array<string, mixed>, shares: list<array<string, mixed>>}>
	 * }
	 */
	public function getAllSharesOverview(
		int $libraryId,
		string $userId,
		callable $resolveLibraryFolder,
		callable $resolveSublibraryFolder,
	): array {
		$lib = $this->requireOwnedLibrary($libraryId, $userId);
		$mainShares = $this->getShares($libraryId, $userId, $resolveLibraryFolder);
		$sublibrariesData = [];

		if ($this->sublibraryMapper !== null) {
			$sublibs = $this->sublibraryMapper->findAllForLibrary($libraryId);
			foreach ($sublibs as $sub) {
				$subShares = [];
				try {
					$subShares = $this->getSublibraryShares($libraryId, (int)$sub->id, $userId, $resolveSublibraryFolder);
				} catch (\Throwable $e) {
					$this->logger?->warning('Failed to get sublibrary shares for overview: ' . $e->getMessage());
				}
				$sublibrariesData[] = [
					'id' => (int)$sub->id,
					'name' => $sub->name,
					'slug' => $sub->slug,
					'filters' => $sub->filters,
					'shares' => $subShares,
				];
			}
		}

		$folderPath = $lib->folderPath();
		$libName = $folderPath !== '' ? basename($folderPath) : basename(trim($lib->path, '/'));

		return [
			'library' => [
				'id' => $libraryId,
				'name' => $libName,
				'path' => $lib->path,
				'shares' => $mainShares,
			],
			'sublibraries' => $sublibrariesData,
		];
	}

	/**
	 * @param callable(InternalLibrary): ?Folder $resolveLibraryFolder
	 * @return array<string, mixed>
	 */
	public function createShare(
		int $libraryId,
		string $userId,
		int $shareType,
		string $shareWith,
		string $permission,
		?string $password,
		callable $resolveLibraryFolder,
	): array {
		$lib = $this->requireOwnedLibrary($libraryId, $userId);
		$shareManager = $this->requireShareManager();

		$node = $resolveLibraryFolder($lib);
		if ($node === null) {
			throw new \InvalidArgumentException('Library folder node not found');
		}

		return $this->createShareForNode($shareManager, $node, $userId, $shareType, $shareWith, $permission, $password);
	}

	/**
	 * @return array<string, mixed>
	 */
	public function updateShare(int $libraryId, string $userId, int|string $shareId, string $permission): array {
		$this->requireOwnedLibrary($libraryId, $userId);
		$shareManager = $this->requireShareManager();

		$fullId = str_contains((string)$shareId, ':') ? (string)$shareId : 'ocinternal:' . $shareId;
		$share = $shareManager->getShareById($fullId);
		if ($share->getSharedBy() !== $userId) {
			throw new SecurityException('You do not have permission to modify this share');
		}

		$share->setPermissions($this->resolveSharePermissions($permission));
		$updated = $shareManager->updateShare($share);
		return $this->formatShare($updated);
	}

	public function deleteShare(int $libraryId, string $userId, int|string $shareId): void {
		$this->requireOwnedLibrary($libraryId, $userId);
		$shareManager = $this->requireShareManager();

		$fullId = str_contains((string)$shareId, ':') ? (string)$shareId : 'ocinternal:' . $shareId;
		$share = $shareManager->getShareById($fullId);
		if ($share->getSharedBy() !== $userId) {
			throw new SecurityException('You do not have permission to delete this share');
		}

		$shareManager->deleteShare($share);
	}

	/**
	 * @param callable(InternalSublibrary, InternalLibrary): ?Folder $resolveSublibraryFolder
	 * @return list<array<string, mixed>>
	 */
	public function getSublibraryShares(
		int $libraryId,
		int $sublibraryId,
		string $userId,
		callable $resolveSublibraryFolder,
	): array {
		$lib = $this->requireOwnedLibrary($libraryId, $userId);
		$sublib = $this->requireSublibrary($libraryId, $sublibraryId);

		if ($this->shareManager === null) {
			return [];
		}

		$node = $resolveSublibraryFolder($sublib, $lib);
		if ($node === null) {
			return [];
		}

		return $this->listSharesForNode($userId, $node, ['sublibraryId' => $sublibraryId], 'sublibrary');
	}

	/**
	 * @param callable(InternalSublibrary, InternalLibrary): ?Folder $resolveSublibraryFolder
	 * @return array<string, mixed>
	 */
	public function createSublibraryShare(
		int $libraryId,
		int $sublibraryId,
		string $userId,
		int $shareType,
		string $shareWith,
		string $permission,
		?string $password,
		callable $resolveSublibraryFolder,
	): array {
		$lib = $this->requireOwnedLibrary($libraryId, $userId);
		$sublib = $this->requireSublibrary($libraryId, $sublibraryId);
		$shareManager = $this->requireShareManager();

		$node = $resolveSublibraryFolder($sublib, $lib);
		if ($node === null) {
			throw new \InvalidArgumentException('Sublibrary folder node not found');
		}

		return $this->createShareForNode($shareManager, $node, $userId, $shareType, $shareWith, $permission, $password);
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
		$this->requireOwnedLibrary($libraryId, $userId);
		$this->requireSublibrary($libraryId, $sublibraryId);
		return $this->updateShare($libraryId, $userId, $shareId, $permission);
	}

	public function deleteSublibraryShare(
		int $libraryId,
		int $sublibraryId,
		string $userId,
		int|string $shareId,
	): void {
		$this->requireOwnedLibrary($libraryId, $userId);
		$this->requireSublibrary($libraryId, $sublibraryId);
		$this->deleteShare($libraryId, $userId, $shareId);
	}

	/**
	 * @return array<string, mixed>
	 */
	public function formatShare(IShare $s): array {
		$canWrite = ($s->getPermissions() & Constants::PERMISSION_UPDATE) !== 0
			|| ($s->getPermissions() & Constants::PERMISSION_CREATE) !== 0;

		$token = $s->getToken();
		$publicUrl = null;
		$webdavUrl = null;
		if ($token !== null && $token !== '' && $this->urlGenerator !== null) {
			$publicUrl = $this->urlGenerator->getAbsoluteURL('/s/' . $token);
			$webdavUrl = $this->urlGenerator->getAbsoluteURL('/public.php/dav/files/' . $token);
		}

		$shareWith = $s->getSharedWith();
		$shareWithDisplayName = $shareWith;
		if ($s->getShareType() === IShare::TYPE_USER && $shareWith !== '' && $this->userManager !== null) {
			$u = $this->userManager->get($shareWith);
			if ($u !== null) {
				$shareWithDisplayName = $u->getDisplayName();
			}
		}

		return [
			'id' => $s->getId(),
			'fullId' => $s->getFullId(),
			'shareType' => $s->getShareType(),
			'shareWith' => $shareWith,
			'shareWithDisplayName' => $shareWithDisplayName,
			'permission' => $canWrite ? 'write' : 'read',
			'canWrite' => $canWrite,
			'token' => $token,
			'publicUrl' => $publicUrl,
			'webdavUrl' => $webdavUrl,
		];
	}

	/**
	 * @param array<string, mixed> $logContext
	 * @return list<array<string, mixed>>
	 */
	private function listSharesForNode(string $userId, Folder $node, array $logContext, string $scopeLabel): array {
		if ($this->shareManager === null) {
			return [];
		}

		$shares = [];
		foreach ([IShare::TYPE_USER, IShare::TYPE_GROUP, IShare::TYPE_LINK] as $type) {
			try {
				$found = $this->shareManager->getSharesBy($userId, $type, $node, false, -1);
				foreach ($found as $s) {
					$shares[] = $this->formatShare($s);
				}
			} catch (\Throwable $e) {
				$this->logger?->warning('Failed to query shares for ' . $scopeLabel . ': ' . $e->getMessage(), [
					'exception' => $e,
					...$logContext,
					'type' => $type,
				]);
			}
		}

		return $shares;
	}

	/**
	 * @return array<string, mixed>
	 */
	private function createShareForNode(
		IShareManager $shareManager,
		Folder $node,
		string $userId,
		int $shareType,
		string $shareWith,
		string $permission,
		?string $password,
	): array {
		$share = $shareManager->newShare();
		$share->setNode($node);
		$share->setShareType($shareType);
		$share->setSharedBy($userId);

		if ($shareType !== IShare::TYPE_LINK) {
			$share->setSharedWith($shareWith);
		}
		if ($password !== null && trim($password) !== '') {
			$share->setPassword(trim($password));
		}
		$share->setPermissions($this->resolveSharePermissions($permission));

		$created = $shareManager->createShare($share);
		return $this->formatShare($created);
	}

	private function resolveSharePermissions(string $permission): int {
		return ($permission === 'write')
			? (Constants::PERMISSION_READ | Constants::PERMISSION_UPDATE | Constants::PERMISSION_CREATE | Constants::PERMISSION_DELETE)
			: Constants::PERMISSION_READ;
	}

	private function requireOwnedLibrary(int $libraryId, string $userId): InternalLibrary {
		$lib = $this->libraryMapper->findById($libraryId);
		if ($lib === null || $lib->userId !== $userId) {
			throw new SecurityException('Only the library owner can manage shares');
		}
		return $lib;
	}

	private function requireSublibrary(int $libraryId, int $sublibraryId): InternalSublibrary {
		$sublib = $this->sublibraryMapper?->findById($sublibraryId);
		if ($sublib === null || (int)$sublib->libraryId !== $libraryId) {
			throw new \InvalidArgumentException('Sublibrary not found');
		}
		return $sublib;
	}

	private function requireShareManager(): IShareManager {
		if ($this->shareManager === null) {
			throw new \RuntimeException('Nextcloud ShareManager is not available');
		}
		return $this->shareManager;
	}
}
