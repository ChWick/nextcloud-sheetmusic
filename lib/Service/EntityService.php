<?php

declare(strict_types=1);

namespace OCA\SheetMusic\Service;

use OCA\SheetMusic\Db\InternalEntity;
use OCA\SheetMusic\Db\InternalEntityMapper;
use OCA\SheetMusic\Db\InternalSongMapper;
use OCA\SheetMusic\Db\LibraryData;
use OCA\SheetMusic\Db\LibraryMapper;
use OCP\IUser;
use Psr\Log\LoggerInterface;

class EntityService {
	public function __construct(
		private LibraryService $libraryService,
		private LoggerInterface $logger,
		private InternalEntityMapper $internalEntityMapper,
		private InternalSongMapper $internalSongMapper,
		private LibraryMapper $libraryMapper,
		private ?SublibraryService $sublibraryService = null,
		private ?SongService $songService = null,
		private ?EntityMetadataStore $entityMetadataStore = null,
	) {
	}

	public function createEntity(IUser $user, int $libraryId, string $entityType, string $nameOrTitle): ?array {
		$nameOrTitle = trim($nameOrTitle);
		if ($nameOrTitle === '') {
			return null;
		}

		$targetLibraryId = $this->libraryService->resolveWritableLibraryId($user->getUID(), $libraryId);
		if ($targetLibraryId === null) {
			return null;
		}

		try {
			$normType = InternalEntityMapper::normalizeType($entityType);
			$entity = new InternalEntity(
				id: null,
				uuid: InternalEntity::generateUuid(),
				libraryId: $targetLibraryId,
				type: $normType,
				name: $nameOrTitle,
			);
			$created = $this->internalEntityMapper->insert($entity);
			$this->libraryMapper->touch($targetLibraryId);

			$key = $normType === 'book' ? 'title' : 'name';
			$result = ['id' => $created->id, $key => $nameOrTitle];
			if ($normType === 'book') {
				$result['name'] = $nameOrTitle;
			}
			if ($normType === 'year') {
				$result['year'] = (int)$nameOrTitle;
			}
			if ($normType === 'versionlabel') {
				$result['type'] = $nameOrTitle;
			}
			return $result;
		} catch (\Throwable $e) {
			$this->logger->error('Could not create entity in SheetMusic library', [
				'exception' => $e,
				'entityType' => $entityType,
				'nameOrTitle' => $nameOrTitle,
				'libraryId' => $libraryId,
			]);
			throw $e;
		}
	}

	/**
	 * Duplicate a Book (physical binder/folder) as a new version, preserving all song
	 * assignments and per-book slot/entry numbers (#80).
	 */
	public function duplicateBook(IUser $user, int $libraryId, int $bookId, string $newTitle): ?LibraryData {
		$trimmed = trim($newTitle);
		if ($bookId <= 0 || $trimmed === '') {
			return null;
		}
		$targetLibraryId = $this->libraryService->resolveWritableLibraryId($user->getUID(), $libraryId);
		if ($targetLibraryId === null) {
			return null;
		}
		$source = $this->internalEntityMapper->findById($bookId);
		if ($source === null || $source->libraryId !== $targetLibraryId || InternalEntityMapper::normalizeType($source->type) !== 'book') {
			return null;
		}

		$created = $this->internalEntityMapper->insert(new InternalEntity(
			id: null,
			uuid: InternalEntity::generateUuid(),
			libraryId: $targetLibraryId,
			type: 'book',
			name: $trimmed,
		));
		$newBookId = (int)$created->id;

		$links = $this->internalEntityMapper->findAllSongEntityLinksForLibrary($targetLibraryId);
		foreach ($links as $link) {
			if ($link->entityId === $bookId) {
				$this->internalEntityMapper->linkSongEntity($link->songId, $newBookId, $link->entryNumber);
			}
		}

		$this->libraryMapper->touch($targetLibraryId);
		return $this->internalSongMapper->findLibraryData($targetLibraryId, $user);
	}

	/**
	 * Update structured voice/part variant metadata (clef, transposition, role) (#81).
	 *
	 * @param array<string, mixed> $variant
	 */
	public function updateVoiceVariant(IUser $user, int $libraryId, int $voiceId, array $variant): ?LibraryData {
		if ($voiceId <= 0 || $this->entityMetadataStore === null) {
			return null;
		}
		$targetLibraryId = $this->libraryService->resolveWritableLibraryId($user->getUID(), $libraryId);
		if ($targetLibraryId === null) {
			return null;
		}
		$entity = $this->internalEntityMapper->findById($voiceId);
		if ($entity === null || $entity->libraryId !== $targetLibraryId) {
			return null;
		}
		$normType = InternalEntityMapper::normalizeType($entity->type);
		if ($normType !== 'voice' && $normType !== 'instrument') {
			return null;
		}

		$this->entityMetadataStore->setVoiceVariant($targetLibraryId, $voiceId, $variant);
		$this->libraryMapper->touch($targetLibraryId);
		return $this->internalSongMapper->findLibraryData($targetLibraryId, $user);
	}

	/**
	 * Rename an entity and sync any affected songs' file paths and PDF metadata.
	 *
	 * @return LibraryData|array{error: string}|null
	 */
	public function updateEntity(IUser $user, int $libraryId, string $entityType, int $id, string $nameOrTitle): LibraryData|array|null {
		$trimmed = trim($nameOrTitle);
		if ($id <= 0 || $trimmed === '') {
			return null;
		}

		$targetLibraryId = $this->libraryService->resolveWritableLibraryId($user->getUID(), $libraryId);
		if ($targetLibraryId === null) {
			return null;
		}

		try {
			$normType = InternalEntityMapper::normalizeType($entityType);
			$entity = $this->internalEntityMapper->findById($id);
			$isVoiceOrInstrument = static fn (string $t): bool => $t === 'voice' || $t === 'instrument';
			$typesMatch = $entity !== null && (
				$entity->type === $normType
				|| ($isVoiceOrInstrument($entity->type) && $isVoiceOrInstrument($normType))
			);
			if ($entity === null || $entity->libraryId !== $targetLibraryId || !$typesMatch) {
				return null;
			}

			$existing = $this->internalEntityMapper->findByName($targetLibraryId, $entity->type, $trimmed);
			if ($existing !== null && (int)$existing->id !== $id) {
				return ['error' => 'An entry with this name already exists. Use Merge to combine them.'];
			}

			if ($entity->name !== $trimmed) {
				$entity->name = $trimmed;
				$entity->updatedAt = time();
				$this->internalEntityMapper->update($entity);
				$this->libraryMapper->touch($targetLibraryId);

				if ($this->songService !== null) {
					$songIds = $this->internalEntityMapper->findSongIdsForEntity($id);
					if ($songIds !== []) {
						$this->songService->syncMultipleSongFilesAfterUpdate($user, $songIds, $targetLibraryId);
					}
				}
			}

			return $this->getLibraryDataForResponse($user, $libraryId, $targetLibraryId);
		} catch (\Throwable $e) {
			$this->logger->error('Could not update entity in SheetMusic library', [
				'exception' => $e,
				'entityType' => $entityType,
				'entityId' => $id,
				'libraryId' => $libraryId,
			]);
			throw $e;
		}
	}

	/**
	 * @param 'composers'|'books'|'works'|'artists'|'genres'|'keys'|'tags'|'years'|'signatures'|'versionlabels'|'instruments'|'voices'|'arrangers' $entityType
	 */
	public function deleteEntity(IUser $user, int $libraryId, string $entityType, int $id): ?LibraryData {
		$targetLibraryId = $this->libraryService->resolveWritableLibraryId($user->getUID(), $libraryId);
		if ($targetLibraryId === null) {
			return null;
		}

		try {
			$normType = InternalEntityMapper::normalizeType($entityType);
			$entity = $this->internalEntityMapper->findById($id);
			$isVoiceOrInstrument = static fn (string $t): bool => $t === 'voice' || $t === 'instrument';
			$typesMatch = $entity !== null && (
				InternalEntityMapper::normalizeType($entity->type) === $normType
				|| ($isVoiceOrInstrument(InternalEntityMapper::normalizeType($entity->type)) && $isVoiceOrInstrument($normType))
			);
			if ($entity === null || $entity->deletedAt !== null || $entity->libraryId !== $targetLibraryId || !$typesMatch) {
				return null;
			}

			if (!$this->internalEntityMapper->delete($id)) {
				return null;
			}

			$this->libraryMapper->touch($targetLibraryId);

			return $this->getLibraryDataForResponse($user, $libraryId, $targetLibraryId);
		} catch (\Throwable $e) {
			$this->logger->error('Could not delete entity from SheetMusic library', [
				'exception' => $e,
				'entityType' => $entityType,
				'entityId' => $id,
				'libraryId' => $libraryId,
			]);
			throw $e;
		}
	}

	/**
	 * Merge duplicate entity records into a canonical record and re-link attached songs.
	 *
	 * @param list<int> $duplicateIds
	 * @return array{mergedCount: int, libraryData: LibraryData}|null
	 */
	public function mergeEntities(IUser $user, int $libraryId, string $entityType, int $keepId, array $duplicateIds): ?array {
		if ($keepId <= 0 || $duplicateIds === []) {
			return null;
		}

		$targetLibraryId = $this->libraryService->resolveWritableLibraryId($user->getUID(), $libraryId);
		if ($targetLibraryId === null) {
			return null;
		}

		try {
			$normType = InternalEntityMapper::normalizeType($entityType);
			$merged = $this->internalEntityMapper->mergeEntities($targetLibraryId, $normType, $keepId, $duplicateIds);
			if ($merged <= 0) {
				return null;
			}

			$this->libraryMapper->touch($targetLibraryId);

			return [
				'mergedCount' => $merged,
				'libraryData' => $this->getLibraryDataForResponse($user, $libraryId, $targetLibraryId),
			];
		} catch (\Throwable $e) {
			$this->logger->error('Could not merge entities in SheetMusic library', [
				'exception' => $e,
				'entityType' => $entityType,
				'keepId' => $keepId,
				'duplicateIds' => $duplicateIds,
				'libraryId' => $libraryId,
			]);
			throw $e;
		}
	}

	private function getLibraryDataForResponse(IUser $user, int $libraryId, int $targetLibraryId): ?LibraryData {
		$sublibrary = null;
		if ($libraryId >= LibraryShareService::SUBLIBRARY_ID_OFFSET && $this->sublibraryService !== null) {
			$sublibrary = $this->sublibraryService->getSublibrary($libraryId - LibraryShareService::SUBLIBRARY_ID_OFFSET);
		}
		return $this->internalSongMapper->findLibraryData($targetLibraryId, $user, null, null, $sublibrary);
	}
}
