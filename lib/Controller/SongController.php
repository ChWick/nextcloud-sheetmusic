<?php

declare(strict_types=1);

namespace OCA\SheetMusic\Controller;

use OCA\SheetMusic\Service\LibraryShareService;
use OCA\SheetMusic\Service\SongHistoryService;
use OCA\SheetMusic\Service\SongService;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\ApiRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\Attribute\OpenAPI;
use OCP\AppFramework\Http\Attribute\PublicPage;
use OCP\AppFramework\Http\DataResponse;
use OCP\AppFramework\OCSController;
use OCP\IRequest;
use OCP\IUserSession;

#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
class SongController extends OCSController {
	public function __construct(
		string $appName,
		IRequest $request,
		private SongService $songService,
		private IUserSession $userSession,
		private ?SongHistoryService $songHistoryService = null,
		private ?LibraryShareService $shareService = null,
	) {
		parent::__construct($appName, $request);
	}

	#[PublicPage]
	#[NoCSRFRequired]
	#[NoAdminRequired]
	#[ApiRoute(verb: 'GET', url: '/api/songs')]
	public function getSongs(?string $id = null): DataResponse {
		$libraryId = $id === null ? -1 : (int)$id;
		if ($libraryId < 0) {
			return new DataResponse([], Http::STATUS_BAD_REQUEST);
		}

		$user = $this->userSession->getUser();
		$publicToken = $this->request->getHeader('X-Public-Share-Token') ?? $this->request->getParam('token');

		if ($publicToken !== null && $publicToken !== '') {
			$info = $this->shareService?->findLibraryByPublicToken($publicToken);
			if ($info === null || (int)$info['library']->id !== $libraryId) {
				return new DataResponse([], Http::STATUS_FORBIDDEN);
			}

			$data = $this->songService->getSongsForPublicToken($publicToken, $libraryId);
			if ($data === null) {
				return new DataResponse([], Http::STATUS_NOT_FOUND);
			}

			return new DataResponse($data);
		}

		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}

		try {
			$data = $this->songService->getSongs($user, $libraryId);
			if ($data === null) {
				return new DataResponse([], Http::STATUS_NOT_FOUND);
			}

			return new DataResponse($data);
		} catch (\Throwable $e) {
			return new DataResponse([], Http::STATUS_INTERNAL_SERVER_ERROR);
		}
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/songs')]
	public function createSong(
		?int $libraryId = null,
		?string $title = null,
		array $composerIds = [],
		array $bookIds = [],
		array $collectionIds = [],
		array $artistIds = [],
		array $genreIds = [],
		array $keyIds = [],
		array $customGroupIds = [],
		array $yearIds = [],
		array $signatureIds = [],
		array $sourceTypeIds = [],
	): DataResponse {
		$title = $title ?? (string)$this->request->getParam('title', '');
		if ($libraryId === null || trim($title) === '') {
			return new DataResponse([], Http::STATUS_BAD_REQUEST);
		}

		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}

		$payload = $this->extractSongPayload([
			'composerIds' => $composerIds,
			'bookIds' => $bookIds,
			'collectionIds' => $collectionIds,
			'artistIds' => $artistIds,
			'genreIds' => $genreIds,
			'keyIds' => $keyIds,
			'customGroupIds' => $customGroupIds,
			'yearIds' => $yearIds,
			'signatureIds' => $signatureIds,
			'sourceTypeIds' => $sourceTypeIds,
		]);

		try {
			$result = $this->songService->createSong($user, $libraryId, $title, ...$payload);

			if ($result === null) {
				return new DataResponse([], Http::STATUS_NOT_FOUND);
			}

			return new DataResponse($result, Http::STATUS_CREATED);
		} catch (\Throwable $e) {
			return new DataResponse([], Http::STATUS_INTERNAL_SERVER_ERROR);
		}
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/songs/merge')]
	public function mergeSong(
		?int $libraryId = null,
		?int $keepId = null,
		?int $droppedId = null,
		array $merged = [],
	): DataResponse {
		if ($libraryId === null || $keepId === null || $droppedId === null) {
			return new DataResponse(['message' => 'libraryId, keepId and droppedId are required'], Http::STATUS_BAD_REQUEST);
		}

		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}

		try {
			$result = $this->songService->mergeSong($user, $libraryId, $keepId, $droppedId, $merged);
			if ($result === null) {
				return new DataResponse(['message' => 'Library not found'], Http::STATUS_NOT_FOUND);
			}

			return new DataResponse($result);
		} catch (\Throwable $e) {
			return new DataResponse(['message' => $e->getMessage()], Http::STATUS_INTERNAL_SERVER_ERROR);
		}
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/songs/resolve-both')]
	public function resolveBothSongs(
		?int $libraryId = null,
		?array $songA = null,
		?array $songB = null,
	): DataResponse {
		if ($libraryId === null || $songA === null || $songB === null) {
			return new DataResponse(['message' => 'libraryId, songA, and songB are required'], Http::STATUS_BAD_REQUEST);
		}

		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}

		try {
			$result = $this->songService->resolveBothSongs($user, $libraryId, $songA, $songB);
			if (is_array($result) && isset($result['error'])) {
				return new DataResponse(['message' => $result['error']], Http::STATUS_CONFLICT);
			}
			if ($result === null) {
				return new DataResponse(['message' => 'Library not found'], Http::STATUS_NOT_FOUND);
			}

			return new DataResponse($result);
		} catch (\Throwable $e) {
			return new DataResponse(['message' => $e->getMessage()], Http::STATUS_INTERNAL_SERVER_ERROR);
		}
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/songs/{id}', requirements: ['id' => '\d+'])]
	public function updateSong(
		int $id,
		?int $libraryId = null,
		?string $title = null,
		array $composerIds = [],
		array $bookIds = [],
		array $collectionIds = [],
		array $artistIds = [],
		array $genreIds = [],
		array $keyIds = [],
		array $customGroupIds = [],
		array $yearIds = [],
		array $signatureIds = [],
		array $sourceTypeIds = [],
	): DataResponse {
		$title = $title ?? (string)$this->request->getParam('title', '');
		if ($libraryId === null || trim($title) === '') {
			return new DataResponse([], Http::STATUS_BAD_REQUEST);
		}

		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}

		$payload = $this->extractSongPayload([
			'composerIds' => $composerIds,
			'bookIds' => $bookIds,
			'collectionIds' => $collectionIds,
			'artistIds' => $artistIds,
			'genreIds' => $genreIds,
			'keyIds' => $keyIds,
			'customGroupIds' => $customGroupIds,
			'yearIds' => $yearIds,
			'signatureIds' => $signatureIds,
			'sourceTypeIds' => $sourceTypeIds,
		]);

		try {
			$result = $this->songService->updateSong($user, $id, $libraryId, $title, ...$payload);

			if ($result === null) {
				return new DataResponse([], Http::STATUS_NOT_FOUND);
			}

			return new DataResponse($result);
		} catch (\Throwable $e) {
			return new DataResponse([], Http::STATUS_INTERNAL_SERVER_ERROR);
		}
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/songs-batch-update')]
	public function batchUpdateSongs(
		?int $libraryId = null,
		array $songIds = [],
		?array $composers = null,
		?array $books = null,
		?array $collections = null,
		?array $artists = null,
		?array $genres = null,
		?array $keys = null,
		?array $customGroups = null,
		?array $years = null,
		?array $signatures = null,
		?array $sourceTypes = null,
		?array $instruments = null,
		?array $arrangers = null,
		?array $scalars = null,
		?string $progressId = null,
	): DataResponse {
		if ($libraryId === null || empty($songIds)) {
			return new DataResponse([], Http::STATUS_BAD_REQUEST);
		}

		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}

		$rawProgressId = $progressId ?? $this->request->getParam('progressId');
		$resolvedProgressId = is_string($rawProgressId) && trim($rawProgressId) !== '' ? trim($rawProgressId) : null;
		if ($resolvedProgressId !== null && session_status() === PHP_SESSION_ACTIVE) {
			session_write_close();
		}

		try {
			$result = $this->songService->batchUpdateSongs(
				$user,
				$libraryId,
				$songIds,
				$this->resolveBatchParam('composers', $composers),
				$this->resolveBatchParam('books', $books),
				$this->resolveBatchParam('collections', $collections),
				$this->resolveBatchParam('artists', $artists),
				$this->resolveBatchParam('genres', $genres),
				$this->resolveBatchParam('keys', $keys),
				$this->resolveBatchParam('customGroups', $customGroups),
				$this->resolveBatchParam('years', $years),
				$this->resolveBatchParam('signatures', $signatures),
				$this->resolveBatchParam('sourceTypes', $sourceTypes),
				$this->resolveBatchParam('instruments', $instruments),
				$this->resolveBatchParam('arrangers', $arrangers),
				$this->resolveBatchParam('scalars', $scalars),
				$resolvedProgressId,
			);

			if ($result === null) {
				return new DataResponse([], Http::STATUS_NOT_FOUND);
			}

			return new DataResponse($result);
		} catch (\Throwable $e) {
			return new DataResponse([], Http::STATUS_INTERNAL_SERVER_ERROR);
		}
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/songs-batch-delete')]
	public function batchDeleteSongs(
		?int $libraryId = null,
		array $songIds = [],
		bool $deleteFiles = true,
	): DataResponse {
		$libraryId = $this->resolveLibraryId($libraryId);
		$songIds = !empty($songIds) ? $songIds : (array)$this->request->getParam('songIds', []);
		$deleteFiles = $this->resolveDeleteFiles($deleteFiles);

		if ($libraryId === null || empty($songIds)) {
			return new DataResponse(['message' => 'libraryId and songIds are required'], Http::STATUS_BAD_REQUEST);
		}

		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}

		try {
			$result = $this->songService->batchDeleteSongs($user, $libraryId, $songIds, $deleteFiles);
			if ($result === null) {
				return new DataResponse(['message' => 'Library not found'], Http::STATUS_NOT_FOUND);
			}

			return new DataResponse($result);
		} catch (\Throwable $e) {
			return new DataResponse(['message' => $e->getMessage()], Http::STATUS_INTERNAL_SERVER_ERROR);
		}
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'DELETE', url: '/api/songs/{id}', requirements: ['id' => '\d+'])]
	public function deleteSong(int $id, ?int $libraryId = null, bool $deleteFiles = true): DataResponse {
		$libraryId = $this->resolveLibraryId($libraryId);
		$deleteFiles = $this->resolveDeleteFiles($deleteFiles);

		if ($libraryId === null) {
			return new DataResponse(['message' => 'libraryId parameter is required'], Http::STATUS_BAD_REQUEST);
		}

		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}

		try {
			$result = $this->songService->deleteSong($user, $id, $libraryId, $deleteFiles);
			if ($result === null) {
				return new DataResponse(['message' => 'Song or library not found'], Http::STATUS_NOT_FOUND);
			}

			return new DataResponse($result);
		} catch (\Throwable $e) {
			return new DataResponse(['message' => $e->getMessage()], Http::STATUS_INTERNAL_SERVER_ERROR);
		}
	}

	private function resolveLibraryId(?int $libraryId): ?int {
		return $libraryId ?? ((int)$this->request->getParam('libraryId', 0) ?: null);
	}

	private function resolveDeleteFiles(bool $default = true): bool {
		$param = $this->request->getParam('deleteFiles');
		return $param !== null ? filter_var($param, FILTER_VALIDATE_BOOLEAN) : $default;
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'GET', url: '/api/songs/{id}/history')]
	public function getSongHistory(int $id): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}

		if ($this->songHistoryService === null) {
			return new DataResponse([], Http::STATUS_NOT_FOUND);
		}

		$timeline = $this->songHistoryService->getTimelineForSong($id);
		return new DataResponse($timeline);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/songs/{id}/revert/{historyId}')]
	public function revertSongHistory(int $id, int $historyId): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}

		if ($this->songHistoryService === null) {
			return new DataResponse([], Http::STATUS_NOT_FOUND);
		}

		try {
			$revertedSong = $this->songHistoryService->revertSongToHistory($id, $historyId, $user->getUID());
			$this->songService->syncSongFilesAfterUpdate($user, $id, $revertedSong->libraryId);
			$libraryData = $this->songService->getSongs($user, $revertedSong->libraryId);
			return new DataResponse($libraryData);
		} catch (\InvalidArgumentException $e) {
			return new DataResponse(['error' => $e->getMessage()], Http::STATUS_NOT_FOUND);
		} catch (\Throwable $e) {
			return new DataResponse(['error' => $e->getMessage()], Http::STATUS_INTERNAL_SERVER_ERROR);
		}
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'GET', url: '/api/libraries/{libraryId}/deleted-songs')]
	public function getDeletedSongs(int $libraryId): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}

		if ($this->songHistoryService === null) {
			return new DataResponse([], Http::STATUS_NOT_FOUND);
		}

		$deleted = $this->songHistoryService->getDeletedSongs($libraryId);
		return new DataResponse($deleted);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/songs/{id}/restore')]
	public function restoreDeletedSong(int $id): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}

		if ($this->songHistoryService === null) {
			return new DataResponse([], Http::STATUS_NOT_FOUND);
		}

		try {
			$restoredSong = $this->songHistoryService->restoreDeletedSong($id, $user->getUID());
			$this->songService->syncSongFilesAfterUpdate($user, $id, $restoredSong->libraryId);
			$libraryData = $this->songService->getSongs($user, $restoredSong->libraryId);
			return new DataResponse($libraryData);
		} catch (\InvalidArgumentException $e) {
			return new DataResponse(['error' => $e->getMessage()], Http::STATUS_NOT_FOUND);
		} catch (\Throwable $e) {
			return new DataResponse(['error' => $e->getMessage()], Http::STATUS_INTERNAL_SERVER_ERROR);
		}
	}

	private function resolveBatchParam(string $name, ?array $value): ?array {
		if ($value !== null) {
			return $value;
		}
		$raw = $this->request->getParam($name);
		return is_array($raw) && $raw !== [] ? $raw : null;
	}

	/**
	 * Extracts song fields from the incoming request.
	 *
	 * @param array<string, mixed> $overrides Explicit method arguments overriding request params.
	 * @return array<string, mixed>
	 */
	private function extractSongPayload(array $overrides = []): array {
		$resolveList = fn (string $key): array => !empty($overrides[$key])
			? (array)$overrides[$key]
			: (array)$this->request->getParam($key, []);

		$resolvePositiveInt = function (string $key): ?int {
			$raw = $this->request->getParam($key);
			if ($raw === null || $raw === '') {
				return null;
			}
			$val = (int)$raw;
			return $val > 0 ? $val : null;
		};

		return [
			'composerIds' => $resolveList('composerIds'),
			'bookIds' => $resolveList('bookIds'),
			'collectionIds' => $resolveList('collectionIds'),
			'artistIds' => $resolveList('artistIds'),
			'genreIds' => $resolveList('genreIds'),
			'keyIds' => $resolveList('keyIds'),
			'customGroupIds' => $resolveList('customGroupIds'),
			'yearIds' => $resolveList('yearIds'),
			'signatureIds' => $resolveList('signatureIds'),
			'sourceTypeIds' => $resolveList('sourceTypeIds'),
			'stars' => $resolvePositiveInt('stars'),
			'difficulty' => $resolvePositiveInt('difficulty'),
			'duration' => $resolvePositiveInt('duration'),
			'keywords' => (string)$this->request->getParam('keywords', ''),
			'custom' => (string)$this->request->getParam('custom', ''),
			'custom2' => (string)$this->request->getParam('custom2', ''),
			'sortTitle' => (string)$this->request->getParam('sortTitle', ''),
			'bookmarks' => (array)$this->request->getParam('bookmarks', []),
			'audioFiles' => (array)$this->request->getParam('audioFiles', []),
			'opus' => (string)$this->request->getParam('opus', ''),
			'catalogNumber' => (string)$this->request->getParam('catalogNumber', (string)$this->request->getParam('catalog_number', '')),
			'songNumber' => (string)$this->request->getParam('songNumber', (string)$this->request->getParam('song_number', '')),
			'instrumentIds' => (array)$this->request->getParam('instrumentIds', (array)$this->request->getParam('instrument_ids', [])),
			'arrangerIds' => (array)$this->request->getParam('arrangerIds', (array)$this->request->getParam('arranger_ids', [])),
			'midiCommands' => $this->extractMidiCommandsParam(),
			'bookNumbers' => $this->extractBookNumbersParam(),
			'publisher' => $this->extractOptionalStringParam('publisher'),
			'proId' => $this->extractOptionalStringParam('proId', 'pro_id'),
			'medleyContents' => $this->extractOptionalStringParam('medleyContents', 'medley_contents'),
			'referenceAudioLinks' => $this->extractReferenceAudioLinksParam(),
		];
	}

	private function extractOptionalStringParam(string $key, ?string $snakeKey = null): ?string {
		$params = $this->request->getParams();
		if (array_key_exists($key, $params)) {
			return (string)($params[$key] ?? '');
		}
		if ($snakeKey !== null && array_key_exists($snakeKey, $params)) {
			return (string)($params[$snakeKey] ?? '');
		}
		return null;
	}

	/**
	 * @return array<mixed>|null
	 */
	private function extractReferenceAudioLinksParam(): ?array {
		$params = $this->request->getParams();
		if (!array_key_exists('referenceAudioLinks', $params) && !array_key_exists('reference_audio_links', $params)) {
			return null;
		}
		$raw = $params['referenceAudioLinks'] ?? $params['reference_audio_links'] ?? null;
		if (is_string($raw)) {
			$trimmed = trim($raw);
			if ($trimmed === '' || $trimmed === '[]') {
				return [];
			}
			$decoded = json_decode($trimmed, true);
			return is_array($decoded) ? $decoded : [];
		}
		return is_array($raw) ? $raw : [];
	}

	/**
	 * @return array<int|string, mixed>|null
	 */
	private function extractBookNumbersParam(): ?array {
		$params = $this->request->getParams();
		if (!array_key_exists('bookNumbers', $params) && !array_key_exists('book_numbers', $params)) {
			return null;
		}
		$raw = $params['bookNumbers'] ?? $params['book_numbers'] ?? null;
		if (is_string($raw)) {
			$trimmed = trim($raw);
			if ($trimmed === '' || $trimmed === '{}' || $trimmed === '[]') {
				return [];
			}
			$decoded = json_decode($trimmed, true);
			return is_array($decoded) ? $decoded : [];
		}
		return is_array($raw) ? $raw : [];
	}

	/**
	 * @return array<mixed>|null
	 */
	private function extractMidiCommandsParam(): ?array {
		$params = $this->request->getParams();
		if (!array_key_exists('midiCommands', $params)) {
			return null;
		}
		$raw = $params['midiCommands'];
		if (is_string($raw)) {
			$trimmed = trim($raw);
			if ($trimmed === '' || $trimmed === '[]') {
				return [];
			}
			$decoded = json_decode($trimmed, true);
			return is_array($decoded) ? $decoded : [];
		}
		return is_array($raw) ? $raw : [];
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/songs/{id}/relations', requirements: ['id' => '\d+'])]
	public function linkRelatedSong(
		int $id,
		?int $libraryId = null,
		?int $relatedSongId = null,
		?string $clusterId = null,
	): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}

		$libraryId = $this->resolveLibraryId($libraryId);
		$relatedSongId = $relatedSongId ?? (int)$this->request->getParam('relatedSongId', 0);
		$rawCluster = $clusterId ?? $this->request->getParam('clusterId');
		$resolvedCluster = is_string($rawCluster) && trim($rawCluster) !== '' ? trim($rawCluster) : null;

		if ($id <= 0 || $libraryId === null || $libraryId <= 0 || $relatedSongId <= 0 || $id === $relatedSongId) {
			return new DataResponse(['error' => 'Missing or invalid parameters.'], Http::STATUS_BAD_REQUEST);
		}

		$data = $this->songService->linkRelatedSongs($user, $libraryId, $id, $relatedSongId, $resolvedCluster);
		if ($data === null) {
			return new DataResponse(['error' => 'Could not link related songs.'], Http::STATUS_BAD_REQUEST);
		}

		return new DataResponse($data);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/songs-batch-cluster')]
	public function batchClusterSongs(
		?int $libraryId = null,
		array $songIds = [],
		?string $clusterId = null,
	): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}

		$libraryId = $this->resolveLibraryId($libraryId);
		if ($songIds === []) {
			$paramSongIds = $this->request->getParam('songIds', []);
			$songIds = is_array($paramSongIds) ? $paramSongIds : [];
		}
		$rawCluster = $clusterId ?? $this->request->getParam('clusterId');
		$resolvedCluster = is_string($rawCluster) && trim($rawCluster) !== '' ? trim($rawCluster) : null;

		$validIds = array_values(array_unique(array_filter(
			array_map(static fn ($id): int => (int)$id, $songIds),
			static fn (int $id): bool => $id > 0,
		)));
		$minRequired = $resolvedCluster === null ? 2 : 1;

		if ($libraryId === null || $libraryId <= 0 || count($validIds) < $minRequired) {
			return new DataResponse(['error' => 'Missing or invalid parameters.'], Http::STATUS_BAD_REQUEST);
		}

		$data = $this->songService->batchClusterSongs($user, $libraryId, $validIds, $resolvedCluster);
		if ($data === null) {
			return new DataResponse(['error' => 'Could not cluster selected songs.'], Http::STATUS_BAD_REQUEST);
		}

		return new DataResponse($data);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'DELETE', url: '/api/songs/{id}/relations/{relatedSongId}', requirements: ['id' => '\d+', 'relatedSongId' => '\d+'])]
	public function unlinkRelatedSong(
		int $id,
		int $relatedSongId,
		?int $libraryId = null,
		?string $clusterId = null,
	): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}

		$libraryId = $this->resolveLibraryId($libraryId);
		$rawCluster = $clusterId ?? $this->request->getParam('clusterId');
		$resolvedCluster = is_string($rawCluster) && trim($rawCluster) !== '' ? trim($rawCluster) : null;

		if ($id <= 0 || $relatedSongId <= 0 || $libraryId === null || $libraryId <= 0) {
			return new DataResponse(['error' => 'Missing or invalid parameters.'], Http::STATUS_BAD_REQUEST);
		}

		$data = $this->songService->unlinkRelatedSongs($user, $libraryId, $id, $relatedSongId, $resolvedCluster);
		if ($data === null) {
			return new DataResponse(['error' => 'Could not unlink related song.'], Http::STATUS_BAD_REQUEST);
		}

		return new DataResponse($data);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/songs/{id}/bookmarks/{bookmarkId}/file-page')]
	public function setBookmarkFilePage(
		int $id,
		int $bookmarkId,
		?int $libraryId = null,
		?int $songFileId = null,
		mixed $pageNum = null,
		mixed $endPage = null,
	): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}

		$libraryId = $libraryId ?? (int)$this->request->getParam('libraryId', 0);
		$songFileId = $songFileId ?? (int)$this->request->getParam('songFileId', 0);
		$rawPage = $pageNum ?? $this->request->getParam('pageNum');
		$rawEnd = $endPage ?? $this->request->getParam('endPage');

		$resolvedPage = ($rawPage !== null && $rawPage !== '' && is_numeric($rawPage)) ? (int)$rawPage : null;
		$resolvedEnd = ($rawEnd !== null && $rawEnd !== '' && is_numeric($rawEnd)) ? (int)$rawEnd : null;

		if ($id <= 0 || $bookmarkId <= 0 || $libraryId <= 0 || $songFileId <= 0) {
			return new DataResponse(['error' => 'Missing or invalid parameters.'], Http::STATUS_BAD_REQUEST);
		}

		$data = $this->songService->setBookmarkPageForFile(
			$user,
			$libraryId,
			$id,
			$bookmarkId,
			$songFileId,
			$resolvedPage,
			$resolvedEnd,
		);
		if ($data === null) {
			return new DataResponse(['error' => 'Song, bookmark, or file not found.'], Http::STATUS_NOT_FOUND);
		}

		return new DataResponse($data, Http::STATUS_OK);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/songs/{id}/audio-cues')]
	public function updateAudioPageTurnCues(
		int $id,
		?int $libraryId = null,
		mixed $audioPageTurnCues = null,
	): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}

		$libraryId = $this->resolveLibraryId($libraryId);
		if ($id <= 0 || $libraryId === null || $libraryId <= 0) {
			return new DataResponse(['error' => 'Missing or invalid parameters.'], Http::STATUS_BAD_REQUEST);
		}

		$raw = $audioPageTurnCues ?? $this->request->getParam('audioPageTurnCues');
		if (is_string($raw)) {
			$trimmed = trim($raw);
			$decoded = $trimmed === '' ? [] : json_decode($trimmed, true);
			$cuesMap = is_array($decoded) ? $decoded : [];
		} elseif (is_array($raw)) {
			$cuesMap = $raw;
		} else {
			$cuesMap = [];
		}

		$data = $this->songService->updateAudioPageTurnCues($user, $libraryId, $id, $cuesMap);
		if ($data === null) {
			return new DataResponse(['error' => 'Song or library not found.'], Http::STATUS_NOT_FOUND);
		}

		return new DataResponse($data, Http::STATUS_OK);
	}
}
