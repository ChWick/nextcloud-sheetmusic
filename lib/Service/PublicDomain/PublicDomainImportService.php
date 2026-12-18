<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Service\PublicDomain;

use OCA\SheetMusic\Db\InternalEntityMapper;
use OCA\SheetMusic\Db\LibraryData;
use OCA\SheetMusic\Service\EntityService;
use OCA\SheetMusic\Service\LibraryService;
use OCA\SheetMusic\Service\SongFileService;
use OCA\SheetMusic\Service\SongService;
use OCP\IUser;
use Psr\Log\LoggerInterface;

/**
 * Orchestrates searching public-domain sheet music catalogs (Mutopia Project,
 * IMSLP) and importing works into a SheetMusic library with pre-filled metadata
 * and optional downloaded PDF/MIDI files.
 */
class PublicDomainImportService {
	public function __construct(
		private MutopiaClient $mutopiaClient,
		private ImslpClient $imslpClient,
		private LibraryService $libraryService,
		private EntityService $entityService,
		private InternalEntityMapper $internalEntityMapper,
		private SongService $songService,
		private SongFileService $songFileService,
		private LoggerInterface $logger,
	) {
	}

	/**
	 * Search one or both public-domain catalogs.
	 *
	 * @return array{results: array<int, array<string, mixed>>, source: string, query: string, hasMore: bool, nextStartAt: int}
	 */
	public function search(string $source, string $query, int $limit = 15, int $startAt = 0): array {
		$normalizedSource = strtolower(trim($source));
		if (!in_array($normalizedSource, ['all', 'mutopia', 'imslp'], true)) {
			$normalizedSource = 'all';
		}
		$trimmedQuery = trim($query);
		$clampedLimit = max(1, min(40, $limit));
		$safeStartAt = max(0, $startAt);

		if ($trimmedQuery === '') {
			return [
				'results' => [],
				'source' => $normalizedSource,
				'query' => '',
				'hasMore' => false,
				'nextStartAt' => 0,
			];
		}

		// Direct URL resolution (e.g. https://imslp.org/wiki/Special:ReverseLookup/725667 or Mutopia piece-info URL)
		if (preg_match('#^https?://#i', $trimmedQuery) === 1) {
			$resolved = $this->imslpClient->resolveFromUrl($trimmedQuery)
				?? $this->mutopiaClient->resolveFromUrl($trimmedQuery);
			return [
				'results' => $resolved !== null ? [$resolved] : [],
				'source' => $resolved !== null ? (string)$resolved['source'] : $normalizedSource,
				'query' => $trimmedQuery,
				'hasMore' => false,
				'nextStartAt' => 0,
			];
		}

		$results = [];
		$hasMore = false;
		$nextStartAt = $safeStartAt;

		if ($normalizedSource === 'mutopia') {
			$page = $this->mutopiaClient->searchPage($trimmedQuery, $clampedLimit, $safeStartAt);
			$results = $page['results'];
			$hasMore = $page['hasMore'];
			$nextStartAt = $page['nextStartAt'];
		} elseif ($normalizedSource === 'imslp') {
			$results = $safeStartAt === 0 ? $this->imslpClient->search($trimmedQuery, $clampedLimit) : [];
		} else {
			if ($safeStartAt > 0) {
				$page = $this->mutopiaClient->searchPage($trimmedQuery, $clampedLimit, $safeStartAt);
				$results = $page['results'];
				$hasMore = $page['hasMore'];
				$nextStartAt = $page['nextStartAt'];
			} else {
				$mutopiaQuota = max(10, (int)ceil($clampedLimit * 0.65));
				$page = $this->mutopiaClient->searchPage($trimmedQuery, $mutopiaQuota, 0);
				$mutopiaResults = $page['results'];
				$hasMore = $page['hasMore'];
				$nextStartAt = $page['nextStartAt'];
				$imslpQuota = max(1, $clampedLimit - count($mutopiaResults));
				$imslpResults = $this->imslpClient->search($trimmedQuery, $imslpQuota);
				$results = array_merge($mutopiaResults, $imslpResults);
			}
		}

		return [
			'results' => $results,
			'source' => $normalizedSource,
			'query' => $trimmedQuery,
			'hasMore' => $hasMore,
			'nextStartAt' => $nextStartAt,
		];
	}

	/**
	 * Fetch a validated Mutopia preview image, PDF, or MIDI asset for proxying.
	 *
	 * @return array{bytes: string, fileName: string, mimeType: string}
	 */
	public function fetchAsset(string $url): array {
		return $this->mutopiaClient->downloadAsset($url);
	}

	/**
	 * Fetch detailed metadata & edition listings for a single IMSLP work page.
	 *
	 * @return array<string, mixed>|null
	 */
	public function getImslpWork(string $pageTitle): ?array {
		return $this->imslpClient->getWorkDetails($pageTitle);
	}

	/**
	 * Import a public-domain work into the given library with pre-filled metadata,
	 * source reference link, and (for Mutopia) optional downloaded PDF/MIDI files.
	 *
	 * @param array<string, mixed> $payload
	 * @return array{libraryData: LibraryData, createdSongId: int, downloadedFiles: int, warnings: array<int, string>}|null
	 */
	public function importScore(IUser $user, int $libraryId, array $payload): ?array {
		$targetLibraryId = $this->libraryService->resolveWritableLibraryId($user->getUID(), $libraryId);
		if ($targetLibraryId === null) {
			return null;
		}

		$title = trim((string)($payload['title'] ?? ''));
		if ($title === '') {
			throw new \InvalidArgumentException('Song title is required.');
		}

		$source = strtolower(trim((string)($payload['source'] ?? 'mutopia')));
		$composer = trim((string)($payload['composer'] ?? ''));
		$opus = trim((string)($payload['opus'] ?? ''));
		$key = MusicalKeyNormalizer::normalize((string)($payload['key'] ?? ''));
		$year = trim((string)($payload['year'] ?? ''));
		$genre = trim((string)($payload['genre'] ?? ''));
		$publisher = trim((string)($payload['publisher'] ?? ''));
		$license = trim((string)($payload['license'] ?? ''));
		$sourceUrl = trim((string)($payload['sourceUrl'] ?? ''));
		$externalId = trim((string)($payload['externalId'] ?? ''));
		$edition = trim((string)($payload['edition'] ?? ''));
		$editor = trim((string)($payload['editor'] ?? ''));
		$fileUrls = is_array($payload['fileUrls'] ?? null) ? $payload['fileUrls'] : [];
		$bookmarks = is_array($payload['bookmarks'] ?? null) ? $payload['bookmarks'] : [];

		$externalIds = ($externalId !== '' && ($source === 'imslp' || $source === 'mutopia'))
			? [$source => $externalId]
			: null;

		$composerIds = $composer !== '' ? [$this->findOrCreateEntity($user, $libraryId, $targetLibraryId, 'composer', $composer)] : [];
		$genreIds = $genre !== '' ? [$this->findOrCreateEntity($user, $libraryId, $targetLibraryId, 'genre', $genre)] : [];
		$keyIds = $key !== '' ? [$this->findOrCreateEntity($user, $libraryId, $targetLibraryId, 'key', $key)] : [];
		$yearIds = $year !== '' ? [$this->findOrCreateEntity($user, $libraryId, $targetLibraryId, 'year', $year)] : [];

		$referenceLinks = [];
		if ($sourceUrl !== '' && (str_starts_with($sourceUrl, 'https://') || str_starts_with($sourceUrl, 'http://'))) {
			$referenceLinks[] = [
				'label' => $source === 'imslp' ? 'IMSLP Work Page' : 'Mutopia Project Page',
				'url' => $sourceUrl,
			];
		}

		$customNoteParts = [];
		if ($source === 'imslp') {
			$customNoteParts[] = 'Source: IMSLP';
		} elseif ($source === 'mutopia') {
			$customNoteParts[] = 'Source: Mutopia Project';
		}
		if ($license !== '') {
			$customNoteParts[] = 'License: ' . $license;
		}
		$customNote = implode(' · ', $customNoteParts);

		$libraryData = $this->songService->createSong(
			user: $user,
			libraryId: $libraryId,
			title: $title,
			composerIds: array_values(array_filter($composerIds)),
			genreIds: array_values(array_filter($genreIds)),
			keyIds: array_values(array_filter($keyIds)),
			yearIds: array_values(array_filter($yearIds)),
			custom: $customNote,
			bookmarks: $bookmarks,
			opus: $opus,
			publisher: $publisher !== '' ? $publisher : null,
			referenceAudioLinks: !empty($referenceLinks) ? $referenceLinks : null,
			externalIds: $externalIds,
		);

		if ($libraryData === null || $libraryData->createdSongId === null) {
			return null;
		}

		$createdSongId = (int)$libraryData->createdSongId;
		$downloadedFiles = 0;
		$warnings = [];
		$knownFileIds = [];
		foreach ($libraryData->songs as $s) {
			if ((int)$s->id === $createdSongId) {
				foreach ($s->files as $existingFile) {
					$knownFileIds[(int)$existingFile->id] = true;
				}
				break;
			}
		}

		foreach ($fileUrls as $rawUrl) {
			if (!is_string($rawUrl) || trim($rawUrl) === '') {
				continue;
			}
			$url = trim($rawUrl);
			if (!MutopiaClient::isAllowedDownloadUrl($url)) {
				$warnings[] = 'Skipped unsupported file URL: ' . $url;
				continue;
			}

			$tmpPath = null;
			try {
				$downloaded = $this->mutopiaClient->downloadFile($url);
				$tmpPath = tempnam(sys_get_temp_dir(), 'sm_pd_');
				if ($tmpPath === false) {
					throw new \RuntimeException('Failed to create temporary file.');
				}
				file_put_contents($tmpPath, $downloaded['bytes']);

				$isPdf = $downloaded['mimeType'] === 'application/pdf';
				$updated = $this->songFileService->uploadSongFile(
					user: $user,
					libraryId: $libraryId,
					songId: $createdSongId,
					fileInfo: [
						'name' => $downloaded['fileName'],
						'tmp_name' => $tmpPath,
						'type' => $downloaded['mimeType'],
						'size' => strlen($downloaded['bytes']),
						'error' => UPLOAD_ERR_OK,
					],
					category: $isPdf ? 'score' : 'audio',
				);
				if ($updated !== null) {
					$libraryData = $updated;
					$libraryData->createdSongId = $createdSongId;
					$downloadedFiles++;
					$fileProvenance = array_filter([
						'edition' => $edition !== '' ? $edition : ($source === 'mutopia' ? 'Mutopia Typeset' : ''),
						'publisher' => $publisher,
						'editor' => $editor,
						'license' => $license,
						'sourceUrl' => $sourceUrl,
						'externalId' => $externalId,
					], static fn (string $v): bool => $v !== '');
					if ($fileProvenance !== []) {
						foreach ($libraryData->songs as $s) {
							if ((int)$s->id === $createdSongId && !empty($s->files)) {
								$newFileId = null;
								foreach ($s->files as $candidate) {
									$cid = (int)$candidate->id;
									if (!isset($knownFileIds[$cid])) {
										$newFileId = $cid;
										$knownFileIds[$cid] = true;
									}
								}
								if ($newFileId !== null) {
									$this->songService->setFileProvenance($createdSongId, $newFileId, $fileProvenance);
								}
								break;
							}
						}
					}
				}
			} catch (\Throwable $e) {
				$this->logger->warning('Public-domain file download/attach failed', [
					'url' => $url,
					'songId' => $createdSongId,
					'error' => $e->getMessage(),
				]);
				$warnings[] = 'Could not attach ' . basename((string)(parse_url($url, PHP_URL_PATH) ?? $url)) . ': ' . $e->getMessage();
			} finally {
				if (is_string($tmpPath) && is_file($tmpPath)) {
					@unlink($tmpPath);
				}
			}
		}

		if ($downloadedFiles > 0) {
			$refreshed = $this->songService->getSongs($user, $libraryId);
			if ($refreshed !== null) {
				$refreshed->createdSongId = $createdSongId;
				$libraryData = $refreshed;
			}
		}

		return [
			'libraryData' => $libraryData,
			'createdSongId' => $createdSongId,
			'downloadedFiles' => $downloadedFiles,
			'warnings' => $warnings,
		];
	}

	private function findOrCreateEntity(
		IUser $user,
		int $libraryId,
		int $targetLibraryId,
		string $entityType,
		string $name,
	): ?int {
		$normType = InternalEntityMapper::normalizeType($entityType);
		$existing = $this->internalEntityMapper->findByName($targetLibraryId, $normType, $name);
		if ($existing !== null && $existing->id !== null) {
			return (int)$existing->id;
		}
		$created = $this->entityService->createEntity($user, $libraryId, $normType, $name);
		if (is_array($created) && isset($created['id'])) {
			return (int)$created['id'];
		}
		return null;
	}
}
