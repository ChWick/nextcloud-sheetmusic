<?php

declare(strict_types=1);

namespace OCA\SheetMusic\Service;

use OCA\SheetMusic\Db\InternalLibrary;
use OCA\SheetMusic\Db\InternalSongFile;
use OCA\SheetMusic\Db\InternalSongFileMapper;
use OCA\SheetMusic\Db\InternalSongMapper;
use OCA\SheetMusic\Listener\SheetMusicFileEventListener;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsSong;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\IUser;
use Psr\Log\LoggerInterface;

/**
 * Handles song folder provisioning, naming-rule path regeneration, and PDF metadata sync
 * for files attached to songs in a library.
 */
class SongFileSyncService {
	public function __construct(
		private LibraryService $libraryService,
		private FileManager $fileManager,
		private IRootFolder $rootFolder,
		private LoggerInterface $logger,
		private InternalSongFileMapper $internalSongFileMapper,
		private InternalSongMapper $internalSongMapper,
	) {
	}

	/**
	 * Ensure a Song owns a dedicated folder (`sheetmusic_songs.folder_id`) inside the library,
	 * creating it if missing and adopting/moving any loose files already belonging to that song.
	 */
	public function ensureSongFolderForSong(
		IUser $user,
		int $targetLibraryId,
		int $songId,
		?Folder $userFolder = null,
		?Folder $libraryFolder = null,
		?string $libraryDir = null,
	): ?Folder {
		if ($songId <= 0) {
			return null;
		}
		$song = $this->internalSongMapper->findById($songId);
		if ($song === null || $song->libraryId !== $targetLibraryId) {
			return null;
		}

		if ($userFolder === null || $libraryFolder === null || $libraryDir === null) {
			$target = $this->resolveLibraryTarget($user, $targetLibraryId);
			if ($target === null) {
				return null;
			}
			['userFolder' => $userFolder, 'targetFolder' => $libraryFolder, 'libraryDir' => $libraryDir] = $target;
		}

		if ($song->folderId !== null && $song->folderId > 0) {
			try {
				$nodes = $userFolder->getById($song->folderId);
				if ($nodes !== [] && $nodes[0] instanceof Folder) {
					return $nodes[0];
				}
			} catch (\Throwable) {
			}
		}

		$autoPaths = $this->libraryService->isAutoPathsEnabled($user->getUID(), $targetLibraryId);
		$preset = $this->libraryService->getNamingRulePreset($user->getUID(), $targetLibraryId);
		$msSong = $this->internalSongMapper->findSong($songId, $user);

		$isMultiComposerBook = false;
		if ($msSong !== null && $autoPaths && $preset === SongPathNamingRule::PRESET_AUTO && $msSong->books !== []) {
			$multiComposerBooks = $this->internalSongMapper->findMultiComposerBookNames($targetLibraryId);
			$isMultiComposerBook = SongPathNamingRule::isMultiComposerBook($msSong, $multiComposerBooks);
		}

		$relSongFolder = $msSong !== null
			? SongPathNamingRule::createSongFolderPath($msSong, $autoPaths, $preset, $isMultiComposerBook)
			: SongPathNamingRule::normalizeGeneratedPathSegment($song->title !== '' ? $song->title : 'Untitled');

		$baseDesiredRel = trim(($libraryDir === '' ? '' : $libraryDir . '/') . ltrim($relSongFolder, '/'), '/');
		$finalRel = $baseDesiredRel;
		$songFolder = null;

		for ($counter = 2; $counter <= 200; $counter++) {
			if (!$userFolder->nodeExists($finalRel)) {
				break;
			}
			$existingNode = $userFolder->get($finalRel);
			if ($existingNode instanceof Folder) {
				$owner = $this->internalSongMapper->findByFolderId($targetLibraryId, (int)$existingNode->getId());
				if ($owner === null || $owner->id === $song->id) {
					$songFolder = $existingNode;
					break;
				}
			}
			$finalRel = $baseDesiredRel . ' (' . $counter . ')';
		}

		if ($songFolder === null) {
			$parentRel = str_replace(DIRECTORY_SEPARATOR, '/', dirname($finalRel));
			if ($parentRel !== '' && $parentRel !== '.') {
				$this->fileManager->ensureParentFolder($userFolder, $finalRel);
			}
			/** @var Folder $songFolder */
			$songFolder = SheetMusicFileEventListener::runWithoutListener(
				static fn () => $userFolder->newFolder($finalRel),
			);
		}

		$song->folderId = (int)$songFolder->getId();
		$this->internalSongMapper->update($song);

		// Move any existing loose files of this song into its newly assigned Song Folder
		$existingSongFiles = $this->internalSongFileMapper->findAllForSong($songId);
		foreach ($existingSongFiles as $sf) {
			try {
				$nodes = $userFolder->getById($sf->fileId);
				if ($nodes === [] || !($nodes[0] instanceof File)) {
					continue;
				}
				$fNode = $nodes[0];
				$parent = $fNode->getParent();
				if ($parent instanceof Folder && (int)$parent->getId() === (int)$songFolder->getId()) {
					continue;
				}
				$shared = array_filter(
					$this->internalSongFileMapper->findByFileId($sf->fileId),
					static fn (InternalSongFile $other): bool => $other->songId !== $songId && $other->deletedAt === null,
				);
				if ($shared !== []) {
					continue;
				}
				$songFolderRel = ltrim((string)($userFolder->getRelativePath($songFolder->getPath()) ?? ''), '/');
				$destRel = $this->fileManager->uniqueRelativePath(
					$userFolder,
					($songFolderRel === '' ? '' : $songFolderRel . '/') . $fNode->getName(),
				);
				$destInternal = rtrim($userFolder->getPath(), '/') . '/' . $destRel;
				SheetMusicFileEventListener::runWithoutListener(static function () use ($fNode, $destInternal): void {
					$fNode->move($destInternal);
				});
			} catch (\Throwable) {
			}
		}

		return $songFolder;
	}

	public function syncSongFileMetadata(
		IUser $user,
		string $databasePath = '',
		int $songId = 0,
		?int $libraryId = null,
		?MobileSheetsSong $resolvedSong = null,
	): void {
		if ($libraryId !== null && !$this->libraryService->isAutoPdfMetadataEnabled($user->getUID(), $libraryId)) {
			return;
		}

		if ($libraryId === null) {
			return;
		}

		$song = $resolvedSong ?? $this->internalSongMapper->findSong($songId, $user);

		if ($song === null) {
			$this->logger->warning('Could not find the song to sync its metadata into attached files', [
				'libraryId' => $libraryId,
				'songId' => $songId,
			]);
			return;
		}

		foreach ($song->files as $file) {
			$this->logger->debug('Syncing song metadata into an attached file', [
				'songId' => $songId,
				'fileId' => $file->id,
				'path' => $file->path,
			]);

			try {
				$this->fileManager->syncMetadataIntoFile($song, $file, $user, $databasePath);
			} catch (\Throwable $exception) {
				$this->logger->warning('Could not write the song metadata into an attached file', [
					'exception' => $exception,
					'songId' => $songId,
					'fileId' => $file->id,
					'path' => $file->path,
				]);
			}
		}
	}

	/**
	 * Pre-resolve library auto-path settings and folder once for batch song syncs.
	 *
	 * @return array{autoPaths: bool, preset: ?string, targetFolder: ?Folder}
	 */
	public function resolveSyncContext(IUser $user, int $targetLibraryId): array {
		$autoPaths = $this->libraryService->isAutoPathsEnabled($user->getUID(), $targetLibraryId);
		$preset = null;
		$targetFolder = null;
		if ($autoPaths) {
			$preset = $this->libraryService->getNamingRulePreset($user->getUID(), $targetLibraryId);
			if (!SongPathNamingRule::isDisabledPreset($preset)) {
				try {
					$targetFolder = $this->fileManager->libraryFolder($targetLibraryId, $user);
				} catch (\Throwable) {
					$targetFolder = null;
				}
			}
		}

		return [
			'autoPaths' => $autoPaths,
			'preset' => $preset,
			'targetFolder' => $targetFolder,
		];
	}

	/**
	 * Regenerate file paths and sync PDF metadata for multiple songs using a shared library context.
	 *
	 * @param list<int> $songIds
	 */
	public function syncMultipleSongFiles(IUser $user, array $songIds, int $targetLibraryId): void {
		if ($songIds === []) {
			return;
		}

		['autoPaths' => $autoPaths, 'preset' => $preset, 'targetFolder' => $targetFolder] = $this->resolveSyncContext($user, $targetLibraryId);
		foreach ($songIds as $songId) {
			$this->syncSongFiles($user, (int)$songId, $targetLibraryId, $autoPaths, $preset, $targetFolder);
		}
	}

	/**
	 * Regenerate file paths (when autoPaths is enabled and a naming rule is active)
	 * and sync PDF metadata (when autoPdfMetadata is enabled) for a song.
	 */
	public function syncSongFiles(
		IUser $user,
		int $songId,
		int $targetLibraryId,
		?bool $autoPaths = null,
		?string $preset = null,
		?Folder $targetFolder = null,
	): void {
		$resolvedSong = $this->regenerateSongFilePathsIfEnabled(
			$user,
			$songId,
			$targetLibraryId,
			$autoPaths,
			$preset,
			$targetFolder,
		);
		$this->syncSongFileMetadata($user, '', $songId, $targetLibraryId, $resolvedSong);
	}

	public function regenerateSongFilePathsIfEnabled(
		IUser $user,
		int $songId,
		int $targetLibraryId,
		?bool $autoPaths = null,
		?string $preset = null,
		?Folder $targetFolder = null,
	): ?MobileSheetsSong {
		if ($songId <= 0) {
			return null;
		}

		$autoPaths ??= $this->libraryService->isAutoPathsEnabled($user->getUID(), $targetLibraryId);
		if (!$autoPaths) {
			return null;
		}

		$preset ??= $this->libraryService->getNamingRulePreset($user->getUID(), $targetLibraryId);
		if (SongPathNamingRule::isDisabledPreset($preset)) {
			return null;
		}

		try {
			$targetFolder ??= $this->fileManager->libraryFolder($targetLibraryId, $user);
			return $this->fileManager->regenerateSongFilePaths($songId, $user, $targetFolder, '', null, $preset);
		} catch (\Throwable $e) {
			$this->logger->debug('Could not regenerate file paths for song', [
				'exception' => $e,
				'libraryId' => $targetLibraryId,
				'songId' => $songId,
			]);
			return null;
		}
	}

	/**
	 * @return array{userFolder: Folder, targetFolder: Folder, libraryDir: string}|null
	 */
	private function resolveLibraryTarget(IUser $user, int $libraryId): ?array {
		$library = $this->libraryService->getAccessibleLibrary($user->getUID(), $libraryId);
		if ($library === null) {
			return null;
		}
		$userFolder = $this->rootFolder->getUserFolder($user->getUID());
		$targetFolder = $this->fileManager->libraryFolder($libraryId, $user);
		$libraryDir = $library->getFolderPath();
		if ($libraryDir === '') {
			$rel = $userFolder->getRelativePath($targetFolder->getPath());
			$libraryDir = $rel !== null ? InternalLibrary::normalizeFolderPath($rel) : '';
		}
		return [
			'userFolder' => $userFolder,
			'targetFolder' => $targetFolder,
			'libraryDir' => $libraryDir,
		];
	}
}
