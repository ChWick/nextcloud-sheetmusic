<?php

declare(strict_types=1);

namespace OCA\SheetMusic\Service;

use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\Node;
use OCP\IUser;
use Psr\Log\LoggerInterface;

/**
 * Handles Nextcloud Files_Versions interactions (list, capture, rollback) for song files,
 * supporting both the modern IVersionManager API and the legacy Storage fallback.
 */
class SongFileVersionService {
	public function __construct(
		private LoggerInterface $logger,
	) {
	}

	/**
	 * @return list<array{version: string, revision: int, timestamp: int, humanReadableTimestamp: string, size: int, name: string}>
	 */
	public function listVersions(IUser $user, Folder $userFolder, Node $targetNode, int $fileId): array {
		$relativePath = $userFolder->getRelativePath($targetNode->getPath());
		if ($relativePath === null || $relativePath === false) {
			return [];
		}

		if ($this->hasVersionManager()) {
			try {
				/** @var \OCA\Files_Versions\Versions\IVersionManager $versionManager */
				$versionManager = \OC::$server->get(\OCA\Files_Versions\Versions\IVersionManager::class);
				$versions = $versionManager->getVersionsForFile($user, $targetNode);
				$result = [];
				foreach ($versions as $v) {
					try {
						$stream = $versionManager->read($v);
						if (is_resource($stream)) {
							fclose($stream);
						}
					} catch (\Throwable) {
						// Skip synthesized current file or unreadable version records
						continue;
					}
					$revision = (int)$v->getRevisionId();
					$result[] = [
						'version' => (string)$revision,
						'revision' => $revision,
						'timestamp' => $v->getTimestamp(),
						'humanReadableTimestamp' => date('Y-m-d H:i:s', $v->getTimestamp()),
						'size' => (int)$v->getSize(),
						'name' => (string)$v->getSourceFileName(),
					];
				}
				if (!empty($result)) {
					usort($result, static fn ($a, $b) => $b['timestamp'] <=> $a['timestamp']);
					return $result;
				}
			} catch (\Throwable $e) {
				$this->logger->warning('Could not get versions via IVersionManager: ' . $e->getMessage(), [
					'exception' => $e,
					'fileId' => $fileId,
				]);
			}
		}

		if (class_exists(\OCA\Files_Versions\Storage::class)) {
			$rawVersions = \OCA\Files_Versions\Storage::getVersions($user->getUID(), '/' . ltrim($relativePath, '/'));
			$result = [];
			foreach ($rawVersions as $key => $v) {
				$revision = (int)($v['version'] ?? $key);
				if ($revision === (int)$targetNode->getMtime()) {
					continue;
				}
				$result[] = [
					'version' => (string)$revision,
					'revision' => $revision,
					'timestamp' => $revision,
					'humanReadableTimestamp' => (string)($v['humanReadableTimestamp'] ?? ''),
					'size' => (int)($v['size'] ?? 0),
					'name' => (string)($v['name'] ?? $targetNode->getName()),
				];
			}
			usort($result, static fn ($a, $b) => $b['timestamp'] <=> $a['timestamp']);
			return $result;
		}

		return [];
	}

	public function rollbackVersion(IUser $user, Folder $userFolder, Node $targetNode, int $fileId, string|int $revision): bool {
		$relativePath = $userFolder->getRelativePath($targetNode->getPath());
		if ($relativePath === null || $relativePath === false) {
			throw new \RuntimeException('Cannot determine relative path for file');
		}

		$rolledBack = false;
		if ($this->hasVersionManager()) {
			try {
				/** @var \OCA\Files_Versions\Versions\IVersionManager $versionManager */
				$versionManager = \OC::$server->get(\OCA\Files_Versions\Versions\IVersionManager::class);
				$versions = $versionManager->getVersionsForFile($user, $targetNode);
				foreach ($versions as $v) {
					if ((int)$v->getRevisionId() === (int)$revision) {
						$res = $versionManager->rollback($v);
						if ($res !== false) {
							$rolledBack = true;
						}
						break;
					}
				}
			} catch (\Throwable $e) {
				$this->logger->warning('Could not rollback version via IVersionManager: ' . $e->getMessage(), [
					'exception' => $e,
					'fileId' => $fileId,
					'revision' => $revision,
				]);
			}
		}

		if (!$rolledBack && class_exists(\OCA\Files_Versions\Storage::class)) {
			$userRoot = $userFolder->getParent();
			if (!$userRoot->nodeExists('files_versions')) {
				$userRoot->newFolder('files_versions');
			}
			$userView = new \OC\Files\View('/' . $user->getUID());
			\OCA\Files_Versions\Storage::createMissingDirectories($relativePath, $userView);
			$success = \OCA\Files_Versions\Storage::rollback('/' . ltrim($relativePath, '/'), (int)$revision, $user);
			if ($success !== false) {
				$rolledBack = true;
			}
		}

		return $rolledBack;
	}

	public function captureVersion(IUser $user, Folder $userFolder, File $targetNode, int $fileId): void {
		if ($targetNode->getSize() <= 0) {
			return;
		}

		$versionCaptured = false;
		if ($this->hasVersionManager()) {
			try {
				/** @var \OCA\Files_Versions\Versions\IVersionManager $versionManager */
				$versionManager = \OC::$server->get(\OCA\Files_Versions\Versions\IVersionManager::class);
				$versionManager->createVersion($user, $targetNode);
				$versionCaptured = true;
			} catch (\Throwable $e) {
				$this->logger->warning('Could not capture file version via IVersionManager before update: ' . $e->getMessage(), [
					'exception' => $e,
					'fileId' => $fileId,
				]);
			}
		}

		if (!$versionCaptured && class_exists(\OCA\Files_Versions\Storage::class)) {
			$relativePath = $userFolder->getRelativePath($targetNode->getPath());
			if ($relativePath !== null) {
				try {
					\OCA\Files_Versions\Storage::store('/' . ltrim($relativePath, '/'));
				} catch (\Throwable $e) {
					$this->logger->warning('Could not capture file version before update: ' . $e->getMessage(), [
						'exception' => $e,
						'fileId' => $fileId,
					]);
				}
			}
		}
	}

	private function hasVersionManager(): bool {
		return (interface_exists(\OCA\Files_Versions\Versions\IVersionManager::class)
			|| class_exists(\OCA\Files_Versions\Versions\IVersionManager::class))
			&& \OC::$server->has(\OCA\Files_Versions\Versions\IVersionManager::class);
	}
}
