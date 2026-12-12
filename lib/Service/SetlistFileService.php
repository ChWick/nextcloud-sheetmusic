<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Service;

use OCA\SheetMusic\Db\InternalEntity;
use OCA\SheetMusic\Db\InternalEntityMapper;
use OCA\SheetMusic\Db\InternalLibrary;
use OCA\SheetMusic\Db\InternalSetlistFile;
use OCA\SheetMusic\Db\InternalSetlistFileMapper;
use OCA\SheetMusic\Db\LibraryMapper;
use OCA\SheetMusic\Listener\SheetMusicFileEventListener;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\IUser;
use Psr\Log\LoggerInterface;

/**
 * Manages supplemental files attached to setlists (upload, Nextcloud copy/move,
 * content loading, OC file ID resolution, and storage folder cleanup).
 */
class SetlistFileService {
	public function __construct(
		private LibraryMapper $libraryMapper,
		private InternalEntityMapper $internalEntityMapper,
		private LoggerInterface $logger,
		private ?InternalSetlistFileMapper $internalSetlistFileMapper = null,
		private ?IRootFolder $rootFolder = null,
	) {
	}

	/**
	 * @return list<InternalSetlistFile>
	 */
	public function listForSetlist(int $setlistId): array {
		return $this->internalSetlistFileMapper?->findForSetlist($setlistId) ?? [];
	}

	/**
	 * @param array<string, mixed>|null $fileInfo
	 */
	public function addUploadedFile(
		int $targetLibraryId,
		InternalEntity $setlist,
		int $setlistId,
		?array $fileInfo,
	): ?InternalSetlistFile {
		if ($this->internalSetlistFileMapper === null || $this->rootFolder === null) {
			throw new \RuntimeException('Setlist file storage is not configured');
		}

		if ($fileInfo === null || !isset($fileInfo['tmp_name']) || !is_string($fileInfo['tmp_name']) || $fileInfo['tmp_name'] === '') {
			throw new \InvalidArgumentException('No file uploaded');
		}
		if (isset($fileInfo['error']) && (int)$fileInfo['error'] !== UPLOAD_ERR_OK) {
			throw new \InvalidArgumentException('File upload failed');
		}

		$tmpName = $fileInfo['tmp_name'];
		if (!is_file($tmpName)) {
			throw new \InvalidArgumentException('Uploaded file is missing');
		}
		$content = file_get_contents($tmpName);
		if ($content === false) {
			throw new \RuntimeException('Failed to read uploaded file');
		}

		$rawName = isset($fileInfo['name']) && is_string($fileInfo['name']) ? basename($fileInfo['name']) : 'document.pdf';
		[$ext, $safeFilename] = $this->validateAndNormalizeFilename($rawName);

		$targetLibrary = $this->libraryMapper->findById($targetLibraryId);
		if ($targetLibrary === null) {
			return null;
		}

		$libFolder = $this->getLibraryFolderNode($targetLibrary);
		if ($libFolder === null) {
			throw new \RuntimeException('Library folder not found');
		}

		$setlistFolder = $this->ensureSetlistStorageFolder($libFolder, $setlistId, $setlist->name);
		$uniqueFilename = $this->resolveUniqueFilename($setlistFolder, $safeFilename);
		$relativePath = SetlistService::SETLISTS_DIR . '/' . $setlistFolder->getName() . '/' . $uniqueFilename;

		/** @var File $createdNode */
		$createdNode = SheetMusicFileEventListener::runWithoutListener(static fn () => $setlistFolder->newFile($uniqueFilename, $content));

		$mimeType = $this->resolveMimeType($ext, isset($fileInfo['type']) && is_string($fileInfo['type']) ? $fileInfo['type'] : '');
		return $this->persistFileRecord(
			$targetLibraryId,
			$setlist,
			$setlistId,
			(int)$createdNode->getId(),
			$relativePath,
			$uniqueFilename,
			$mimeType,
			strlen($content),
		);
	}

	public function attachNextcloudFile(
		IUser $user,
		int $targetLibraryId,
		InternalEntity $setlist,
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

		$userFolder = $this->rootFolder->getUserFolder($user->getUID());
		$relSource = ltrim($sourcePath, '/');
		if (!$userFolder->nodeExists($relSource)) {
			throw new \InvalidArgumentException('Selected file does not exist');
		}
		$sourceNode = $userFolder->get($relSource);
		if (!($sourceNode instanceof File)) {
			throw new \InvalidArgumentException('Selected item is not a file');
		}

		[$ext, $safeFilename] = $this->validateAndNormalizeFilename($sourceNode->getName());

		$targetLibrary = $this->libraryMapper->findById($targetLibraryId);
		if ($targetLibrary === null) {
			return null;
		}

		$libFolder = $this->getLibraryFolderNode($targetLibrary);
		if ($libFolder === null) {
			throw new \RuntimeException('Library folder not found');
		}

		$setlistFolder = $this->ensureSetlistStorageFolder($libFolder, $setlistId, $setlist->name);
		$uniqueFilename = $this->resolveUniqueFilename($setlistFolder, $safeFilename);
		$targetInternalPath = $setlistFolder->getPath() . '/' . $uniqueFilename;
		$relativePath = SetlistService::SETLISTS_DIR . '/' . $setlistFolder->getName() . '/' . $uniqueFilename;

		SheetMusicFileEventListener::runWithoutListener(static function () use ($action, $sourceNode, $targetInternalPath): void {
			if ($action === 'move') {
				$sourceNode->move($targetInternalPath);
			} else {
				$sourceNode->copy($targetInternalPath);
			}
		});

		$attachedNode = $setlistFolder->get($uniqueFilename);
		if (!($attachedNode instanceof File)) {
			throw new \RuntimeException('Failed to locate attached file');
		}

		$mimeType = $this->resolveMimeType($ext, $attachedNode->getMimeType());
		return $this->persistFileRecord(
			$targetLibraryId,
			$setlist,
			$setlistId,
			(int)$attachedNode->getId(),
			$relativePath,
			$uniqueFilename,
			$mimeType,
			(int)$attachedNode->getSize(),
		);
	}

	public function resolveOcFileId(int $targetLibraryId, int $setlistId, int $fileId): ?int {
		if ($this->internalSetlistFileMapper === null) {
			return null;
		}

		$fileRecord = $this->internalSetlistFileMapper->findById($fileId);
		if ($fileRecord === null || $fileRecord->setlistId !== $setlistId) {
			return null;
		}

		if ($fileRecord->ocFileId > 0) {
			return $fileRecord->ocFileId;
		}

		$targetLibrary = $this->libraryMapper->findById($targetLibraryId);
		if ($targetLibrary === null) {
			return null;
		}

		$node = $this->resolveSetlistFileNode($targetLibrary, $fileRecord);
		if ($node === null) {
			return null;
		}

		$ocFileId = (int)$node->getId();
		return $ocFileId > 0 ? $ocFileId : null;
	}

	public function deleteFile(int $targetLibraryId, InternalEntity $setlist, int $setlistId, int $fileId): bool {
		if ($this->internalSetlistFileMapper === null) {
			return false;
		}

		$fileRecord = $this->internalSetlistFileMapper->findById($fileId);
		if ($fileRecord === null || $fileRecord->setlistId !== $setlistId) {
			return false;
		}

		$targetLibrary = $this->libraryMapper->findById($targetLibraryId);
		if ($targetLibrary !== null) {
			$node = $this->resolveSetlistFileNode($targetLibrary, $fileRecord);
			if ($node !== null) {
				try {
					SheetMusicFileEventListener::runWithoutListener(static fn () => $node->delete());
				} catch (\Throwable $e) {
					$this->logger->warning('Failed to delete physical setlist file: ' . $e->getMessage(), [
						'fileId' => $fileId,
						'path' => $fileRecord->path,
					]);
				}
			}
		}

		$this->internalSetlistFileMapper->delete($fileId);
		$setlist->updatedAt = time();
		$this->internalEntityMapper->update($setlist);
		$this->libraryMapper->touch($targetLibraryId);

		return true;
	}

	/**
	 * @return array{file: InternalSetlistFile, content: string}|null
	 */
	public function loadFileContent(int $targetLibraryId, int $setlistId, int $fileId): ?array {
		if ($this->internalSetlistFileMapper === null) {
			return null;
		}

		$fileRecord = $this->internalSetlistFileMapper->findById($fileId);
		if ($fileRecord === null || $fileRecord->setlistId !== $setlistId) {
			return null;
		}

		$targetLibrary = $this->libraryMapper->findById($targetLibraryId);
		if ($targetLibrary === null) {
			return null;
		}

		$node = $this->resolveSetlistFileNode($targetLibrary, $fileRecord);
		if ($node === null) {
			return null;
		}

		return [
			'file' => $fileRecord,
			'content' => $node->getContent(),
		];
	}

	public function deleteStorageFolder(int $targetLibraryId, int $setlistId): void {
		if ($this->rootFolder === null) {
			return;
		}
		$targetLibrary = $this->libraryMapper->findById($targetLibraryId);
		if ($targetLibrary === null) {
			return;
		}
		$libFolder = $this->getLibraryFolderNode($targetLibrary);
		if ($libFolder === null || !$libFolder->nodeExists(SetlistService::SETLISTS_DIR)) {
			return;
		}
		try {
			$setlistsRoot = $libFolder->get(SetlistService::SETLISTS_DIR);
			if (!($setlistsRoot instanceof Folder)) {
				return;
			}
			$prefix = $setlistId . '-';
			foreach ($setlistsRoot->getDirectoryListing() as $child) {
				if ($child instanceof Folder && str_starts_with($child->getName(), $prefix)) {
					SheetMusicFileEventListener::runWithoutListener(static fn () => $child->delete());
				}
			}
		} catch (\Throwable $e) {
			$this->logger->warning('Failed to delete setlist folder: ' . $e->getMessage(), [
				'setlistId' => $setlistId,
			]);
		}
	}

	public function resolveMimeType(string $ext, string $fallback): string {
		return match ($ext) {
			'pdf' => 'application/pdf',
			'docx' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
			'xlsx' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
			default => $fallback !== '' ? $fallback : 'application/octet-stream',
		};
	}

	/**
	 * @return array{0: string, 1: string}
	 */
	private function validateAndNormalizeFilename(string $rawName): array {
		$ext = strtolower(pathinfo($rawName, PATHINFO_EXTENSION));
		if (!in_array($ext, SetlistService::ALLOWED_FILE_EXTENSIONS, true)) {
			throw new \InvalidArgumentException('Unsupported file type. Allowed types: ' . implode(', ', SetlistService::ALLOWED_FILE_EXTENSIONS));
		}

		$safeFilename = SongPathNamingRule::normalizeGeneratedPathSegment($rawName);
		if (!str_ends_with(strtolower($safeFilename), '.' . $ext)) {
			$safeFilename .= '.' . $ext;
		}

		return [$ext, $safeFilename];
	}

	private function persistFileRecord(
		int $targetLibraryId,
		InternalEntity $setlist,
		int $setlistId,
		int $ocFileId,
		string $relativePath,
		string $uniqueFilename,
		string $mimeType,
		int $fileSize,
	): InternalSetlistFile {
		$now = time();
		$record = new InternalSetlistFile(
			id: null,
			setlistId: $setlistId,
			libraryId: $targetLibraryId,
			ocFileId: $ocFileId,
			path: $relativePath,
			filename: $uniqueFilename,
			mimeType: $mimeType,
			fileSize: $fileSize,
			sortOrder: $this->internalSetlistFileMapper->getNextSortOrder($setlistId),
			createdAt: $now,
			updatedAt: $now,
		);

		$inserted = $this->internalSetlistFileMapper->insert($record);
		$setlist->updatedAt = $now;
		$this->internalEntityMapper->update($setlist);
		$this->libraryMapper->touch($targetLibraryId);

		return $inserted;
	}

	private function getLibraryFolderNode(InternalLibrary $library): ?Folder {
		if ($this->rootFolder === null) {
			return null;
		}
		try {
			$userFolder = $this->rootFolder->getUserFolder($library->userId);
			if ($library->folderId !== null && $library->folderId > 0) {
				$nodes = $userFolder->getById($library->folderId);
				if (!empty($nodes) && $nodes[0] instanceof Folder) {
					return $nodes[0];
				}
			}
			$relPath = ltrim($library->path, '/');
			if ($relPath === '') {
				return $userFolder;
			}
			if ($userFolder->nodeExists($relPath)) {
				$node = $userFolder->get($relPath);
				if ($node instanceof Folder) {
					return $node;
				}
			}
		} catch (\Throwable) {
			// Ignore
		}
		return null;
	}

	private function ensureSetlistStorageFolder(Folder $libFolder, int $setlistId, string $setlistName): Folder {
		if (!$libFolder->nodeExists(SetlistService::SETLISTS_DIR)) {
			$libFolder->newFolder(SetlistService::SETLISTS_DIR);
		}
		$setlistsRoot = $libFolder->get(SetlistService::SETLISTS_DIR);
		if (!($setlistsRoot instanceof Folder)) {
			throw new \RuntimeException('Failed to access setlists storage directory');
		}

		$prefix = $setlistId . '-';
		foreach ($setlistsRoot->getDirectoryListing() as $child) {
			if ($child instanceof Folder && str_starts_with($child->getName(), $prefix)) {
				return $child;
			}
		}

		$slug = SongPathNamingRule::normalizeGeneratedPathSegment($setlistName);
		$folderName = $prefix . ($slug !== '' ? $slug : 'setlist');
		if (!$setlistsRoot->nodeExists($folderName)) {
			$setlistsRoot->newFolder($folderName);
		}
		$target = $setlistsRoot->get($folderName);
		if (!($target instanceof Folder)) {
			throw new \RuntimeException('Failed to create setlist storage folder');
		}
		return $target;
	}

	private function resolveSetlistFileNode(InternalLibrary $library, InternalSetlistFile $fileRecord): ?File {
		if ($this->rootFolder === null) {
			return null;
		}
		try {
			$userFolder = $this->rootFolder->getUserFolder($library->userId);
			if ($fileRecord->ocFileId > 0) {
				$nodes = $userFolder->getById($fileRecord->ocFileId);
				if (!empty($nodes) && $nodes[0] instanceof File) {
					return $nodes[0];
				}
			}
			$libFolder = $this->getLibraryFolderNode($library);
			if ($libFolder !== null && $fileRecord->path !== '' && $libFolder->nodeExists($fileRecord->path)) {
				$node = $libFolder->get($fileRecord->path);
				if ($node instanceof File) {
					return $node;
				}
			}
		} catch (\Throwable) {
			// Ignore
		}
		return null;
	}

	private function resolveUniqueFilename(Folder $folder, string $filename): string {
		if (!$folder->nodeExists($filename)) {
			return $filename;
		}
		$dotPos = strrpos($filename, '.');
		$base = $dotPos !== false ? substr($filename, 0, $dotPos) : $filename;
		$ext = $dotPos !== false ? substr($filename, $dotPos) : '';
		$counter = 2;
		while ($folder->nodeExists("{$base} ({$counter}){$ext}")) {
			$counter++;
		}
		return "{$base} ({$counter}){$ext}";
	}
}
