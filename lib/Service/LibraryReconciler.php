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
use OCA\SheetMusic\Db\InternalSong;
use OCA\SheetMusic\Db\InternalSongBookmarkMapper;
use OCA\SheetMusic\Db\InternalSongFile;
use OCA\SheetMusic\Db\InternalSongFileMapper;
use OCA\SheetMusic\Db\InternalSongMapper;
use OCA\SheetMusic\Db\LibraryMapper;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsFileFacts;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsPdf;
use OCA\SheetMusic\Util\SongFileClassifier;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\IUserManager;
use Psr\Log\LoggerInterface;

class LibraryReconciler {
	/** Ignored filenames and metadata artifacts */
	private const IGNORED_NAMES = [
		'mobilesheets.db',
		'mobilesheets.db-wal',
		'mobilesheets.db-journal',
		'mobilesheets.db-shm',
		'mobilesheets_hashcodes.txt',
		'thumbs.db',
		'desktop.ini',
	];

	private const IGNORED_ROOT_FOLDERS = [
		'setlists',
		'sublibraries',
	];

	public function __construct(
		private InternalSongMapper $songMapper,
		private InternalSongFileMapper $songFileMapper,
		private LibraryMapper $libraryMapper,
		private IRootFolder $rootFolder,
		private IUserManager $userManager,
		private LoggerInterface $logger,
		private ?InternalEntityMapper $entityMapper = null,
		private ?InternalSongBookmarkMapper $bookmarkMapper = null,
		private ?PdfCropService $pdfCropService = null,
	) {
	}

	/**
	 * Reconcile physical files in the library directory with the internal database.
	 *
	 * @return array{indexed: int, pruned: int}
	 */
	public function reconcile(
		InternalLibrary|array|int $library,
		?callable $onProgress = null,
		bool $importPdfMetadata = false,
	): array {
		$lib = $library instanceof InternalLibrary ? $library : $this->libraryMapper->resolveLibrary($library);
		if ($lib->id === null) {
			return ['indexed' => 0, 'pruned' => 0];
		}

		$libFolderNode = $this->resolveLibraryRootFolder($lib);
		if ($libFolderNode === null) {
			return ['indexed' => 0, 'pruned' => 0];
		}

		// 1. Collect all physical files in the library folder (excluding DB/system folders)
		$physicalFiles = []; // fileId => File
		$this->collectLibraryFiles($libFolderNode, $physicalFiles, isRoot: true);

		// 2. Load existing tracked files from database
		$trackedFiles = $this->songFileMapper->findAllForLibrary($lib->id, includeDeleted: false);
		$trackedByFileId = [];
		foreach ($trackedFiles as $tf) {
			$trackedByFileId[$tf->fileId] = $tf;
		}

		$indexedCount = 0;
		$prunedCount = 0;
		$updatedFactsCount = 0;
		$totalPhysical = count($physicalFiles);
		$currentIndex = 0;
		$entityCache = [];
		$existingVoices = $this->loadExistingVoices((int)$lib->id);

		if ($importPdfMetadata && $this->entityMapper !== null) {
			foreach ($this->entityMapper->findAllForLibrary($lib->id) as $existingEntity) {
				if ($existingEntity->id !== null) {
					$normType = InternalEntityMapper::normalizeType($existingEntity->type);
					$lookupKey = mb_strtolower(trim($existingEntity->name), 'UTF-8');
					if ($lookupKey !== '') {
						$entityCache[$normType][$lookupKey] ??= $existingEntity->id;
					}
				}
			}
		}

		// 3. Index unindexed physical files and update changed facts
		foreach ($physicalFiles as $fileId => $fileNode) {
			$currentIndex++;
			if ($onProgress !== null) {
				$onProgress('reconcile', $currentIndex, $totalPhysical, $fileNode->getName());
			}

			if (isset($trackedByFileId[$fileId])) {
				if ($this->updateFileFactsIfChanged($lib, $trackedByFileId[$fileId], $fileNode)) {
					$updatedFactsCount++;
				}
				continue;
			}

			$this->indexFile($lib, $fileNode, $importPdfMetadata, $entityCache, $libFolderNode, $existingVoices);
			$indexedCount++;
		}

		if ($indexedCount > 0 || $updatedFactsCount > 0) {
			$this->libraryMapper->touch($lib->id);
		}

		return [
			'indexed' => $indexedCount,
			'pruned' => $prunedCount,
		];
	}

	public function updateFileFactsIfChanged(InternalLibrary $library, InternalSongFile $songFile, File $fileNode): bool {
		$fileSize = $fileNode->getSize();
		$nodeMtime = $fileNode->getMTime();
		$filename = $fileNode->getName();

		$needsUpdate = false;
		if ($songFile->fileSize !== $fileSize) {
			$needsUpdate = true;
		}

		$ext = strtolower(pathinfo($filename, PATHINFO_EXTENSION));
		$hash = $songFile->fileHash;
		$pageCount = $songFile->pageCount ?? 1;
		$pageOrder = $songFile->pageOrder;

		if ($needsUpdate || $hash === null) {
			if ($ext === 'pdf') {
				[$newHash, $newPageCount] = $this->extractPdfFacts($fileNode);
				if ($newHash !== null && ($hash !== $newHash || $pageCount !== $newPageCount)) {
					$hash = $newHash;
					$pageOrder = InternalSongFile::refreshPageOrder($pageOrder, $pageCount, $newPageCount);
					$pageCount = $newPageCount;
					$needsUpdate = true;
				}
			}
		}

		if ($needsUpdate) {
			$contentChanged = $songFile->fileSize !== $fileSize
				|| ($hash !== null && $songFile->fileHash !== null && $songFile->fileHash !== $hash)
				|| $songFile->pageCount !== $pageCount;
			$songFile->fileSize = $fileSize;
			$songFile->fileHash = $hash;
			$songFile->pageCount = $pageCount;
			if ($contentChanged) {
				$songFile->invalidateCropBoxes();
			}
			if (!empty($pageOrder)) {
				$songFile->pageOrder = $pageOrder;
			}
			$songFile->updatedAt = $nodeMtime ?: time();
			$this->songFileMapper->update($songFile);
			if ($contentChanged && $ext === 'pdf') {
				$this->pdfCropService?->enqueueCropJob($library->userId, $songFile->fileId);
			}
			return true;
		}

		return false;
	}

	/**
	 * @param array<string, array<string, int>> $entityCache
	 * @param list<InternalEntity>|null $existingVoices
	 */
	public function indexFile(
		InternalLibrary $library,
		File $fileNode,
		bool $importPdfMetadata = false,
		array &$entityCache = [],
		?Folder $libFolderNode = null,
		?array $existingVoices = null,
	): void {
		if ($library->id === null) {
			return;
		}

		$libFolderNode ??= $this->resolveLibraryRootFolder($library);
		$existingVoices ??= $this->loadExistingVoices($library->id);

		$filename = $fileNode->getName();
		$pdfMetadata = null;
		$pdfBookmarks = [];

		// Calculate facts
		$fileSize = $fileNode->getSize();
		$hash = null;
		$pageCount = 1;
		$pageOrder = MobileSheetsPdf::pageOrder(1);

		$ext = strtolower(pathinfo($filename, PATHINFO_EXTENSION));
		if ($ext === 'pdf') {
			try {
				$content = MobileSheetsFileFacts::readFileContent($fileNode);
				if ($content !== '') {
					$hash = MobileSheetsPdf::contentHash($content);
					$pageCount = MobileSheetsPdf::pageCount($content);
					$pageOrder = MobileSheetsPdf::pageOrder($pageCount);

					if ($importPdfMetadata) {
						try {
							$pdfMetadata = PdfMetadataService::prefillFor($content);
						} catch (\Throwable $e) {
							$this->logger->info('Could not parse PDF metadata: ' . $filename, ['exception' => $e]);
						}

						try {
							$pdfBookmarks = MobileSheetsPdf::bookmarks($content);
						} catch (\Throwable $e) {
							$this->logger->info('Could not extract PDF bookmarks: ' . $filename, ['exception' => $e]);
						}
					}
				}
			} catch (\Throwable $e) {
				$this->logger->warning('Failed to compute PDF metadata: ' . $filename, ['exception' => $e]);
			}
		}

		$parentFolder = $fileNode->getParent();
		$song = null;

		// 1. Check if parent folder is already owned by a Song via folder_id
		if ($parentFolder instanceof Folder) {
			$song = $this->songMapper->findByFolderId($library->id, (int)$parentFolder->getId());
		}

		// 2. Check if parent folder is an unlinked leaf Song Folder inside the library
		if ($song === null
			&& $parentFolder instanceof Folder
			&& $libFolderNode !== null
			&& $this->isCandidateSongFolder($parentFolder, $libFolderNode)
		) {
			$song = $this->findSongOwningSiblingInFolder($library->id, $parentFolder, (int)$fileNode->getId());
			if ($song !== null) {
				$song->folderId = (int)$parentFolder->getId();
				$this->songMapper->update($song);
			} else {
				$folderTitle = ($pdfMetadata !== null && trim($pdfMetadata['title']) !== '')
					? trim($pdfMetadata['title'])
					: $this->extractTitleFromFolder($parentFolder, $libFolderNode);
				$song = new InternalSong(
					uuid: InternalEntity::generateUuid(),
					libraryId: $library->id,
					title: $folderTitle,
					sortTitle: $folderTitle,
					createdAt: time(),
					updatedAt: time(),
					folderId: (int)$parentFolder->getId(),
				);
				$song = $this->songMapper->insert($song);
			}
		}

		// 3. Loose file in library root (or non-leaf category folder): wrap into a dedicated Song Folder
		if ($song === null) {
			$title = $this->extractTitleFromFilename($filename);
			if ($pdfMetadata !== null && trim($pdfMetadata['title']) !== '') {
				$title = trim($pdfMetadata['title']);
			}

			$song = $this->songMapper->findByTitle($library->id, $title);
			if ($song === null) {
				$song = new InternalSong(
					uuid: InternalEntity::generateUuid(),
					libraryId: $library->id,
					title: $title,
					sortTitle: $title,
					createdAt: time(),
					updatedAt: time(),
				);
				$song = $this->songMapper->insert($song);
			}
		}

		$classified = SongFileClassifier::classifyPath($filename);
		$matchedVoices = SongFileClassifier::matchExistingVoices($filename, $existingVoices);

		$songFile = new InternalSongFile(
			uuid: InternalEntity::generateUuid(),
			songId: (int)$song->id,
			fileId: (int)$fileNode->getId(),
			pageOrder: $pageOrder,
			pageCount: $pageCount,
			fileSize: $fileSize,
			fileHash: $hash,
			type: $classified['type'],
			createdAt: time(),
			updatedAt: time(),
			category: $classified['category'],
			audioRole: $classified['audioRole'],
			voiceIds: $matchedVoices,
		);

		$this->songFileMapper->insert($songFile);

		if ($songFile->type === InternalSongFile::FILE_TYPE_PDF) {
			$this->pdfCropService?->enqueueCropJob($library->userId, $songFile->fileId);
		}

		if ($importPdfMetadata && $pdfMetadata !== null && $this->entityMapper !== null && $song->id !== null) {
			$this->assignPdfEntitiesToSong($library->id, $song->id, $pdfMetadata, $entityCache);
		}

		if ($importPdfMetadata && !empty($pdfBookmarks) && $this->bookmarkMapper !== null && $song->id !== null) {
			$existingBookmarks = $this->bookmarkMapper->findForSong($song->id);
			if (empty($existingBookmarks)) {
				$this->bookmarkMapper->setBookmarksForSong($song->id, $pdfBookmarks);
			}
		}
	}

	private function resolveLibraryRootFolder(InternalLibrary $lib): ?Folder {
		$user = $this->userManager->get($lib->userId);
		if ($user === null) {
			return null;
		}

		try {
			$userFolder = $this->rootFolder->getUserFolder($user->getUID());
			$cleanLibPath = $lib->folderPath();
			if ($cleanLibPath === '') {
				return $userFolder;
			}
			if (!$userFolder->nodeExists($cleanLibPath)) {
				return null;
			}
			$node = $userFolder->get($cleanLibPath);
			return $node instanceof Folder ? $node : null;
		} catch (\Throwable) {
			return null;
		}
	}

	/**
	 * @return list<InternalEntity>
	 */
	private function loadExistingVoices(int $libraryId): array {
		if ($this->entityMapper === null) {
			return [];
		}
		return array_values(array_merge(
			$this->entityMapper->findAllForLibrary($libraryId, 'voice'),
			$this->entityMapper->findAllForLibrary($libraryId, 'instrument'),
		));
	}

	private function isCandidateSongFolder(Folder $folder, Folder $libRoot): bool {
		if ((int)$folder->getId() === (int)$libRoot->getId()) {
			return false;
		}

		$nameLower = strtolower($folder->getName());
		if (str_starts_with($nameLower, '.')
			|| $nameLower === strtolower(SongPathNamingRule::SONGS_DIR)
			|| in_array($nameLower, self::IGNORED_ROOT_FOLDERS, true)
		) {
			return false;
		}

		// Guard: if a folder contains non-hidden child folders, treat it as a category/composer container,
		// NOT as a single song folder, so multi-folder hierarchies are never collapsed into one song.
		foreach ($folder->getDirectoryListing() as $child) {
			if ($child instanceof Folder && !str_starts_with($child->getName(), '.')) {
				return false;
			}
		}

		return true;
	}

	private function findSongOwningSiblingInFolder(int $libraryId, Folder $folder, int $excludeFileId): ?InternalSong {
		foreach ($folder->getDirectoryListing() as $child) {
			if (!($child instanceof File) || (int)$child->getId() === $excludeFileId) {
				continue;
			}
			$matches = $this->songFileMapper->findByFileId((int)$child->getId(), includeDeleted: false);
			foreach ($matches as $sf) {
				$candidate = $this->songMapper->findById($sf->songId);
				if ($candidate !== null && $candidate->libraryId === $libraryId && $candidate->deletedAt === null) {
					return $candidate;
				}
			}
		}
		return null;
	}

	private function extractTitleFromFolder(Folder $folder, Folder $libRoot): string {
		$folderName = trim($folder->getName());
		$parent = $folder->getParent();
		if ($parent instanceof Folder && (int)$parent->getId() !== (int)$libRoot->getId()) {
			$parentName = trim($parent->getName());
			if ($parentName !== '' && strcasecmp($parentName, SongPathNamingRule::SONGS_DIR) !== 0) {
				$prefix = $parentName . ' - ';
				if (stripos($folderName, $prefix) === 0) {
					$stripped = trim(substr($folderName, strlen($prefix)));
					if ($stripped !== '') {
						return $stripped;
					}
				}
			}
		}
		return $this->extractTitleFromFilename($folderName);
	}

	/**
	 * @param array{title: string, composers: list<string>, books: list<string>, works: list<string>, tags: list<string>, artists: list<string>} $pdfMetadata
	 * @param array<string, array<string, int>> $entityCache
	 */
	private function assignPdfEntitiesToSong(
		int $libraryId,
		int $songId,
		array $pdfMetadata,
		array &$entityCache,
	): void {
		if ($this->entityMapper === null) {
			return;
		}

		$mapping = [
			'composer' => $pdfMetadata['composers'] ?? [],
			'book' => $pdfMetadata['books'] ?? [],
			'work' => $pdfMetadata['works'] ?? [],
			'tag' => $pdfMetadata['tags'] ?? [],
			'artist' => $pdfMetadata['artists'] ?? [],
		];

		foreach ($mapping as $type => $names) {
			foreach ($names as $name) {
				$cleanName = trim((string)$name);
				if ($cleanName === '') {
					continue;
				}

				$entityId = $this->resolveOrCreateEntity($libraryId, $type, $cleanName, $entityCache);
				if ($entityId !== null) {
					$this->entityMapper->linkSongEntity($songId, $entityId);
				}
			}
		}
	}

	/**
	 * @param array<string, array<string, int>> $entityCache
	 */
	public function resolveOrCreateEntity(
		int $libraryId,
		string $type,
		string $name,
		array &$entityCache = [],
	): ?int {
		if ($this->entityMapper === null) {
			return null;
		}

		$normType = InternalEntityMapper::normalizeType($type);
		$lookupKey = mb_strtolower(trim($name), 'UTF-8');
		if ($lookupKey === '') {
			return null;
		}

		if (isset($entityCache[$normType][$lookupKey])) {
			return $entityCache[$normType][$lookupKey];
		}

		$existing = $this->entityMapper->findByName($libraryId, $normType, $name);
		if ($existing !== null && $existing->id !== null) {
			$entityCache[$normType][$lookupKey] = $existing->id;
			return $existing->id;
		}

		$allInLib = $this->entityMapper->findAllForLibrary($libraryId, $normType);
		foreach ($allInLib as $candidate) {
			if ($candidate->id !== null && mb_strtolower($candidate->name, 'UTF-8') === $lookupKey) {
				$entityCache[$normType][$lookupKey] = $candidate->id;
				return $candidate->id;
			}
		}

		$newEntity = new InternalEntity(
			id: null,
			uuid: InternalEntity::generateUuid(),
			libraryId: $libraryId,
			type: $normType,
			name: $name,
			createdAt: time(),
			updatedAt: time(),
		);

		$created = $this->entityMapper->insert($newEntity);
		if ($created->id !== null) {
			$entityCache[$normType][$lookupKey] = $created->id;
			return $created->id;
		}

		return null;
	}

	/**
	 * @return array{?int, int, string} [hash, pageCount, pageOrder]
	 */
	private function extractPdfFacts(File $fileNode): array {
		try {
			$content = MobileSheetsFileFacts::readFileContent($fileNode);
		} catch (\Throwable $e) {
			$this->logger->warning('Failed to read PDF content: ' . $fileNode->getName(), ['exception' => $e]);
			$content = '';
		}
		$facts = MobileSheetsPdf::extractFactsSafe($content, $fileNode->getName(), $this->logger);

		return [$facts['fileHash'], $facts['pageCount'], $facts['pageOrder']];
	}

	public function extractTitleFromFilename(string $filename): string {
		$base = str_contains($filename, '.')
			? pathinfo($filename, PATHINFO_FILENAME)
			: $filename;
		// Remove 3-digit index prefixes like "001 "
		$cleaned = preg_replace('/^\d{3}\s+/', '', $base);
		// Replace underscores with spaces
		$cleaned = str_replace('_', ' ', $cleaned ?? $base);

		return trim($cleaned);
	}

	public function isIgnoredFilename(string $filename): bool {
		if ($filename === '' || str_starts_with($filename, '.') || str_starts_with($filename, '~$')) {
			return true;
		}
		$lower = strtolower($filename);
		if (in_array($lower, self::IGNORED_NAMES, true)) {
			return true;
		}
		if (str_ends_with($lower, '.db')
			|| str_ends_with($lower, '.db-wal')
			|| str_ends_with($lower, '.db-shm')
			|| str_ends_with($lower, '.db-journal')
			|| str_ends_with($lower, '_hashcodes.txt')
			|| str_ends_with($lower, '.part')
			|| str_ends_with($lower, '.filepart')
		) {
			return true;
		}
		return false;
	}

	/**
	 * @param array<int, File> $result
	 */
	private function collectLibraryFiles(Folder $folder, array &$result, bool $isRoot = false): void {
		foreach ($folder->getDirectoryListing() as $node) {
			if ($node instanceof File) {
				$name = $node->getName();
				if ($this->isIgnoredFilename($name)) {
					continue;
				}
				$result[(int)$node->getId()] = $node;
			} elseif ($node instanceof Folder) {
				$folderName = $node->getName();
				if (str_starts_with($folderName, '.')) {
					continue;
				}
				if ($isRoot && in_array(strtolower($folderName), self::IGNORED_ROOT_FOLDERS, true)) {
					continue;
				}
				$this->collectLibraryFiles($node, $result, isRoot: false);
			}
		}
	}
}
