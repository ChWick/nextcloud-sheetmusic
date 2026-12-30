<?php

declare(strict_types=1);

namespace OCA\SheetMusic\Service;

use OCA\SheetMusic\Db\InternalEntity;
use OCA\SheetMusic\Db\InternalEntityMapper;
use OCA\SheetMusic\Db\InternalSong;
use OCA\SheetMusic\Db\InternalSongAttributeMapper;
use OCA\SheetMusic\Db\InternalSongBookmark;
use OCA\SheetMusic\Db\InternalSongBookmarkMapper;
use OCA\SheetMusic\Db\InternalSongFileMapper;
use OCA\SheetMusic\Db\InternalSongHistory;
use OCA\SheetMusic\Db\InternalSongMapper;
use OCA\SheetMusic\Db\LibraryData;
use OCA\SheetMusic\Db\LibraryMapper;
use OCA\SheetMusic\Util\SongAudioPageTurnCues;
use OCA\SheetMusic\Util\SongProvenance;
use OCA\SheetMusic\Util\SongReferenceLinks;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\IUser;
use Psr\Log\LoggerInterface;

class SongService {
	public function __construct(
		private LibraryService $libraryService,
		private SongFileService $songFileService,
		private FileManager $fileManager,
		private LoggerInterface $logger,
		private InternalSongMapper $internalSongMapper,
		private InternalEntityMapper $internalEntityMapper,
		private InternalSongFileMapper $internalSongFileMapper,
		private LibraryMapper $libraryMapper,
		private IRootFolder $rootFolder,
		private ?LibraryIntegrityService $libraryIntegrityService = null,
		private ?SongHistoryService $songHistoryService = null,
		private ?InternalSongBookmarkMapper $internalSongBookmarkMapper = null,
		private ?LibraryShareService $libraryShareService = null,
		private ?SublibraryService $sublibraryService = null,
		private ?InternalSongAttributeMapper $internalSongAttributeMapper = null,
		private ?SongClusterService $songClusterService = null,
		private ?SongMergeService $songMergeService = null,
		private ?SongBatchService $songBatchService = null,
	) {
	}

	private function clusterService(): SongClusterService {
		return $this->songClusterService ??= new SongClusterService(
			$this->libraryService,
			$this->internalSongMapper,
			$this->internalSongFileMapper,
			$this->libraryMapper,
			$this->internalSongBookmarkMapper,
		);
	}

	private function mergeService(): SongMergeService {
		return $this->songMergeService ??= new SongMergeService(
			$this->libraryService,
			$this->songFileService,
			$this->internalSongMapper,
			$this->libraryMapper,
			$this->logger,
			$this->libraryIntegrityService,
		);
	}

	private function batchService(): SongBatchService {
		return $this->songBatchService ??= new SongBatchService(
			$this->libraryService,
			$this->songFileService,
			$this->internalSongMapper,
			$this->internalSongFileMapper,
			$this->libraryMapper,
			$this->rootFolder,
			$this->logger,
			$this->songHistoryService,
			$this->internalSongBookmarkMapper,
		);
	}

	public function getSongs(IUser $user, int $libraryId): ?LibraryData {
		$library = $this->libraryService->getAccessibleLibrary($user->getUID(), $libraryId);
		if ($library === null || !$this->libraryService->canReadLibrary($user->getUID(), $library)) {
			return null;
		}

		$sublibrary = null;
		$targetLibraryId = $libraryId;
		if ($library->sublibraryId !== null && $this->sublibraryService !== null) {
			$sublibrary = $this->sublibraryService->getSublibrary($library->sublibraryId);
			$targetLibraryId = (int)($sublibrary?->libraryId ?? $libraryId);
		} elseif ($libraryId >= LibraryShareService::SUBLIBRARY_ID_OFFSET && $this->sublibraryService !== null) {
			$sublibrary = $this->sublibraryService->getSublibrary($libraryId - LibraryShareService::SUBLIBRARY_ID_OFFSET);
			if ($sublibrary !== null) {
				$targetLibraryId = (int)$sublibrary->libraryId;
			}
		}

		try {
			return $this->internalSongMapper->findLibraryData($targetLibraryId, $user, null, $library, $sublibrary);
		} catch (\Throwable $e) {
			$this->logger->error('Could not load songs from SheetMusic library', [
				'exception' => $e,
				'libraryId' => $libraryId,
				'userId' => $user->getUID(),
			]);

			throw $e;
		}
	}

	public function getSongsForPublicToken(string $publicToken, int $libraryId): ?LibraryData {
		$info = $this->libraryShareService?->findLibraryByPublicToken($publicToken);
		if ($info === null || (int)$info['library']->id !== $libraryId) {
			return null;
		}

		$library = $info['library'];
		$sublibrary = $info['sublibrary'] ?? null;
		$targetLibraryId = ($sublibrary !== null) ? (int)$sublibrary->libraryId : $libraryId;
		try {
			return $this->internalSongMapper->findLibraryData(
				$targetLibraryId,
				null,
				$publicToken,
				$library,
				$sublibrary,
			);
		} catch (\Throwable $e) {
			$this->logger->error('Could not load songs for public token', [
				'exception' => $e,
				'libraryId' => $libraryId,
				'publicToken' => $publicToken,
			]);

			throw $e;
		}
	}

	public function createSong(
		IUser $user,
		int $libraryId,
		string $title,
		array $composerIds = [],
		array $bookIds = [],
		array $workIds = [],
		array $artistIds = [],
		array $genreIds = [],
		array $keyIds = [],
		array $tagIds = [],
		array $yearIds = [],
		array $signatureIds = [],
		array $versionLabelIds = [],
		?int $stars = null,
		?int $difficulty = null,
		?int $duration = null,
		string $keywords = '',
		string $custom = '',
		string $custom2 = '',
		string $sortTitle = '',
		array $bookmarks = [],
		array $audioFiles = [],
		string $opus = '',
		string $catalogNumber = '',
		string $songNumber = '',
		array $instrumentIds = [],
		array $arrangerIds = [],
		?array $midiCommands = null,
		?array $bookNumbers = null,
		?string $publisher = null,
		?string $proId = null,
		?string $medleyContents = null,
		?array $referenceAudioLinks = null,
		?array $externalIds = null,
		?array $workNumbers = null,
		?array $musicalKeys = null,
		?array $timeSignatures = null,
	): ?LibraryData {
		$title = trim($title);
		if ($title === '') {
			return null;
		}

		$targetLibraryId = $this->libraryService->resolveWritableLibraryId($user->getUID(), $libraryId);
		if ($targetLibraryId === null) {
			return null;
		}
		$sublibrary = null;
		if ($libraryId >= LibraryShareService::SUBLIBRARY_ID_OFFSET && $this->sublibraryService !== null) {
			$sublibrary = $this->sublibraryService->getSublibrary($libraryId - LibraryShareService::SUBLIBRARY_ID_OFFSET);
		}

		try {
			$normalizedBookNumbers = $this->normalizeBookNumbersMap($bookNumbers);
			$normalizedWorkNumbers = $this->normalizeBookNumbersMap($workNumbers);
			$effectiveSongNumber = $this->resolvePrimaryBookNumber($bookIds, $normalizedBookNumbers, $songNumber);

			$now = time();
			$song = new InternalSong(
				id: null,
				uuid: InternalEntity::generateUuid(),
				libraryId: $targetLibraryId,
				title: $title,
				createdAt: $now,
				updatedAt: $now,
			);
			$this->applySongMetadata($song, $title, $sortTitle, $stars, $difficulty, $duration, $keywords, $custom, $opus, $catalogNumber, $effectiveSongNumber, $midiCommands);
			$createdSong = $this->internalSongMapper->insert($song);
			$songId = (int)$createdSong->id;

			$resolvedKeyIds = $this->syncStructuredKeys($targetLibraryId, $songId, $musicalKeys, $keyIds);
			$resolvedSignatureIds = $this->syncStructuredTimeSignatures($targetLibraryId, $songId, $timeSignatures, $signatureIds);

			$this->setSongEntities($songId, $this->buildEntityMap(
				$composerIds,
				$bookIds,
				$workIds,
				$artistIds,
				$genreIds,
				$resolvedKeyIds,
				$tagIds,
				$yearIds,
				$resolvedSignatureIds,
				$versionLabelIds,
				$instrumentIds,
				$arrangerIds,
			), $normalizedBookNumbers, $normalizedWorkNumbers);

			$this->syncExtendedAttributes($songId, $publisher, $proId, $medleyContents, $referenceAudioLinks, $externalIds);

			if ($sublibrary !== null && $this->sublibraryService !== null) {
				$this->sublibraryService->ensureSongMatchesSublibrary($sublibrary, $songId);
			}

			if ($this->internalSongBookmarkMapper !== null && !empty($bookmarks)) {
				$this->internalSongBookmarkMapper->setBookmarksForSong($songId, $bookmarks);
			}

			try {
				$this->songFileService->ensureSongFolderForSong($user, $targetLibraryId, $songId);
			} catch (\Throwable) {
				// Best-effort when creating a song on a virtual library without a backing folder yet
			}

			$this->libraryMapper->touch($targetLibraryId);

			$this->songHistoryService?->recordSnapshot($createdSong, InternalSongHistory::ACTION_CREATED, $user->getUID());

			$data = $this->getLibraryDataForResponse($user, $libraryId, $targetLibraryId);
			$data->createdSongId = $songId;

			return $data;
		} catch (\Throwable $e) {
			$this->logger->error('Could not create song in SheetMusic library', [
				'exception' => $e,
				'libraryId' => $libraryId,
				'title' => $title,
			]);
			throw $e;
		}
	}

	public function updateSong(
		IUser $user,
		int $songId,
		int $libraryId,
		string $title,
		array $composerIds = [],
		array $bookIds = [],
		array $workIds = [],
		array $artistIds = [],
		array $genreIds = [],
		array $keyIds = [],
		array $tagIds = [],
		array $yearIds = [],
		array $signatureIds = [],
		array $versionLabelIds = [],
		?int $stars = null,
		?int $difficulty = null,
		?int $duration = null,
		string $keywords = '',
		string $custom = '',
		string $custom2 = '',
		string $sortTitle = '',
		array $bookmarks = [],
		array $audioFiles = [],
		string $opus = '',
		string $catalogNumber = '',
		string $songNumber = '',
		array $instrumentIds = [],
		array $arrangerIds = [],
		?array $midiCommands = null,
		?array $bookNumbers = null,
		?string $publisher = null,
		?string $proId = null,
		?string $medleyContents = null,
		?array $referenceAudioLinks = null,
		?array $externalIds = null,
		?array $workNumbers = null,
		?array $musicalKeys = null,
		?array $timeSignatures = null,
	): ?LibraryData {
		if ($title === '') {
			return null;
		}

		$targetLibraryId = $this->libraryService->resolveWritableLibraryId($user->getUID(), $libraryId);
		if ($targetLibraryId === null) {
			return null;
		}

		try {
			$song = $this->internalSongMapper->findById($songId);
			if ($song !== null && $song->libraryId === $targetLibraryId) {
				$this->recordInitialHistoryIfMissing($song, $user->getUID());

				$normalizedBookNumbers = $this->normalizeBookNumbersMap($bookNumbers);
				$normalizedWorkNumbers = $this->normalizeBookNumbersMap($workNumbers);
				$effectiveSongNumber = $this->resolvePrimaryBookNumber($bookIds, $normalizedBookNumbers, $songNumber);

				$this->applySongMetadata($song, $title, $sortTitle, $stars, $difficulty, $duration, $keywords, $custom, $opus, $catalogNumber, $effectiveSongNumber, $midiCommands);
				$song->updatedAt = time();
				$this->internalSongMapper->update($song);

				$resolvedKeyIds = $this->syncStructuredKeys($targetLibraryId, $songId, $musicalKeys, $keyIds);
				$resolvedSignatureIds = $this->syncStructuredTimeSignatures($targetLibraryId, $songId, $timeSignatures, $signatureIds);

				$this->setSongEntities($songId, $this->buildEntityMap(
					$composerIds,
					$bookIds,
					$workIds,
					$artistIds,
					$genreIds,
					$resolvedKeyIds,
					$tagIds,
					$yearIds,
					$resolvedSignatureIds,
					$versionLabelIds,
					$instrumentIds,
					$arrangerIds,
				), $normalizedBookNumbers, $normalizedWorkNumbers);

				if ($this->internalSongBookmarkMapper !== null) {
					$this->internalSongBookmarkMapper->setBookmarksForSong($songId, $bookmarks);
				}

				$this->syncExtendedAttributes($songId, $publisher, $proId, $medleyContents, $referenceAudioLinks, $externalIds);

				$this->libraryMapper->touch($targetLibraryId);

				$this->syncSongFilesAfterUpdate($user, $songId, $targetLibraryId);

				$this->songHistoryService?->recordSnapshot($song, InternalSongHistory::ACTION_UPDATED, $user->getUID());

				return $this->getLibraryDataForResponse($user, $libraryId, $targetLibraryId);
			}

			return null;
		} catch (\Throwable $e) {
			$this->logger->error('Could not update song in SheetMusic library', [
				'exception' => $e,
				'libraryId' => $libraryId,
				'songId' => $songId,
			]);
			throw $e;
		}
	}

	public function batchUpdateSongs(
		IUser $user,
		int $libraryId,
		array $songIds,
		?array $composers = null,
		?array $books = null,
		?array $works = null,
		?array $artists = null,
		?array $genres = null,
		?array $keys = null,
		?array $tags = null,
		?array $years = null,
		?array $signatures = null,
		?array $versionLabels = null,
		?array $instruments = null,
		?array $arrangers = null,
		?array $scalars = null,
		?string $progressId = null,
	): ?LibraryData {
		$entityMap = $this->buildEntityMap(
			$composers,
			$books,
			$works,
			$artists,
			$genres,
			$keys,
			$tags,
			$years,
			$signatures,
			$versionLabels,
			$instruments,
			$arrangers,
		);
		$targetLibraryId = $this->batchService()->batchUpdateSongs(
			$user,
			$libraryId,
			$songIds,
			$entityMap,
			$scalars,
			$progressId,
			fn (InternalSong $song, string $uid) => $this->recordInitialHistoryIfMissing($song, $uid),
			fn (int $sid, array $map) => $this->setSongEntities($sid, $map),
			fn (IUser $u, int $sid, int $tLibId, ?bool $autoPaths, ?string $preset, ?Folder $folder) => $this->syncSongFilesAfterUpdate($u, $sid, $tLibId, $autoPaths, $preset, $folder),
		);
		if ($targetLibraryId === null) {
			return null;
		}
		$data = $this->getLibraryDataForResponse($user, $libraryId, $targetLibraryId);
		if ($progressId !== null) {
			$this->libraryService->completeProgress($progressId, 'Batch update complete');
		}
		return $data;
	}

	/**
	 * Ensure an initial history baseline snapshot exists before applying edits.
	 */
	private function recordInitialHistoryIfMissing(InternalSong $song, string $userId): void {
		if ($song->id !== null && $this->songHistoryService !== null && !$this->songHistoryService->hasHistory($song->id)) {
			$this->songHistoryService->recordSnapshot(
				$song,
				InternalSongHistory::ACTION_CREATED,
				$userId,
				summary: 'Initial revision before edits'
			);
		}
	}

	/**
	 * Build the entity-type => IDs map expected by {@see setSongEntities()}.
	 *
	 * @return array<string, list<int>|null>
	 */
	private function buildEntityMap(
		?array $composers,
		?array $books,
		?array $works,
		?array $artists,
		?array $genres,
		?array $keys,
		?array $tags,
		?array $years,
		?array $signatures,
		?array $versionLabels,
		?array $instruments,
		?array $arrangers,
	): array {
		return [
			'composer' => $composers,
			'book' => $books,
			'work' => $works,
			'artist' => $artists,
			'genre' => $genres,
			'key' => $keys,
			'tag' => $tags,
			'year' => $years,
			'signature' => $signatures,
			'versionlabel' => $versionLabels,
			'instrument' => $instruments,
			'arranger' => $arrangers,
		];
	}

	/**
	 * Regenerate file paths (when autoPaths is enabled and a naming rule is active)
	 * and sync PDF metadata (when autoPdfMetadata is enabled) for a song.
	 */
	public function syncSongFilesAfterUpdate(
		IUser $user,
		int $songId,
		int $targetLibraryId,
		?bool $autoPaths = null,
		?string $preset = null,
		?Folder $targetFolder = null,
	): void {
		$this->songFileService->syncSongFiles($user, $songId, $targetLibraryId, $autoPaths, $preset, $targetFolder);
	}

	/**
	 * Regenerate file paths and sync PDF metadata for multiple songs using a shared library context.
	 *
	 * @param list<int> $songIds
	 */
	public function syncMultipleSongFilesAfterUpdate(
		IUser $user,
		array $songIds,
		int $targetLibraryId,
	): void {
		$this->songFileService->syncMultipleSongFiles($user, $songIds, $targetLibraryId);
	}

	public function deleteSong(IUser $user, int $songId, int $libraryId, bool $deleteFiles = true): ?LibraryData {
		$targetLibraryId = $this->libraryService->resolveWritableLibraryId($user->getUID(), $libraryId);
		if ($targetLibraryId === null) {
			return null;
		}
		$song = $this->internalSongMapper->findById($songId);
		if ($song === null || $song->libraryId !== $targetLibraryId) {
			return null;
		}
		return $this->batchDeleteSongs($user, $libraryId, [$songId], $deleteFiles);
	}

	/**
	 * @param list<int> $songIds
	 */
	public function batchDeleteSongs(IUser $user, int $libraryId, array $songIds, bool $deleteFiles = true): ?LibraryData {
		$targetLibraryId = $this->batchService()->batchDeleteSongs($user, $libraryId, $songIds, $deleteFiles);
		if ($targetLibraryId === null) {
			return null;
		}
		return $this->getLibraryDataForResponse($user, $libraryId, $targetLibraryId);
	}

	/**
	 * Merge song $droppedId into song $keepId.
	 *
	 * All entity relations, files, bookmarks, and audio files from $droppedId
	 * are re-pointed to $keepId (with de-duplication for relation tables).
	 * The Songs row for $keepId is then overwritten with the fields supplied
	 * in $merged. The $droppedId Songs row is deleted.
	 *
	 * @param array{
	 *     title: string,
	 *     composerIds?: list<int>,
	 *     bookIds?: list<int>,
	 *     workIds?: list<int>,
	 *     artistIds?: list<int>,
	 *     genreIds?: list<int>,
	 *     keyIds?: list<int>,
	 *     tagIds?: list<int>,
	 *     yearIds?: list<int>,
	 *     signatureIds?: list<int>,
	 *     versionLabelIds?: list<int>,
	 *     stars?: int,
	 *     difficulty?: int,
	 *     duration?: int,
	 *     keywords?: string,
	 *     custom?: string,
	 *     custom2?: string,
	 *     sortTitle?: string,
	 * } $merged
	 */
	public function mergeSong(IUser $user, int $libraryId, int $keepId, int $droppedId, array $merged): ?LibraryData {
		$targetLibraryId = $this->mergeService()->mergeSong(
			$user,
			$libraryId,
			$keepId,
			$droppedId,
			$merged,
			fn (IUser $u, int $libId, array $data) => $this->updateSongFromData($u, $libId, $data),
			fn (IUser $u, int $sId, int $tLibId) => $this->syncSongFilesAfterUpdate($u, $sId, $tLibId),
		);
		if ($targetLibraryId === null) {
			return null;
		}
		return $this->getLibraryDataForResponse($user, $libraryId, $targetLibraryId);
	}

	private function applySongMetadata(
		InternalSong $song,
		string $title,
		string $sortTitle,
		?int $stars,
		?int $difficulty,
		?int $duration,
		string $keywords,
		string $custom,
		string $opus,
		string $catalogNumber,
		string $songNumber,
		?array $midiCommands = null,
	): void {
		$song->title = $title;
		$song->sortTitle = $sortTitle !== '' ? $sortTitle : null;
		$song->rating = ($stars !== null && $stars > 0) ? $stars : null;
		$song->difficulty = ($difficulty !== null && $difficulty > 0) ? $difficulty : null;
		$song->duration = ($duration !== null && $duration > 0) ? $duration : null;
		$song->keywords = $keywords !== '' ? $keywords : null;
		$song->notes = $custom !== '' ? $custom : null;
		$song->opus = $opus !== '' ? $opus : null;
		$song->catalogNumber = $catalogNumber !== '' ? $catalogNumber : null;
		$song->songNumber = $songNumber !== '' ? $songNumber : null;
		if ($midiCommands !== null) {
			$sanitized = InternalSong::sanitizeMidiCommands($midiCommands);
			$song->midiCommandsJson = $sanitized !== [] ? (string)json_encode($sanitized) : null;
		}
	}

	/**
	 * Resolve conflicts for keeping two separate songs.
	 * Detaches requested files, updates metadata for both songs, and verifies via LibraryIntegrityService
	 * that no duplicate physical paths or naming rule conflicts remain between them.
	 */
	public function resolveBothSongs(IUser $user, int $libraryId, array $songAData, array $songBData): LibraryData|array|null {
		$error = $this->mergeService()->resolveBothSongs(
			$user,
			$libraryId,
			$songAData,
			$songBData,
			fn (IUser $u, int $libId, array $data) => $this->updateSongFromData($u, $libId, $data),
		);
		if ($error !== null) {
			return $error;
		}
		return $this->getSongs($user, $libraryId);
	}

	/**
	 * @param array<string, mixed> $songData
	 */
	private function updateSongFromData(IUser $user, int $libraryId, array $songData): void {
		$songId = (int)($songData['id'] ?? 0);
		$bookmarks = array_key_exists('bookmarks', $songData) && is_array($songData['bookmarks'])
			? $songData['bookmarks']
			: array_map(
				static fn (InternalSongBookmark $b): array => [
					'id' => $b->id,
					'name' => $b->name,
					'pageNum' => $b->pageNum,
					'endPage' => $b->endPage,
					'position' => $b->position,
					'showInLibrary' => $b->showInLibrary ? 1 : 0,
				],
				$this->internalSongBookmarkMapper !== null ? $this->internalSongBookmarkMapper->findForSong($songId) : [],
			);
		$this->updateSong(
			$user,
			$songId,
			$libraryId,
			(string)($songData['title'] ?? ''),
			array_map('intval', $songData['composerIds'] ?? []),
			array_map('intval', $songData['bookIds'] ?? []),
			array_map('intval', $songData['workIds'] ?? []),
			array_map('intval', $songData['artistIds'] ?? []),
			array_map('intval', $songData['genreIds'] ?? []),
			array_map('intval', $songData['keyIds'] ?? []),
			array_map('intval', $songData['tagIds'] ?? []),
			array_map('intval', $songData['yearIds'] ?? []),
			array_map('intval', $songData['signatureIds'] ?? []),
			array_map('intval', $songData['versionLabelIds'] ?? []),
			isset($songData['stars']) && (int)$songData['stars'] > 0 ? (int)$songData['stars'] : null,
			isset($songData['difficulty']) && (int)$songData['difficulty'] > 0 ? (int)$songData['difficulty'] : null,
			isset($songData['duration']) && (int)$songData['duration'] > 0 ? (int)$songData['duration'] : null,
			(string)($songData['keywords'] ?? ''),
			(string)($songData['custom'] ?? ''),
			(string)($songData['custom2'] ?? ''),
			(string)($songData['sortTitle'] ?? ''),
			$bookmarks,
			$songData['audioFiles'] ?? [],
			(string)($songData['opus'] ?? ''),
			(string)($songData['catalogNumber'] ?? ''),
			(string)($songData['songNumber'] ?? ''),
			array_map('intval', $songData['instrumentIds'] ?? []),
			array_map('intval', $songData['arrangerIds'] ?? []),
			null,
			isset($songData['bookNumbers']) && is_array($songData['bookNumbers']) ? $songData['bookNumbers'] : null,
		);
	}

	/**
	 * Persist optional extended orchestra & reference audio attributes without clobbering
	 * omitted fields on partial updates.
	 *
	 * @param array<mixed>|null $referenceAudioLinks
	 * @param array<mixed>|null $externalIds
	 */
	private function syncExtendedAttributes(
		int $songId,
		?string $publisher,
		?string $proId,
		?string $medleyContents,
		?array $referenceAudioLinks,
		?array $externalIds = null,
	): void {
		if ($this->internalSongAttributeMapper === null) {
			return;
		}
		$scalarAttrs = [
			SongReferenceLinks::ATTR_PUBLISHER => $publisher,
			SongReferenceLinks::ATTR_PRO_ID => $proId,
			SongReferenceLinks::ATTR_MEDLEY_CONTENTS => $medleyContents,
		];
		foreach ($scalarAttrs as $key => $value) {
			if ($value === null) {
				continue;
			}
			$trimmed = trim($value);
			if ($trimmed === '') {
				$this->internalSongAttributeMapper->removeAttribute($songId, $key);
			} else {
				$this->internalSongAttributeMapper->setAttribute($songId, $key, $trimmed);
			}
		}
		if ($referenceAudioLinks !== null) {
			$sanitized = SongReferenceLinks::sanitizeList($referenceAudioLinks);
			if ($sanitized === []) {
				$this->internalSongAttributeMapper->removeAttribute($songId, SongReferenceLinks::ATTR_REFERENCE_AUDIO_LINKS);
			} else {
				$this->internalSongAttributeMapper->setAttribute(
					$songId,
					SongReferenceLinks::ATTR_REFERENCE_AUDIO_LINKS,
					json_encode($sanitized, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
				);
			}
		}
		if ($externalIds !== null) {
			$sanitizedIds = SongProvenance::sanitizeExternalIds($externalIds);
			if ($sanitizedIds === []) {
				$this->internalSongAttributeMapper->removeAttribute($songId, SongProvenance::ATTR_EXTERNAL_IDS);
			} else {
				$this->internalSongAttributeMapper->setAttribute(
					$songId,
					SongProvenance::ATTR_EXTERNAL_IDS,
					json_encode($sanitizedIds, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
				);
			}
		}
	}

	/**
	 * Persist or clear edition/license provenance for a specific file belonging to a song.
	 *
	 * @param array<mixed>|null $provenance
	 */
	public function setFileProvenance(int $songId, int $songFileId, ?array $provenance): void {
		if ($this->internalSongAttributeMapper === null || $songId <= 0 || $songFileId <= 0) {
			return;
		}
		$existingRaw = $this->internalSongAttributeMapper->findForSong($songId, SongProvenance::ATTR_FILE_PROVENANCE);
		$map = SongProvenance::withFileProvenance(
			SongProvenance::decodeFileProvenanceMapJson($existingRaw),
			$songFileId,
			$provenance,
		);

		if ($map === []) {
			$this->internalSongAttributeMapper->removeAttribute($songId, SongProvenance::ATTR_FILE_PROVENANCE);
		} else {
			$this->internalSongAttributeMapper->setAttribute(
				$songId,
				SongProvenance::ATTR_FILE_PROVENANCE,
				json_encode($map, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
			);
		}
	}

	/**
	 * Persists structured musical keys into `sheetmusic_song_keys` and returns the corresponding
	 * canonical `key` entity IDs so legacy entity filters and history snapshots remain in sync.
	 *
	 * @param array<int|string, mixed>|null $musicalKeys
	 * @param array<int|string> $legacyKeyIds
	 * @return list<int>
	 */
	private function syncStructuredKeys(int $libraryId, int $songId, ?array $musicalKeys, array $legacyKeyIds): array {
		$cleanLegacyIds = array_values(array_unique(array_filter(array_map('intval', $legacyKeyIds), static fn (int $id): bool => $id > 0)));
		try {
			$store = new SongKeyStore($this->internalSongMapper->getDb());
		} catch (\Throwable) {
			return $cleanLegacyIds;
		}

		if ($musicalKeys !== null) {
			try {
				$saved = $store->setKeysForSong($libraryId, $songId, array_values($musicalKeys));
			} catch (\Throwable) {
				return $cleanLegacyIds;
			}
			$syncedEntityIds = [];
			foreach ($saved as $entry) {
				$canonical = $entry['name'];
				if ($canonical === '') {
					continue;
				}
				$existing = $this->internalEntityMapper->findByName($libraryId, 'key', $canonical);
				if ($existing !== null && $existing->id !== null) {
					$syncedEntityIds[] = (int)$existing->id;
				} else {
					$created = $this->internalEntityMapper->insert(new InternalEntity(
						id: null,
						uuid: InternalEntity::generateUuid(),
						libraryId: $libraryId,
						type: 'key',
						name: $canonical,
					));
					if ($created->id !== null) {
						$syncedEntityIds[] = (int)$created->id;
					}
				}
			}
			return array_values(array_unique($syncedEntityIds));
		}

		// Legacy caller passed only keyIds: keep sheetmusic_song_keys in sync with their names
		$names = [];
		if ($cleanLegacyIds !== []) {
			$entitiesById = $this->internalEntityMapper->findByIds($cleanLegacyIds);
			foreach ($cleanLegacyIds as $kid) {
				if (isset($entitiesById[$kid]) && trim($entitiesById[$kid]->name) !== '') {
					$names[] = $entitiesById[$kid]->name;
				}
			}
		}
		try {
			$store->setKeysForSong($libraryId, $songId, $names);
		} catch (\Throwable) {
			// Ignore if table not migrated in isolated unit test
		}
		return $cleanLegacyIds;
	}

	/**
	 * @param array<mixed>|null $timeSignatures
	 * @param array<int|string> $legacySignatureIds
	 * @return list<int>
	 */
	private function syncStructuredTimeSignatures(int $libraryId, int $songId, ?array $timeSignatures, array $legacySignatureIds): array {
		$cleanLegacyIds = array_values(array_unique(array_filter(array_map('intval', $legacySignatureIds), static fn (int $id): bool => $id > 0)));
		try {
			$store = new SongTimeSignatureStore($this->internalSongMapper->getDb());
		} catch (\Throwable) {
			return $cleanLegacyIds;
		}

		if ($timeSignatures !== null) {
			try {
				$saved = $store->setSignaturesForSong($libraryId, $songId, array_values($timeSignatures));
			} catch (\Throwable) {
				return $cleanLegacyIds;
			}
			$syncedEntityIds = [];
			foreach ($saved as $entry) {
				$canonical = $entry['name'];
				if ($canonical === '') {
					continue;
				}
				$existing = $this->internalEntityMapper->findByName($libraryId, 'signature', $canonical);
				if ($existing !== null && $existing->id !== null) {
					$syncedEntityIds[] = (int)$existing->id;
				} else {
					$created = $this->internalEntityMapper->insert(new InternalEntity(
						id: null,
						uuid: InternalEntity::generateUuid(),
						libraryId: $libraryId,
						type: 'signature',
						name: $canonical,
					));
					if ($created->id !== null) {
						$syncedEntityIds[] = (int)$created->id;
					}
				}
			}
			return array_values(array_unique($syncedEntityIds));
		}

		$names = [];
		if ($cleanLegacyIds !== []) {
			$entitiesById = $this->internalEntityMapper->findByIds($cleanLegacyIds);
			foreach ($cleanLegacyIds as $sid) {
				if (isset($entitiesById[$sid]) && trim($entitiesById[$sid]->name) !== '') {
					$names[] = $entitiesById[$sid]->name;
				}
			}
		}
		try {
			$store->setSignaturesForSong($libraryId, $songId, $names);
		} catch (\Throwable) {
			// Ignore if table not migrated in isolated unit test
		}
		return $cleanLegacyIds;
	}

	/**
	 * @param array<int|string, mixed>|null $bookNumbers
	 * @return array<int, ?string>|null
	 */
	private function normalizeBookNumbersMap(?array $bookNumbers): ?array {
		if ($bookNumbers === null) {
			return null;
		}
		$clean = [];
		foreach ($bookNumbers as $bookId => $num) {
			$intBookId = (int)$bookId;
			if ($intBookId <= 0) {
				continue;
			}
			$str = $num !== null ? trim((string)$num) : '';
			$clean[$intBookId] = $str !== '' ? $str : null;
		}
		return $clean;
	}

	/**
	 * Resolve the primary book number (for MobileSheets sync / legacy song_number column).
	 * If a song has no books, it has no song number.
	 *
	 * @param array<int|string> $bookIds
	 * @param array<int, ?string>|null $bookNumbers
	 */
	private function resolvePrimaryBookNumber(array $bookIds, ?array $bookNumbers, string $fallbackSongNumber): string {
		$intBookIds = array_values(array_filter(array_map('intval', $bookIds), static fn (int $id): bool => $id > 0));
		if ($intBookIds === []) {
			return '';
		}
		if ($bookNumbers !== null) {
			foreach ($intBookIds as $bid) {
				$num = $bookNumbers[$bid] ?? null;
				if ($num !== null && $num !== '') {
					return $num;
				}
			}
			return '';
		}
		return trim($fallbackSongNumber);
	}

	/**
	 * Associate a song with multiple entity types. Skips null entries.
	 * Supports both a plain list of IDs or an update spec with action ('add', 'remove', 'replace') and ids.
	 *
	 * @param array<string, array<int|string>|array{action: string, ids: array<int|string>}|null> $entitiesByType
	 * @param array<int, ?string>|null $bookNumbers
	 * @param array<int, ?string>|null $workNumbers
	 */
	private function setSongEntities(
		int $songId,
		array $entitiesByType,
		?array $bookNumbers = null,
		?array $workNumbers = null,
	): void {
		foreach ($entitiesByType as $type => $spec) {
			if ($spec === null) {
				continue;
			}
			$typeStr = (string)$type;
			$entryNums = match ($typeStr) {
				'book' => $bookNumbers,
				'work' => $workNumbers,
				default => null,
			};
			if (is_array($spec) && isset($spec['action'], $spec['ids']) && is_array($spec['ids'])) {
				$action = (string)$spec['action'];
				$targetIds = array_map('intval', $spec['ids']);
				if ($action === 'replace') {
					$this->internalEntityMapper->setSongEntitiesForType($songId, $typeStr, $targetIds, $entryNums);
				} elseif ($action === 'add' || $action === 'remove') {
					$currentIds = $this->internalEntityMapper->findEntityIdsForSong($songId, $typeStr);
					$newIds = $action === 'add'
						? array_values(array_unique(array_merge($currentIds, $targetIds)))
						: array_values(array_diff($currentIds, $targetIds));
					$this->internalEntityMapper->setSongEntitiesForType($songId, $typeStr, $newIds, $entryNums);
				}
			} else {
				$this->internalEntityMapper->setSongEntitiesForType($songId, $typeStr, array_map('intval', (array)$spec), $entryNums);
			}
		}
	}

	public function linkRelatedSongs(
		IUser $user,
		int $libraryId,
		int $songId,
		int $relatedSongId,
		?string $clusterId = null,
	): ?LibraryData {
		$targetLibraryId = $this->clusterService()->linkRelatedSongs($user, $libraryId, $songId, $relatedSongId, $clusterId);
		return $targetLibraryId !== null ? $this->getLibraryDataForResponse($user, $libraryId, $targetLibraryId) : null;
	}

	/**
	 * Add multiple songs into a new cluster (when $clusterId is null) or an existing cluster.
	 *
	 * @param list<int> $songIds
	 */
	public function batchClusterSongs(
		IUser $user,
		int $libraryId,
		array $songIds,
		?string $clusterId = null,
	): ?LibraryData {
		$targetLibraryId = $this->clusterService()->batchClusterSongs($user, $libraryId, $songIds, $clusterId);
		return $targetLibraryId !== null ? $this->getLibraryDataForResponse($user, $libraryId, $targetLibraryId) : null;
	}

	public function unlinkRelatedSongs(
		IUser $user,
		int $libraryId,
		int $songId,
		int $relatedSongId,
		?string $clusterId = null,
	): ?LibraryData {
		$targetLibraryId = $this->clusterService()->unlinkRelatedSongs($user, $libraryId, $songId, $relatedSongId, $clusterId);
		return $targetLibraryId !== null ? $this->getLibraryDataForResponse($user, $libraryId, $targetLibraryId) : null;
	}

	public function setBookmarkPageForFile(
		IUser $user,
		int $libraryId,
		int $songId,
		int $bookmarkId,
		int $songFileId,
		?int $pageNum,
		?int $endPage = null,
	): ?LibraryData {
		$targetLibraryId = $this->clusterService()->setBookmarkPageForFile(
			$user,
			$libraryId,
			$songId,
			$bookmarkId,
			$songFileId,
			$pageNum,
			$endPage,
		);
		return $targetLibraryId !== null ? $this->getLibraryDataForResponse($user, $libraryId, $targetLibraryId) : null;
	}

	/**
	 * Persist audio-synced page-turn cue maps for a song.
	 *
	 * @param array<mixed> $audioPageTurnCues
	 */
	public function updateAudioPageTurnCues(
		IUser $user,
		int $libraryId,
		int $songId,
		array $audioPageTurnCues,
	): ?LibraryData {
		$targetLibraryId = $this->libraryService->resolveWritableLibraryId($user->getUID(), $libraryId);
		if ($targetLibraryId === null || $this->internalSongAttributeMapper === null) {
			return null;
		}
		$song = $this->internalSongMapper->findById($songId);
		if ($song === null || $song->libraryId !== $targetLibraryId) {
			return null;
		}

		$sanitized = SongAudioPageTurnCues::sanitizeMap($audioPageTurnCues);
		if ($sanitized === []) {
			$this->internalSongAttributeMapper->removeAttribute($songId, SongAudioPageTurnCues::ATTR_AUDIO_PAGE_TURN_CUES);
		} else {
			$this->internalSongAttributeMapper->setAttribute(
				$songId,
				SongAudioPageTurnCues::ATTR_AUDIO_PAGE_TURN_CUES,
				json_encode($sanitized, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
			);
		}

		return $this->getLibraryDataForResponse($user, $libraryId, $targetLibraryId);
	}

	private function getLibraryDataForResponse(IUser $user, int $libraryId, int $targetLibraryId): LibraryData {
		return $this->getSongs($user, $libraryId)
			?? $this->internalSongMapper->findLibraryData($targetLibraryId, $user);
	}
}
