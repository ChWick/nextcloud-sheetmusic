<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Db;

use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

class InternalSongClusterMapper {
	public const TABLE_NAME = 'sheetmusic_song_versions';

	public function __construct(
		private IDBConnection $db,
	) {
	}

	/**
	 * @return list<string>
	 */
	public function findClusterIdsForSong(int $songId): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('version_group_id')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('song_id', $qb->createNamedParameter($songId, IQueryBuilder::PARAM_INT)))
			->orderBy('id', 'ASC');

		$result = $qb->executeQuery();
		$ids = [];
		while ($row = $result->fetchAssociative()) {
			$ids[] = (string)$row['version_group_id'];
		}
		$result->closeCursor();

		return $ids;
	}

	/**
	 * @return array<int, list<string>> map of song_id => list of cluster_id UUIDs
	 */
	public function findAllClusterIdsForLibrary(int $libraryId): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('song_id', 'version_group_id')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->orderBy('id', 'ASC');

		$result = $qb->executeQuery();
		$map = [];
		while ($row = $result->fetchAssociative()) {
			$map[(int)$row['song_id']][] = (string)$row['version_group_id'];
		}
		$result->closeCursor();

		return $map;
	}

	/**
	 * Link two songs into a shared cluster.
	 * - If $clusterId is provided and valid, ensures both songs are in that cluster.
	 * - Otherwise, if $songId already belongs to a cluster, adds $relatedSongId to $songId's first cluster.
	 * - Else if $relatedSongId already belongs to a cluster, adds $songId to $relatedSongId's first cluster.
	 * - Else creates a new UUID cluster containing both songs.
	 */
	public function linkSongs(int $libraryId, int $songId, int $relatedSongId, ?string $clusterId = null): string {
		if ($clusterId === null || trim($clusterId) === '') {
			$songClusters = $this->findClusterIdsForSong($songId);
			$relatedClusters = $this->findClusterIdsForSong($relatedSongId);

			// Already share a cluster?
			$shared = array_values(array_intersect($songClusters, $relatedClusters));
			if ($shared !== []) {
				return $shared[0];
			}

			if ($songClusters !== []) {
				$clusterId = $songClusters[0];
			} elseif ($relatedClusters !== []) {
				$clusterId = $relatedClusters[0];
			} else {
				$clusterId = InternalEntity::generateUuid();
			}
		} else {
			$clusterId = trim($clusterId);
		}

		$this->addSongToCluster($libraryId, $clusterId, $songId);
		$this->addSongToCluster($libraryId, $clusterId, $relatedSongId);

		return $clusterId;
	}

	/**
	 * Add multiple songs to a cluster.
	 * If $clusterId is null/empty, creates a brand-new UUID cluster containing all $songIds.
	 * Otherwise adds every song in $songIds to the specified existing $clusterId.
	 *
	 * @param list<int> $songIds
	 */
	public function addSongsToCluster(int $libraryId, array $songIds, ?string $clusterId = null): string {
		$resolvedClusterId = ($clusterId !== null && trim($clusterId) !== '')
			? trim($clusterId)
			: InternalEntity::generateUuid();

		$seen = [];
		foreach ($songIds as $songId) {
			$sid = (int)$songId;
			if ($sid <= 0 || isset($seen[$sid])) {
				continue;
			}
			$seen[$sid] = true;
			$this->addSongToCluster($libraryId, $resolvedClusterId, $sid);
		}

		return $resolvedClusterId;
	}

	public function addSongToCluster(int $libraryId, string $clusterId, int $songId): void {
		$qbCheck = $this->db->getQueryBuilder();
		$qbCheck->select('id')
			->from(self::TABLE_NAME)
			->where($qbCheck->expr()->eq('version_group_id', $qbCheck->createNamedParameter($clusterId, IQueryBuilder::PARAM_STR)))
			->andWhere($qbCheck->expr()->eq('song_id', $qbCheck->createNamedParameter($songId, IQueryBuilder::PARAM_INT)))
			->setMaxResults(1);
		if ($qbCheck->executeQuery()->fetchOne() !== false) {
			return;
		}

		$qb = $this->db->getQueryBuilder();
		$qb->insert(self::TABLE_NAME)
			->values([
				'library_id' => $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT),
				'version_group_id' => $qb->createNamedParameter($clusterId, IQueryBuilder::PARAM_STR),
				'song_id' => $qb->createNamedParameter($songId, IQueryBuilder::PARAM_INT),
				'created_at' => $qb->createNamedParameter(time(), IQueryBuilder::PARAM_INT),
			]);
		$qb->executeStatement();
	}

	/**
	 * Remove $relatedSongId from any cluster(s) shared with $songId (or from a specific $clusterId).
	 * Automatically cleans up any cluster that drops below 2 members.
	 */
	public function unlinkSongs(int $songId, int $relatedSongId, ?string $clusterId = null): void {
		if ($clusterId !== null && trim($clusterId) !== '') {
			$clustersToUnlink = [trim($clusterId)];
		} else {
			$clustersToUnlink = array_values(array_intersect(
				$this->findClusterIdsForSong($songId),
				$this->findClusterIdsForSong($relatedSongId),
			));
		}

		foreach ($clustersToUnlink as $cid) {
			$this->removeSongFromCluster($cid, $relatedSongId);
		}
	}

	public function removeSongFromCluster(string $clusterId, int $songId): void {
		$qb = $this->db->getQueryBuilder();
		$qb->delete(self::TABLE_NAME)
			->where($qb->expr()->eq('version_group_id', $qb->createNamedParameter($clusterId, IQueryBuilder::PARAM_STR)))
			->andWhere($qb->expr()->eq('song_id', $qb->createNamedParameter($songId, IQueryBuilder::PARAM_INT)));
		$qb->executeStatement();

		$this->cleanupSingletonCluster($clusterId);
	}

	public function removeSongFromAllClusters(int $songId): void {
		$clusterIds = $this->findClusterIdsForSong($songId);
		if ($clusterIds === []) {
			return;
		}

		$qb = $this->db->getQueryBuilder();
		$qb->delete(self::TABLE_NAME)
			->where($qb->expr()->eq('song_id', $qb->createNamedParameter($songId, IQueryBuilder::PARAM_INT)));
		$qb->executeStatement();

		foreach ($clusterIds as $cid) {
			$this->cleanupSingletonCluster($cid);
		}
	}

	public function mergeSongs(int $libraryId, int $keepId, int $droppedId): void {
		$droppedClusters = $this->findClusterIdsForSong($droppedId);
		foreach ($droppedClusters as $cid) {
			$this->addSongToCluster($libraryId, $cid, $keepId);
		}
		$this->removeSongFromAllClusters($droppedId);
	}

	private function cleanupSingletonCluster(string $clusterId): void {
		$qbCount = $this->db->getQueryBuilder();
		$qbCount->select($qbCount->func()->count('id'))
			->from(self::TABLE_NAME)
			->where($qbCount->expr()->eq('version_group_id', $qbCount->createNamedParameter($clusterId, IQueryBuilder::PARAM_STR)));
		$count = (int)$qbCount->executeQuery()->fetchOne();
		if ($count < 2) {
			$qbDel = $this->db->getQueryBuilder();
			$qbDel->delete(self::TABLE_NAME)
				->where($qbDel->expr()->eq('version_group_id', $qbDel->createNamedParameter($clusterId, IQueryBuilder::PARAM_STR)));
			$qbDel->executeStatement();
		}
	}
}
