<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Db;

use OCA\SheetMusic\Service\BookMetadataStore;
use OCA\SheetMusic\Service\WorkMetadataStore;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

class InternalEntityMapper {
	public const TABLE_NAME = 'sheetmusic_entities';
	public const JUNCTION_TABLE_NAME = 'sheetmusic_song_entities';

	public function __construct(
		private IDBConnection $db,
	) {
	}

	public function findById(int $id): ?InternalEntity {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('id', $qb->createNamedParameter($id, IQueryBuilder::PARAM_INT)))
			->setMaxResults(1);

		$row = $qb->executeQuery()->fetchAssociative();
		if ($row === false) {
			return null;
		}

		return InternalEntity::fromRow($row);
	}

	public function findByUuid(string $uuid): ?InternalEntity {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('uuid', $qb->createNamedParameter($uuid, IQueryBuilder::PARAM_STR)))
			->setMaxResults(1);

		$row = $qb->executeQuery()->fetchAssociative();
		if ($row === false) {
			return null;
		}

		return InternalEntity::fromRow($row);
	}

	/**
	 * @param list<int> $ids
	 * @return array<int, InternalEntity>
	 */
	public function findByIds(array $ids, bool $includeDeleted = false): array {
		$cleanIds = array_values(array_unique(array_filter(array_map('intval', $ids), static fn (int $id): bool => $id > 0)));
		if ($cleanIds === []) {
			return [];
		}

		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from(self::TABLE_NAME)
			->where($qb->expr()->in('id', $qb->createNamedParameter($cleanIds, IQueryBuilder::PARAM_INT_ARRAY)));
		if (!$includeDeleted) {
			$qb->andWhere($qb->expr()->isNull('deleted_at'));
		}

		$result = $qb->executeQuery();
		$byId = [];
		while ($row = $result->fetchAssociative()) {
			$ent = InternalEntity::fromRow($row);
			if ($ent->id !== null) {
				$byId[(int)$ent->id] = $ent;
			}
		}
		$result->closeCursor();

		return $byId;
	}

	public function findByName(int $libraryId, string $type, string $name): ?InternalEntity {
		$normType = self::normalizeType($type);
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('type', $qb->createNamedParameter($normType, IQueryBuilder::PARAM_STR)))
			->andWhere($qb->expr()->eq('name', $qb->createNamedParameter($name, IQueryBuilder::PARAM_STR)))
			->andWhere($qb->expr()->isNull('deleted_at'))
			->setMaxResults(1);

		$row = $qb->executeQuery()->fetchAssociative();
		if ($row === false) {
			return null;
		}

		return InternalEntity::fromRow($row);
	}

	public function findByNameCaseInsensitive(int $libraryId, string $type, string $name, ?int $excludeId = null): ?InternalEntity {
		$needle = mb_strtolower(trim($name));
		if ($needle === '') {
			return null;
		}
		foreach ($this->findAllForLibrary($libraryId, $type) as $entity) {
			if ($excludeId !== null && (int)$entity->id === $excludeId) {
				continue;
			}
			if (mb_strtolower(trim($entity->name)) === $needle) {
				return $entity;
			}
		}
		return null;
	}

	/**
	 * Find active songs linked to $entityId that also have an active link to an entity of $conflictType.
	 *
	 * @return list<array{id: int, title: string}>
	 */
	public function findActiveSongsForEntityWithTypeConflict(int $libraryId, int $entityId, string $conflictType): array {
		$normConflict = self::normalizeType($conflictType);
		$qb = $this->db->getQueryBuilder();
		$qb->select('s.id', 's.title')
			->from(self::JUNCTION_TABLE_NAME, 'se1')
			->innerJoin('se1', 'sheetmusic_songs', 's', $qb->expr()->eq('se1.song_id', 's.id'))
			->innerJoin('s', self::JUNCTION_TABLE_NAME, 'se2', $qb->expr()->eq('se2.song_id', 's.id'))
			->innerJoin('se2', self::TABLE_NAME, 'e2', $qb->expr()->eq('se2.entity_id', 'e2.id'))
			->where($qb->expr()->eq('se1.entity_id', $qb->createNamedParameter($entityId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->isNull('se1.deleted_at'))
			->andWhere($qb->expr()->eq('s.library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->isNull('s.deleted_at'))
			->andWhere($qb->expr()->isNull('se2.deleted_at'))
			->andWhere($qb->expr()->eq('e2.library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('e2.type', $qb->createNamedParameter($normConflict, IQueryBuilder::PARAM_STR)))
			->andWhere($qb->expr()->neq('e2.id', $qb->createNamedParameter($entityId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->isNull('e2.deleted_at'))
			->orderBy('s.id', 'ASC');

		$result = $qb->executeQuery();
		$seen = [];
		$conflicts = [];
		while ($row = $result->fetchAssociative()) {
			$songId = (int)$row['id'];
			if (isset($seen[$songId])) {
				continue;
			}
			$seen[$songId] = true;
			$conflicts[] = [
				'id' => $songId,
				'title' => (string)$row['title'],
			];
		}
		$result->closeCursor();

		return $conflicts;
	}

	/**
	 * Convert a book entity into a work entity (or vice versa) in place, preserving all
	 * song links and per-link entry_number values, optionally renaming the entity,
	 * optionally resolving book->work conflicts (overwriting existing work links on
	 * $overwriteWorkSongIds and unlinking $unlinkBookSongIds from this book),
	 * clearing stale type-specific metadata and client_id, and refreshing affected songs'
	 * legacy song_number and updated_at.
	 *
	 * @param 'book'|'work' $targetType
	 * @param list<int> $overwriteWorkSongIds active songs whose existing work link(s) should be removed before conversion
	 * @param list<int> $unlinkBookSongIds active songs to unlink from $entityId so they keep their existing work
	 * @return list<int> active affected song IDs
	 */
	public function convertBookWorkType(
		int $libraryId,
		int $entityId,
		string $targetType,
		?string $newName = null,
		array $overwriteWorkSongIds = [],
		array $unlinkBookSongIds = [],
	): array {
		$normTarget = self::normalizeType($targetType);
		if ($normTarget !== 'book' && $normTarget !== 'work') {
			throw new \InvalidArgumentException('Target type must be book or work.');
		}

		return TransactionHelper::runInTransaction($this->db, function () use ($libraryId, $entityId, $normTarget, $newName, $overwriteWorkSongIds, $unlinkBookSongIds): array {
			$now = time();

			// Collect all active songs currently linked to $entityId before unlinking any
			$qbSongs = $this->db->getQueryBuilder();
			$qbSongs->selectDistinct('s.id')
				->from(self::JUNCTION_TABLE_NAME, 'se')
				->innerJoin('se', 'sheetmusic_songs', 's', $qbSongs->expr()->eq('se.song_id', 's.id'))
				->where($qbSongs->expr()->eq('se.entity_id', $qbSongs->createNamedParameter($entityId, IQueryBuilder::PARAM_INT)))
				->andWhere($qbSongs->expr()->isNull('se.deleted_at'))
				->andWhere($qbSongs->expr()->eq('s.library_id', $qbSongs->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
				->andWhere($qbSongs->expr()->isNull('s.deleted_at'))
				->orderBy('s.id', 'ASC');

			$res = $qbSongs->executeQuery();
			$affectedSongIds = [];
			while ($row = $res->fetchAssociative()) {
				$affectedSongIds[] = (int)$row['id'];
			}
			$res->closeCursor();

			// Resolve conflicts for book -> work before changing entity type
			if ($normTarget === 'work') {
				foreach ($overwriteWorkSongIds as $songId) {
					$existingWorkIds = $this->findEntityIdsForSong($songId, 'work');
					foreach ($existingWorkIds as $wid) {
						if ($wid !== $entityId) {
							$this->unlinkSongEntity($songId, $wid);
						}
					}
				}
				foreach ($unlinkBookSongIds as $songId) {
					$this->unlinkSongEntity($songId, $entityId);
				}
			}

			$qbEnt = $this->db->getQueryBuilder();
			$qbEnt->update(self::TABLE_NAME)
				->set('type', $qbEnt->createNamedParameter($normTarget, IQueryBuilder::PARAM_STR))
				->set('client_id', $qbEnt->createNamedParameter(null, IQueryBuilder::PARAM_NULL))
				->set('updated_at', $qbEnt->createNamedParameter($now, IQueryBuilder::PARAM_INT));
			if ($newName !== null && trim($newName) !== '') {
				$qbEnt->set('name', $qbEnt->createNamedParameter(trim($newName), IQueryBuilder::PARAM_STR));
			}
			$qbEnt->where($qbEnt->expr()->eq('id', $qbEnt->createNamedParameter($entityId, IQueryBuilder::PARAM_INT)))
				->andWhere($qbEnt->expr()->eq('library_id', $qbEnt->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
				->andWhere($qbEnt->expr()->isNull('deleted_at'));
			$qbEnt->executeStatement();

			try {
				if ($normTarget === 'work') {
					(new BookMetadataStore($this->db))->deleteForBook($entityId);
				} else {
					(new WorkMetadataStore($this->db))->deleteForWork($entityId);
				}
			} catch (\Throwable) {
				// Ignore if metadata tables are not migrated yet
			}

			foreach ($affectedSongIds as $songId) {
				$bookNumbers = $this->findBookNumbersForSong($songId);
				$primaryNumber = $bookNumbers !== [] ? array_values($bookNumbers)[0] : null;
				$qbUpdSong = $this->db->getQueryBuilder();
				$qbUpdSong->update('sheetmusic_songs')
					->set('song_number', $qbUpdSong->createNamedParameter(
						$primaryNumber,
						$primaryNumber !== null ? IQueryBuilder::PARAM_STR : IQueryBuilder::PARAM_NULL,
					))
					->set('updated_at', $qbUpdSong->createNamedParameter($now, IQueryBuilder::PARAM_INT))
					->where($qbUpdSong->expr()->eq('id', $qbUpdSong->createNamedParameter($songId, IQueryBuilder::PARAM_INT)));
				$qbUpdSong->executeStatement();
			}

			return $affectedSongIds;
		});
	}

	/**
	 * @return list<InternalEntity>
	 */
	public function findAllForLibrary(int $libraryId, ?string $type = null, bool $includeDeleted = false): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)));

		if ($type !== null) {
			$qb->andWhere($qb->expr()->eq('type', $qb->createNamedParameter(self::normalizeType($type), IQueryBuilder::PARAM_STR)));
		}

		if (!$includeDeleted) {
			$qb->andWhere($qb->expr()->isNull('deleted_at'));
		}

		$qb->orderBy('name', 'ASC');

		$result = $qb->executeQuery();
		$entities = [];
		while ($row = $result->fetchAssociative()) {
			$entities[] = InternalEntity::fromRow($row);
		}
		$result->closeCursor();

		return $entities;
	}

	public function findByClientId(int $libraryId, string $type, int $clientId): ?InternalEntity {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('type', $qb->createNamedParameter($type, IQueryBuilder::PARAM_STR)))
			->andWhere($qb->expr()->eq('client_id', $qb->createNamedParameter($clientId, IQueryBuilder::PARAM_INT)))
			->setMaxResults(1);

		$row = $qb->executeQuery()->fetchAssociative();
		if ($row === false) {
			return null;
		}

		return InternalEntity::fromRow($row);
	}

	public function insert(InternalEntity $entity): InternalEntity {
		$now = time();
		if ($entity->createdAt === 0) {
			$entity->createdAt = $now;
		}
		if ($entity->updatedAt === 0) {
			$entity->updatedAt = $now;
		}

		$qb = $this->db->getQueryBuilder();
		$qb->insert(self::TABLE_NAME)
			->values([
				'uuid' => $qb->createNamedParameter($entity->uuid, IQueryBuilder::PARAM_STR),
				'library_id' => $qb->createNamedParameter($entity->libraryId, IQueryBuilder::PARAM_INT),
				'type' => $qb->createNamedParameter($entity->type, IQueryBuilder::PARAM_STR),
				'name' => $qb->createNamedParameter($entity->name, IQueryBuilder::PARAM_STR),
				'sort_by' => $qb->createNamedParameter($entity->sortBy, IQueryBuilder::PARAM_INT),
				'ascending' => $qb->createNamedParameter($entity->ascending, IQueryBuilder::PARAM_INT),
				'client_id' => $qb->createNamedParameter($entity->clientId, IQueryBuilder::PARAM_INT),
				'created_at' => $qb->createNamedParameter($entity->createdAt, IQueryBuilder::PARAM_INT),
				'updated_at' => $qb->createNamedParameter($entity->updatedAt, IQueryBuilder::PARAM_INT),
				'deleted_at' => $qb->createNamedParameter($entity->deletedAt, IQueryBuilder::PARAM_INT),
			]);

		$qb->executeStatement();
		$entity->id = (int)$this->db->lastInsertId(self::TABLE_NAME);

		return $entity;
	}

	public function update(InternalEntity $entity): InternalEntity {
		if ($entity->id === null) {
			throw new \InvalidArgumentException('Cannot update an entity without an ID');
		}

		if ($entity->updatedAt === null || $entity->updatedAt <= 0) {
			$entity->updatedAt = time();
		}

		$qb = $this->db->getQueryBuilder();
		$qb->update(self::TABLE_NAME)
			->set('name', $qb->createNamedParameter($entity->name, IQueryBuilder::PARAM_STR))
			->set('sort_by', $qb->createNamedParameter($entity->sortBy, IQueryBuilder::PARAM_INT))
			->set('ascending', $qb->createNamedParameter($entity->ascending, IQueryBuilder::PARAM_INT))
			->set('client_id', $qb->createNamedParameter($entity->clientId, IQueryBuilder::PARAM_INT))
			->set('updated_at', $qb->createNamedParameter($entity->updatedAt, IQueryBuilder::PARAM_INT))
			->set('deleted_at', $qb->createNamedParameter($entity->deletedAt, IQueryBuilder::PARAM_INT))
			->where($qb->expr()->eq('id', $qb->createNamedParameter($entity->id, IQueryBuilder::PARAM_INT)));

		$qb->executeStatement();

		return $entity;
	}

	public function delete(int $id, bool $hardDelete = false): bool {
		$entity = $this->findById($id);
		$qb = $this->db->getQueryBuilder();

		if ($entity !== null) {
			$normType = self::normalizeType($entity->type);
			try {
				$workMetaStore = new WorkMetadataStore($this->db);
				if ($normType === 'work') {
					$workMetaStore->deleteForWork($id);
				} elseif ($normType === 'composer') {
					$workMetaStore->deleteForComposer($id);
				} elseif ($normType === 'book') {
					(new BookMetadataStore($this->db))->deleteForBook($id);
				}
			} catch (\Throwable) {
				// Ignore if metadata tables are not migrated yet
			}
		}

		if ($hardDelete) {
			// Unlink all songs and file voice links
			$unlinkQb = $this->db->getQueryBuilder();
			$unlinkQb->delete(self::JUNCTION_TABLE_NAME)
				->where($unlinkQb->expr()->eq('entity_id', $unlinkQb->createNamedParameter($id, IQueryBuilder::PARAM_INT)));
			$unlinkQb->executeStatement();

			$fvDel = $this->db->getQueryBuilder();
			$fvDel->delete(InternalSongFileMapper::VOICE_JUNCTION_TABLE_NAME)
				->where($fvDel->expr()->eq('voice_id', $fvDel->createNamedParameter($id, IQueryBuilder::PARAM_INT)));
			$fvDel->executeStatement();

			$qb->delete(self::TABLE_NAME)
				->where($qb->expr()->eq('id', $qb->createNamedParameter($id, IQueryBuilder::PARAM_INT)));
		} else {
			$now = time();
			$qb->update(self::TABLE_NAME)
				->set('deleted_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
				->set('updated_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
				->where($qb->expr()->eq('id', $qb->createNamedParameter($id, IQueryBuilder::PARAM_INT)));

			// Also mark junction links
			$unlinkQb = $this->db->getQueryBuilder();
			$unlinkQb->update(self::JUNCTION_TABLE_NAME)
				->set('deleted_at', $unlinkQb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
				->where($unlinkQb->expr()->eq('entity_id', $unlinkQb->createNamedParameter($id, IQueryBuilder::PARAM_INT)))
				->andWhere($unlinkQb->expr()->isNull('deleted_at'));
			$unlinkQb->executeStatement();
		}

		return $qb->executeStatement() > 0;
	}

	/**
	 * @return list<InternalEntity>
	 */
	public function findEntitiesForSong(int $songId, ?string $type = null): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('e.*')
			->from(self::JUNCTION_TABLE_NAME, 'se')
			->innerJoin('se', self::TABLE_NAME, 'e', $qb->expr()->eq('se.entity_id', 'e.id'))
			->where($qb->expr()->eq('se.song_id', $qb->createNamedParameter($songId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->isNull('se.deleted_at'))
			->andWhere($qb->expr()->isNull('e.deleted_at'));

		if ($type !== null) {
			$qb->andWhere($qb->expr()->eq('e.type', $qb->createNamedParameter(self::normalizeType($type), IQueryBuilder::PARAM_STR)));
		}

		$qb->orderBy('e.name', 'ASC');

		$result = $qb->executeQuery();
		$entities = [];
		while ($row = $result->fetchAssociative()) {
			$entities[] = InternalEntity::fromRow($row);
		}
		$result->closeCursor();

		return $entities;
	}

	/**
	 * Fetch all active entities assigned to a song in link assignment order, including per-link entry_number.
	 *
	 * @return list<array{entity: InternalEntity, entryNumber: ?string}>
	 */
	public function findEntityLinksForSongOrderedByLink(int $songId): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('e.*', 'se.entry_number AS link_entry_number')
			->from(self::JUNCTION_TABLE_NAME, 'se')
			->innerJoin('se', self::TABLE_NAME, 'e', $qb->expr()->eq('se.entity_id', 'e.id'))
			->where($qb->expr()->eq('se.song_id', $qb->createNamedParameter($songId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->isNull('se.deleted_at'))
			->andWhere($qb->expr()->isNull('e.deleted_at'))
			->orderBy('se.entity_id', 'ASC')
			->addOrderBy('se.id', 'ASC');

		$result = $qb->executeQuery();
		$items = [];
		while ($row = $result->fetchAssociative()) {
			$rawNum = $row['link_entry_number'] ?? null;
			$entryNumber = ($rawNum !== null && trim((string)$rawNum) !== '') ? trim((string)$rawNum) : null;
			$items[] = [
				'entity' => InternalEntity::fromRow($row),
				'entryNumber' => $entryNumber,
			];
		}
		$result->closeCursor();

		return $items;
	}

	/**
	 * @return list<int>
	 */
	public function findEntityIdsForSong(int $songId, ?string $type = null): array {
		$entities = $this->findEntitiesForSong($songId, $type);
		return array_values(array_filter(array_column($entities, 'id'), static fn (?int $id): bool => $id !== null));
	}

	/**
	 * @return list<int>
	 */
	public function findSongIdsForEntity(int $entityId): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('song_id')
			->from(self::JUNCTION_TABLE_NAME)
			->where($qb->expr()->eq('entity_id', $qb->createNamedParameter($entityId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->isNull('deleted_at'))
			->orderBy('id', 'ASC');

		$result = $qb->executeQuery();
		$songIds = [];
		while ($row = $result->fetchAssociative()) {
			$songIds[] = (int)$row['song_id'];
		}
		$result->closeCursor();

		return $songIds;
	}

	public function linkSongEntity(int $songId, int $entityId, ?string $entryNumber = null, bool $updateEntryNumber = false): void {
		$normalizedNumber = ($entryNumber !== null && trim($entryNumber) !== '') ? trim($entryNumber) : null;

		$qbCheck = $this->db->getQueryBuilder();
		$qbCheck->select('id', 'deleted_at', 'entry_number')
			->from(self::JUNCTION_TABLE_NAME)
			->where($qbCheck->expr()->eq('song_id', $qbCheck->createNamedParameter($songId, IQueryBuilder::PARAM_INT)))
			->andWhere($qbCheck->expr()->eq('entity_id', $qbCheck->createNamedParameter($entityId, IQueryBuilder::PARAM_INT)))
			->setMaxResults(1);

		$row = $qbCheck->executeQuery()->fetchAssociative();
		if ($row !== false) {
			$needsRestore = $row['deleted_at'] !== null;
			$existingNumber = isset($row['entry_number']) && $row['entry_number'] !== null ? trim((string)$row['entry_number']) : null;
			$needsNumberUpdate = $updateEntryNumber && $existingNumber !== $normalizedNumber;
			if ($needsRestore || $needsNumberUpdate) {
				$qbRestore = $this->db->getQueryBuilder();
				$qbRestore->update(self::JUNCTION_TABLE_NAME)
					->where($qbRestore->expr()->eq('id', $qbRestore->createNamedParameter((int)$row['id'], IQueryBuilder::PARAM_INT)));
				if ($needsRestore) {
					$qbRestore->set('deleted_at', $qbRestore->createNamedParameter(null, IQueryBuilder::PARAM_NULL));
				}
				if ($updateEntryNumber) {
					$qbRestore->set('entry_number', $qbRestore->createNamedParameter($normalizedNumber, $normalizedNumber === null ? IQueryBuilder::PARAM_NULL : IQueryBuilder::PARAM_STR));
				}
				$qbRestore->executeStatement();
			}
			return;
		}

		$qb = $this->db->getQueryBuilder();
		$qb->insert(self::JUNCTION_TABLE_NAME)
			->values([
				'song_id' => $qb->createNamedParameter($songId, IQueryBuilder::PARAM_INT),
				'entity_id' => $qb->createNamedParameter($entityId, IQueryBuilder::PARAM_INT),
				'entry_number' => $qb->createNamedParameter($normalizedNumber, $normalizedNumber === null ? IQueryBuilder::PARAM_NULL : IQueryBuilder::PARAM_STR),
				'created_at' => $qb->createNamedParameter(time(), IQueryBuilder::PARAM_INT),
				'deleted_at' => $qb->createNamedParameter(null, IQueryBuilder::PARAM_NULL),
			]);
		$qb->executeStatement();
	}

	public function unlinkSongEntity(int $songId, int $entityId, bool $hardDelete = false): void {
		$qb = $this->db->getQueryBuilder();
		if ($hardDelete) {
			$qb->delete(self::JUNCTION_TABLE_NAME)
				->where($qb->expr()->eq('song_id', $qb->createNamedParameter($songId, IQueryBuilder::PARAM_INT)))
				->andWhere($qb->expr()->eq('entity_id', $qb->createNamedParameter($entityId, IQueryBuilder::PARAM_INT)));
		} else {
			$qb->update(self::JUNCTION_TABLE_NAME)
				->set('deleted_at', $qb->createNamedParameter(time(), IQueryBuilder::PARAM_INT))
				->where($qb->expr()->eq('song_id', $qb->createNamedParameter($songId, IQueryBuilder::PARAM_INT)))
				->andWhere($qb->expr()->eq('entity_id', $qb->createNamedParameter($entityId, IQueryBuilder::PARAM_INT)))
				->andWhere($qb->expr()->isNull('deleted_at'));
		}
		$qb->executeStatement();
	}

	/**
	 * @param list<int> $entityIds
	 * @param array<int, ?string>|null $entryNumbersByEntityId When non-null, updates per-link entry_number for every linked entity in $entityIds.
	 */
	public function setSongEntitiesForType(int $songId, string $type, array $entityIds, ?array $entryNumbersByEntityId = null): void {
		$currentIds = $this->findEntityIdsForSong($songId, $type);
		$toAdd = array_diff($entityIds, $currentIds);
		$toRemove = array_diff($currentIds, $entityIds);

		if ($entryNumbersByEntityId !== null) {
			foreach ($entityIds as $id) {
				$intId = (int)$id;
				$entryNumber = $entryNumbersByEntityId[$intId] ?? null;
				$this->linkSongEntity($songId, $intId, $entryNumber, updateEntryNumber: true);
			}
		} else {
			foreach ($toAdd as $id) {
				$this->linkSongEntity($songId, (int)$id);
			}
		}

		foreach ($toRemove as $id) {
			$this->unlinkSongEntity($songId, (int)$id);
		}
	}

	/**
	 * @return array<int, string> map of book entity ID => entry_number for active book links of $songId
	 */
	public function findBookNumbersForSong(int $songId): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('se.entity_id', 'se.entry_number')
			->from(self::JUNCTION_TABLE_NAME, 'se')
			->innerJoin('se', self::TABLE_NAME, 'e', $qb->expr()->eq('se.entity_id', 'e.id'))
			->where($qb->expr()->eq('se.song_id', $qb->createNamedParameter($songId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('e.type', $qb->createNamedParameter('book', IQueryBuilder::PARAM_STR)))
			->andWhere($qb->expr()->isNull('se.deleted_at'))
			->andWhere($qb->expr()->isNull('e.deleted_at'));

		$result = $qb->executeQuery();
		$map = [];
		while ($row = $result->fetchAssociative()) {
			$raw = $row['entry_number'] ?? null;
			if ($raw !== null && trim((string)$raw) !== '') {
				$map[(int)$row['entity_id']] = trim((string)$raw);
			}
		}
		$result->closeCursor();

		return $map;
	}

	/**
	 * Merge duplicate entities into keepId. All songs linked to duplicate entities
	 * are re-linked to keepId, and duplicates are marked deleted.
	 *
	 * @param list<int> $duplicateIds
	 */
	public function mergeEntities(int $libraryId, string $type, int $keepId, array $duplicateIds): int {
		return TransactionHelper::runInTransaction($this->db, function () use ($libraryId, $type, $keepId, $duplicateIds): int {
			$normMergeType = self::normalizeType($type);
			try {
				$workMetaStore = new WorkMetadataStore($this->db);
				if ($normMergeType === 'work') {
					$workMetaStore->mergeWorks($libraryId, $keepId, $duplicateIds);
				} elseif ($normMergeType === 'composer') {
					$workMetaStore->mergeComposers($keepId, $duplicateIds);
				} elseif ($normMergeType === 'book') {
					(new BookMetadataStore($this->db))->mergeBooks($libraryId, $keepId, $duplicateIds);
				}
			} catch (\Throwable) {
				// Ignore if metadata tables are not migrated yet
			}
			$mergedCount = 0;
			$now = time();
			$affectedSongIds = [];
			foreach ($duplicateIds as $dupId) {
				if ($dupId === $keepId) {
					continue;
				}

				// Find all songs linked to dupId (preserving entry_number if keepId doesn't have one)
				$qbDupLinks = $this->db->getQueryBuilder();
				$qbDupLinks->select('song_id', 'entry_number')
					->from(self::JUNCTION_TABLE_NAME)
					->where($qbDupLinks->expr()->eq('entity_id', $qbDupLinks->createNamedParameter($dupId, IQueryBuilder::PARAM_INT)))
					->andWhere($qbDupLinks->expr()->isNull('deleted_at'))
					->orderBy('id', 'ASC');
				$dupLinks = $qbDupLinks->executeQuery()->fetchAllAssociative();
				foreach ($dupLinks as $dupLink) {
					$songId = (int)$dupLink['song_id'];
					$dupEntryNum = isset($dupLink['entry_number']) && trim((string)$dupLink['entry_number']) !== ''
						? trim((string)$dupLink['entry_number'])
						: null;
					$this->linkSongEntity($songId, $keepId, $dupEntryNum, updateEntryNumber: $dupEntryNum !== null);
					$this->unlinkSongEntity($songId, $dupId);
					$affectedSongIds[$songId] = true;
				}

				// Re-point any per-file voice assignments from dupId to keepId
				$fvQb = $this->db->getQueryBuilder();
				$fvQb->select('fv.id', 'fv.song_file_id', 'f.song_id')
					->from(InternalSongFileMapper::VOICE_JUNCTION_TABLE_NAME, 'fv')
					->leftJoin('fv', InternalSongFileMapper::TABLE_NAME, 'f', $fvQb->expr()->eq('fv.song_file_id', 'f.id'))
					->where($fvQb->expr()->eq('fv.voice_id', $fvQb->createNamedParameter($dupId, IQueryBuilder::PARAM_INT)));
				$fvRows = $fvQb->executeQuery()->fetchAllAssociative();
				foreach ($fvRows as $fvRow) {
					$sfId = (int)$fvRow['song_file_id'];
					if (isset($fvRow['song_id']) && $fvRow['song_id'] !== null) {
						$affectedSongIds[(int)$fvRow['song_id']] = true;
					}
					$chkQb = $this->db->getQueryBuilder();
					$chkQb->select('id')
						->from(InternalSongFileMapper::VOICE_JUNCTION_TABLE_NAME)
						->where($chkQb->expr()->eq('song_file_id', $chkQb->createNamedParameter($sfId, IQueryBuilder::PARAM_INT)))
						->andWhere($chkQb->expr()->eq('voice_id', $chkQb->createNamedParameter($keepId, IQueryBuilder::PARAM_INT)))
						->setMaxResults(1);
					if ($chkQb->executeQuery()->fetchOne() !== false) {
						$delFv = $this->db->getQueryBuilder();
						$delFv->delete(InternalSongFileMapper::VOICE_JUNCTION_TABLE_NAME)
							->where($delFv->expr()->eq('id', $delFv->createNamedParameter((int)$fvRow['id'], IQueryBuilder::PARAM_INT)))
							->executeStatement();
					} else {
						$upFv = $this->db->getQueryBuilder();
						$upFv->update(InternalSongFileMapper::VOICE_JUNCTION_TABLE_NAME)
							->set('voice_id', $upFv->createNamedParameter($keepId, IQueryBuilder::PARAM_INT))
							->where($upFv->expr()->eq('id', $upFv->createNamedParameter((int)$fvRow['id'], IQueryBuilder::PARAM_INT)))
							->executeStatement();
					}
				}

				// Delete duplicate entity
				$this->delete($dupId);
				$mergedCount++;
			}

			if ($mergedCount > 0) {
				$qbKeep = $this->db->getQueryBuilder();
				$qbKeep->update(self::TABLE_NAME)
					->set('updated_at', $qbKeep->createNamedParameter($now, IQueryBuilder::PARAM_INT))
					->where($qbKeep->expr()->eq('id', $qbKeep->createNamedParameter($keepId, IQueryBuilder::PARAM_INT)));
				$qbKeep->executeStatement();

				if ($affectedSongIds !== []) {
					$qbSongs = $this->db->getQueryBuilder();
					$qbSongs->update('sheetmusic_songs')
						->set('updated_at', $qbSongs->createNamedParameter($now, IQueryBuilder::PARAM_INT))
						->where($qbSongs->expr()->in('id', $qbSongs->createNamedParameter(array_keys($affectedSongIds), IQueryBuilder::PARAM_INT_ARRAY)));
					$qbSongs->executeStatement();
				}
			}

			return $mergedCount;
		});
	}

	/**
	 * Set the songs linked to an entity in a specific sequence.
	 *
	 * @param list<int> $orderedSongIds
	 */
	public function setEntitySongs(int $entityId, array $orderedSongIds): void {
		$currentSongIds = $this->findSongIdsForEntity($entityId);
		if ($currentSongIds === $orderedSongIds) {
			return;
		}

		TransactionHelper::runInTransaction($this->db, function () use ($entityId, $orderedSongIds): void {
			// Preserve existing per-link entry_number values before replacing sequence
			$existingNumbers = [];
			$qbExisting = $this->db->getQueryBuilder();
			$qbExisting->select('song_id', 'entry_number')
				->from(self::JUNCTION_TABLE_NAME)
				->where($qbExisting->expr()->eq('entity_id', $qbExisting->createNamedParameter($entityId, IQueryBuilder::PARAM_INT)))
				->andWhere($qbExisting->expr()->isNull('deleted_at'));
			foreach ($qbExisting->executeQuery()->fetchAllAssociative() as $row) {
				if (isset($row['entry_number']) && trim((string)$row['entry_number']) !== '') {
					$existingNumbers[(int)$row['song_id']] = trim((string)$row['entry_number']);
				}
			}

			// Hard delete existing junction rows for this entity
			$qbDel = $this->db->getQueryBuilder();
			$qbDel->delete(self::JUNCTION_TABLE_NAME)
				->where($qbDel->expr()->eq('entity_id', $qbDel->createNamedParameter($entityId, IQueryBuilder::PARAM_INT)));
			$qbDel->executeStatement();

			$now = time();
			foreach ($orderedSongIds as $songId) {
				$entryNum = $existingNumbers[$songId] ?? null;
				$qbIns = $this->db->getQueryBuilder();
				$qbIns->insert(self::JUNCTION_TABLE_NAME)
					->values([
						'song_id' => $qbIns->createNamedParameter($songId, IQueryBuilder::PARAM_INT),
						'entity_id' => $qbIns->createNamedParameter($entityId, IQueryBuilder::PARAM_INT),
						'entry_number' => $qbIns->createNamedParameter($entryNum, $entryNum === null ? IQueryBuilder::PARAM_NULL : IQueryBuilder::PARAM_STR),
						'created_at' => $qbIns->createNamedParameter($now, IQueryBuilder::PARAM_INT),
						'deleted_at' => $qbIns->createNamedParameter(null, IQueryBuilder::PARAM_NULL),
					]);
				$qbIns->executeStatement();
			}
		});
	}

	/**
	 * @return list<SongEntityLink>
	 */
	public function findAllSongEntityLinksForLibrary(int $libraryId): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('se.id AS link_id', 'se.song_id', 'se.entity_id', 'e.type', 'se.entry_number')
			->from(self::JUNCTION_TABLE_NAME, 'se')
			->innerJoin('se', self::TABLE_NAME, 'e', $qb->expr()->eq('se.entity_id', 'e.id'))
			->where($qb->expr()->eq('e.library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->isNull('se.deleted_at'))
			->andWhere($qb->expr()->isNull('e.deleted_at'))
			->orderBy('se.entity_id', 'ASC')
			->addOrderBy('se.id', 'ASC');

		$result = $qb->executeQuery();
		$links = [];
		while ($row = $result->fetchAssociative()) {
			$links[] = SongEntityLink::fromRow($row);
		}
		$result->closeCursor();

		return $links;
	}

	public static function normalizeType(string $type): string {
		$t = strtolower(trim($type));
		return match ($t) {
			'composers' => 'composer',
			'books', 'collections', 'collection' => 'book',
			'works' => 'work',
			'tags', 'customgroups', 'customgroup' => 'tag',
			'setlists' => 'setlist',
			'artists' => 'artist',
			'genres' => 'genre',
			'keys' => 'key',
			'years' => 'year',
			'signatures' => 'signature',
			'versionlabels', 'sourcetypes', 'sourcetype' => 'versionlabel',
			'instruments' => 'instrument',
			'voices' => 'voice',
			'arrangers' => 'arranger',
			default => $t,
		};
	}

	/**
	 * Returns a human-readable display label for an entity type.
	 */
	public static function getLabel(string $type, bool $plural = false): string {
		$norm = self::normalizeType($type);
		if ($plural) {
			return match ($norm) {
				'composer' => 'composers',
				'book' => 'books',
				'work' => 'works',
				'tag' => 'tags',
				'setlist' => 'setlists',
				'artist' => 'artists',
				'genre' => 'genres',
				'key' => 'keys',
				'year' => 'years',
				'signature' => 'time signatures',
				'versionlabel' => 'version labels',
				'instrument' => 'instruments',
				'voice' => 'voices',
				'arranger' => 'arrangers',
				default => $norm . 's',
			};
		}

		return match ($norm) {
			'signature' => 'time signature',
			'versionlabel' => 'version label',
			default => $norm,
		};
	}

	/**
	 * Find active entity records with the same label (case-insensitive, trimmed) within the library.
	 *
	 * @return list<DuplicateEntityConflict>
	 */
	public function findDuplicateEntities(int $libraryId): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('id', 'type', 'name')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->isNull('deleted_at'))
			->orderBy('id', 'ASC');

		$result = $qb->executeQuery();
		$grouped = [];
		while ($row = $result->fetchAssociative()) {
			$type = self::normalizeType((string)$row['type']);
			$cleanName = trim((string)$row['name']);
			if ($cleanName === '') {
				continue;
			}
			$key = mb_strtolower($cleanName);
			$grouped[$type][$key][] = [
				'id' => (int)$row['id'],
				'name' => (string)$row['name'],
			];
		}
		$result->closeCursor();

		$duplicates = [];
		foreach ($grouped as $type => $byName) {
			foreach ($byName as $entries) {
				if (count($entries) > 1) {
					$keepId = $entries[0]['id'];
					$duplicateIds = array_map(fn ($e) => $e['id'], array_slice($entries, 1));
					$duplicates[] = new DuplicateEntityConflict(
						entityType: $type,
						name: $entries[0]['name'],
						keepId: $keepId,
						duplicateIds: $duplicateIds,
					);
				}
			}
		}

		return $duplicates;
	}

	/**
	 * Find repeated links from songs to the same entity.
	 *
	 * @return list<DuplicateSongEntityAssignment>
	 */
	public function findDuplicateSongEntityAssignments(int $libraryId): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('se.song_id', 'se.entity_id', 'e.type')
			->selectAlias($qb->createFunction('COUNT(*)'), 'cnt')
			->from(self::JUNCTION_TABLE_NAME, 'se')
			->innerJoin('se', self::TABLE_NAME, 'e', $qb->expr()->eq('se.entity_id', 'e.id'))
			->where($qb->expr()->eq('e.library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->isNull('se.deleted_at'))
			->andWhere($qb->expr()->isNull('e.deleted_at'))
			->groupBy('se.song_id', 'se.entity_id', 'e.type')
			->having($qb->expr()->gt($qb->createFunction('COUNT(*)'), $qb->createNamedParameter(1, IQueryBuilder::PARAM_INT)));

		$result = $qb->executeQuery();
		$duplicates = [];
		while ($row = $result->fetchAssociative()) {
			$duplicates[] = new DuplicateSongEntityAssignment(
				songId: (int)$row['song_id'],
				entityType: self::normalizeType((string)$row['type']),
				entityId: (int)$row['entity_id'],
				count: (int)$row['cnt'],
			);
		}
		$result->closeCursor();

		return $duplicates;
	}

	/**
	 * Remove repeated song-to-entity links while preserving one row per pair.
	 *
	 * @return int number of removed relation rows
	 */
	public function removeDuplicateSongEntityAssignments(int $libraryId, ?int $songId = null): int {
		$qb = $this->db->getQueryBuilder();
		$qb->select('se.song_id', 'se.entity_id')
			->selectAlias($qb->createFunction('MIN(' . $qb->getColumnName('se.id') . ')'), 'min_id')
			->from(self::JUNCTION_TABLE_NAME, 'se')
			->innerJoin('se', self::TABLE_NAME, 'e', $qb->expr()->eq('se.entity_id', 'e.id'))
			->where($qb->expr()->eq('e.library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->isNull('se.deleted_at'))
			->andWhere($qb->expr()->isNull('e.deleted_at'));

		if ($songId !== null) {
			$qb->andWhere($qb->expr()->eq('se.song_id', $qb->createNamedParameter($songId, IQueryBuilder::PARAM_INT)));
		}

		$qb->groupBy('se.song_id', 'se.entity_id')
			->having($qb->expr()->gt($qb->createFunction('COUNT(*)'), $qb->createNamedParameter(1, IQueryBuilder::PARAM_INT)));

		$duplicates = $qb->executeQuery()->fetchAllAssociative();
		$removed = 0;

		foreach ($duplicates as $dup) {
			$sId = (int)$dup['song_id'];
			$eId = (int)$dup['entity_id'];
			$minId = (int)$dup['min_id'];

			$qbDel = $this->db->getQueryBuilder();
			$qbDel->delete(self::JUNCTION_TABLE_NAME)
				->where($qbDel->expr()->eq('song_id', $qbDel->createNamedParameter($sId, IQueryBuilder::PARAM_INT)))
				->andWhere($qbDel->expr()->eq('entity_id', $qbDel->createNamedParameter($eId, IQueryBuilder::PARAM_INT)))
				->andWhere($qbDel->expr()->neq('id', $qbDel->createNamedParameter($minId, IQueryBuilder::PARAM_INT)));

			$removed += $qbDel->executeStatement();
		}

		return $removed;
	}

	/**
	 * Find junction records linking to missing or deleted songs/entities, or across libraries.
	 *
	 * @return list<OrphanSongEntityAssignment>
	 */
	public function findOrphanSongEntityAssignments(int $libraryId): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('se.id', 'se.song_id', 'se.entity_id', 's.id as valid_song_id', 'e.id as valid_entity_id', 's.library_id as song_lib', 'e.library_id as ent_lib')
			->from(self::JUNCTION_TABLE_NAME, 'se')
			->leftJoin('se', 'sheetmusic_songs', 's', $qb->expr()->andX(
				$qb->expr()->eq('se.song_id', 's.id'),
				$qb->expr()->isNull('s.deleted_at')
			))
			->leftJoin('se', self::TABLE_NAME, 'e', $qb->expr()->andX(
				$qb->expr()->eq('se.entity_id', 'e.id'),
				$qb->expr()->isNull('e.deleted_at')
			))
			->where($qb->expr()->isNull('se.deleted_at'))
			->andWhere($qb->expr()->orX(
				$qb->expr()->eq('s.library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)),
				$qb->expr()->eq('e.library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT))
			))
			->andWhere($qb->expr()->orX(
				$qb->expr()->isNull('s.id'),
				$qb->expr()->isNull('e.id'),
				$qb->expr()->neq('s.library_id', 'e.library_id')
			));

		$result = $qb->executeQuery();
		$orphans = [];
		while ($row = $result->fetchAssociative()) {
			$reason = 'Unknown orphan reference';
			if ($row['valid_song_id'] === null && $row['valid_entity_id'] === null) {
				$reason = 'Song and entity both deleted or missing';
			} elseif ($row['valid_song_id'] === null) {
				$reason = 'Referenced song is deleted or missing';
			} elseif ($row['valid_entity_id'] === null) {
				$reason = 'Referenced entity is deleted or missing';
			} elseif ((int)$row['song_lib'] !== (int)$row['ent_lib']) {
				$reason = 'Song and entity belong to different libraries';
			}

			$orphans[] = new OrphanSongEntityAssignment(
				id: (int)$row['id'],
				songId: (int)$row['song_id'],
				entityId: (int)$row['entity_id'],
				reason: $reason,
			);
		}
		$result->closeCursor();

		return $orphans;
	}

	/**
	 * Remove junction records that point to non-existent/deleted songs or entities.
	 *
	 * @return int number of removed rows
	 */
	public function removeOrphanSongEntityAssignments(int $libraryId): int {
		$orphans = $this->findOrphanSongEntityAssignments($libraryId);
		if ($orphans === []) {
			return 0;
		}

		$ids = array_column($orphans, 'id');
		$qbDel = $this->db->getQueryBuilder();
		$qbDel->delete(self::JUNCTION_TABLE_NAME)
			->where($qbDel->expr()->in('id', $qbDel->createNamedParameter($ids, IQueryBuilder::PARAM_INT_ARRAY)));

		return $qbDel->executeStatement();
	}

	/**
	 * Find entities of the same type sharing the same client_id in the library.
	 *
	 * @return list<DuplicateEntityClientIdConflict>
	 */
	public function findDuplicateClientIds(int $libraryId): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('id', 'type', 'client_id', 'name')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->isNull('deleted_at'))
			->andWhere($qb->expr()->isNotNull('client_id'))
			->andWhere($qb->expr()->gt('client_id', $qb->createNamedParameter(0, IQueryBuilder::PARAM_INT)))
			->orderBy('id', 'ASC');

		$result = $qb->executeQuery();
		$grouped = [];
		while ($row = $result->fetchAssociative()) {
			$normType = self::normalizeType((string)$row['type']);
			$cId = (int)$row['client_id'];
			$grouped[$normType][$cId][] = [
				'id' => (int)$row['id'],
				'name' => (string)$row['name'],
			];
		}
		$result->closeCursor();

		$conflicts = [];
		foreach ($grouped as $type => $byClient) {
			foreach ($byClient as $cId => $entries) {
				if (count($entries) > 1) {
					$conflicts[] = new DuplicateEntityClientIdConflict(
						type: $type,
						clientId: $cId,
						entityIds: array_column($entries, 'id'),
						names: array_column($entries, 'name'),
					);
				}
			}
		}

		return $conflicts;
	}

	/**
	 * Re-assign unique client_ids to entities that have conflicting duplicates.
	 *
	 * @return int number of reassigned entities
	 */
	public function fixDuplicateClientIds(int $libraryId): int {
		$conflicts = $this->findDuplicateClientIds($libraryId);
		if ($conflicts === []) {
			return 0;
		}

		$qbMax = $this->db->getQueryBuilder();
		$qbMax->select($qbMax->createFunction('MAX(' . $qbMax->getColumnName('client_id') . ')'))
			->from(self::TABLE_NAME)
			->where($qbMax->expr()->eq('library_id', $qbMax->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)));
		$maxId = (int)$qbMax->executeQuery()->fetchOne();
		if ($maxId < 1) {
			$maxId = 1;
		}

		$reassigned = 0;
		foreach ($conflicts as $conflict) {
			$duplicates = array_slice($conflict->entityIds, 1);
			foreach ($duplicates as $entId) {
				$maxId++;
				$qbUp = $this->db->getQueryBuilder();
				$qbUp->update(self::TABLE_NAME)
					->set('client_id', $qbUp->createNamedParameter($maxId, IQueryBuilder::PARAM_INT))
					->set('updated_at', $qbUp->createNamedParameter(time(), IQueryBuilder::PARAM_INT))
					->where($qbUp->expr()->eq('id', $qbUp->createNamedParameter($entId, IQueryBuilder::PARAM_INT)));
				$reassigned += $qbUp->executeStatement();
			}
		}

		return $reassigned;
	}
}
