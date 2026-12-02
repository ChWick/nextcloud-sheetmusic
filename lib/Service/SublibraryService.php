<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Service;

use OCA\SheetMusic\Db\InternalEntity;
use OCA\SheetMusic\Db\InternalEntityMapper;
use OCA\SheetMusic\Db\InternalSongFile;
use OCA\SheetMusic\Db\InternalSongFileMapper;
use OCA\SheetMusic\Db\InternalSublibrary;
use OCA\SheetMusic\Db\SublibraryMapper;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

class SublibraryService {
	public function __construct(
		private SublibraryMapper $sublibraryMapper,
		private InternalEntityMapper $entityMapper,
		private IDBConnection $db,
	) {
	}

	public function getSublibrary(int $id): ?InternalSublibrary {
		return $this->sublibraryMapper->findById($id);
	}

	public function getSublibraryBySlug(int $libraryId, string $slug): ?InternalSublibrary {
		return $this->sublibraryMapper->findBySlug($libraryId, $slug);
	}

	/**
	 * @return list<InternalSublibrary>
	 */
	public function getSublibraries(int $libraryId): array {
		return $this->sublibraryMapper->findAllForLibrary($libraryId);
	}

	/**
	 * @param array<string, mixed> $filters
	 */
	public function createSublibrary(int $libraryId, string $name, string $slug, array $filters = []): InternalSublibrary {
		$cleanSlug = $this->sanitizeSlug($slug !== '' ? $slug : $name);
		$sublibrary = new InternalSublibrary(
			libraryId: $libraryId,
			name: $name,
			slug: $cleanSlug,
			filters: $filters,
		);

		return $this->sublibraryMapper->insert($sublibrary);
	}

	/**
	 * @param array<string, mixed> $filters
	 */
	public function updateSublibrary(int $id, string $name, string $slug, array $filters = []): InternalSublibrary {
		$sublibrary = $this->sublibraryMapper->findById($id);
		if ($sublibrary === null) {
			throw new \InvalidArgumentException("Sublibrary not found with ID: {$id}");
		}

		$cleanSlug = $this->sanitizeSlug($slug !== '' ? $slug : $name);
		$sublibrary->name = $name;
		$sublibrary->slug = $cleanSlug;
		$sublibrary->filters = $filters;

		return $this->sublibraryMapper->update($sublibrary);
	}

	public function deleteSublibrary(int $id): bool {
		return $this->sublibraryMapper->delete($id);
	}

	/**
	 * Whether this sublibrary strictly hides files assigned to other voices (keeping only matching voice + global files).
	 */
	public function isStrictVoiceFilter(InternalSublibrary $sublibrary): bool {
		/** @var array<string, mixed> $filters */
		$filters = $sublibrary->filters;
		foreach (['strictVoiceFiles', 'strict_voice_files', 'strictVoiceFilter'] as $key) {
			if (isset($filters[$key])) {
				$val = $filters[$key];
				if (is_bool($val)) {
					return $val;
				}
				if (is_string($val)) {
					return in_array(strtolower(trim($val)), ['1', 'true', 'yes'], true);
				}
				if (is_int($val)) {
					return $val !== 0;
				}
			}
		}
		return false;
	}

	/**
	 * Resolve voice/instrument entity IDs referenced by this sublibrary's filters.
	 *
	 * @return list<int>
	 */
	public function getSublibraryVoiceIds(InternalSublibrary $sublibrary): array {
		$filters = $sublibrary->filters;
		$voiceNames = [];
		foreach ($filters as $rawType => $values) {
			if ($this->isOptionFilterKey((string)$rawType, $values)) {
				continue;
			}
			$normType = InternalEntityMapper::normalizeType((string)$rawType);
			if ($normType === 'voice' || $normType === 'instrument') {
				foreach ($this->cleanFilterValues($values) as $v) {
					$voiceNames[] = $v;
				}
			}
		}

		if ($voiceNames === []) {
			return [];
		}

		return $this->findEntityIdsByNames($sublibrary->libraryId, ['voice', 'instrument'], array_values(array_unique($voiceNames)));
	}

	/**
	 * Get map of songId => true for all songs in the library matching the sublibrary's filters.
	 *
	 * @return array<int, bool>
	 */
	public function getMatchingSongIds(InternalSublibrary $sublibrary): array {
		$filters = $sublibrary->filters;
		$hasActiveEntityFilter = false;
		foreach ($filters as $rawType => $values) {
			if ($this->isOptionFilterKey((string)$rawType, $values)) {
				continue;
			}
			if ($this->cleanFilterValues($values) !== []) {
				$hasActiveEntityFilter = true;
				break;
			}
		}

		if (!$hasActiveEntityFilter) {
			return $this->fetchAllActiveSongIds($sublibrary->libraryId);
		}

		$matchingSongIds = null;

		foreach ($filters as $rawType => $values) {
			if ($this->isOptionFilterKey((string)$rawType, $values)) {
				continue;
			}

			$type = InternalEntityMapper::normalizeType((string)$rawType);
			$cleanValues = $this->cleanFilterValues($values);

			if (empty($cleanValues)) {
				continue;
			}

			$typesToQuery = ($type === 'voice' || $type === 'instrument')
				? ['voice', 'instrument']
				: [$type];

			$entityIds = $this->findEntityIdsByNames($sublibrary->libraryId, $typesToQuery, $cleanValues);
			if (empty($entityIds)) {
				return [];
			}

			$currentTypeMatches = $this->findSongIdsForEntityFilter($sublibrary->libraryId, $type, $entityIds);

			if ($matchingSongIds === null) {
				$matchingSongIds = $currentTypeMatches;
			} else {
				$matchingSongIds = array_intersect_key($matchingSongIds, $currentTypeMatches);
			}

			if (empty($matchingSongIds)) {
				return [];
			}
		}

		return $matchingSongIds ?? [];
	}

	/**
	 * Check whether a single song matches the sublibrary filters.
	 */
	public function matchesSong(InternalSublibrary $sublibrary, int $songId): bool {
		$filters = $sublibrary->filters;
		if (empty($filters)) {
			return true;
		}

		foreach ($filters as $rawType => $values) {
			if ($this->isOptionFilterKey((string)$rawType, $values)) {
				continue;
			}
			$type = InternalEntityMapper::normalizeType((string)$rawType);
			$cleanValues = $this->cleanFilterValues($values);
			if (empty($cleanValues)) {
				continue;
			}

			if (!$this->songMatchesFilter($songId, $type, $cleanValues)) {
				return false;
			}
		}

		return true;
	}

	/**
	 * Enforce sublibrary invariant on an incoming/updated song ("Prevent Dropping").
	 */
	public function ensureSongMatchesSublibrary(InternalSublibrary $sublibrary, int $songId): bool {
		$filters = $sublibrary->filters;
		if (empty($filters)) {
			return false;
		}

		$modified = false;

		foreach ($filters as $rawType => $values) {
			if ($this->isOptionFilterKey((string)$rawType, $values)) {
				continue;
			}
			$type = InternalEntityMapper::normalizeType((string)$rawType);
			$cleanValues = $this->cleanFilterValues($values);
			if (empty($cleanValues)) {
				continue;
			}

			if (!$this->songMatchesFilter($songId, $type, $cleanValues)) {
				$targetName = $cleanValues[0];
				$entity = $this->entityMapper->findByName($sublibrary->libraryId, $type, $targetName);
				if ($entity === null && ($type === 'voice' || $type === 'instrument')) {
					$altType = $type === 'voice' ? 'instrument' : 'voice';
					$entity = $this->entityMapper->findByName($sublibrary->libraryId, $altType, $targetName);
				}
				if ($entity === null) {
					$entity = new InternalEntity(
						uuid: InternalEntity::generateUuid(),
						libraryId: $sublibrary->libraryId,
						type: $type,
						name: $targetName,
					);
					$entity = $this->entityMapper->insert($entity);
				}

				if ($entity->id !== null) {
					if ($type === 'voice') {
						$assignedToFile = $this->assignVoiceToSongScoreFiles($songId, $entity->id);
						if (!$assignedToFile) {
							$this->entityMapper->linkSongEntity($songId, $entity->id);
						}
					} else {
						$this->entityMapper->linkSongEntity($songId, $entity->id);
					}
					$modified = true;
				}
			}
		}

		return $modified;
	}

	/**
	 * Remove sublibrary filter attributes from a song (used when song is deleted on client).
	 */
	public function removeSublibraryAttributes(InternalSublibrary $sublibrary, int $songId): void {
		$filters = $sublibrary->filters;
		if (empty($filters)) {
			return;
		}

		foreach ($filters as $rawType => $values) {
			if ($this->isOptionFilterKey((string)$rawType, $values)) {
				continue;
			}
			$type = InternalEntityMapper::normalizeType((string)$rawType);
			$cleanValues = array_map(static fn ($v) => mb_strtolower($v), $this->cleanFilterValues($values));
			if (empty($cleanValues)) {
				continue;
			}

			$typesToCheck = ($type === 'voice' || $type === 'instrument') ? ['voice', 'instrument'] : [$type];
			foreach ($typesToCheck as $checkType) {
				$entities = $this->entityMapper->findEntitiesForSong($songId, $checkType);
				foreach ($entities as $entity) {
					if ($entity->id !== null && in_array(mb_strtolower(trim($entity->name)), $cleanValues, true)) {
						$this->entityMapper->unlinkSongEntity($songId, $entity->id);
					}
				}
			}

			if ($type === 'voice' || $type === 'instrument') {
				$voiceEntities = array_merge(
					$this->entityMapper->findAllForLibrary($sublibrary->libraryId, 'voice'),
					$this->entityMapper->findAllForLibrary($sublibrary->libraryId, 'instrument'),
				);
				$matchingVoiceIds = [];
				foreach ($voiceEntities as $ve) {
					if ($ve->id !== null && in_array(mb_strtolower(trim($ve->name)), $cleanValues, true)) {
						$matchingVoiceIds[] = (int)$ve->id;
					}
				}
				if ($matchingVoiceIds !== []) {
					$qbFiles = $this->db->getQueryBuilder();
					$qbFiles->select('id')
						->from(InternalSongFileMapper::TABLE_NAME)
						->where($qbFiles->expr()->eq('song_id', $qbFiles->createNamedParameter($songId, IQueryBuilder::PARAM_INT)));
					$sfIds = array_map(static fn (array $r): int => (int)$r['id'], $qbFiles->executeQuery()->fetchAllAssociative());
					if ($sfIds !== []) {
						$qbDel = $this->db->getQueryBuilder();
						$qbDel->delete(InternalSongFileMapper::VOICE_JUNCTION_TABLE_NAME)
							->where($qbDel->expr()->in('song_file_id', $qbDel->createNamedParameter($sfIds, IQueryBuilder::PARAM_INT_ARRAY)))
							->andWhere($qbDel->expr()->in('voice_id', $qbDel->createNamedParameter($matchingVoiceIds, IQueryBuilder::PARAM_INT_ARRAY)))
							->executeStatement();
					}
				}
			}
		}
	}

	private function isOptionFilterKey(string $key, mixed $values): bool {
		$lower = strtolower(trim($key));
		if (in_array($lower, ['strictvoicefiles', 'strict_voice_files', 'strictvoicefilter'], true)) {
			return true;
		}
		return is_bool($values);
	}

	/**
	 * @return array<int, bool>
	 */
	private function fetchAllActiveSongIds(int $libraryId): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('id')
			->from('sheetmusic_songs')
			->where($qb->expr()->eq('library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->isNull('deleted_at'));

		$res = $qb->executeQuery();
		$matches = [];
		while ($row = $res->fetchAssociative()) {
			$matches[(int)$row['id']] = true;
		}
		$res->closeCursor();

		return $matches;
	}

	/**
	 * @param list<string> $types
	 * @param list<string> $cleanValues
	 * @return list<int>
	 */
	private function findEntityIdsByNames(int $libraryId, array $types, array $cleanValues): array {
		$qbEntities = $this->db->getQueryBuilder();
		$qbEntities->select('id', 'name')
			->from(InternalEntityMapper::TABLE_NAME)
			->where($qbEntities->expr()->eq('library_id', $qbEntities->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qbEntities->expr()->in('type', $qbEntities->createNamedParameter($types, IQueryBuilder::PARAM_STR_ARRAY)))
			->andWhere($qbEntities->expr()->isNull('deleted_at'));

		$lowerAllowed = array_map(static fn (string $v): string => mb_strtolower($v), $cleanValues);
		$entityRes = $qbEntities->executeQuery();
		$entityIds = [];
		while ($row = $entityRes->fetchAssociative()) {
			if (in_array(mb_strtolower(trim((string)$row['name'])), $lowerAllowed, true)) {
				$entityIds[] = (int)$row['id'];
			}
		}
		$entityRes->closeCursor();

		return array_values(array_unique($entityIds));
	}

	/**
	 * @param list<int> $entityIds
	 * @return array<int, bool>
	 */
	private function findSongIdsForEntityFilter(int $libraryId, string $type, array $entityIds): array {
		$matches = [];

		// 1. Song-level entity links
		$qbSongs = $this->db->getQueryBuilder();
		$qbSongs->select('se.song_id')
			->from(InternalEntityMapper::JUNCTION_TABLE_NAME, 'se')
			->innerJoin('se', 'sheetmusic_songs', 's', $qbSongs->expr()->eq('se.song_id', 's.id'))
			->where($qbSongs->expr()->in('se.entity_id', $qbSongs->createNamedParameter($entityIds, IQueryBuilder::PARAM_INT_ARRAY)))
			->andWhere($qbSongs->expr()->eq('s.library_id', $qbSongs->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qbSongs->expr()->isNull('se.deleted_at'))
			->andWhere($qbSongs->expr()->isNull('s.deleted_at'));

		$songRes = $qbSongs->executeQuery();
		while ($row = $songRes->fetchAssociative()) {
			$matches[(int)$row['song_id']] = true;
		}
		$songRes->closeCursor();

		// 2. Per-file multi-voice links when filtering by voice or instrument
		if ($type === 'voice' || $type === 'instrument') {
			$qbFileVoices = $this->db->getQueryBuilder();
			$qbFileVoices->selectDistinct('f.song_id')
				->from(InternalSongFileMapper::VOICE_JUNCTION_TABLE_NAME, 'fv')
				->innerJoin('fv', InternalSongFileMapper::TABLE_NAME, 'f', $qbFileVoices->expr()->eq('fv.song_file_id', 'f.id'))
				->innerJoin('f', 'sheetmusic_songs', 's', $qbFileVoices->expr()->eq('f.song_id', 's.id'))
				->where($qbFileVoices->expr()->in('fv.voice_id', $qbFileVoices->createNamedParameter($entityIds, IQueryBuilder::PARAM_INT_ARRAY)))
				->andWhere($qbFileVoices->expr()->eq('s.library_id', $qbFileVoices->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
				->andWhere($qbFileVoices->expr()->isNull('f.deleted_at'))
				->andWhere($qbFileVoices->expr()->isNull('s.deleted_at'));

			$fvRes = $qbFileVoices->executeQuery();
			while ($row = $fvRes->fetchAssociative()) {
				$matches[(int)$row['song_id']] = true;
			}
			$fvRes->closeCursor();
		}

		return $matches;
	}

	private function assignVoiceToSongScoreFiles(int $songId, int $voiceId): bool {
		$qbFiles = $this->db->getQueryBuilder();
		$qbFiles->select('id')
			->from(InternalSongFileMapper::TABLE_NAME)
			->where($qbFiles->expr()->eq('song_id', $qbFiles->createNamedParameter($songId, IQueryBuilder::PARAM_INT)))
			->andWhere($qbFiles->expr()->eq('category', $qbFiles->createNamedParameter(InternalSongFile::CATEGORY_SCORE, IQueryBuilder::PARAM_STR)))
			->andWhere($qbFiles->expr()->isNull('deleted_at'));
		$rows = $qbFiles->executeQuery()->fetchAllAssociative();
		if ($rows === []) {
			return false;
		}

		$now = time();
		foreach ($rows as $row) {
			$sfId = (int)$row['id'];
			$qbIns = $this->db->getQueryBuilder();
			$qbIns->insert(InternalSongFileMapper::VOICE_JUNCTION_TABLE_NAME)
				->values([
					'song_file_id' => $qbIns->createNamedParameter($sfId, IQueryBuilder::PARAM_INT),
					'voice_id' => $qbIns->createNamedParameter($voiceId, IQueryBuilder::PARAM_INT),
					'created_at' => $qbIns->createNamedParameter($now, IQueryBuilder::PARAM_INT),
				])
				->executeStatement();
		}
		return true;
	}

	/**
	 * @param list<string> $cleanValues Case-insensitive allowed values
	 */
	private function songMatchesFilter(int $songId, string $type, array $cleanValues): bool {
		$lowerAllowed = array_map(static fn ($v) => mb_strtolower($v), $cleanValues);
		$typesToCheck = ($type === 'voice' || $type === 'instrument') ? ['voice', 'instrument'] : [$type];

		foreach ($typesToCheck as $checkType) {
			$entities = $this->entityMapper->findEntitiesForSong($songId, $checkType);
			foreach ($entities as $entity) {
				if (in_array(mb_strtolower(trim($entity->name)), $lowerAllowed, true)) {
					return true;
				}
			}
		}

		if ($type === 'voice' || $type === 'instrument') {
			$qb = $this->db->getQueryBuilder();
			$qb->select('e.name')
				->from(InternalSongFileMapper::VOICE_JUNCTION_TABLE_NAME, 'fv')
				->innerJoin('fv', InternalSongFileMapper::TABLE_NAME, 'f', $qb->expr()->eq('fv.song_file_id', 'f.id'))
				->innerJoin('fv', InternalEntityMapper::TABLE_NAME, 'e', $qb->expr()->eq('fv.voice_id', 'e.id'))
				->where($qb->expr()->eq('f.song_id', $qb->createNamedParameter($songId, IQueryBuilder::PARAM_INT)))
				->andWhere($qb->expr()->isNull('f.deleted_at'))
				->andWhere($qb->expr()->isNull('e.deleted_at'));
			$res = $qb->executeQuery();
			while ($row = $res->fetchAssociative()) {
				if (in_array(mb_strtolower(trim((string)$row['name'])), $lowerAllowed, true)) {
					$res->closeCursor();
					return true;
				}
			}
			$res->closeCursor();
		}

		return false;
	}

	/**
	 * @return list<string>
	 */
	private function cleanFilterValues(mixed $values): array {
		if (is_bool($values)) {
			return [];
		}
		$allowed = is_array($values) ? array_values($values) : [$values];
		return array_values(array_filter(
			array_map(static fn ($v) => trim((string)$v), $allowed),
			static fn ($v) => $v !== ''
		));
	}

	private function sanitizeSlug(string $name): string {
		$slug = mb_strtolower(trim($name));
		$slug = (string)preg_replace('/[^a-z0-9_-]+/u', '-', $slug);
		$slug = trim($slug, '-');
		return $slug !== '' ? $slug : 'sublib-' . substr(md5($name), 0, 6);
	}
}
