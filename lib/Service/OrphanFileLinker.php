<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Service;

use OCA\SheetMusic\Db\InternalEntity;
use OCA\SheetMusic\Db\InternalSongFile;
use OCA\SheetMusic\Db\InternalSongFileMapper;
use OCA\SheetMusic\Db\InternalSongMapper;
use OCA\SheetMusic\Db\LibraryMapper;
use OCA\SheetMusic\Db\Song;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsFile;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsPathResolver;
use OCP\Files\Folder;
use OCP\Files\Node;
use OCP\IUser;
use Psr\Log\LoggerInterface;

/**
 * Links an orphan file on disk to its uniquely matched song, updates both the
 * internal database and any cached MobileSheets SQLite database, and reapplies
 * library naming rules when autoPaths is enabled.
 */
final class OrphanFileLinker {
	public function __construct(
		private LibraryService $libraryService,
		private FileManager $fileManager,
		private MobileSheetsPathResolver $pathResolver,
		private LoggerInterface $logger,
		private InternalSongMapper $internalSongMapper,
		private InternalSongFileMapper $internalSongFileMapper,
		private LibraryMapper $libraryMapper,
		private LibraryOrphanScanner $orphanScanner,
	) {
	}

	/**
	 * @return array{success: bool, fixedCount: int, message: string}
	 */
	public function linkOrphanFile(
		int $libraryId,
		string $userId,
		IUser $user,
		string $databasePath,
		Folder $targetFolder,
		string $path,
		?int $songId = null,
	): array {
		$cleanPath = ltrim(str_replace('\\', '/', $path), '/');
		try {
			$orphanNode = $targetFolder->get($cleanPath);
		} catch (\Throwable) {
			return [
				'success' => false,
				'fixedCount' => 0,
				'message' => sprintf('Orphan file "%s" was not found in library storage.', basename($path)),
			];
		}

		if (!($orphanNode instanceof Node)) {
			return [
				'success' => false,
				'fixedCount' => 0,
				'message' => sprintf('Orphan file "%s" is not a valid file.', basename($path)),
			];
		}

		$targetFolderPath = (string)$targetFolder->getPath();
		$songs = $this->internalSongMapper->findLibraryData($libraryId, $user)->songs;
		$missingSongIds = $this->orphanScanner->findMissingSongIds($songs, $targetFolder, $targetFolderPath, $user);
		$candidateSong = $this->orphanScanner->findOrphanFileCandidateSong($cleanPath, $songs, $missingSongIds);

		if ($candidateSong === null) {
			return [
				'success' => false,
				'fixedCount' => 0,
				'message' => sprintf('Could not uniquely identify a candidate song without files for "%s".', basename($path)),
			];
		}

		if ($songId !== null && $candidateSong->id !== $songId) {
			return [
				'success' => false,
				'fixedCount' => 0,
				'message' => sprintf('Candidate song ID %d does not match requested song ID %d.', $candidateSong->id, $songId),
			];
		}

		$missingFiles = $this->findMissingFilesForSong($candidateSong, $user, $targetFolder, $targetFolderPath);
		$this->linkInternalSongFile($libraryId, $candidateSong, $orphanNode, $missingFiles);
		$this->regenerateSongPathsIfEnabled($libraryId, $userId, $user, $targetFolder, $candidateSong->id);

		return [
			'success' => true,
			'fixedCount' => 1,
			'message' => sprintf('Linked orphan file "%s" to song "%s".', $orphanNode->getName(), $candidateSong->title),
		];
	}

	/**
	 * @return list<MobileSheetsFile>
	 */
	private function findMissingFilesForSong(Song $song, IUser $user, Folder $targetFolder, string $targetFolderPath): array {
		$missingFiles = [];
		foreach ($song->files as $f) {
			$pathObj = $this->pathResolver->fromStored($f->path, $user);
			if ($pathObj === null) {
				$missingFiles[] = $f;
				continue;
			}
			$rel = $this->pathResolver->relativeToFolder($pathObj->internal, $targetFolderPath);
			if ($rel === null || !$targetFolder->nodeExists($rel)) {
				$missingFiles[] = $f;
			}
		}
		return $missingFiles;
	}

	/**
	 * @param list<MobileSheetsFile> $missingFiles
	 */
	private function linkInternalSongFile(int $libraryId, Song $candidateSong, Node $orphanNode, array $missingFiles): void {
		$fileId = (int)$orphanNode->getId();
		foreach ($this->internalSongFileMapper->findAllForSong($candidateSong->id) as $ef) {
			if ($ef->fileId === $fileId) {
				return;
			}
		}

		foreach ($missingFiles as $mf) {
			$rec = $this->internalSongFileMapper->findById($mf->id);
			if ($rec !== null && $rec->songId === $candidateSong->id) {
				$this->internalSongFileMapper->delete($rec->id);
			}
		}

		$fileSize = 0;
		try {
			$fileSize = $orphanNode->getSize();
		} catch (\Throwable) {
		}

		$internalSongFile = new InternalSongFile(
			id: null,
			uuid: InternalEntity::generateUuid(),
			songId: $candidateSong->id,
			fileId: $fileId,
			fileSize: $fileSize,
			type: InternalSongFile::determineFileType($orphanNode->getName()),
			createdAt: time(),
			updatedAt: time(),
		);
		$this->internalSongFileMapper->insert($internalSongFile);
		$this->libraryMapper->touch($libraryId);
	}

	private function regenerateSongPathsIfEnabled(
		int $libraryId,
		string $userId,
		IUser $user,
		Folder $targetFolder,
		int $songId,
	): void {
		if (!$this->libraryService->isAutoPathsEnabled($userId, $libraryId)) {
			return;
		}
		try {
			$this->fileManager->regenerateSongFilePaths($songId, $user, $targetFolder);
		} catch (\Throwable $e) {
			$this->logger->debug('Naming rule not applied after linking orphan file: ' . $e->getMessage());
		}
	}
}
