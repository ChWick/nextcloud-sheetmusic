<?php

declare(strict_types=1);

namespace OCA\SheetMusic\Controller;

use OCA\SheetMusic\Db\InternalEntityMapper;
use OCA\SheetMusic\Service\EntityService;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\ApiRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\OpenAPI;
use OCP\AppFramework\Http\DataResponse;
use OCP\AppFramework\OCSController;
use OCP\IRequest;
use OCP\IUserSession;

#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
class EntityController extends OCSController {
	public function __construct(
		string $appName,
		IRequest $request,
		private EntityService $entityService,
		private IUserSession $userSession,
	) {
		parent::__construct($appName, $request);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/composers')]
	public function createComposer(?int $libraryId = null, ?string $name = null): DataResponse {
		return $this->handleCreate('composer', $libraryId, $this->resolveParam($name, 'name'));
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/books')]
	public function createBook(?int $libraryId = null, ?string $title = null): DataResponse {
		return $this->handleCreate('book', $libraryId, $this->resolveParam($title, 'title'));
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/books/{id}/duplicate')]
	public function duplicateBook(int $id, ?int $libraryId = null, ?string $title = null): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}
		$libraryId = $libraryId ?? (int)$this->request->getParam('libraryId', 0);
		$newTitle = trim($this->resolveParam($title, 'title', 'name'));
		if ($libraryId <= 0 || $newTitle === '') {
			return new DataResponse(['error' => 'libraryId and title are required'], Http::STATUS_BAD_REQUEST);
		}
		$result = $this->entityService->duplicateBook($user, $libraryId, $id, $newTitle);
		if ($result === null) {
			return new DataResponse([], Http::STATUS_NOT_FOUND);
		}
		return new DataResponse($result, Http::STATUS_CREATED);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/books/{id}/meta', requirements: ['id' => '\d+'])]
	public function updateBookMeta(int $id, ?int $libraryId = null): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}
		$libraryId = $libraryId ?? (int)$this->request->getParam('libraryId', 0);
		if ($libraryId <= 0 || $id <= 0) {
			return new DataResponse(['error' => 'libraryId and book id are required'], Http::STATUS_BAD_REQUEST);
		}

		$meta = $this->extractBookMetaParams();
		$result = $this->entityService->updateBookMeta($user, $libraryId, $id, $meta);
		if ($result === null) {
			return new DataResponse([], Http::STATUS_NOT_FOUND);
		}
		return new DataResponse($result);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/voices/{id}/variant')]
	public function updateVoiceVariant(int $id, ?int $libraryId = null): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}
		$libraryId = $libraryId ?? (int)$this->request->getParam('libraryId', 0);
		if ($libraryId <= 0) {
			return new DataResponse(['error' => 'libraryId is required'], Http::STATUS_BAD_REQUEST);
		}
		$result = $this->entityService->updateVoiceVariant($user, $libraryId, $id, [
			'clef' => (string)$this->request->getParam('clef', ''),
			'transposition' => (string)$this->request->getParam('transposition', ''),
			'role' => (string)$this->request->getParam('role', ''),
		]);
		if ($result === null) {
			return new DataResponse([], Http::STATUS_NOT_FOUND);
		}
		return new DataResponse($result);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/works')]
	public function createWork(?int $libraryId = null, ?string $name = null): DataResponse {
		return $this->handleCreate('work', $libraryId, $this->resolveParam($name, 'name'));
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/works/{id}/meta', requirements: ['id' => '\d+'])]
	public function updateWorkMeta(int $id, ?int $libraryId = null): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}
		$libraryId = $libraryId ?? (int)$this->request->getParam('libraryId', 0);
		if ($libraryId <= 0 || $id <= 0) {
			return new DataResponse(['error' => 'libraryId and work id are required'], Http::STATUS_BAD_REQUEST);
		}

		$meta = $this->extractWorkMetaParams();
		$syncSongComposers = filter_var($this->request->getParam('syncSongComposers', false), FILTER_VALIDATE_BOOLEAN);

		$result = $this->entityService->updateWorkMeta($user, $libraryId, $id, $meta, $syncSongComposers);
		if ($result === null) {
			return new DataResponse([], Http::STATUS_NOT_FOUND);
		}
		return new DataResponse($result);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/artists')]
	public function createArtist(?int $libraryId = null, ?string $name = null): DataResponse {
		return $this->handleCreate('artist', $libraryId, $this->resolveParam($name, 'name'));
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/genres')]
	public function createGenre(?int $libraryId = null, ?string $name = null): DataResponse {
		return $this->handleCreate('genre', $libraryId, $this->resolveParam($name, 'name'));
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/keys')]
	public function createKey(?int $libraryId = null, ?string $name = null): DataResponse {
		return $this->handleCreate('key', $libraryId, $this->resolveParam($name, 'name'));
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/tags')]
	public function createTag(?int $libraryId = null, ?string $name = null): DataResponse {
		return $this->handleCreate('tag', $libraryId, $this->resolveParam($name, 'name'));
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/years')]
	public function createYear(?int $libraryId = null, ?string $name = null, ?string $year = null): DataResponse {
		return $this->handleCreate('year', $libraryId, $this->resolveParam($name ?? $year, 'name', 'year'));
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/signatures')]
	public function createSignature(?int $libraryId = null, ?string $name = null): DataResponse {
		return $this->handleCreate('signature', $libraryId, $this->resolveParam($name, 'name'));
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/versionlabels')]
	public function createVersionLabel(?int $libraryId = null, ?string $name = null): DataResponse {
		return $this->handleCreate('versionlabel', $libraryId, $this->resolveParam($name, 'name', 'type'));
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/instruments')]
	public function createInstrument(?int $libraryId = null, ?string $name = null): DataResponse {
		return $this->handleCreate('instrument', $libraryId, $this->resolveParam($name, 'name'));
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/voices')]
	public function createVoice(?int $libraryId = null, ?string $name = null): DataResponse {
		return $this->handleCreate('voice', $libraryId, $this->resolveParam($name, 'name'));
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/arrangers')]
	public function createArranger(?int $libraryId = null, ?string $name = null): DataResponse {
		return $this->handleCreate('arranger', $libraryId, $this->resolveParam($name, 'name'));
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'DELETE', url: '/api/composers/{id}')]
	public function deleteComposer(int $id, ?int $libraryId = null): DataResponse {
		return $this->handleDelete('composers', $id, $libraryId);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'DELETE', url: '/api/books/{id}')]
	public function deleteBook(int $id, ?int $libraryId = null): DataResponse {
		return $this->handleDelete('books', $id, $libraryId);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'DELETE', url: '/api/works/{id}')]
	public function deleteWork(int $id, ?int $libraryId = null): DataResponse {
		return $this->handleDelete('works', $id, $libraryId);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'DELETE', url: '/api/artists/{id}')]
	public function deleteArtist(int $id, ?int $libraryId = null): DataResponse {
		return $this->handleDelete('artists', $id, $libraryId);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'DELETE', url: '/api/genres/{id}')]
	public function deleteGenre(int $id, ?int $libraryId = null): DataResponse {
		return $this->handleDelete('genres', $id, $libraryId);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'DELETE', url: '/api/keys/{id}')]
	public function deleteKey(int $id, ?int $libraryId = null): DataResponse {
		return $this->handleDelete('keys', $id, $libraryId);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'DELETE', url: '/api/tags/{id}')]
	public function deleteTag(int $id, ?int $libraryId = null): DataResponse {
		return $this->handleDelete('tags', $id, $libraryId);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'DELETE', url: '/api/years/{id}')]
	public function deleteYear(int $id, ?int $libraryId = null): DataResponse {
		return $this->handleDelete('years', $id, $libraryId);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'DELETE', url: '/api/signatures/{id}')]
	public function deleteSignature(int $id, ?int $libraryId = null): DataResponse {
		return $this->handleDelete('signatures', $id, $libraryId);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'DELETE', url: '/api/versionlabels/{id}')]
	public function deleteVersionLabel(int $id, ?int $libraryId = null): DataResponse {
		return $this->handleDelete('versionlabels', $id, $libraryId);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'DELETE', url: '/api/instruments/{id}')]
	public function deleteInstrument(int $id, ?int $libraryId = null): DataResponse {
		return $this->handleDelete('instruments', $id, $libraryId);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'DELETE', url: '/api/voices/{id}')]
	public function deleteVoice(int $id, ?int $libraryId = null): DataResponse {
		return $this->handleDelete('voices', $id, $libraryId);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'DELETE', url: '/api/arrangers/{id}')]
	public function deleteArranger(int $id, ?int $libraryId = null): DataResponse {
		return $this->handleDelete('arrangers', $id, $libraryId);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/entities/{id}', requirements: ['id' => '\d+'])]
	public function updateEntity(
		int $id,
		?int $libraryId = null,
		?string $entityType = null,
		?string $name = null,
		?string $title = null,
	): DataResponse {
		$libraryId = $libraryId ?? (int)$this->request->getParam('libraryId', 0);
		$entityType = $this->resolveParam($entityType, 'entityType');
		$value = $this->resolveParam($name ?? $title, 'name', 'title');

		if ($id <= 0 || $libraryId <= 0 || trim($entityType) === '' || trim($value) === '') {
			return new DataResponse(['error' => 'Missing or invalid parameters.'], Http::STATUS_BAD_REQUEST);
		}

		return $this->runWithUser(function ($user) use ($libraryId, $entityType, $id, $value): DataResponse {
			$result = $this->entityService->updateEntity($user, $libraryId, $entityType, $id, $value);
			if (is_array($result) && isset($result['error'])) {
				return new DataResponse(['error' => $result['error']], Http::STATUS_CONFLICT);
			}
			if ($result === null) {
				return new DataResponse(['error' => 'Entity not found.'], Http::STATUS_NOT_FOUND);
			}

			return new DataResponse($result, Http::STATUS_OK);
		});
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/entities/{id}/convert', requirements: ['id' => '\d+'])]
	public function convertEntity(
		int $id,
		?int $libraryId = null,
		?string $targetType = null,
		?string $name = null,
		?string $title = null,
	): DataResponse {
		$libraryId = $libraryId ?? (int)$this->request->getParam('libraryId', 0);
		$targetType = $this->resolveParam($targetType, 'targetType');

		if ($id <= 0 || $libraryId <= 0 || trim($targetType) === '') {
			return new DataResponse(['error' => 'Missing or invalid parameters.'], Http::STATUS_BAD_REQUEST);
		}

		$resolvedName = trim($this->resolveParam($name ?? $title, 'name', 'title'));
		$newName = $resolvedName !== '' ? $resolvedName : null;

		$normTarget = InternalEntityMapper::normalizeType($targetType);
		$meta = match ($normTarget) {
			'work' => $this->extractWorkMetaParams(),
			'book' => $this->extractBookMetaParams(),
			default => [],
		};
		$syncSongComposers = filter_var($this->request->getParam('syncSongComposers', false), FILTER_VALIDATE_BOOLEAN);
		$overwriteConflicts = filter_var($this->request->getParam('overwriteConflicts', false), FILTER_VALIDATE_BOOLEAN);
		$skipConflicts = filter_var($this->request->getParam('skipConflicts', false), FILTER_VALIDATE_BOOLEAN);
		$rawOverwriteIds = $this->request->getParam('overwriteSongIds', []);
		if (is_string($rawOverwriteIds)) {
			$decoded = json_decode($rawOverwriteIds, true);
			$rawOverwriteIds = is_array($decoded) ? $decoded : explode(',', $rawOverwriteIds);
		}
		$overwriteSongIds = is_array($rawOverwriteIds)
			? array_values(array_unique(array_filter(array_map('intval', $rawOverwriteIds), static fn (int $sid): bool => $sid > 0)))
			: [];

		return $this->runWithUser(function ($user) use ($libraryId, $id, $targetType, $newName, $meta, $syncSongComposers, $overwriteConflicts, $overwriteSongIds, $skipConflicts): DataResponse {
			$result = $this->entityService->convertEntity(
				$user,
				$libraryId,
				$id,
				$targetType,
				$newName,
				$meta,
				$syncSongComposers,
				$overwriteConflicts,
				$overwriteSongIds,
				$skipConflicts,
			);
			if (is_array($result) && isset($result['error'])) {
				$status = $result['status'];
				$payload = ['error' => $result['error']];
				if (isset($result['conflictingSongIds'])) {
					$payload['conflictingSongIds'] = $result['conflictingSongIds'];
				}
				if (isset($result['conflictingSongTitles'])) {
					$payload['conflictingSongTitles'] = $result['conflictingSongTitles'];
				}
				return new DataResponse($payload, $status);
			}
			if ($result === null) {
				return new DataResponse(['error' => 'Entity not found.'], Http::STATUS_NOT_FOUND);
			}

			return new DataResponse($result, Http::STATUS_OK);
		});
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/entities/merge')]
	public function mergeEntities(
		?int $libraryId = null,
		?string $entityType = null,
		?int $keepId = null,
		mixed $duplicateIds = null,
	): DataResponse {
		$libraryId = $libraryId ?? (int)$this->request->getParam('libraryId', 0);
		$entityType = $this->resolveParam($entityType, 'entityType');
		$keepId = $keepId ?? (int)$this->request->getParam('keepId', 0);
		$rawDuplicates = $duplicateIds ?? $this->request->getParam('duplicateIds', []);

		if (is_string($rawDuplicates)) {
			$rawDuplicates = explode(',', $rawDuplicates);
		}
		$duplicateIdsList = array_values(array_filter(
			array_map('intval', (array)$rawDuplicates),
			static fn (int $id): bool => $id > 0 && $id !== $keepId,
		));

		if ($libraryId <= 0 || trim($entityType) === '' || $keepId <= 0 || $duplicateIdsList === []) {
			return new DataResponse(['error' => 'Missing or invalid parameters.'], Http::STATUS_BAD_REQUEST);
		}

		return $this->runWithUser(function ($user) use ($libraryId, $entityType, $keepId, $duplicateIdsList): DataResponse {
			$result = $this->entityService->mergeEntities($user, $libraryId, $entityType, $keepId, $duplicateIdsList);
			if ($result === null) {
				return new DataResponse(['error' => 'Entity not found or could not be merged.'], Http::STATUS_NOT_FOUND);
			}

			return new DataResponse($result, Http::STATUS_OK);
		});
	}

	/**
	 * @param callable(\OCP\IUser): DataResponse $action
	 */
	private function runWithUser(callable $action): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}

		try {
			return $action($user);
		} catch (\Throwable $e) {
			return new DataResponse(['error' => $e->getMessage()], Http::STATUS_INTERNAL_SERVER_ERROR);
		}
	}

	/**
	 * @return array<string, mixed>
	 */
	private function extractBookMetaParams(): array {
		$params = $this->request->getParams();
		$meta = [];
		foreach (['publisher', 'edition', 'editor', 'isbn'] as $key) {
			if (array_key_exists($key, $params)) {
				$meta[$key] = (string)($params[$key] ?? '');
			}
		}
		return $meta;
	}

	/**
	 * @return array<string, mixed>
	 */
	private function extractWorkMetaParams(): array {
		$params = $this->request->getParams();
		$meta = [];
		foreach (['workType', 'opus', 'catalogNumber', 'altTitles'] as $key) {
			if (array_key_exists($key, $params)) {
				$meta[$key] = (string)($params[$key] ?? '');
			}
		}
		if (array_key_exists('composerIds', $params)) {
			$rawCompIds = $params['composerIds'];
			if (is_string($rawCompIds)) {
				$decoded = json_decode($rawCompIds, true);
				$rawCompIds = is_array($decoded) ? $decoded : explode(',', $rawCompIds);
			}
			$meta['composerIds'] = is_array($rawCompIds) ? $rawCompIds : [];
		}
		return $meta;
	}

	private function resolveParam(?string $explicit, string ...$fallbackKeys): string {
		if ($explicit !== null && $explicit !== '') {
			return $explicit;
		}
		foreach ($fallbackKeys as $key) {
			$val = (string)$this->request->getParam($key, '');
			if ($val !== '') {
				return $val;
			}
		}
		return (string)$explicit;
	}

	private function handleCreate(string $type, ?int $libraryId, string $value): DataResponse {
		if ($libraryId === null || trim($value) === '') {
			return new DataResponse([], Http::STATUS_BAD_REQUEST);
		}

		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}

		try {
			$result = $this->entityService->createEntity($user, $libraryId, $type, $value);
			if ($result === null) {
				return new DataResponse([], Http::STATUS_NOT_FOUND);
			}

			return new DataResponse($result, Http::STATUS_CREATED);
		} catch (\Throwable $e) {
			return new DataResponse([], Http::STATUS_INTERNAL_SERVER_ERROR);
		}
	}

	/**
	 * @param 'composers'|'books'|'collections'|'artists'|'genres' $type
	 */
	private function handleDelete(string $type, int $id, ?int $libraryId): DataResponse {
		if ($libraryId === null) {
			return new DataResponse([], Http::STATUS_BAD_REQUEST);
		}

		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}

		try {
			$result = $this->entityService->deleteEntity($user, $libraryId, $type, $id);
			if ($result === null) {
				return new DataResponse([], Http::STATUS_NOT_FOUND);
			}

			return new DataResponse($result);
		} catch (\Throwable $e) {
			return new DataResponse([], Http::STATUS_INTERNAL_SERVER_ERROR);
		}
	}
}
