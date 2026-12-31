<?php

declare(strict_types=1);

namespace OCA\SheetMusic\Service;

use OCA\SheetMusic\Db\InternalEntity;
use OCA\SheetMusic\Db\InternalEntityMapper;
use OCA\SheetMusic\Db\InternalSongMapper;
use OCA\SheetMusic\Db\LibraryData;
use OCA\SheetMusic\Db\LibraryMapper;
use OCA\SheetMusic\Db\TransactionHelper;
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
		private ?WorkMetadataStore $workMetadataStore = null,
		private ?BookMetadataStore $bookMetadataStore = null,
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

		if ($this->bookMetadataStore !== null) {
			$sourceMeta = $this->bookMetadataStore->getBookMeta($targetLibraryId, $bookId);
			if ($sourceMeta['publisher'] !== '' || $sourceMeta['edition'] !== '' || $sourceMeta['editor'] !== '' || $sourceMeta['isbn'] !== '') {
				$this->bookMetadataStore->setBookMeta($targetLibraryId, $newBookId, $sourceMeta);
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
	 * Update structured Work metadata (type, opus, catalogNumber, altTitles, default composerIds)
	 * and optionally sync linked songs' composers to match the work's composers.
	 *
	 * @param array<string, mixed> $meta
	 */
	public function updateWorkMeta(
		IUser $user,
		int $libraryId,
		int $workId,
		array $meta,
		bool $syncSongComposers = false,
	): ?LibraryData {
		if ($workId <= 0 || $this->workMetadataStore === null) {
			return null;
		}
		$targetLibraryId = $this->libraryService->resolveWritableLibraryId($user->getUID(), $libraryId);
		if ($targetLibraryId === null) {
			return null;
		}
		$entity = $this->internalEntityMapper->findById($workId);
		if ($entity === null || $entity->deletedAt !== null || $entity->libraryId !== $targetLibraryId) {
			return null;
		}
		if (InternalEntityMapper::normalizeType($entity->type) !== 'work') {
			return null;
		}

		if (array_key_exists('composerIds', $meta) && is_array($meta['composerIds'])) {
			$meta['composerIds'] = $this->filterValidComposerIds($targetLibraryId, $meta['composerIds']);
		}

		$saved = $this->workMetadataStore->setWorkMeta($targetLibraryId, $workId, $meta);

		if ($syncSongComposers && $saved['composerIds'] !== []) {
			$songIds = $this->internalEntityMapper->findSongIdsForEntity($workId);
			foreach ($songIds as $songId) {
				$this->internalEntityMapper->setSongEntitiesForType($songId, 'composer', $saved['composerIds']);
			}
			if ($songIds !== [] && $this->songService !== null) {
				$this->songService->syncMultipleSongFilesAfterUpdate($user, $songIds, $targetLibraryId);
			}
		}

		$this->libraryMapper->touch($targetLibraryId);
		return $this->getLibraryDataForResponse($user, $libraryId, $targetLibraryId);
	}

	/**
	 * Update structured Book metadata (publisher, edition, editor, isbn).
	 *
	 * @param array<string, mixed> $meta
	 */
	public function updateBookMeta(IUser $user, int $libraryId, int $bookId, array $meta): ?LibraryData {
		if ($bookId <= 0 || $this->bookMetadataStore === null) {
			return null;
		}
		$targetLibraryId = $this->libraryService->resolveWritableLibraryId($user->getUID(), $libraryId);
		if ($targetLibraryId === null) {
			return null;
		}
		$entity = $this->internalEntityMapper->findById($bookId);
		if ($entity === null || $entity->deletedAt !== null || $entity->libraryId !== $targetLibraryId) {
			return null;
		}
		if (InternalEntityMapper::normalizeType($entity->type) !== 'book') {
			return null;
		}

		$this->bookMetadataStore->setBookMeta($targetLibraryId, $bookId, $meta);
		$this->libraryMapper->touch($targetLibraryId);
		return $this->getLibraryDataForResponse($user, $libraryId, $targetLibraryId);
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
	 * Convert a book into a work or a work into a book, optionally renaming and applying target metadata.
	 * Converting a book into a work rejects songs that already have a work assigned unless
	 * `$overwriteConflicts` is true (overwrites all conflicting songs), `$skipConflicts` is true
	 * (keeps all conflicting songs in their existing work and unlinks them from the converted work),
	 * or `$overwriteSongIds` specifies conflicting songs to overwrite (unselected conflicting songs
	 * keep their existing work and are unlinked from the converted work).
	 *
	 * @param array<string, mixed> $meta
	 * @param list<int> $overwriteSongIds
	 * @return LibraryData|array{error: string, status: int, conflictingSongIds?: list<int>, conflictingSongTitles?: list<string>}|null
	 */
	public function convertEntity(
		IUser $user,
		int $libraryId,
		int $entityId,
		string $targetType,
		?string $newName = null,
		array $meta = [],
		bool $syncSongComposers = false,
		bool $overwriteConflicts = false,
		array $overwriteSongIds = [],
		bool $skipConflicts = false,
	): LibraryData|array|null {
		$normTarget = InternalEntityMapper::normalizeType($targetType);
		if ($entityId <= 0 || ($normTarget !== 'book' && $normTarget !== 'work')) {
			return [
				'error' => 'Target type must be book or work.',
				'status' => 400,
			];
		}

		$targetLibraryId = $this->libraryService->resolveWritableLibraryId($user->getUID(), $libraryId);
		if ($targetLibraryId === null) {
			return null;
		}

		try {
			$entity = $this->internalEntityMapper->findById($entityId);
			if ($entity === null || $entity->deletedAt !== null || $entity->libraryId !== $targetLibraryId) {
				return null;
			}

			$sourceType = InternalEntityMapper::normalizeType($entity->type);
			if ($sourceType !== 'book' && $sourceType !== 'work') {
				return [
					'error' => 'Only books and works can be converted.',
					'status' => 400,
				];
			}

			if ($sourceType === $normTarget) {
				return [
					'error' => sprintf('Entity is already a %s.', $normTarget),
					'status' => 400,
				];
			}

			$effectiveName = $newName !== null && trim($newName) !== '' ? trim($newName) : $entity->name;

			$existingTarget = $this->internalEntityMapper->findByNameCaseInsensitive(
				$targetLibraryId,
				$normTarget,
				$effectiveName,
				$entityId,
			);
			if ($existingTarget !== null) {
				return [
					'error' => sprintf('A %s named "%s" already exists in this library. Choose a different title or rename the existing entry first.', $normTarget, $effectiveName),
					'status' => 409,
				];
			}

			$overwriteWorkSongIds = [];
			$unlinkBookSongIds = [];

			if ($sourceType === 'book' && $normTarget === 'work') {
				$conflictingSongs = $this->internalEntityMapper->findActiveSongsForEntityWithTypeConflict(
					$targetLibraryId,
					$entityId,
					'work',
				);
				if ($conflictingSongs !== []) {
					$ids = array_map(static fn (array $s): int => $s['id'], $conflictingSongs);
					$requestedOverwriteSet = array_flip(array_values(array_unique(array_filter(
						array_map('intval', $overwriteSongIds),
						static fn (int $sid): bool => $sid > 0,
					))));

					if ($overwriteConflicts) {
						$overwriteWorkSongIds = $ids;
					} elseif ($skipConflicts) {
						$unlinkBookSongIds = $ids;
					} else {
						foreach ($ids as $cid) {
							if (isset($requestedOverwriteSet[$cid])) {
								$overwriteWorkSongIds[] = $cid;
							} else {
								$unlinkBookSongIds[] = $cid;
							}
						}
						if ($overwriteWorkSongIds === []) {
							$count = count($conflictingSongs);
							$titles = array_map(static fn (array $s): string => $s['title'], $conflictingSongs);
							if ($count === 1) {
								$message = sprintf(
									'Cannot convert book "%s" to a work because song "%s" already has a work assigned.',
									$entity->name,
									$titles[0],
								);
							} else {
								$sample = array_map(static fn (string $t): string => '"' . $t . '"', array_slice($titles, 0, 3));
								$ellipsis = $count > 3 ? ', …' : '';
								$message = sprintf(
									'Cannot convert book "%s" to a work because %d songs already have a work assigned (%s%s).',
									$entity->name,
									$count,
									implode(', ', $sample),
									$ellipsis,
								);
							}
							return [
								'error' => $message,
								'status' => 409,
								'conflictingSongIds' => $ids,
								'conflictingSongTitles' => $titles,
							];
						}
					}
				}
			}

			$affectedSongIds = TransactionHelper::runInTransaction(
				$this->internalSongMapper->getDb(),
				function () use (
					$targetLibraryId,
					$entityId,
					$normTarget,
					$effectiveName,
					$entity,
					$overwriteWorkSongIds,
					$unlinkBookSongIds,
					$meta,
					$syncSongComposers,
				): array {
					$affected = $this->internalEntityMapper->convertBookWorkType(
						$targetLibraryId,
						$entityId,
						$normTarget,
						$effectiveName !== $entity->name ? $effectiveName : null,
						$overwriteWorkSongIds,
						$unlinkBookSongIds,
					);

					if ($normTarget === 'work' && $meta !== []) {
						$workMetaStore = $this->workMetadataStore ?? new WorkMetadataStore($this->internalSongMapper->getDb());
						$workMeta = $meta;
						if (array_key_exists('composerIds', $workMeta) && is_array($workMeta['composerIds'])) {
							$workMeta['composerIds'] = $this->filterValidComposerIds($targetLibraryId, $workMeta['composerIds']);
						}
						$saved = $workMetaStore->setWorkMeta($targetLibraryId, $entityId, $workMeta);
						if ($syncSongComposers && $saved['composerIds'] !== []) {
							$remainingWorkSongIds = $this->internalEntityMapper->findSongIdsForEntity($entityId);
							foreach ($remainingWorkSongIds as $songId) {
								$this->internalEntityMapper->setSongEntitiesForType($songId, 'composer', $saved['composerIds']);
							}
						}
					} elseif ($normTarget === 'book' && $meta !== []) {
						$bookMetaStore = $this->bookMetadataStore ?? new BookMetadataStore($this->internalSongMapper->getDb());
						$bookMetaStore->setBookMeta($targetLibraryId, $entityId, $meta);
					}

					$this->libraryMapper->touch($targetLibraryId);

					return $affected;
				},
			);

			if ($this->songService !== null && $affectedSongIds !== []) {
				$this->songService->syncMultipleSongFilesAfterUpdate($user, $affectedSongIds, $targetLibraryId);
			}

			return $this->getLibraryDataForResponse($user, $libraryId, $targetLibraryId);
		} catch (\Throwable $e) {
			$this->logger->error('Could not convert entity in SheetMusic library', [
				'exception' => $e,
				'entityId' => $entityId,
				'targetType' => $targetType,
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

	/**
	 * Filter raw composer IDs to active composer entities belonging to $libraryId.
	 *
	 * @param array<mixed> $rawIds
	 * @return list<int>
	 */
	private function filterValidComposerIds(int $libraryId, array $rawIds): array {
		$candidateIds = array_values(array_unique(array_filter(
			array_map('intval', $rawIds),
			static fn (int $id): bool => $id > 0,
		)));
		if ($candidateIds === []) {
			return [];
		}
		$validComposerIds = [];
		foreach ($this->internalEntityMapper->findByIds($candidateIds) as $cid => $compEntity) {
			if (
				$compEntity->libraryId === $libraryId
				&& InternalEntityMapper::normalizeType($compEntity->type) === 'composer'
			) {
				$validComposerIds[] = $cid;
			}
		}
		return $validComposerIds;
	}

	private function getLibraryDataForResponse(IUser $user, int $libraryId, int $targetLibraryId): ?LibraryData {
		$sublibrary = null;
		if ($libraryId >= LibraryShareService::SUBLIBRARY_ID_OFFSET && $this->sublibraryService !== null) {
			$sublibrary = $this->sublibraryService->getSublibrary($libraryId - LibraryShareService::SUBLIBRARY_ID_OFFSET);
		}
		return $this->internalSongMapper->findLibraryData($targetLibraryId, $user, null, null, $sublibrary);
	}
}
