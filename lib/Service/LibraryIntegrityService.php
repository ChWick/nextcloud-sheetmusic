<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Service;

use OCA\SheetMusic\Db\DuplicateSongEntityAssignment;
use OCA\SheetMusic\Db\InternalEntityMapper;
use OCA\SheetMusic\Db\InternalSongAttributeMapper;
use OCA\SheetMusic\Db\InternalSongFileMapper;
use OCA\SheetMusic\Db\InternalSongMapper;
use OCA\SheetMusic\Db\LibraryMapper;
use OCA\SheetMusic\Db\OrphanSongEntityAssignment;
use OCA\SheetMusic\Db\OrphanSongFile;
use OCA\SheetMusic\Db\Song;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsFileFacts;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsPathResolver;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsPdf;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\IUser;
use Psr\Log\LoggerInterface;

class LibraryIntegrityService {
	private LibraryOrphanScanner $orphanScanner;
	private LibraryIntegrityFixer $integrityFixer;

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
		?LibraryOrphanScanner $orphanScanner = null,
		?LibraryIntegrityFixer $integrityFixer = null,
		private ?WorkMetadataStore $workMetadataStore = null,
		private ?BookMetadataStore $bookMetadataStore = null,
	) {
		$this->orphanScanner = $orphanScanner ?? new LibraryOrphanScanner(
			$this->fileManager,
			$this->rootFolder,
			$this->pathResolver,
		);
		$this->integrityFixer = $integrityFixer ?? new LibraryIntegrityFixer(
			$this->libraryService,
			$this->fileManager,
			$this->rootFolder,
			$this->pathResolver,
			$this->logger,
			$this->internalEntityMapper,
			$this->internalSongMapper,
			$this->internalSongFileMapper,
			$this->libraryMapper,
			$this->internalSongAttributeMapper,
			$this->orphanScanner,
			$this,
			$this->workMetadataStore,
			$this->bookMetadataStore,
		);
		$this->integrityFixer->setIntegrityService($this);
	}

	/**
	 * Perform a full integrity audit on a MobileSheets library.
	 *
	 * Checks:
	 * 1. Missing files (database points to a file path that does not exist in Nextcloud).
	 * 2. Duplicate file paths (multiple database file records pointing to the exact same physical path).
	 * 3. Naming rule mismatches (files that deviate from the standard naming conventions).
	 * 4. Orphan files (files present in the library directory structure not referenced by any song).
	 *
	 * @param callable(string, int, int, string|null): void|null $onProgress
	 * @return list<IntegrityIssue>
	 */
	public function checkIntegrity(int $libraryId, string $userId, bool $autoMatchOrphans = true, ?callable $onProgress = null): array {
		if ($onProgress !== null) {
			$onProgress('entities', 0, 1, 'Checking database entities...');
		}

		$userFolder = $this->rootFolder->getUserFolder($userId);
		$user = $userFolder->getOwner();
		$targetFolder = $this->fileManager->libraryFolder($libraryId, $user);

		$libraryData = $this->internalSongMapper->findLibraryData($libraryId, $user);
		$songs = $libraryData->songs;
		$targetFolderPath = (string)$targetFolder->getPath();

		$issues = [];
		$referencedRelativePaths = []; // relativeToTarget => list<array{songId: int, songTitle: string, fileId: int}>
		$songsById = [];
		$missingSongIds = [];
		foreach ($songs as $song) {
			$songsById[$song->id] = $song;
		}

		$issues = [
			...$this->checkDuplicateEntityAssignments($libraryId, $songsById),
			...$this->checkDuplicateEntities($libraryId),
		];

		$autoPaths = $this->libraryService->isAutoPathsEnabled($userId, $libraryId);
		$autoPdfMetadata = $this->libraryService->isAutoPdfMetadataEnabled($userId, $libraryId);
		$preset = $this->libraryService->getNamingRulePreset($userId, $libraryId);
		$multiComposerBooks = ($autoPaths && $preset === SongPathNamingRule::PRESET_AUTO)
			? SongPathNamingRule::findMultiComposerBooks($songs)
			: [];
		$namingRuleIssuesBySong = [];
		$reportedMissingPaths = [];
		/** @var array<string, array{pageCount: int|null, content: string|null, error: \Throwable|null}> */
		$pdfInspectionCache = [];

		$totalSongs = count($songs);
		$songIndex = 0;
		foreach ($songs as $song) {
			$songIndex++;
			if ($onProgress !== null) {
				$onProgress('audit', $songIndex, $totalSongs, $song->title);
			}
			foreach ($song->files as $file) {
				$pathObj = $this->pathResolver->fromStored($file->path, $user);
				if ($pathObj === null) {
					$missingSongIds[$song->id] = true;
					$reportedMissingPaths[$file->path] = true;
					$issues[] = new IntegrityIssue(
						type: IntegrityIssue::TYPE_MISSING_FILE,
						severity: IntegrityIssue::SEVERITY_ERROR,
						message: sprintf('File path "%s" sits outside the library folder.', $file->path),
						songId: $song->id,
						songTitle: $song->title,
						fileId: $file->id,
						path: $file->path,
						fixable: false,
					);
					continue;
				}

				// Compute path relative to the library target folder
				$relativeToTarget = $this->pathResolver->relativeToFolder($pathObj->internal, $targetFolderPath);

				$resolvedNode = $this->orphanScanner->resolveFileNode($targetFolder, $relativeToTarget, $sourceExists);
				$existingPdfPath = $sourceExists ? $relativeToTarget : null;

				// Calculate valid target paths (naming rules)
				$validTargetPaths = [];
				$hasNamingRule = true;
				$isMultiComposerBook = SongPathNamingRule::isMultiComposerBook($song, $multiComposerBooks);
				if ($autoPaths) {
					if ($song->folderId !== null && $song->folderId > 0) {
						if (SongPathNamingRule::isDisabledPreset($preset)) {
							$hasNamingRule = false;
						} else {
							$folderPaths = SongPathNamingRule::createSongFolderPaths($song, true, $preset, $isMultiComposerBook);
							$fileBase = basename($file->path);
							$validTargetPaths = array_values(array_map(
								static fn (string $fp): string => rtrim($fp, '/') . '/' . $fileBase,
								$folderPaths,
							));
						}
					} else {
						try {
							$validTargetPaths = createTargetPaths(
								$song,
								getFileExtension($file->path),
								fileIndexOf($song, $file),
								fileCountForExtension($song, $file),
								$preset,
								$isMultiComposerBook,
							);
						} catch (NoNamingRuleException) {
							// Song missing composer, artist, or collection - still ensure it lives inside a song subfolder under Songs/
							if (!SongPathNamingRule::isDisabledPreset($preset) && $relativeToTarget !== null) {
								$normalizedRel = ltrim($relativeToTarget, '/');
								$songsPrefix = strtolower(SongPathNamingRule::SONGS_DIR . '/');
								$inSongsSubdir = str_starts_with(strtolower($normalizedRel), $songsPrefix)
									&& str_contains(substr($normalizedRel, strlen($songsPrefix)), '/');
								if (!$inSongsSubdir) {
									$songFolder = SongPathNamingRule::createSongFolderPath($song, true, $preset, $isMultiComposerBook);
									$validTargetPaths = [rtrim($songFolder, '/') . '/' . basename($normalizedRel)];
								} else {
									$hasNamingRule = false;
								}
							} else {
								$hasNamingRule = false;
							}
						}
					}
				}

				if ($sourceExists) {
					$cleanRel = strtolower(ltrim($relativeToTarget, '/'));
					$referencedRelativePaths[$cleanRel][] = [
						'songId' => $song->id,
						'songTitle' => $song->title,
						'fileId' => $file->id,
					];

					$isPdf = $existingPdfPath !== null && str_ends_with(strtolower($file->path), '.pdf');
					$physicalPageCount = null;

					if ($isPdf) {
						if (!array_key_exists($cleanRel, $pdfInspectionCache)) {
							$pdfContent = null;
							$pdfPageCount = null;
							$pdfError = null;
							try {
								$pdfNode = $resolvedNode ?? $targetFolder->get($existingPdfPath);
								if (!$pdfNode instanceof File) {
									throw new \RuntimeException('The attached PDF path does not point to a file.');
								}
								$pdfContent = MobileSheetsFileFacts::readFileContent($pdfNode);
								if ($pdfContent === '') {
									throw new \RuntimeException('The attached PDF is empty or unreadable.');
								}
								$detected = MobileSheetsPdf::pageCount($pdfContent);
								if ($detected > 0) {
									$pdfPageCount = $detected;
								}
							} catch (\Throwable $e) {
								$pdfError = $e;
							}
							$pdfInspectionCache[$cleanRel] = [
								'pageCount' => $pdfPageCount,
								'content' => $pdfContent,
								'error' => $pdfError,
							];
						}

						$cachedPdf = $pdfInspectionCache[$cleanRel];
						$physicalPageCount = $cachedPdf['pageCount'];

						if ($autoPdfMetadata) {
							$pdfIssue = $this->checkPdfMetadata(
								$targetFolder,
								$existingPdfPath,
								$song,
								$file->id,
								$cachedPdf['content'],
								$cachedPdf['error'],
							);
							if ($pdfIssue !== null) {
								$issues[] = $pdfIssue;
							}
						}
					}

					if ($physicalPageCount === null && $file->fileId > 0 && str_ends_with(strtolower($file->path), '.pdf')) {
						try {
							$nodes = $userFolder->getById($file->fileId);
							if (!empty($nodes) && $nodes[0] instanceof File) {
								$pdfContent = MobileSheetsFileFacts::readFileContent($nodes[0]);
								if ($pdfContent !== '') {
									$detected = MobileSheetsPdf::pageCount($pdfContent);
									if ($detected > 0) {
										$physicalPageCount = $detected;
									}
								}
							}
						} catch (\Throwable) {
						}
					}

					// Check for physical vs stored page count mismatch
					$recordedPageCount = max(1, (int)($file->pageCount ?? 0));
					if ($physicalPageCount !== null && $physicalPageCount !== $recordedPageCount) {
						$issues[] = new IntegrityIssue(
							type: IntegrityIssue::TYPE_PAGE_COUNT_MISMATCH,
							severity: IntegrityIssue::SEVERITY_WARNING,
							message: sprintf('File "%s" has %d physical pages, but database records %d pages.', basename($file->path), $physicalPageCount, $recordedPageCount),
							songId: $song->id,
							songTitle: $song->title,
							fileId: $file->id,
							path: $relativeToTarget,
							suggestedPath: null,
							fixable: true,
							details: [
								'pageCount' => $physicalPageCount,
								'recordedPageCount' => $recordedPageCount,
							],
						);
					}

					// Check naming rule compliance (files linked to a song must never sit directly at the library root or unorganized at Songs/ root)
					$normalizedRelForRootCheck = $relativeToTarget !== null ? ltrim($relativeToTarget, '/') : '';
					$songsPrefixLower = strtolower(SongPathNamingRule::SONGS_DIR . '/');
					$isAtLibraryRoot = $relativeToTarget !== null && !str_contains($normalizedRelForRootCheck, '/');
					$isAtSongsRoot = $relativeToTarget !== null
						&& str_starts_with(strtolower($normalizedRelForRootCheck), $songsPrefixLower)
						&& !str_contains(substr($normalizedRelForRootCheck, strlen($songsPrefixLower)), '/');
					$isOutsideSongSubdir = $autoPaths && ($isAtLibraryRoot || $isAtSongsRoot);
					$isCompliant = !$isOutsideSongSubdir && (!$autoPaths || !$hasNamingRule);
					if (!$isAtLibraryRoot && $autoPaths && $hasNamingRule) {
						$normalizedRelative = strtolower($normalizedRelForRootCheck);
						foreach ($validTargetPaths as $validPath) {
							if ($normalizedRelative === strtolower(ltrim($validPath, '/'))) {
								$isCompliant = true;
								break;
							}
						}
					}

					if (!$isCompliant) {
						$suggestedPath = $validTargetPaths[0] ?? null;
						if ($isOutsideSongSubdir && $suggestedPath === null) {
							$songFolder = SongPathNamingRule::createSongFolderPath($song, $autoPaths, $preset, $isMultiComposerBook);
							$suggestedPath = rtrim($songFolder, '/') . '/' . basename($file->path);
						}
						$namingRuleIssuesBySong[$song->id][] = new IntegrityIssue(
							type: IntegrityIssue::TYPE_INVALID_NAMING_RULE,
							severity: IntegrityIssue::SEVERITY_WARNING,
							message: $isOutsideSongSubdir
								? sprintf('File "%s" is stored outside a song folder.', basename($file->path))
								: sprintf('File path "%s" does not match standard naming rule.', basename($file->path)),
							songId: $song->id,
							songTitle: $song->title,
							fileId: $file->id,
							path: $relativeToTarget,
							suggestedPath: $suggestedPath,
							fixable: $suggestedPath !== null,
						);
					}
				} else {
					$missingSongIds[$song->id] = true;
					$reportedMissingPaths[$file->path] = true;
					if ($relativeToTarget !== null) {
						$reportedMissingPaths[$relativeToTarget] = true;
					}
					// Source file does not exist at stored path.
					$issues[] = new IntegrityIssue(
						type: IntegrityIssue::TYPE_MISSING_FILE,
						severity: IntegrityIssue::SEVERITY_ERROR,
						message: sprintf('File "%s" referenced by song "%s" does not exist in Nextcloud storage.', basename($file->path), $song->title),
						songId: $song->id,
						songTitle: $song->title,
						fileId: $file->id,
						path: $relativeToTarget ?? $file->path,
						fixable: false,
						details: [
							'source' => 'song_files',
							'fileId' => $file->id,
							'songId' => $song->id,
							'path' => $file->path,
						],
					);
				}
			}
		}

		// Only include invalid naming rule issues if the files themselves exist (no missing files for the song)
		foreach ($namingRuleIssuesBySong as $songId => $namingIssues) {
			if (!isset($missingSongIds[$songId])) {
				foreach ($namingIssues as $namingIssue) {
					$issues[] = $namingIssue;
				}
			}
		}

		// Check for duplicate physical file references
		$issues = [
			...$issues,
			...$this->checkDuplicateFilePaths($referencedRelativePaths, $songsById),
		];

		// Scan folder for orphan files (files in storage not in DB)
		if ($autoPaths) {
			if ($onProgress !== null) {
				$onProgress('orphans', 0, 1, 'Scanning storage for orphan files...');
			}
			$this->orphanScanner->scanOrphans($targetFolder, $targetFolderPath, $referencedRelativePaths, $issues, $user, $songs, $missingSongIds, $autoMatchOrphans);
		}

		if ($onProgress !== null) {
			$onProgress('finalizing', 0, 1, 'Checking relational integrity...');
		}

		// Check for songs with identical metadata (informational)
		$issues = [
			...$issues,
			...$this->checkIdenticalSongs($songs),
			...$this->checkWorkIntegrity($songs, $libraryData->works, $libraryData->composers),
			...$this->checkBookIntegrity($songs, $libraryData->books),
			...$this->checkRelationalIntegrity($libraryId, $user, $targetFolder, $reportedMissingPaths),
		];

		return $issues;
	}

	/**
	 * @param array<string, list<array{songId: int, songTitle: string, fileId: int}>> $referencedRelativePaths
	 * @param array<int, Song> $songsById
	 * @return list<IntegrityIssue>
	 */
	private function checkDuplicateFilePaths(array $referencedRelativePaths, array $songsById): array {
		$issues = [];
		foreach ($referencedRelativePaths as $relPath => $references) {
			if (count($references) <= 1) {
				continue;
			}
			$songIds = array_values(array_unique(array_column($references, 'songId')));

			if (count($songIds) > 1) {
				$referencingSongs = array_values(array_filter(
					array_map(fn ($id) => $songsById[$id] ?? null, $songIds)
				));

				$areExactDuplicates = $this->areSongsExactDuplicates($referencingSongs);
				$songTitles = array_map(fn ($s) => sprintf('"%s" (ID %d)', $s->title, $s->id), $referencingSongs);

				$issues[] = new IntegrityIssue(
					type: IntegrityIssue::TYPE_DUPLICATE_FILE_PATH,
					severity: IntegrityIssue::SEVERITY_ERROR,
					message: sprintf(
						'Multiple database entries point to the same file path "%s" (%s).',
						basename($relPath),
						implode(', ', $songTitles)
					),
					songId: $referencingSongs[0]->id ?? $references[0]['songId'],
					songTitle: $referencingSongs[0]->title ?? $references[0]['songTitle'],
					fileId: $references[0]['fileId'],
					path: $relPath,
					fixable: $areExactDuplicates,
					details: [
						'songIds' => $songIds,
						'exactDuplicate' => $areExactDuplicates,
					],
				);
			}
		}

		return $issues;
	}

	/**
	 * @param list<Song> $songs
	 * @return list<IntegrityIssue>
	 */
	private function checkIdenticalSongs(array $songs): array {
		$issues = [];
		$groupedByMetadata = [];
		foreach ($songs as $s) {
			$metaKey = $this->getCanonicalSongMetadataKey($s);
			$groupedByMetadata[$metaKey][] = $s;
		}

		foreach ($groupedByMetadata as $identicalSongs) {
			if (count($identicalSongs) <= 1) {
				continue;
			}
			$identicalIds = array_map(fn ($s) => $s->id, $identicalSongs);
			$songTitles = array_map(fn ($s) => sprintf('"%s" (ID %d)', $s->title, $s->id), $identicalSongs);

			$issues[] = new IntegrityIssue(
				type: IntegrityIssue::TYPE_IDENTICAL_SONG,
				severity: IntegrityIssue::SEVERITY_INFO,
				message: sprintf(
					'Found %d songs with identical metadata (%s). Propose to merge or keep separate.',
					count($identicalSongs),
					implode(', ', $songTitles)
				),
				songId: $identicalSongs[0]->id,
				songTitle: $identicalSongs[0]->title,
				fixable: true,
				details: [
					'songIds' => $identicalIds,
					'exactDuplicate' => true,
				],
			);
		}

		return $issues;
	}

	/**
	 * @param array<int, Song> $songsById
	 * @return list<IntegrityIssue>
	 */
	private function checkDuplicateEntityAssignments(int $libraryId, array $songsById): array {
		$issues = [];
		$duplicateAssignmentsBySong = [];
		$assignmentsList = $this->internalEntityMapper->findDuplicateSongEntityAssignments($libraryId);
		foreach ($assignmentsList as $assignment) {
			$duplicateAssignmentsBySong[$assignment->songId][] = $assignment;
		}

		foreach ($duplicateAssignmentsBySong as $songId => $assignments) {
			$song = $songsById[$songId] ?? null;
			$assignmentDescriptions = array_map(
				static fn (DuplicateSongEntityAssignment $assignment): string => sprintf(
					'%d duplicate %s assignment(s)',
					$assignment->count - 1,
					InternalEntityMapper::getLabel($assignment->entityType, true),
				),
				$assignments,
			);
			$issues[] = new IntegrityIssue(
				type: IntegrityIssue::TYPE_DUPLICATE_ENTITY_ASSIGNMENT,
				severity: IntegrityIssue::SEVERITY_WARNING,
				message: sprintf(
					'Song "%s" has repeated entity assignments: %s.',
					$song?->title ?? sprintf('ID %d', $songId),
					implode(', ', $assignmentDescriptions),
				),
				songId: (int)$songId,
				songTitle: $song?->title,
				fixable: true,
				details: ['duplicates' => array_map(static fn (DuplicateSongEntityAssignment $a) => $a->toArray(), $assignments)],
			);
		}

		return $issues;
	}

	/**
	 * @return list<IntegrityIssue>
	 */
	private function checkDuplicateEntities(int $libraryId): array {
		$issues = [];
		$duplicatesList = $this->internalEntityMapper->findDuplicateEntities($libraryId);
		foreach ($duplicatesList as $duplicateEntity) {
			$label = InternalEntityMapper::getLabel($duplicateEntity->entityType);
			$issues[] = new IntegrityIssue(
				type: IntegrityIssue::TYPE_DUPLICATE_ENTITY,
				severity: IntegrityIssue::SEVERITY_WARNING,
				message: sprintf(
					'Duplicate %s "%s" entries found (IDs %s). Auto-fix will keep ID %d and reassign songs.',
					$label,
					$duplicateEntity->name,
					implode(', ', array_merge([$duplicateEntity->keepId], $duplicateEntity->duplicateIds)),
					$duplicateEntity->keepId,
				),
				fixable: true,
				details: $duplicateEntity->toArray(),
			);
		}

		return $issues;
	}

	/**
	 * @param list<int> $ids
	 * @param array<string, mixed> $extraDetails
	 */
	private function createDuplicateClientIdIssue(
		string $subject,
		string $idGroupLabel,
		int $clientId,
		array $ids,
		string $target,
		?int $songId = null,
		array $extraDetails = [],
	): IntegrityIssue {
		$keepId = $ids[0];
		$duplicateIds = array_slice($ids, 1);

		return new IntegrityIssue(
			type: IntegrityIssue::TYPE_DUPLICATE_CLIENT_ID,
			severity: IntegrityIssue::SEVERITY_WARNING,
			message: sprintf(
				'Duplicate %s client_id %d shared by %s IDs %s. Auto-fix will keep client_id on ID %d and reset duplicates.',
				$subject,
				$clientId,
				$idGroupLabel,
				implode(', ', $ids),
				$keepId,
			),
			songId: $songId,
			fixable: true,
			details: [
				'target' => $target,
				'clientId' => $clientId,
				'keepId' => $keepId,
				'duplicateIds' => $duplicateIds,
				...$extraDetails,
			],
		);
	}

	/**
	 * @return list<IntegrityIssue>
	 */
	private function checkRelationalIntegrity(
		int $libraryId,
		?IUser $user = null,
		?Folder $targetFolder = null,
		array &$reportedMissingPaths = [],
	): array {
		$issues = [];

		$orphanAssignments = $this->internalEntityMapper->findOrphanSongEntityAssignments($libraryId);
		if (!empty($orphanAssignments)) {
			$issues[] = new IntegrityIssue(
				type: IntegrityIssue::TYPE_ORPHAN_ENTITY_ASSIGNMENT,
				severity: IntegrityIssue::SEVERITY_WARNING,
				message: sprintf(
					'Found %d orphan song-entity assignment(s) referencing deleted or missing records.',
					count($orphanAssignments),
				),
				fixable: true,
				details: [
					'count' => count($orphanAssignments),
					'assignments' => array_map(static fn (OrphanSongEntityAssignment $a): array => $a->toArray(), $orphanAssignments),
				],
			);
		}

		$duplicateSongClientIds = $this->internalSongMapper->findDuplicateClientIds($libraryId);
		foreach ($duplicateSongClientIds as $dup) {
			$issues[] = $this->createDuplicateClientIdIssue(
				subject: 'song',
				idGroupLabel: 'song',
				clientId: $dup->clientId,
				ids: $dup->songIds,
				target: 'song',
				songId: $dup->songIds[0],
			);
		}

		$duplicateEntityClientIds = $this->internalEntityMapper->findDuplicateClientIds($libraryId);
		foreach ($duplicateEntityClientIds as $dup) {
			$issues[] = $this->createDuplicateClientIdIssue(
				subject: InternalEntityMapper::getLabel($dup->type),
				idGroupLabel: 'entity',
				clientId: $dup->clientId,
				ids: $dup->entityIds,
				target: 'entity',
				extraDetails: ['entityType' => $dup->type],
			);
		}

		$songsWithoutFiles = $this->internalSongMapper->findSongsWithoutFiles($libraryId);
		foreach ($songsWithoutFiles as $row) {
			$issues[] = new IntegrityIssue(
				type: IntegrityIssue::TYPE_SONG_WITHOUT_FILES,
				severity: IntegrityIssue::SEVERITY_WARNING,
				message: sprintf('Song "%s" (ID %d) has no associated files.', $row->title, $row->id),
				songId: $row->id,
				songTitle: $row->title,
				fixable: false,
			);
		}

		$orphanSongFiles = $this->internalSongFileMapper->findOrphanSongFiles($libraryId);
		if (!empty($orphanSongFiles)) {
			$issues[] = new IntegrityIssue(
				type: IntegrityIssue::TYPE_ORPHAN_SONG_FILE,
				severity: IntegrityIssue::SEVERITY_WARNING,
				message: sprintf(
					'Found %d orphan song file record(s) referencing deleted or missing songs.',
					count($orphanSongFiles),
				),
				fixable: true,
				details: [
					'count' => count($orphanSongFiles),
					'files' => array_map(static fn (OrphanSongFile $f): array => $f->toArray(), $orphanSongFiles),
				],
			);

			// Also check if any orphan song file does not exist in Nextcloud storage
			if ($user !== null) {
				try {
					$userFolder = $this->rootFolder->getUserFolder($user->getUID());
					foreach ($orphanSongFiles as $orphan) {
						$nodes = [];
						try {
							$nodes = $userFolder->getById($orphan->fileId);
						} catch (\Throwable) {
						}
						if ($nodes === []) {
							$issues[] = new IntegrityIssue(
								type: IntegrityIssue::TYPE_MISSING_FILE,
								severity: IntegrityIssue::SEVERITY_ERROR,
								message: sprintf('Song file (ID %d) has no connected song and referenced file does not exist in Nextcloud storage.', $orphan->id),
								fileId: $orphan->id,
								fixable: true,
								details: [
									'source' => 'orphan_song_file',
									'orphanSongFileId' => $orphan->id,
									'fileId' => $orphan->fileId,
								],
							);
						}
					}
				} catch (\Throwable) {
				}
			}
		}

		$orphanAttrs = $this->internalSongAttributeMapper->findOrphanSongAttributes($libraryId);
		if (!empty($orphanAttrs)) {
			$issues[] = new IntegrityIssue(
				type: IntegrityIssue::TYPE_ORPHAN_SONG_ATTRIBUTE,
				severity: IntegrityIssue::SEVERITY_WARNING,
				message: sprintf(
					'Found %d orphan song attribute record(s) referencing deleted songs.',
					count($orphanAttrs),
				),
				fixable: true,
				details: [
					'count' => count($orphanAttrs),
					'attributes' => $orphanAttrs,
				],
			);
		}

		if ($this->workMetadataStore !== null) {
			try {
				$orphanWorkMeta = $this->workMetadataStore->findOrphanWorkMeta($libraryId);
				$orphanWorkCount = count($orphanWorkMeta['metaIds']) + count($orphanWorkMeta['composerLinkIds']);
				if ($orphanWorkCount > 0) {
					$issues[] = new IntegrityIssue(
						type: IntegrityIssue::TYPE_ORPHAN_WORK_META,
						severity: IntegrityIssue::SEVERITY_WARNING,
						message: sprintf(
							'Found %d orphan work metadata/composer link record(s) referencing deleted or missing entities.',
							$orphanWorkCount,
						),
						fixable: true,
						details: [
							'count' => $orphanWorkCount,
							'metaIds' => $orphanWorkMeta['metaIds'],
							'composerLinkIds' => $orphanWorkMeta['composerLinkIds'],
						],
					);
				}
			} catch (\Throwable) {
				// Ignore if work metadata tables have not been migrated in isolated schema test
			}
		}

		if ($this->bookMetadataStore !== null) {
			try {
				$orphanBookMetaIds = $this->bookMetadataStore->findOrphanBookMeta($libraryId);
				if ($orphanBookMetaIds !== []) {
					$issues[] = new IntegrityIssue(
						type: IntegrityIssue::TYPE_ORPHAN_BOOK_META,
						severity: IntegrityIssue::SEVERITY_WARNING,
						message: sprintf(
							'Found %d orphan book metadata record(s) referencing deleted or missing books.',
							count($orphanBookMetaIds),
						),
						fixable: true,
						details: [
							'count' => count($orphanBookMetaIds),
							'metaIds' => $orphanBookMetaIds,
						],
					);
				}
			} catch (\Throwable) {
				// Ignore if book metadata table has not been migrated in isolated schema test
			}
		}

		return $issues;
	}

	/**
	 * Audits Book-level metadata consistency:
	 * - Songs repeating the publisher already stored on one of their linked books (auto-fix clears song publisher).
	 * - Books without a publisher whose linked songs (>= 2) all share the same uniform publisher (auto-fix promotes it to the book).
	 *
	 * @param list<Song> $songs
	 * @param list<object> $books
	 * @return list<IntegrityIssue>
	 */
	private function checkBookIntegrity(array $songs, array $books): array {
		$issues = [];
		/** @var array<int, object> $booksById */
		$booksById = [];
		foreach ($books as $b) {
			if (isset($b->id)) {
				$booksById[(int)$b->id] = $b;
			}
		}

		/** @var array<int, list<Song>> $songsByBookId */
		$songsByBookId = [];
		foreach ($songs as $song) {
			foreach ($song->books as $book) {
				$bid = (int)$book->id;
				if (!isset($booksById[$bid])) {
					$booksById[$bid] = $book;
				}
				$songsByBookId[$bid][] = $song;
			}
		}

		// 1. Detect song publisher duplicating a linked book's publisher
		foreach ($songs as $song) {
			$songPub = trim($song->publisher);
			if ($songPub === '' || $song->books === []) {
				continue;
			}
			foreach ($song->books as $bookRef) {
				$bid = (int)$bookRef->id;
				$book = $booksById[$bid] ?? $bookRef;
				$bookPub = trim((string)($book->publisher ?? ''));
				if ($bookPub !== '' && mb_strtolower($songPub) === mb_strtolower($bookPub)) {
					$bookTitle = (string)($book->title ?? ('ID ' . $bid));
					$issues[] = new IntegrityIssue(
						type: IntegrityIssue::TYPE_BOOK_PUBLISHER_DUPLICATION,
						severity: IntegrityIssue::SEVERITY_WARNING,
						message: sprintf(
							'Song "%s" repeats Publisher "%s" already stored on book "%s". Auto-fix clears the duplicate value from the song.',
							$song->title,
							$songPub,
							$bookTitle,
						),
						songId: $song->id,
						songTitle: $song->title,
						fixable: true,
						details: [
							'action' => 'clear_song_duplicate',
							'entityType' => 'book',
							'keepId' => $bid,
							'bookId' => $bid,
							'bookTitle' => $bookTitle,
						],
					);
					break;
				}
			}
		}

		// 2. Detect uniform publisher repeated across >= 2 songs in a book that lacks a publisher
		foreach ($booksById as $bid => $book) {
			$linkedSongs = $songsByBookId[$bid] ?? [];
			if (count($linkedSongs) < 2) {
				continue;
			}
			if (trim((string)($book->publisher ?? '')) !== '') {
				continue;
			}
			$promotePub = $this->extractUniformSongField($linkedSongs, 'publisher');
			if ($promotePub === '') {
				continue;
			}
			$bookTitle = (string)($book->title ?? ('ID ' . $bid));
			$issues[] = new IntegrityIssue(
				type: IntegrityIssue::TYPE_BOOK_PUBLISHER_DUPLICATION,
				severity: IntegrityIssue::SEVERITY_WARNING,
				message: sprintf(
					'All %d songs in book "%s" share Publisher "%s", which is missing on the book. Auto-fix moves it to the book.',
					count($linkedSongs),
					$bookTitle,
					$promotePub,
				),
				fixable: true,
				details: [
					'action' => 'promote_to_book',
					'entityType' => 'book',
					'keepId' => $bid,
					'bookId' => $bid,
					'bookTitle' => $bookTitle,
					'publisher' => $promotePub,
					'songIds' => array_values(array_map(static fn (Song $s): int => $s->id, $linkedSongs)),
				],
			);
		}

		return $issues;
	}

	/**
	 * Audits Work-level metadata consistency:
	 * - Mixed-composer works that mistakenly list all composers on the work itself.
	 * - Song composer mismatches vs. a work's default composers (auto-fixable when song has no composers).
	 * - Redundant or promotable opus/catalog numbers between songs and works.
	 *
	 * @param list<Song> $songs
	 * @param list<object> $works
	 * @param list<object> $composers
	 * @return list<IntegrityIssue>
	 */
	private function checkWorkIntegrity(array $songs, array $works, array $composers): array {
		$issues = [];
		$composerNamesById = [];
		foreach ($composers as $c) {
			if (isset($c->id, $c->name)) {
				$composerNamesById[(int)$c->id] = (string)$c->name;
			}
		}

		/** @var array<int, object> $worksById */
		$worksById = [];
		foreach ($works as $w) {
			if (isset($w->id)) {
				$worksById[(int)$w->id] = $w;
			}
		}

		/** @var array<int, list<Song>> $songsByWorkId */
		$songsByWorkId = [];
		foreach ($songs as $song) {
			foreach ($song->works as $work) {
				$wid = (int)$work->id;
				if (!isset($worksById[$wid])) {
					$worksById[$wid] = $work;
				}
				$songsByWorkId[$wid][] = $song;
			}
		}

		/** @var array<int, true> $mixedComposerWorkIds */
		$mixedComposerWorkIds = [];

		// 1. Detect multi-composer works that list a "mix" of composers while individual songs have differing composers
		foreach ($worksById as $wid => $work) {
			$workCompIds = isset($work->composerIds) && is_array($work->composerIds)
				? array_values(array_unique(array_map('intval', $work->composerIds)))
				: [];
			if (count($workCompIds) < 2) {
				continue;
			}
			sort($workCompIds);
			$linkedSongs = $songsByWorkId[$wid] ?? [];
			$distinctSongSets = [];
			$anySongMatchesFullSet = false;
			foreach ($linkedSongs as $s) {
				$sCompIds = array_values(array_unique(array_map(static fn ($c): int => (int)$c->id, $s->composers)));
				if ($sCompIds === []) {
					continue;
				}
				sort($sCompIds);
				if ($sCompIds === $workCompIds) {
					$anySongMatchesFullSet = true;
				}
				$distinctSongSets[implode(',', $sCompIds)] = $sCompIds;
			}
			if (count($distinctSongSets) >= 2 && !$anySongMatchesFullSet) {
				$mixedComposerWorkIds[$wid] = true;
				$workName = (string)($work->name ?? ('ID ' . $wid));
				$issues[] = new IntegrityIssue(
					type: IntegrityIssue::TYPE_WORK_MIXED_COMPOSERS,
					severity: IntegrityIssue::SEVERITY_WARNING,
					message: sprintf(
						'Work "%s" lists multiple composers, while its songs each have different individual composers. Auto-fix clears the work\'s default composers so each song keeps its own.',
						$workName,
					),
					fixable: true,
					details: [
						'entityType' => 'work',
						'keepId' => $wid,
						'workId' => $wid,
						'workName' => $workName,
						'workComposerIds' => $workCompIds,
					],
				);
			}
		}

		// 2. Detect song composer mismatches & redundant song opus/catalog duplicates
		foreach ($songs as $song) {
			if ($song->works === []) {
				continue;
			}
			$songCompIds = array_values(array_unique(array_map(static fn ($c): int => (int)$c->id, $song->composers)));
			sort($songCompIds);

			foreach ($song->works as $workRef) {
				$wid = (int)$workRef->id;
				$work = $worksById[$wid] ?? $workRef;
				$workName = (string)($work->name ?? ('ID ' . $wid));

				// Composer mismatch check
				if (!isset($mixedComposerWorkIds[$wid])) {
					$workCompIds = isset($work->composerIds) && is_array($work->composerIds)
						? array_values(array_unique(array_map('intval', $work->composerIds)))
						: [];
					sort($workCompIds);

					if ($workCompIds !== [] && $songCompIds !== $workCompIds) {
						$workCompLabels = array_map(
							static fn (int $cid): string => $composerNamesById[$cid] ?? ('ID ' . $cid),
							$workCompIds,
						);
						$missingOnSong = $songCompIds === [];
						if ($missingOnSong) {
							$msg = sprintf(
								'Song "%s" belongs to work "%s" (%s) but has no composer assigned. Auto-fix will assign the work\'s composer(s).',
								$song->title,
								$workName,
								implode(', ', $workCompLabels),
							);
						} else {
							$songCompLabels = array_map(
								static fn ($c): string => (string)$c->name,
								$song->composers,
							);
							$msg = sprintf(
								'Song "%s" belongs to work "%s" (%s), but has different composer(s) (%s). Review if this is an intentional guest/insertion piece.',
								$song->title,
								$workName,
								implode(', ', $workCompLabels),
								implode(', ', $songCompLabels),
							);
						}

						$issues[] = new IntegrityIssue(
							type: IntegrityIssue::TYPE_WORK_COMPOSER_MISMATCH,
							severity: IntegrityIssue::SEVERITY_WARNING,
							message: $msg,
							songId: $song->id,
							songTitle: $song->title,
							fixable: $missingOnSong,
							details: [
								'entityType' => 'work',
								'keepId' => $wid,
								'workId' => $wid,
								'workName' => $workName,
								'workComposerIds' => $workCompIds,
								'songComposerIds' => $songCompIds,
								'missingOnSong' => $missingOnSong,
							],
						);
					}
				}

				// Redundant opus / catalog_number already stored on Work
				$workOpus = trim((string)($work->opus ?? ''));
				$workCat = trim((string)($work->catalogNumber ?? ''));
				$songOpus = trim($song->opus);
				$songCat = trim($song->catalogNumber);

				$dupOpus = $workOpus !== '' && $songOpus !== '' && mb_strtolower($songOpus) === mb_strtolower($workOpus);
				$dupCat = $workCat !== '' && $songCat !== '' && mb_strtolower($songCat) === mb_strtolower($workCat);
				if ($dupOpus || $dupCat) {
					$dupFields = [];
					if ($dupOpus) {
						$dupFields[] = sprintf('Opus "%s"', $songOpus);
					}
					if ($dupCat) {
						$dupFields[] = sprintf('Catalog No. "%s"', $songCat);
					}
					$issues[] = new IntegrityIssue(
						type: IntegrityIssue::TYPE_WORK_CATALOG_DUPLICATION,
						severity: IntegrityIssue::SEVERITY_WARNING,
						message: sprintf(
							'Song "%s" repeats %s already stored on work "%s". Auto-fix clears the duplicate value from the song.',
							$song->title,
							implode(' and ', $dupFields),
							$workName,
						),
						songId: $song->id,
						songTitle: $song->title,
						fixable: true,
						details: [
							'action' => 'clear_song_duplicate',
							'entityType' => 'work',
							'keepId' => $wid,
							'workId' => $wid,
							'workName' => $workName,
							'duplicateOpus' => $dupOpus,
							'duplicateCatalogNumber' => $dupCat,
						],
					);
				}
			}
		}

		// 3. Detect uniform opus / catalog_number repeated across >= 2 songs in a work that lacks it
		foreach ($worksById as $wid => $work) {
			$linkedSongs = $songsByWorkId[$wid] ?? [];
			if (count($linkedSongs) < 2) {
				continue;
			}
			$workOpus = trim((string)($work->opus ?? ''));
			$workCat = trim((string)($work->catalogNumber ?? ''));

			$promoteOpus = $workOpus === '' ? $this->extractUniformSongField($linkedSongs, 'opus') : '';
			$promoteCat = $workCat === '' ? $this->extractUniformSongField($linkedSongs, 'catalogNumber') : '';
			if ($promoteOpus === '' && $promoteCat === '') {
				continue;
			}

			$workName = (string)($work->name ?? ('ID ' . $wid));
			$promotedFields = [];
			if ($promoteOpus !== '') {
				$promotedFields[] = sprintf('Opus "%s"', $promoteOpus);
			}
			if ($promoteCat !== '') {
				$promotedFields[] = sprintf('Catalog No. "%s"', $promoteCat);
			}

			$issues[] = new IntegrityIssue(
				type: IntegrityIssue::TYPE_WORK_CATALOG_DUPLICATION,
				severity: IntegrityIssue::SEVERITY_WARNING,
				message: sprintf(
					'All %d songs in work "%s" share %s, which is missing on the work. Auto-fix moves it to the work.',
					count($linkedSongs),
					$workName,
					implode(' and ', $promotedFields),
				),
				fixable: true,
				details: [
					'action' => 'promote_to_work',
					'entityType' => 'work',
					'keepId' => $wid,
					'workId' => $wid,
					'workName' => $workName,
					'opus' => $promoteOpus,
					'catalogNumber' => $promoteCat,
					'songIds' => array_values(array_map(static fn (Song $s): int => $s->id, $linkedSongs)),
				],
			);
		}

		return $issues;
	}

	/**
	 * @param list<Song> $songs
	 */
	private function extractUniformSongField(array $songs, string $prop): string {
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

	private function checkPdfMetadata(
		Folder $targetFolder,
		string $relativePath,
		Song $song,
		int $fileId,
		?string $preloadedContent = null,
		?\Throwable $preloadedError = null,
	): ?IntegrityIssue {
		try {
			if ($preloadedError !== null) {
				throw $preloadedError;
			}
			if ($preloadedContent !== null) {
				$content = $preloadedContent;
			} else {
				$node = $targetFolder->get($relativePath);
				if (!$node instanceof File) {
					throw new \RuntimeException('The attached PDF path does not point to a file.');
				}

				$content = MobileSheetsFileFacts::readFileContent($node);
			}
			if (!is_string($content) || $content === '') {
				throw new \RuntimeException('The attached PDF is empty or unreadable.');
			}

			$mismatchedFields = PdfMetadataService::mismatchedFields($content, $song);
		} catch (\Throwable $exception) {
			$this->logger->warning('Could not verify PDF metadata during library integrity audit', [
				'exception' => $exception,
				'fileId' => $fileId,
				'path' => $relativePath,
				'songId' => $song->id,
			]);

			return new IntegrityIssue(
				type: IntegrityIssue::TYPE_PDF_METADATA_UNREADABLE,
				severity: IntegrityIssue::SEVERITY_WARNING,
				message: sprintf('Could not verify PDF metadata for "%s".', basename($relativePath)),
				songId: $song->id,
				songTitle: $song->title,
				fileId: $fileId,
				path: $relativePath,
			);
		}

		if ($mismatchedFields === []) {
			return null;
		}

		return new IntegrityIssue(
			type: IntegrityIssue::TYPE_PDF_METADATA_MISMATCH,
			severity: IntegrityIssue::SEVERITY_WARNING,
			message: sprintf(
				'PDF metadata fields do not match the expected song values: %s.',
				implode(', ', $mismatchedFields),
			),
			songId: $song->id,
			songTitle: $song->title,
			fileId: $fileId,
			path: $relativePath,
			fixable: true,
			details: ['mismatchedFields' => $mismatchedFields],
		);
	}

	/**
	 * Computes a canonical metadata string for a song to detect identical metadata duplicates.
	 */
	private function getCanonicalSongMetadataKey(Song $song): string {
		$normalizeString = static fn (string $value): string => mb_strtolower(trim($value), 'UTF-8');
		$normalizePositiveInt = static fn (?int $value): ?int => ($value !== null && $value > 0) ? $value : null;
		$extractNames = static function (array $entities) use ($normalizeString): array {
			$names = array_map(
				static fn ($e): string => $normalizeString((string)($e->name ?? $e->title ?? $e->id ?? '')),
				$entities,
			);
			sort($names, SORT_STRING);
			return $names;
		};

		$parts = [
			'title:' => $normalizeString($song->title),
			'sortTitle:' => $normalizeString($song->sortTitle),
			'composers:' => implode('|', $extractNames($song->composers)),
			'artists:' => implode('|', $extractNames($song->artists)),
			'books:' => implode('|', $extractNames($song->books)),
			'works:' => implode('|', $extractNames($song->works)),
			'genres:' => implode('|', $extractNames($song->genres)),
			'keys:' => implode('|', $extractNames($song->keys)),
			'tags:' => implode('|', $extractNames($song->tags)),
			'years:' => implode('|', $extractNames($song->years)),
			'signatures:' => implode('|', $extractNames($song->signatures)),
			'versionLabels:' => implode('|', $extractNames($song->versionLabels)),
			'voices:' => implode('|', $extractNames($song->voices)),
			'arrangers:' => implode('|', $extractNames($song->arrangers)),
			'opus:' => $normalizeString($song->opus),
			'catalogNumber:' => $normalizeString($song->catalogNumber),
			'songNumber:' => $normalizeString($song->songNumber),
			'stars:' => $normalizePositiveInt($song->stars),
			'difficulty:' => $normalizePositiveInt($song->difficulty),
			'duration:' => $normalizePositiveInt($song->duration),
			'keywords:' => $normalizeString($song->keywords),
			'custom:' => $normalizeString($song->custom),
			'custom2:' => $normalizeString($song->custom2),
		];

		return (string)json_encode($parts);
	}

	/**
	 * @param list<Song> $songs
	 */
	private function areSongsExactDuplicates(array $songs): bool {
		if (count($songs) <= 1) {
			return true;
		}

		$firstKey = $this->getCanonicalSongMetadataKey($songs[0]);
		for ($i = 1; $i < count($songs); $i++) {
			if ($this->getCanonicalSongMetadataKey($songs[$i]) !== $firstKey) {
				return false;
			}
		}

		return true;
	}

	/**
	 * Automatically repair an integrity issue.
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
		return $this->integrityFixer->fixIssue(
			$libraryId,
			$userId,
			$issueType,
			$songId,
			$fileId,
			$entityType,
			$entityId,
			$path,
		);
	}

	/**
	 * Automatically resolve/fix all fixable issues of a specific type (or all fixable types).
	 *
	 * @return array{success: bool, fixedCount: int, message: string}
	 */
	public function fixAllIssues(int $libraryId, string $userId, ?string $issueType = null, ?callable $onProgress = null): array {
		return $this->integrityFixer->fixAllIssues($libraryId, $userId, $issueType, $onProgress);
	}

	/**
	 * Auto-fix an orphan file by attaching it to the single matched song.
	 *
	 * @return array{success: bool, fixedCount: int, message: string}
	 */
	public function fixOrphanFileIssue(int $libraryId, string $userId, string $path, ?int $songId = null): array {
		return $this->integrityFixer->fixOrphanFileIssue($libraryId, $userId, $path, $songId);
	}

	/**
	 * Check whether a file referenced in MobileSheets actually exists in library storage.
	 */
	public function fileNodeExists(Folder $targetFolder, ?string $relativeToTarget): bool {
		return $this->orphanScanner->fileNodeExists($targetFolder, $relativeToTarget);
	}

	/**
	 * Find IDs of songs that have at least one missing file.
	 *
	 * @param list<Song> $songs
	 * @return array<int, bool> map of songId => true
	 */
	public function findMissingSongIds(
		array $songs,
		Folder $targetFolder,
		string $targetFolderPath,
		\OCP\IUser $user,
	): array {
		return $this->orphanScanner->findMissingSongIds($songs, $targetFolder, $targetFolderPath, $user);
	}

	/**
	 * Find candidate song for an orphan file.
	 *
	 * @param list<Song> $songs
	 * @param array<int, bool>|list<int> $missingSongIds
	 */
	public function findOrphanFileCandidateSong(string $filePath, array $songs, array $missingSongIds = []): ?Song {
		return $this->orphanScanner->findOrphanFileCandidateSong($filePath, $songs, $missingSongIds);
	}
}
