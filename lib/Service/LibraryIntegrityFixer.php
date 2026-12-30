<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Service;

use OCA\SheetMusic\Db\InternalEntityMapper;
use OCA\SheetMusic\Db\InternalSongAttributeMapper;
use OCA\SheetMusic\Db\InternalSongFile;
use OCA\SheetMusic\Db\InternalSongFileMapper;
use OCA\SheetMusic\Db\InternalSongMapper;
use OCA\SheetMusic\Db\LibraryMapper;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsFileFacts;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsPathResolver;
use OCA\SheetMusic\Util\SongReferenceLinks;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\IUser;
use Psr\Log\LoggerInterface;

class LibraryIntegrityFixer {
	private ?OrphanFileLinker $orphanFileLinker = null;

	public function __construct(
		private LibraryService $libraryService,
		private FileManager $fileManager,
		private IRootFolder $rootFolder,
		private MobileSheetsPathResolver $pathResolver,
		private LoggerInterface $logger,
		private InternalEntityMapper $internalEntityMapper,
		private InternalSongMapper $internalSongMapper,
		private InternalSongFileMapper $internalSongFileMapper,
		private LibraryMapper $libraryMapper,
		private InternalSongAttributeMapper $internalSongAttributeMapper,
		private LibraryOrphanScanner $orphanScanner,
		private ?LibraryIntegrityService $integrityService = null,
		private ?WorkMetadataStore $workMetadataStore = null,
		private ?BookMetadataStore $bookMetadataStore = null,
	) {
	}

	public function setIntegrityService(LibraryIntegrityService $integrityService): void {
		$this->integrityService = $integrityService;
	}

	/**
	 * @return list<IntegrityIssue>
	 */
	private function checkIntegrity(int $libraryId, string $userId): array {
		if ($this->integrityService === null) {
			return [];
		}

		return $this->integrityService->checkIntegrity($libraryId, $userId);
	}

	/**
	 * Automatically resolve/fix a single integrity issue.
	 *
	 * @return array{success: bool, fixedCount: int, message: string}
	 */
	public function fixIssue(
		int $libraryId,
		string $userId,
		string $issueType,
		?int $songId = null,
		?int $fileId = null,
		?string $entityType = null,
		?int $entityId = null,
		?string $path = null,
	): array {
		if ($issueType === IntegrityIssue::TYPE_MISSING_FILE && ($fileId !== null || ($path !== null && trim($path) !== ''))) {
			$fixed = 0;
			if ($fileId !== null) {
				$fileRecord = $this->internalSongFileMapper->findById($fileId);
				if ($fileRecord !== null) {
					$this->internalSongFileMapper->delete($fileId, hardDelete: false);
					$fixed++;
				}
			}

			if ($fixed > 0) {
				$this->libraryMapper->touch($libraryId);

				return [
					'success' => true,
					'fixedCount' => $fixed,
					'message' => 'Missing file record removed.',
				];
			}

			return [
				'success' => false,
				'fixedCount' => 0,
				'message' => 'Missing file record could not be found.',
			];
		}

		if ($issueType === IntegrityIssue::TYPE_ORPHAN_FILE) {
			if ($path === null || trim($path) === '') {
				return [
					'success' => false,
					'fixedCount' => 0,
					'message' => 'Orphan file path is required.',
				];
			}

			return $this->fixOrphanFileIssue($libraryId, $userId, $path, $songId);
		}

		if ($issueType === IntegrityIssue::TYPE_DUPLICATE_ENTITY && $entityType !== null && $entityId !== null) {
			$normType = InternalEntityMapper::normalizeType($entityType);
			foreach ($this->internalEntityMapper->findDuplicateEntities($libraryId) as $duplicateEntity) {
				if ($duplicateEntity->entityType !== $normType || $duplicateEntity->keepId !== $entityId) {
					continue;
				}

				$merged = $this->internalEntityMapper->mergeEntities(
					$libraryId,
					$normType,
					$entityId,
					$duplicateEntity->duplicateIds,
				);
				$this->libraryMapper->touch($libraryId);

				return [
					'success' => $merged > 0,
					'fixedCount' => $merged > 0 ? 1 : 0,
					'message' => $merged > 0
						? sprintf('Merged %d duplicate entity record(s) into ID %d.', $merged, $entityId)
						: 'No duplicate entity records remained to fix.',
				];
			}

			return [
				'success' => false,
				'fixedCount' => 0,
				'message' => 'The duplicate entity records were not found in the current library audit.',
			];
		}

		if ($issueType === IntegrityIssue::TYPE_DUPLICATE_ENTITY_ASSIGNMENT && $songId !== null) {
			$isCurrentIssue = false;
			foreach ($this->checkIntegrity($libraryId, $userId) as $issue) {
				if ($issue->type === IntegrityIssue::TYPE_DUPLICATE_ENTITY_ASSIGNMENT && $issue->songId === $songId) {
					$isCurrentIssue = true;
					break;
				}
			}
			if (!$isCurrentIssue) {
				return [
					'success' => false,
					'fixedCount' => 0,
					'message' => 'The duplicate entity assignments were not found in the current library audit.',
				];
			}

			$removed = $this->internalEntityMapper->removeDuplicateSongEntityAssignments($libraryId, $songId);
			$this->libraryMapper->touch($libraryId);

			return [
				'success' => $removed > 0,
				'fixedCount' => $removed > 0 ? 1 : 0,
				'message' => $removed > 0
					? sprintf('Removed %d duplicate entity assignment(s).', $removed)
					: 'No duplicate entity assignments remained to fix.',
			];
		}

		if ($issueType === IntegrityIssue::TYPE_WORK_COMPOSER_MISMATCH && $songId !== null) {
			return $this->fixWorkComposerMismatch($libraryId, $userId, $songId, $entityId);
		}

		if ($issueType === IntegrityIssue::TYPE_WORK_MIXED_COMPOSERS && $entityId !== null) {
			return $this->fixWorkMixedComposers($libraryId, $entityId);
		}

		if ($issueType === IntegrityIssue::TYPE_WORK_CATALOG_DUPLICATION) {
			return $this->fixWorkCatalogDuplication($libraryId, $userId, $songId, $entityId);
		}

		if ($issueType === IntegrityIssue::TYPE_BOOK_PUBLISHER_DUPLICATION) {
			return $this->fixBookPublisherDuplication($libraryId, $songId, $entityId);
		}

		$fixedRelational = $this->fixRelationalIssue($libraryId, $issueType);
		if ($fixedRelational !== null) {
			return [
				'success' => $fixedRelational > 0,
				'fixedCount' => $fixedRelational > 0 ? 1 : 0,
				'message' => $this->describeRelationalFix($issueType, $fixedRelational),
			];
		}

		if ($issueType === IntegrityIssue::TYPE_STUCK_PAGE_ORDER && $fileId !== null) {
			return $this->fixStuckPageOrder($libraryId, $userId, $fileId);
		}

		if ($issueType === IntegrityIssue::TYPE_PAGE_COUNT_MISMATCH && $fileId !== null) {
			return $this->fixPageCountMismatch($libraryId, $userId, $fileId);
		}

		if ($issueType === IntegrityIssue::TYPE_INVALID_NAMING_RULE && $songId !== null) {
			['user' => $user, 'targetFolder' => $targetFolder] = $this->getUserLibraryContext($libraryId, $userId);

			$song = $this->internalSongMapper->findSong($songId, $user);
			if ($song !== null) {
				$targetFolderPath = (string)$targetFolder->getPath();
				foreach ($song->files as $songFile) {
					$pathObj = $this->pathResolver->fromStored($songFile->path, $user);
					if ($pathObj === null) {
						return [
							'success' => false,
							'fixedCount' => 0,
							'message' => sprintf('Cannot apply naming rule for "%s": file "%s" is missing.', $song->title, basename($songFile->path)),
						];
					}
					$relativeToTarget = $this->pathResolver->relativeToFolder($pathObj->internal, $targetFolderPath);
					if (!$this->orphanScanner->fileNodeExists($targetFolder, $relativeToTarget)) {
						return [
							'success' => false,
							'fixedCount' => 0,
							'message' => sprintf('Cannot apply naming rule for "%s": file "%s" does not exist.', $song->title, basename($songFile->path)),
						];
					}
				}
			}

			try {
				$this->fileManager->regenerateSongFilePaths($songId, $user, $targetFolder);
				$this->libraryMapper->touch($libraryId);

				return [
					'success' => true,
					'fixedCount' => 1,
					'message' => 'File path updated according to naming rules.',
				];
			} catch (\Throwable $e) {
				$this->logger->warning(sprintf('Cannot auto-fix naming rule for song ID %d: %s', $songId, $e->getMessage()));
				return [
					'success' => false,
					'fixedCount' => 0,
					'message' => 'Failed to apply naming rule: ' . $e->getMessage(),
				];
			}
		}

		if ($issueType !== IntegrityIssue::TYPE_PDF_METADATA_MISMATCH || $songId === null || $fileId === null) {
			return [
				'success' => false,
				'fixedCount' => 0,
				'message' => 'This issue does not include the information required for an automatic fix.',
			];
		}

		['user' => $user] = $this->getUserLibraryContext($libraryId, $userId);
		$issue = $this->findPdfMetadataMismatch($libraryId, $userId, $songId, $fileId);
		if ($issue === null) {
			return [
				'success' => false,
				'fixedCount' => 0,
				'message' => 'The PDF metadata mismatch was not found in the current library audit.',
			];
		}

		$this->fixPdfMetadataMismatch($issue, $libraryId, $user);
		$this->libraryMapper->touch($libraryId);

		return [
			'success' => true,
			'fixedCount' => 1,
			'message' => 'Updated the PDF metadata to match its song.',
		];
	}

	/**
	 * Automatically resolve/fix all fixable issues of a specific type (or all fixable types).
	 *
	 * @return array{success: bool, fixedCount: int, message: string}
	 */
	public function fixAllIssues(int $libraryId, string $userId, ?string $issueType = null, ?callable $onProgress = null): array {
		['user' => $user, 'targetFolder' => $targetFolder] = $this->getUserLibraryContext($libraryId, $userId);

		$issues = $this->checkIntegrity($libraryId, $userId);

		$fixedCount = 0;
		$processedSongs = [];
		$duplicateClientIdsFixed = false;
		$errors = [];

		$fixableIssues = array_values(array_filter($issues, function ($issue) use ($issueType) {
			if (!$issue->fixable) {
				return false;
			}
			if ($issueType !== null && $issueType !== '' && $issue->type !== $issueType) {
				return false;
			}
			return true;
		}));
		$totalFixable = count($fixableIssues);
		$currentIndex = 0;
		$songsByIdCache = null;

		foreach ($fixableIssues as $issue) {
			$currentIndex++;
			if ($onProgress !== null) {
				$detail = $issue->songTitle ?? $issue->description ?? $issue->type;
				$onProgress('fixing', $currentIndex, $totalFixable, $detail);
			}

			if ($issue->type === IntegrityIssue::TYPE_INVALID_NAMING_RULE && $issue->songId !== null) {
				if (isset($processedSongs[$issue->songId])) {
					continue;
				}
				$hasMissingFile = false;
				foreach ($issues as $checkIssue) {
					if ($checkIssue->songId === $issue->songId && $checkIssue->type === IntegrityIssue::TYPE_MISSING_FILE) {
						$hasMissingFile = true;
						break;
					}
				}
				if ($hasMissingFile) {
					continue;
				}
				try {
					$this->fileManager->regenerateSongFilePaths($issue->songId, $user, $targetFolder);
					$processedSongs[$issue->songId] = true;
					$fixedCount++;
				} catch (\Throwable $e) {
					$this->logger->warning(sprintf('Cannot auto-fix naming rule for song ID %d during batch fix: %s', $issue->songId, $e->getMessage()));
					$songName = $issue->songTitle ?? ('song ID ' . $issue->songId);
					$errors[] = sprintf('Failed to apply naming rule for "%s": %s', $songName, $e->getMessage());
				}
			} elseif ($issue->type === IntegrityIssue::TYPE_DUPLICATE_ENTITY_ASSIGNMENT && $issue->songId !== null) {
				try {
					$removed = $this->internalEntityMapper->removeDuplicateSongEntityAssignments($libraryId, $issue->songId);
					if ($removed > 0) {
						$fixedCount++;
					}
					$processedSongs[$issue->songId] = true;
				} catch (\Throwable $e) {
					$this->logger->warning('Cannot auto-fix duplicate entity assignments', [
						'exception' => $e,
						'songId' => $issue->songId,
					]);
					$errors[] = sprintf('Failed to remove duplicate entity assignments: %s', $e->getMessage());
				}
			} elseif ($issue->type === IntegrityIssue::TYPE_DUPLICATE_ENTITY) {
				$details = $issue->details;
				if (!is_array($details)
					|| !isset($details['entityType'])
					|| !isset($details['keepId'])
					|| !isset($details['duplicateIds'])
					|| !is_string($details['entityType'])
					|| !is_int($details['keepId'])
					|| !is_array($details['duplicateIds'])
				) {
					continue;
				}
				try {
					$normType = InternalEntityMapper::normalizeType($details['entityType']);
					$merged = $this->internalEntityMapper->mergeEntities(
						$libraryId,
						$normType,
						$details['keepId'],
						$details['duplicateIds'],
					);
					if ($merged > 0) {
						$fixedCount++;
					}
				} catch (\Throwable $e) {
					$this->logger->warning('Cannot auto-fix duplicate entity records', [
						'exception' => $e,
						'entityType' => $details['entityType'] ?? 'unknown',
						'keepId' => $details['keepId'] ?? null,
					]);
					$errors[] = sprintf('Failed to merge duplicate entity records: %s', $e->getMessage());
				}
			} elseif ($this->isRelationalIssueType($issue->type)) {
				if ($issue->type === IntegrityIssue::TYPE_DUPLICATE_CLIENT_ID) {
					if ($duplicateClientIdsFixed) {
						continue;
					}
					$duplicateClientIdsFixed = true;
				}
				$fixedRelational = $this->fixRelationalIssue($libraryId, $issue->type);
				if ($fixedRelational !== null && $fixedRelational > 0) {
					$fixedCount++;
				}
			} elseif ($issue->type === IntegrityIssue::TYPE_ORPHAN_FILE && $issue->path !== null) {
				try {
					$res = $this->fixOrphanFileIssue($libraryId, $userId, $issue->path, $issue->songId);
					if ($res['success']) {
						$fixedCount++;
					} else {
						$errors[] = sprintf('Failed to link orphan file "%s": %s', basename($issue->path), $res['message']);
					}
				} catch (\Throwable $e) {
					$this->logger->warning(sprintf('Cannot auto-fix orphan file "%s": %s', $issue->path, $e->getMessage()));
					$errors[] = sprintf('Failed to link orphan file "%s": %s', basename($issue->path), $e->getMessage());
				}
			} elseif ($issue->type === IntegrityIssue::TYPE_PDF_METADATA_MISMATCH && $issue->songId !== null && $issue->fileId !== null) {
				try {
					if ($songsByIdCache === null) {
						$songsByIdCache = [];
						foreach ($this->internalSongMapper->findLibraryData($libraryId, $user)->songs as $s) {
							$songsByIdCache[$s->id] = $s;
						}
					}
					$this->fixPdfMetadataMismatch($issue, $libraryId, $user, $songsByIdCache[$issue->songId] ?? null);
					$fixedCount++;
				} catch (\Throwable $e) {
					$this->logger->warning(sprintf(
						'Cannot auto-fix PDF metadata for song ID %d and file ID %d: %s',
						$issue->songId,
						$issue->fileId,
						$e->getMessage(),
					));
					$errors[] = sprintf(
						'Failed to update PDF metadata for "%s": %s',
						$issue->songTitle ?? ('song ID ' . $issue->songId),
						$e->getMessage(),
					);
				}
			} elseif ($issue->type === IntegrityIssue::TYPE_MISSING_FILE && $issue->fixable) {
				try {
					$res = $this->fixIssue(
						$libraryId,
						$userId,
						$issue->songId,
						issueType: IntegrityIssue::TYPE_MISSING_FILE,
						fileId: $issue->fileId,
						path: $issue->path,
					);
					if ($res['success']) {
						$fixedCount++;
					}
				} catch (\Throwable $e) {
					$this->logger->warning('Cannot auto-fix missing file: ' . $e->getMessage());
				}
			} elseif ($issue->type === IntegrityIssue::TYPE_STUCK_PAGE_ORDER && $issue->fileId !== null) {
				try {
					$res = $this->fixStuckPageOrder($libraryId, $userId, $issue->fileId);
					if ($res['success']) {
						$fixedCount++;
					} else {
						$errors[] = $res['message'];
					}
				} catch (\Throwable $e) {
					$this->logger->warning('Cannot auto-fix stuck page order: ' . $e->getMessage());
					$errors[] = 'Failed to reset page order: ' . $e->getMessage();
				}
			} elseif ($issue->type === IntegrityIssue::TYPE_PAGE_COUNT_MISMATCH && $issue->fileId !== null) {
				try {
					$res = $this->fixPageCountMismatch($libraryId, $userId, $issue->fileId);
					if ($res['success']) {
						$fixedCount++;
					} else {
						$errors[] = $res['message'];
					}
				} catch (\Throwable $e) {
					$this->logger->warning('Cannot auto-fix page count mismatch: ' . $e->getMessage());
					$errors[] = 'Failed to fix page count: ' . $e->getMessage();
				}
			} elseif ($issue->type === IntegrityIssue::TYPE_WORK_COMPOSER_MISMATCH && $issue->songId !== null) {
				try {
					$wId = isset($issue->details['workId']) && is_int($issue->details['workId']) ? $issue->details['workId'] : null;
					$res = $this->fixWorkComposerMismatch($libraryId, $userId, $issue->songId, $wId);
					if ($res['success']) {
						$fixedCount++;
					} else {
						$errors[] = $res['message'];
					}
				} catch (\Throwable $e) {
					$this->logger->warning('Cannot auto-fix work composer mismatch: ' . $e->getMessage());
					$errors[] = 'Failed to assign work composer(s): ' . $e->getMessage();
				}
			} elseif ($issue->type === IntegrityIssue::TYPE_WORK_MIXED_COMPOSERS && isset($issue->details['workId']) && is_int($issue->details['workId'])) {
				try {
					$res = $this->fixWorkMixedComposers($libraryId, $issue->details['workId']);
					if ($res['success']) {
						$fixedCount++;
					} else {
						$errors[] = $res['message'];
					}
				} catch (\Throwable $e) {
					$this->logger->warning('Cannot auto-fix mixed composers work: ' . $e->getMessage());
					$errors[] = 'Failed to clear mixed work composers: ' . $e->getMessage();
				}
			} elseif ($issue->type === IntegrityIssue::TYPE_WORK_CATALOG_DUPLICATION) {
				try {
					$wId = isset($issue->details['workId']) && is_int($issue->details['workId']) ? $issue->details['workId'] : null;
					$res = $this->fixWorkCatalogDuplication($libraryId, $userId, $issue->songId, $wId);
					if ($res['success']) {
						$fixedCount++;
					} else {
						$errors[] = $res['message'];
					}
				} catch (\Throwable $e) {
					$this->logger->warning('Cannot auto-fix work catalog duplication: ' . $e->getMessage());
					$errors[] = 'Failed to deduplicate work catalog number: ' . $e->getMessage();
				}
			} elseif ($issue->type === IntegrityIssue::TYPE_BOOK_PUBLISHER_DUPLICATION) {
				try {
					$bId = isset($issue->details['bookId']) && is_int($issue->details['bookId']) ? $issue->details['bookId'] : null;
					$res = $this->fixBookPublisherDuplication($libraryId, $issue->songId, $bId);
					if ($res['success']) {
						$fixedCount++;
					} else {
						$errors[] = $res['message'];
					}
				} catch (\Throwable $e) {
					$this->logger->warning('Cannot auto-fix book publisher duplication: ' . $e->getMessage());
					$errors[] = 'Failed to deduplicate book publisher: ' . $e->getMessage();
				}
			}
		}

		if ($onProgress !== null && $totalFixable > 0) {
			$onProgress('finalizing', $totalFixable, $totalFixable, 'Finalizing changes...');
		}

		if ($fixedCount > 0) {
			$this->libraryMapper->touch($libraryId);
		}

		$success = $fixedCount > 0 || empty($errors);
		if ($fixedCount > 0 && empty($errors)) {
			$message = sprintf('Successfully fixed %d issue(s).', $fixedCount);
		} elseif ($fixedCount > 0) {
			$message = sprintf('Fixed %d issue(s), but some could not be resolved: %s', $fixedCount, implode(' ', $errors));
		} elseif (!empty($errors)) {
			$message = sprintf('Could not fix issues: %s', implode(' ', $errors));
		} else {
			$message = 'No fixable issues found.';
		}

		return [
			'success' => $success,
			'fixedCount' => $fixedCount,
			'message' => $message,
		];
	}

	public function fixPageCountMismatch(int $libraryId, string $userId, int $fileId): array {
		return $this->updateSongFilePageMetadata($libraryId, $userId, $fileId, static function (InternalSongFile $fileRecord, int $actualPageCount): array {
			if ($actualPageCount <= 0) {
				return [
					'success' => false,
					'fixedCount' => 0,
					'message' => 'Could not determine physical page count from file.',
				];
			}

			$fileRecord->pageCount = $actualPageCount;
			if (trim((string)($fileRecord->pageOrder ?? '')) === '') {
				$fileRecord->pageOrder = \OCA\SheetMusic\Sync\MobileSheets\MobileSheetsPdf::pageOrder($actualPageCount);
			}

			return [
				'success' => true,
				'fixedCount' => 1,
				'message' => sprintf('Updated page count to %d.', $actualPageCount),
			];
		});
	}

	public function fixStuckPageOrder(int $libraryId, string $userId, int $fileId): array {
		return $this->updateSongFilePageMetadata($libraryId, $userId, $fileId, static function (InternalSongFile $fileRecord, int $actualPageCount): array {
			$pageCount = $actualPageCount > 0 ? $actualPageCount : max(1, $fileRecord->pageCount);
			$newOrder = \OCA\SheetMusic\Sync\MobileSheets\MobileSheetsPdf::pageOrder($pageCount);
			$fileRecord->pageOrder = $newOrder;
			$fileRecord->pageCount = $pageCount;

			return [
				'success' => true,
				'fixedCount' => 1,
				'message' => sprintf('Reset page order to "%s".', $newOrder),
			];
		});
	}

	/**
	 * @param callable(InternalSongFile, int): array{success: bool, fixedCount: int, message: string} $mutator
	 * @return array{success: bool, fixedCount: int, message: string}
	 */
	private function updateSongFilePageMetadata(int $libraryId, string $userId, int $fileId, callable $mutator): array {
		$fileRecord = $this->internalSongFileMapper->findById($fileId);
		if ($fileRecord === null) {
			return [
				'success' => false,
				'fixedCount' => 0,
				'message' => 'Song file record not found.',
			];
		}

		$user = null;
		$targetFolder = null;
		try {
			['user' => $user, 'targetFolder' => $targetFolder] = $this->getUserLibraryContext($libraryId, $userId);
		} catch (\Throwable) {
			try {
				$userFolder = $this->rootFolder->getUserFolder($userId);
				$user = $userFolder->getOwner();
			} catch (\Throwable) {
			}
		}

		$actualPageCount = $user !== null ? $this->resolvePhysicalPageCount($fileRecord, $user, $targetFolder) : 0;
		$result = $mutator($fileRecord, $actualPageCount);
		if (!$result['success']) {
			return $result;
		}

		$now = time();
		$fileRecord->updatedAt = $now;
		$this->internalSongFileMapper->update($fileRecord);

		if ($fileRecord->songId > 0) {
			$song = $this->internalSongMapper->findById($fileRecord->songId);
			if ($song !== null) {
				$song->updatedAt = $now;
				$this->internalSongMapper->update($song);
			}
		}

		$this->libraryMapper->touch($libraryId);

		return $result;
	}

	private function resolvePhysicalPageCount(InternalSongFile $fileRecord, IUser $user, ?Folder $targetFolder): int {
		$detected = 0;
		if ($fileRecord->fileId > 0) {
			try {
				$userFolder = $this->rootFolder->getUserFolder($user->getUID());
				$nodes = $userFolder->getById($fileRecord->fileId);
				if (!empty($nodes) && $nodes[0] instanceof File) {
					$content = MobileSheetsFileFacts::readFileContent($nodes[0]);
					if ($content !== '') {
						$detected = \OCA\SheetMusic\Sync\MobileSheets\MobileSheetsPdf::pageCount($content);
					}
				}
			} catch (\Throwable) {
			}
		}

		if ($detected <= 0 && isset($fileRecord->path) && $fileRecord->path !== '') {
			try {
				$pathObj = $this->pathResolver->fromStored($fileRecord->path, $user);
				if ($pathObj !== null) {
					if ($targetFolder !== null) {
						$targetFolderPath = (string)$targetFolder->getPath();
						$rel = $this->pathResolver->relativeToFolder($pathObj->internal, $targetFolderPath);
						if ($rel !== null && $targetFolder->nodeExists(ltrim($rel, '/'))) {
							$node = $targetFolder->get(ltrim($rel, '/'));
							if ($node instanceof File) {
								$content = MobileSheetsFileFacts::readFileContent($node);
								if ($content !== '') {
									$detected = \OCA\SheetMusic\Sync\MobileSheets\MobileSheetsPdf::pageCount($content);
								}
							}
						}
					}
					if ($detected <= 0 && $this->rootFolder->nodeExists($pathObj->internal)) {
						$node = $this->rootFolder->get($pathObj->internal);
						if ($node instanceof File) {
							$content = MobileSheetsFileFacts::readFileContent($node);
							if ($content !== '') {
								$detected = \OCA\SheetMusic\Sync\MobileSheets\MobileSheetsPdf::pageCount($content);
							}
						}
					}
				}
			} catch (\Throwable) {
			}
		}

		return $detected;
	}

	private function findPdfMetadataMismatch(int $libraryId, string $userId, int $songId, int $fileId): ?IntegrityIssue {
		foreach ($this->checkIntegrity($libraryId, $userId) as $issue) {
			if ($issue->type === IntegrityIssue::TYPE_PDF_METADATA_MISMATCH
				&& $issue->songId === $songId
				&& $issue->fileId === $fileId) {
				return $issue;
			}
		}

		return null;
	}

	public function fixPdfMetadataMismatch(
		IntegrityIssue $issue,
		int $libraryId,
		\OCP\IUser $user,
		?\OCA\SheetMusic\Db\Song $preloadedSong = null,
	): void {
		if ($issue->songId === null || $issue->fileId === null) {
			throw new \RuntimeException('The PDF metadata issue does not identify a song and file.');
		}

		$song = $preloadedSong ?? $this->internalSongMapper->findSong($issue->songId, $user);
		if ($song === null) {
			throw new \RuntimeException(sprintf('Song %d was not found while fixing PDF metadata.', $issue->songId));
		}

		foreach ($song->files as $file) {
			if ($file->id === $issue->fileId) {
				$this->fileManager->syncMetadataIntoFile($song, $file, $user, '');
				return;
			}
		}

		throw new \RuntimeException(sprintf(
			'File %d is no longer attached to song %d.',
			$issue->fileId,
			$issue->songId,
		));
	}

	/**
	 * Auto-fix an orphan file by attaching it to the single matched song.
	 *
	 * @return array{success: bool, fixedCount: int, message: string}
	 */
	public function fixOrphanFileIssue(int $libraryId, string $userId, string $path, ?int $songId = null): array {
		['user' => $user, 'databasePath' => $databasePath, 'targetFolder' => $targetFolder] = $this->getUserLibraryContext($libraryId, $userId);
		$this->orphanFileLinker ??= new OrphanFileLinker(
			$this->libraryService,
			$this->fileManager,
			$this->pathResolver,
			$this->logger,
			$this->internalSongMapper,
			$this->internalSongFileMapper,
			$this->libraryMapper,
			$this->orphanScanner,
		);
		return $this->orphanFileLinker->linkOrphanFile($libraryId, $userId, $user, $databasePath, $targetFolder, $path, $songId);
	}

	public function isRelationalIssueType(string $type): bool {
		return in_array($type, [
			IntegrityIssue::TYPE_ORPHAN_ENTITY_ASSIGNMENT,
			IntegrityIssue::TYPE_ORPHAN_SONG_FILE,
			IntegrityIssue::TYPE_ORPHAN_SONG_ATTRIBUTE,
			IntegrityIssue::TYPE_ORPHAN_WORK_META,
			IntegrityIssue::TYPE_ORPHAN_BOOK_META,
			IntegrityIssue::TYPE_DUPLICATE_CLIENT_ID,
		], true);
	}

	/**
	 * Automatically resolves a relational integrity issue (orphans or duplicate client IDs).
	 *
	 * @return int|null Number of fixed rows, or null if the issue type is not a relational issue.
	 */
	public function fixRelationalIssue(int $libraryId, string $issueType): ?int {
		$fixed = match ($issueType) {
			IntegrityIssue::TYPE_ORPHAN_ENTITY_ASSIGNMENT => $this->internalEntityMapper->removeOrphanSongEntityAssignments($libraryId),
			IntegrityIssue::TYPE_ORPHAN_SONG_FILE => $this->internalSongFileMapper->removeOrphanSongFiles($libraryId),
			IntegrityIssue::TYPE_ORPHAN_SONG_ATTRIBUTE => $this->internalSongAttributeMapper->removeOrphanSongAttributes($libraryId),
			IntegrityIssue::TYPE_ORPHAN_WORK_META => $this->workMetadataStore !== null ? $this->workMetadataStore->removeOrphanWorkMeta($libraryId) : 0,
			IntegrityIssue::TYPE_ORPHAN_BOOK_META => $this->bookMetadataStore !== null ? $this->bookMetadataStore->removeOrphanBookMeta($libraryId) : 0,
			IntegrityIssue::TYPE_DUPLICATE_CLIENT_ID => $this->internalSongMapper->fixDuplicateClientIds($libraryId) + $this->internalEntityMapper->fixDuplicateClientIds($libraryId),
			default => null,
		};

		if ($fixed !== null && $fixed > 0) {
			$this->libraryMapper->touch($libraryId);
		}

		return $fixed;
	}

	public function describeRelationalFix(string $issueType, int $fixed): string {
		if ($fixed <= 0) {
			return match ($issueType) {
				IntegrityIssue::TYPE_ORPHAN_ENTITY_ASSIGNMENT => 'No orphan entity assignments remained to fix.',
				IntegrityIssue::TYPE_ORPHAN_SONG_FILE => 'No orphan song file records remained to fix.',
				IntegrityIssue::TYPE_ORPHAN_SONG_ATTRIBUTE => 'No orphan song attributes remained to fix.',
				IntegrityIssue::TYPE_ORPHAN_WORK_META => 'No orphan work metadata records remained to fix.',
				IntegrityIssue::TYPE_ORPHAN_BOOK_META => 'No orphan book metadata records remained to fix.',
				IntegrityIssue::TYPE_DUPLICATE_CLIENT_ID => 'No duplicate client_id records remained to fix.',
				default => 'No records remained to fix.',
			};
		}

		return match ($issueType) {
			IntegrityIssue::TYPE_ORPHAN_ENTITY_ASSIGNMENT => sprintf('Removed %d orphan entity assignment(s).', $fixed),
			IntegrityIssue::TYPE_ORPHAN_SONG_FILE => sprintf('Cleaned up %d orphan song file record(s).', $fixed),
			IntegrityIssue::TYPE_ORPHAN_SONG_ATTRIBUTE => sprintf('Cleaned up %d orphan song attribute record(s).', $fixed),
			IntegrityIssue::TYPE_ORPHAN_WORK_META => sprintf('Cleaned up %d orphan work metadata record(s).', $fixed),
			IntegrityIssue::TYPE_ORPHAN_BOOK_META => sprintf('Cleaned up %d orphan book metadata record(s).', $fixed),
			IntegrityIssue::TYPE_DUPLICATE_CLIENT_ID => sprintf('Reset %d duplicate client_id record(s).', $fixed),
			default => sprintf('Fixed %d record(s).', $fixed),
		};
	}

	/**
	 * @return array{success: bool, fixedCount: int, message: string}
	 */
	private function fixWorkComposerMismatch(int $libraryId, string $userId, int $songId, ?int $workId): array {
		$currentComposers = $this->internalEntityMapper->findEntityIdsForSong($songId, 'composer');
		if ($currentComposers !== []) {
			return [
				'success' => false,
				'fixedCount' => 0,
				'message' => 'Song already has composer(s) assigned; review manually before changing.',
			];
		}

		$targetWorkId = $workId;
		if ($targetWorkId === null || $targetWorkId <= 0) {
			$workIds = $this->internalEntityMapper->findEntityIdsForSong($songId, 'work');
			$targetWorkId = $workIds[0] ?? 0;
		}
		if ($targetWorkId <= 0 || $this->workMetadataStore === null) {
			return [
				'success' => false,
				'fixedCount' => 0,
				'message' => 'Work metadata store is unavailable or song has no linked work.',
			];
		}

		$meta = $this->workMetadataStore->getWorkMeta($libraryId, $targetWorkId);
		if ($meta['composerIds'] === []) {
			return [
				'success' => false,
				'fixedCount' => 0,
				'message' => 'The linked work has no default composers configured.',
			];
		}

		$this->internalEntityMapper->setSongEntitiesForType($songId, 'composer', $meta['composerIds']);
		$song = $this->internalSongMapper->findById($songId);
		if ($song !== null) {
			$song->updatedAt = time();
			$this->internalSongMapper->update($song);
		}
		$this->libraryMapper->touch($libraryId);

		return [
			'success' => true,
			'fixedCount' => 1,
			'message' => 'Assigned the work\'s default composer(s) to the song.',
		];
	}

	/**
	 * @return array{success: bool, fixedCount: int, message: string}
	 */
	private function fixWorkMixedComposers(int $libraryId, int $workId): array {
		if ($workId <= 0 || $this->workMetadataStore === null) {
			return [
				'success' => false,
				'fixedCount' => 0,
				'message' => 'Work metadata store is unavailable.',
			];
		}

		$meta = $this->workMetadataStore->getWorkMeta($libraryId, $workId);
		if ($meta['composerIds'] === []) {
			return [
				'success' => false,
				'fixedCount' => 0,
				'message' => 'Work has no default composers left to clear.',
			];
		}

		$this->workMetadataStore->setWorkMeta($libraryId, $workId, ['composerIds' => []]);
		$this->libraryMapper->touch($libraryId);

		return [
			'success' => true,
			'fixedCount' => 1,
			'message' => 'Cleared mixed default composers from the work; each song retains its own composer.',
		];
	}

	/**
	 * @return array{success: bool, fixedCount: int, message: string}
	 */
	private function fixWorkCatalogDuplication(int $libraryId, string $userId, ?int $songId, ?int $workId): array {
		if ($this->workMetadataStore === null) {
			return [
				'success' => false,
				'fixedCount' => 0,
				'message' => 'Work metadata store is unavailable.',
			];
		}

		// Case A: Clear duplicate opus / catalogNumber on a specific song
		if ($songId !== null && $songId > 0) {
			$song = $this->internalSongMapper->findById($songId);
			if ($song === null || $song->libraryId !== $libraryId) {
				return [
					'success' => false,
					'fixedCount' => 0,
					'message' => 'Song not found.',
				];
			}
			$targetWorkId = ($workId !== null && $workId > 0)
				? $workId
				: ($this->internalEntityMapper->findEntityIdsForSong($songId, 'work')[0] ?? 0);
			if ($targetWorkId <= 0) {
				return [
					'success' => false,
					'fixedCount' => 0,
					'message' => 'Song has no linked work.',
				];
			}

			$meta = $this->workMetadataStore->getWorkMeta($libraryId, $targetWorkId);
			$changed = false;
			if ($meta['opus'] !== '' && $song->opus !== null && mb_strtolower(trim($song->opus)) === mb_strtolower($meta['opus'])) {
				$song->opus = null;
				$changed = true;
			}
			if ($meta['catalogNumber'] !== '' && $song->catalogNumber !== null && mb_strtolower(trim($song->catalogNumber)) === mb_strtolower($meta['catalogNumber'])) {
				$song->catalogNumber = null;
				$changed = true;
			}

			if (!$changed) {
				return [
					'success' => false,
					'fixedCount' => 0,
					'message' => 'No duplicate opus or catalog number remained on the song.',
				];
			}

			$song->updatedAt = time();
			$this->internalSongMapper->update($song);
			$this->libraryMapper->touch($libraryId);

			return [
				'success' => true,
				'fixedCount' => 1,
				'message' => 'Cleared redundant opus/catalog number from the song.',
			];
		}

		// Case B: Promote uniform opus / catalogNumber from all songs in a work up to the work
		if ($workId === null || $workId <= 0) {
			return [
				'success' => false,
				'fixedCount' => 0,
				'message' => 'Work ID is required to promote catalog metadata.',
			];
		}

		$linkedSongIds = $this->internalEntityMapper->findSongIdsForEntity($workId);
		$linkedSongs = [];
		foreach ($linkedSongIds as $sid) {
			$s = $this->internalSongMapper->findById($sid);
			if ($s !== null && $s->deletedAt === null && $s->libraryId === $libraryId) {
				$linkedSongs[] = $s;
			}
		}
		if (count($linkedSongs) < 2) {
			return [
				'success' => false,
				'fixedCount' => 0,
				'message' => 'Work does not have multiple songs sharing a uniform opus/catalog number.',
			];
		}

		$meta = $this->workMetadataStore->getWorkMeta($libraryId, $workId);
		$uniformOpus = $meta['opus'] === '' ? $this->extractUniformInternalSongField($linkedSongs, 'opus') : '';
		$uniformCat = $meta['catalogNumber'] === '' ? $this->extractUniformInternalSongField($linkedSongs, 'catalogNumber') : '';
		if ($uniformOpus === '' && $uniformCat === '') {
			return [
				'success' => false,
				'fixedCount' => 0,
				'message' => 'No uniform opus or catalog number remained to promote.',
			];
		}

		$updateMeta = [];
		if ($uniformOpus !== '') {
			$updateMeta['opus'] = $uniformOpus;
		}
		if ($uniformCat !== '') {
			$updateMeta['catalogNumber'] = $uniformCat;
		}
		$this->workMetadataStore->setWorkMeta($libraryId, $workId, $updateMeta);

		$now = time();
		foreach ($linkedSongs as $s) {
			if ($uniformOpus !== '') {
				$s->opus = null;
			}
			if ($uniformCat !== '') {
				$s->catalogNumber = null;
			}
			$s->updatedAt = $now;
			$this->internalSongMapper->update($s);
		}
		$this->libraryMapper->touch($libraryId);

		return [
			'success' => true,
			'fixedCount' => 1,
			'message' => 'Moved uniform opus/catalog number to the work and cleared redundant copies from songs.',
		];
	}

	/**
	 * @param list<\OCA\SheetMusic\Db\InternalSong> $songs
	 */
	private function extractUniformInternalSongField(array $songs, string $prop): string {
		$first = null;
		$firstNorm = null;
		foreach ($songs as $s) {
			$val = trim((string)($s->{$prop} ?? ''));
			if ($val === '') {
				return '';
			}
			$norm = mb_strtolower($val);
			if ($firstNorm === null) {
				$first = $val;
				$firstNorm = $norm;
			} elseif ($firstNorm !== $norm) {
				return '';
			}
		}
		return $first ?? '';
	}

	/**
	 * @return array{success: bool, fixedCount: int, message: string}
	 */
	private function fixBookPublisherDuplication(int $libraryId, ?int $songId, ?int $bookId): array {
		if ($this->bookMetadataStore === null) {
			return [
				'success' => false,
				'fixedCount' => 0,
				'message' => 'Book metadata store is unavailable.',
			];
		}

		// Case A: Clear duplicate publisher on a specific song
		if ($songId !== null && $songId > 0) {
			$song = $this->internalSongMapper->findById($songId);
			if ($song === null || $song->libraryId !== $libraryId) {
				return [
					'success' => false,
					'fixedCount' => 0,
					'message' => 'Song not found.',
				];
			}
			$songPub = trim((string)($this->internalSongAttributeMapper->findForSong($songId, SongReferenceLinks::ATTR_PUBLISHER) ?? ''));
			if ($songPub === '') {
				return [
					'success' => false,
					'fixedCount' => 0,
					'message' => 'No duplicate publisher remained on the song.',
				];
			}
			$candidateBookIds = ($bookId !== null && $bookId > 0)
				? [$bookId]
				: $this->internalEntityMapper->findEntityIdsForSong($songId, 'book');
			$matchesBook = false;
			foreach ($candidateBookIds as $bid) {
				$meta = $this->bookMetadataStore->getBookMeta($libraryId, $bid);
				if ($meta['publisher'] !== '' && mb_strtolower($meta['publisher']) === mb_strtolower($songPub)) {
					$matchesBook = true;
					break;
				}
			}
			if (!$matchesBook) {
				return [
					'success' => false,
					'fixedCount' => 0,
					'message' => 'Song publisher no longer duplicates any linked book publisher.',
				];
			}
			$this->internalSongAttributeMapper->removeAttribute($songId, SongReferenceLinks::ATTR_PUBLISHER);
			$song->updatedAt = time();
			$this->internalSongMapper->update($song);
			$this->libraryMapper->touch($libraryId);

			return [
				'success' => true,
				'fixedCount' => 1,
				'message' => 'Cleared redundant publisher from the song.',
			];
		}

		// Case B: Promote uniform publisher from all songs in a book up to the book
		if ($bookId === null || $bookId <= 0) {
			return [
				'success' => false,
				'fixedCount' => 0,
				'message' => 'Book ID is required to promote publisher metadata.',
			];
		}

		$linkedSongIds = $this->internalEntityMapper->findSongIdsForEntity($bookId);
		$linkedSongs = [];
		foreach ($linkedSongIds as $sid) {
			$s = $this->internalSongMapper->findById($sid);
			if ($s !== null && $s->deletedAt === null && $s->libraryId === $libraryId) {
				$linkedSongs[] = $s;
			}
		}
		if (count($linkedSongs) < 2) {
			return [
				'success' => false,
				'fixedCount' => 0,
				'message' => 'Book does not have multiple songs sharing a uniform publisher.',
			];
		}

		$meta = $this->bookMetadataStore->getBookMeta($libraryId, $bookId);
		if ($meta['publisher'] !== '') {
			return [
				'success' => false,
				'fixedCount' => 0,
				'message' => 'Book already has a publisher configured.',
			];
		}

		$uniformPub = null;
		$uniformNorm = null;
		foreach ($linkedSongs as $s) {
			$val = trim((string)($this->internalSongAttributeMapper->findForSong((int)$s->id, SongReferenceLinks::ATTR_PUBLISHER) ?? ''));
			if ($val === '') {
				$uniformPub = null;
				break;
			}
			$norm = mb_strtolower($val);
			if ($uniformNorm === null) {
				$uniformPub = $val;
				$uniformNorm = $norm;
			} elseif ($uniformNorm !== $norm) {
				$uniformPub = null;
				break;
			}
		}

		if ($uniformPub === null) {
			return [
				'success' => false,
				'fixedCount' => 0,
				'message' => 'No uniform publisher remained to promote.',
			];
		}

		$this->bookMetadataStore->setBookMeta($libraryId, $bookId, ['publisher' => $uniformPub]);
		$now = time();
		foreach ($linkedSongs as $s) {
			$this->internalSongAttributeMapper->removeAttribute((int)$s->id, SongReferenceLinks::ATTR_PUBLISHER);
			$s->updatedAt = $now;
			$this->internalSongMapper->update($s);
		}
		$this->libraryMapper->touch($libraryId);

		return [
			'success' => true,
			'fixedCount' => 1,
			'message' => 'Moved uniform publisher to the book and cleared redundant copies from songs.',
		];
	}

	/**
	 * @return array{user: IUser, databasePath: string, targetFolder: Folder}
	 */
	private function getUserLibraryContext(int $libraryId, string $userId): array {
		$userFolder = $this->rootFolder->getUserFolder($userId);
		$user = $userFolder->getOwner();
		['databasePath' => $databasePath, 'targetFolder' => $targetFolder] = $this->fileManager->libraryContext($libraryId, $user);

		return [
			'user' => $user,
			'databasePath' => $databasePath,
			'targetFolder' => $targetFolder,
		];
	}
}
