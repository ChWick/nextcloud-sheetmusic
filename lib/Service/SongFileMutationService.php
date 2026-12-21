<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Service;

use OCA\SheetMusic\Db\InternalEntity;
use OCA\SheetMusic\Db\InternalEntityMapper;
use OCA\SheetMusic\Db\InternalSong;
use OCA\SheetMusic\Db\InternalSongFile;
use OCA\SheetMusic\Db\InternalSongFileMapper;
use OCA\SheetMusic\Db\InternalSongMapper;
use OCA\SheetMusic\Db\LibraryData;
use OCA\SheetMusic\Db\LibraryMapper;
use OCA\SheetMusic\Listener\SheetMusicFileEventListener;
use OCP\IUser;
use Psr\Log\LoggerInterface;

/**
 * Handles in-place metadata, page-order, voice assignment, and cross-song reassignment
 * mutations for existing song file records.
 */
class SongFileMutationService {
	public function __construct(
		private SongFileService $songFileService,
		private LibraryService $libraryService,
		private FileManager $fileManager,
		private LoggerInterface $logger,
		private InternalSongFileMapper $internalSongFileMapper,
		private InternalSongMapper $internalSongMapper,
		private LibraryMapper $libraryMapper,
		private ?InternalEntityMapper $internalEntityMapper = null,
	) {
	}

	public function updateSongFilePageOrder(
		IUser $user,
		int $libraryId,
		int $songId,
		int $fileId,
		?string $pageOrder,
	): ?LibraryData {
		try {
			$fileRecord = $this->songFileService->resolveSongFileRecord($fileId, $songId);
			if ($fileRecord === null) {
				return null;
			}

			$normalized = InternalSongFile::normalizePageOrder($pageOrder, $fileRecord->pageCount);
			$fileRecord->pageOrder = $normalized;
			$now = time();
			$fileRecord->updatedAt = $now;
			$this->internalSongFileMapper->update($fileRecord);

			$this->songFileService->recordSongFileHistory(
				$fileRecord->songId,
				$user,
				'Updated page order to ' . ($normalized ?? 'default'),
				touchSong: true,
				timestamp: $now,
			);

			$targetLibraryId = $this->libraryService->getTargetLibraryId($libraryId);
			$this->libraryMapper->touch($targetLibraryId);
			return $this->songFileService->findLibraryDataForResponse($user, $libraryId);
		} catch (\Throwable $exception) {
			$this->logger->error('Could not update song file page order', [
				'exception' => $exception,
				'userId' => $user->getUID(),
				'libraryId' => $libraryId,
				'songId' => $songId,
				'fileId' => $fileId,
			]);
			throw $exception;
		}
	}

	/**
	 * Update per-file category, audio role, assigned multi-voice list, and/or short filename.
	 *
	 * @param list<int>|null $voiceIds
	 */
	public function updateSongFileMeta(
		IUser $user,
		int $libraryId,
		int $songId,
		int $fileId,
		?string $category = null,
		?string $audioRole = null,
		bool $hasAudioRole = false,
		?array $voiceIds = null,
		?string $newFilename = null,
	): ?LibraryData {
		$targetLibraryId = $this->libraryService->resolveWritableLibraryId($user->getUID(), $libraryId);
		if ($targetLibraryId === null) {
			return null;
		}

		$fileRecord = $this->songFileService->resolveSongFileRecord($fileId, $songId);
		if ($fileRecord === null || $fileRecord->id === null) {
			return null;
		}

		$song = $this->internalSongMapper->findById($fileRecord->songId);
		if ($song === null || $song->libraryId !== $targetLibraryId) {
			return null;
		}

		$now = time();
		$changed = false;

		if ($category !== null && trim($category) !== '') {
			$normCategory = strtolower(trim($category));
			if (!in_array($normCategory, InternalSongFile::VALID_CATEGORIES, true)) {
				throw new \InvalidArgumentException('Invalid file category');
			}
			if ($fileRecord->category !== $normCategory) {
				$fileRecord->category = $normCategory;
				$changed = true;
			}
		}

		if ($hasAudioRole) {
			$normRole = InternalSongFile::normalizeAudioRole($audioRole);
			if ($audioRole !== null && trim($audioRole) !== '' && $normRole === null) {
				throw new \InvalidArgumentException('Invalid audio role');
			}
			if ($fileRecord->audioRole !== $normRole) {
				$fileRecord->audioRole = $normRole;
				$changed = true;
			}
		}

		if ($voiceIds !== null) {
			$validVoiceIds = $this->filterValidLibraryVoiceIds($targetLibraryId, $voiceIds);
			$this->internalSongFileMapper->setFileVoices($fileRecord->id, $validVoiceIds);
			$fileRecord->voiceIds = $validVoiceIds;
			$changed = true;
		}

		if ($newFilename !== null && trim($newFilename) !== '') {
			['node' => $targetNode] = $this->songFileService->resolveSongFileNode($user, (int)$fileRecord->id, $fileRecord->songId);
			$currentName = $targetNode->getName();
			$currentExt = SongPathNamingRule::getFileExtension($currentName);
			$requested = trim($newFilename);
			if ($currentExt !== '' && SongPathNamingRule::getFileExtension($requested) === '') {
				$requested .= $currentExt;
			}
			$safeNewName = SongPathNamingRule::normalizeGeneratedPathSegment($requested);
			if ($safeNewName !== $currentName) {
				$parentFolder = $targetNode->getParent();
				if ($parentFolder->nodeExists($safeNewName)) {
					throw new FileAlreadyExistsException(sprintf('File "%s" already exists in this song folder.', $safeNewName));
				}
				$newInternalPath = rtrim($parentFolder->getPath(), '/') . '/' . $safeNewName;
				SheetMusicFileEventListener::runWithoutListener(static function () use ($targetNode, $newInternalPath): void {
					$targetNode->move($newInternalPath);
				});
				$changed = true;
			}
		}

		if ($changed) {
			$fileRecord->updatedAt = $now;
			$this->internalSongFileMapper->update($fileRecord);
			$this->songFileService->recordSongFileHistory(
				$fileRecord->songId,
				$user,
				'Updated file role or voice assignment',
				touchSong: true,
				timestamp: $now,
			);
			$this->libraryMapper->touch($targetLibraryId);
		}

		return $this->songFileService->findLibraryDataForResponse($user, $libraryId);
	}

	/**
	 * Move a file from one song into an existing song's folder OR split it into a brand-new song + folder.
	 */
	public function reassignSongFile(
		IUser $user,
		int $libraryId,
		int $songId,
		int $fileId,
		?int $targetSongId = null,
		?string $newSongTitle = null,
	): ?LibraryData {
		$targetLibraryId = $this->libraryService->resolveWritableLibraryId($user->getUID(), $libraryId);
		if ($targetLibraryId === null) {
			return null;
		}

		$fileRecord = $this->songFileService->resolveSongFileRecord($fileId, $songId);
		if ($fileRecord === null || $fileRecord->id === null) {
			return null;
		}

		$sourceSong = $this->internalSongMapper->findById($fileRecord->songId);
		if ($sourceSong === null || $sourceSong->libraryId !== $targetLibraryId) {
			return null;
		}

		$createdNewSong = false;
		$destSong = null;
		if ($targetSongId !== null && $targetSongId > 0) {
			$destSong = $this->internalSongMapper->findById($targetSongId);
			if ($destSong === null || $destSong->libraryId !== $targetLibraryId || $destSong->deletedAt !== null) {
				throw new \InvalidArgumentException('Target song not found in library');
			}
		} elseif ($newSongTitle !== null && trim($newSongTitle) !== '') {
			$cleanTitle = trim($newSongTitle);
			$now = time();
			$destSong = $this->internalSongMapper->insert(new InternalSong(
				id: null,
				uuid: InternalEntity::generateUuid(),
				libraryId: $targetLibraryId,
				title: $cleanTitle,
				sortTitle: $cleanTitle,
				createdAt: $now,
				updatedAt: $now,
			));
			if ($this->internalEntityMapper !== null && $destSong->id !== null) {
				foreach ($this->internalEntityMapper->findEntityIdsForSong((int)$sourceSong->id) as $entId) {
					$this->internalEntityMapper->linkSongEntity((int)$destSong->id, $entId);
				}
			}
			$createdNewSong = true;
		} else {
			throw new \InvalidArgumentException('Either targetSongId or newSongTitle is required');
		}

		if ($destSong->id === null || $destSong->id === $sourceSong->id) {
			return $this->songFileService->findLibraryDataForResponse($user, $libraryId);
		}

		$target = $this->songFileService->resolveLibraryTarget($user, $libraryId);
		if ($target !== null) {
			['userFolder' => $userFolder, 'targetFolder' => $libraryFolder, 'libraryDir' => $libraryDir] = $target;
			$destFolder = $this->songFileService->ensureSongFolderForSong(
				$user,
				$targetLibraryId,
				(int)$destSong->id,
				$userFolder,
				$libraryFolder,
				$libraryDir,
			);
			if ($destFolder !== null) {
				try {
					['node' => $fileNode] = $this->songFileService->resolveSongFileNode($user, (int)$fileRecord->id, $fileRecord->songId);
					$destFolderRel = ltrim((string)($userFolder->getRelativePath($destFolder->getPath()) ?? ''), '/');
					$uniqueRel = $this->fileManager->uniqueRelativePath(
						$userFolder,
						($destFolderRel === '' ? '' : $destFolderRel . '/') . $fileNode->getName(),
					);
					$destInternalPath = rtrim($userFolder->getPath(), '/') . '/' . $uniqueRel;
					if ($fileNode->getPath() !== $destInternalPath) {
						SheetMusicFileEventListener::runWithoutListener(static function () use ($fileNode, $destInternalPath): void {
							$fileNode->move($destInternalPath);
						});
					}
				} catch (\Throwable $e) {
					$this->logger->warning('Could not physically move reassigned song file', [
						'exception' => $e,
						'fileId' => $fileRecord->id,
					]);
				}
			}
		}

		$now = time();
		$fileRecord->songId = (int)$destSong->id;
		$fileRecord->updatedAt = $now;
		$this->internalSongFileMapper->update($fileRecord);

		$this->songFileService->recordSongFileHistory((int)$sourceSong->id, $user, 'Moved file to "' . $destSong->title . '"', touchSong: true, timestamp: $now);
		$this->songFileService->recordSongFileHistory((int)$destSong->id, $user, 'Received file from "' . $sourceSong->title . '"', touchSong: true, timestamp: $now);
		$this->libraryMapper->touch($targetLibraryId);

		$data = $this->songFileService->findLibraryDataForResponse($user, $libraryId);
		if ($createdNewSong) {
			$data->createdSongId = (int)$destSong->id;
		}
		return $data;
	}

	/**
	 * @param array<mixed> $voiceIds
	 * @return list<int>
	 */
	public function filterValidLibraryVoiceIds(int $targetLibraryId, array $voiceIds): array {
		$clean = array_values(array_unique(array_filter(
			array_map(static fn (mixed $v): int => is_numeric($v) ? (int)$v : 0, $voiceIds),
			static fn (int $v): bool => $v > 0,
		)));
		if ($clean === [] || $this->internalEntityMapper === null) {
			return $clean;
		}
		$entities = $this->internalEntityMapper->findByIds($clean);
		$allowed = [];
		foreach ($clean as $vid) {
			$ent = $entities[$vid] ?? null;
			if ($ent !== null
				&& $ent->libraryId === $targetLibraryId
				&& $ent->deletedAt === null
				&& in_array(InternalEntityMapper::normalizeType($ent->type), ['voice', 'instrument'], true)
			) {
				$allowed[] = $vid;
			}
		}
		return $allowed;
	}
}
