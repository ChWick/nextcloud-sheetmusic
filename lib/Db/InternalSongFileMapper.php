<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Db;

use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

class InternalSongFileMapper {
	public const TABLE_NAME = 'sheetmusic_song_files';
	public const VOICE_JUNCTION_TABLE_NAME = 'sheetmusic_song_file_voices';

	public function __construct(
		private IDBConnection $db,
	) {
	}

	public function findById(int $id): ?InternalSongFile {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('id', $qb->createNamedParameter($id, IQueryBuilder::PARAM_INT)))
			->setMaxResults(1);

		$row = $qb->executeQuery()->fetchAssociative();
		if ($row === false) {
			return null;
		}

		$file = InternalSongFile::fromRow($row);
		if ($file->id !== null) {
			$file->voiceIds = $this->getVoiceIdsForFiles([$file->id])[$file->id] ?? [];
		}
		return $file;
	}

	public function findByUuid(string $uuid): ?InternalSongFile {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('uuid', $qb->createNamedParameter($uuid, IQueryBuilder::PARAM_STR)))
			->setMaxResults(1);

		$row = $qb->executeQuery()->fetchAssociative();
		if ($row === false) {
			return null;
		}

		$file = InternalSongFile::fromRow($row);
		if ($file->id !== null) {
			$file->voiceIds = $this->getVoiceIdsForFiles([$file->id])[$file->id] ?? [];
		}
		return $file;
	}

	/**
	 * Fetch multiple song file records in a single query, keyed by file record ID.
	 *
	 * @param list<int> $ids
	 * @return array<int, InternalSongFile>
	 */
	public function findByIds(array $ids): array {
		$cleanIds = array_values(array_unique(array_filter(
			array_map('intval', $ids),
			static fn (int $id): bool => $id > 0,
		)));
		if ($cleanIds === []) {
			return [];
		}

		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from(self::TABLE_NAME)
			->where($qb->expr()->in('id', $qb->createNamedParameter($cleanIds, IQueryBuilder::PARAM_INT_ARRAY)))
			->orderBy('id', 'ASC');

		$byId = [];
		foreach ($this->fetchFiles($qb) as $file) {
			if ($file->id !== null) {
				$byId[$file->id] = $file;
			}
		}
		return $byId;
	}

	/**
	 * @return list<InternalSongFile>
	 */
	public function findAllForSong(int $songId, bool $includeDeleted = false): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('song_id', $qb->createNamedParameter($songId, IQueryBuilder::PARAM_INT)));

		if (!$includeDeleted) {
			$qb->andWhere($qb->expr()->isNull('deleted_at'));
		}

		$qb->orderBy('id', 'ASC');

		return $this->fetchFiles($qb);
	}

	/**
	 * Fetch active (or all) files for multiple songs in a single query, grouped by song ID.
	 *
	 * @param list<int> $songIds
	 * @return array<int, list<InternalSongFile>>
	 */
	public function findAllForSongs(array $songIds, bool $includeDeleted = false): array {
		$cleanSongIds = array_values(array_unique(array_filter(
			array_map('intval', $songIds),
			static fn (int $id): bool => $id > 0,
		)));
		if ($cleanSongIds === []) {
			return [];
		}

		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from(self::TABLE_NAME)
			->where($qb->expr()->in('song_id', $qb->createNamedParameter($cleanSongIds, IQueryBuilder::PARAM_INT_ARRAY)));

		if (!$includeDeleted) {
			$qb->andWhere($qb->expr()->isNull('deleted_at'));
		}

		$qb->orderBy('id', 'ASC');

		$bySong = [];
		foreach ($this->fetchFiles($qb) as $file) {
			$bySong[$file->songId][] = $file;
		}
		return $bySong;
	}

	/**
	 * @return list<InternalSongFile>
	 */
	public function findByFileId(int $fileId, bool $includeDeleted = false): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('file_id', $qb->createNamedParameter($fileId, IQueryBuilder::PARAM_INT)));

		if (!$includeDeleted) {
			$qb->andWhere($qb->expr()->isNull('deleted_at'));
		}

		return $this->fetchFiles($qb);
	}

	public function findByClientId(int $songId, int $clientId): ?InternalSongFile {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('song_id', $qb->createNamedParameter($songId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('client_id', $qb->createNamedParameter($clientId, IQueryBuilder::PARAM_INT)))
			->setMaxResults(1);

		$row = $qb->executeQuery()->fetchAssociative();
		if ($row === false) {
			return null;
		}

		$file = InternalSongFile::fromRow($row);
		if ($file->id !== null) {
			$file->voiceIds = $this->getVoiceIdsForFiles([$file->id])[$file->id] ?? [];
		}
		return $file;
	}

	public function insert(InternalSongFile $file): InternalSongFile {
		$now = time();
		if ($file->createdAt === 0) {
			$file->createdAt = $now;
		}
		if ($file->updatedAt === 0) {
			$file->updatedAt = $now;
		}
		if ($file->pageOrder !== null) {
			$file->pageOrder = InternalSongFile::normalizePageOrder($file->pageOrder, $file->pageCount);
		}
		$file->category = InternalSongFile::normalizeCategory($file->category, $file->type);
		$file->audioRole = InternalSongFile::normalizeAudioRole($file->audioRole);

		$qb = $this->db->getQueryBuilder();
		$qb->insert(self::TABLE_NAME)
			->values([
				'uuid' => $qb->createNamedParameter($file->uuid, IQueryBuilder::PARAM_STR),
				'song_id' => $qb->createNamedParameter($file->songId, IQueryBuilder::PARAM_INT),
				'file_id' => $qb->createNamedParameter($file->fileId, IQueryBuilder::PARAM_INT),
				'page_order' => $qb->createNamedParameter($file->pageOrder, IQueryBuilder::PARAM_STR),
				'page_count' => $qb->createNamedParameter($file->pageCount, IQueryBuilder::PARAM_INT),
				'file_size' => $qb->createNamedParameter($file->fileSize, IQueryBuilder::PARAM_INT),
				'file_hash' => $qb->createNamedParameter($file->fileHash, IQueryBuilder::PARAM_INT),
				'type' => $qb->createNamedParameter($file->type, IQueryBuilder::PARAM_INT),
				'client_id' => $qb->createNamedParameter($file->clientId, IQueryBuilder::PARAM_INT),
				'created_at' => $qb->createNamedParameter($file->createdAt, IQueryBuilder::PARAM_INT),
				'updated_at' => $qb->createNamedParameter($file->updatedAt, IQueryBuilder::PARAM_INT),
				'deleted_at' => $qb->createNamedParameter($file->deletedAt, IQueryBuilder::PARAM_INT),
				'crop_boxes' => $qb->createNamedParameter($file->cropBoxes, IQueryBuilder::PARAM_STR),
				'crop_boxes_hash' => $qb->createNamedParameter($file->cropBoxesHash, IQueryBuilder::PARAM_INT),
				'category' => $qb->createNamedParameter($file->category, IQueryBuilder::PARAM_STR),
				'audio_role' => $qb->createNamedParameter($file->audioRole, IQueryBuilder::PARAM_STR),
			]);

		$qb->executeStatement();
		$file->id = (int)$this->db->lastInsertId(self::TABLE_NAME);

		if ($file->voiceIds !== []) {
			$this->setFileVoices($file->id, $file->voiceIds);
			$file->voiceIds = $this->getVoiceIdsForFiles([$file->id])[$file->id] ?? [];
		}

		return $file;
	}

	public function update(InternalSongFile $file): InternalSongFile {
		if ($file->id === null) {
			throw new \InvalidArgumentException('Cannot update a file without an ID');
		}

		if ($file->updatedAt === null || $file->updatedAt <= 0) {
			$file->updatedAt = time();
		}
		if ($file->pageOrder !== null) {
			$file->pageOrder = InternalSongFile::normalizePageOrder($file->pageOrder, $file->pageCount);
		}
		$file->category = InternalSongFile::normalizeCategory($file->category, $file->type);
		$file->audioRole = InternalSongFile::normalizeAudioRole($file->audioRole);

		$qb = $this->db->getQueryBuilder();
		$qb->update(self::TABLE_NAME)
			->set('song_id', $qb->createNamedParameter($file->songId, IQueryBuilder::PARAM_INT))
			->set('page_order', $qb->createNamedParameter($file->pageOrder, IQueryBuilder::PARAM_STR))
			->set('page_count', $qb->createNamedParameter($file->pageCount, IQueryBuilder::PARAM_INT))
			->set('file_size', $qb->createNamedParameter($file->fileSize, IQueryBuilder::PARAM_INT))
			->set('file_hash', $qb->createNamedParameter($file->fileHash, IQueryBuilder::PARAM_INT))
			->set('type', $qb->createNamedParameter($file->type, IQueryBuilder::PARAM_INT))
			->set('client_id', $qb->createNamedParameter($file->clientId, IQueryBuilder::PARAM_INT))
			->set('updated_at', $qb->createNamedParameter($file->updatedAt, IQueryBuilder::PARAM_INT))
			->set('deleted_at', $qb->createNamedParameter($file->deletedAt, IQueryBuilder::PARAM_INT))
			->set('crop_boxes', $qb->createNamedParameter($file->cropBoxes, IQueryBuilder::PARAM_STR))
			->set('crop_boxes_hash', $qb->createNamedParameter($file->cropBoxesHash, IQueryBuilder::PARAM_INT))
			->set('category', $qb->createNamedParameter($file->category, IQueryBuilder::PARAM_STR))
			->set('audio_role', $qb->createNamedParameter($file->audioRole, IQueryBuilder::PARAM_STR))
			->where($qb->expr()->eq('id', $qb->createNamedParameter($file->id, IQueryBuilder::PARAM_INT)));

		$qb->executeStatement();

		return $file;
	}

	/**
	 * @param list<int> $songFileIds
	 * @return array<int, list<int>>
	 */
	public function getVoiceIdsForFiles(array $songFileIds): array {
		if ($songFileIds === []) {
			return [];
		}

		$qb = $this->db->getQueryBuilder();
		$qb->select('fv.song_file_id', 'fv.voice_id')
			->from(self::VOICE_JUNCTION_TABLE_NAME, 'fv')
			->leftJoin('fv', InternalEntityMapper::TABLE_NAME, 'e', $qb->expr()->eq('fv.voice_id', 'e.id'))
			->where($qb->expr()->in('fv.song_file_id', $qb->createNamedParameter($songFileIds, IQueryBuilder::PARAM_INT_ARRAY)))
			->andWhere(
				$qb->expr()->orX(
					$qb->expr()->isNull('e.id'),
					$qb->expr()->isNull('e.deleted_at'),
				),
			)
			->orderBy('fv.id', 'ASC');

		$result = $qb->executeQuery();
		$grouped = [];
		while ($row = $result->fetchAssociative()) {
			$sfId = (int)$row['song_file_id'];
			$vId = (int)$row['voice_id'];
			if ($vId > 0) {
				$grouped[$sfId][] = $vId;
			}
		}
		$result->closeCursor();

		return $grouped;
	}

	/**
	 * Replace the multi-voice assignment list for a song file.
	 * Passing an empty array marks the file as Global (0 voices).
	 *
	 * @param list<int> $voiceIds
	 */
	public function setFileVoices(int $songFileId, array $voiceIds): void {
		$cleanIds = array_values(array_unique(array_filter(
			array_map(static fn (mixed $v): int => is_numeric($v) ? (int)$v : 0, $voiceIds),
			static fn (int $v): bool => $v > 0,
		)));

		TransactionHelper::runInTransaction($this->db, function () use ($songFileId, $cleanIds): void {
			$qbDel = $this->db->getQueryBuilder();
			$qbDel->delete(self::VOICE_JUNCTION_TABLE_NAME)
				->where($qbDel->expr()->eq('song_file_id', $qbDel->createNamedParameter($songFileId, IQueryBuilder::PARAM_INT)))
				->executeStatement();

			$now = time();
			foreach ($cleanIds as $voiceId) {
				$qbIns = $this->db->getQueryBuilder();
				$qbIns->insert(self::VOICE_JUNCTION_TABLE_NAME)
					->values([
						'song_file_id' => $qbIns->createNamedParameter($songFileId, IQueryBuilder::PARAM_INT),
						'voice_id' => $qbIns->createNamedParameter($voiceId, IQueryBuilder::PARAM_INT),
						'created_at' => $qbIns->createNamedParameter($now, IQueryBuilder::PARAM_INT),
					])
					->executeStatement();
			}
		});
	}

	/**
	 * Find active song IDs in a library that have at least one active file assigned to any of the given voice IDs.
	 *
	 * @param list<int> $voiceIds
	 * @return array<int, true>
	 */
	public function findSongIdsForVoices(int $libraryId, array $voiceIds): array {
		if ($voiceIds === []) {
			return [];
		}

		$qb = $this->db->getQueryBuilder();
		$qb->selectDistinct('f.song_id')
			->from(self::VOICE_JUNCTION_TABLE_NAME, 'fv')
			->innerJoin('fv', self::TABLE_NAME, 'f', $qb->expr()->eq('fv.song_file_id', 'f.id'))
			->innerJoin('f', InternalSongMapper::TABLE_NAME, 's', $qb->expr()->eq('f.song_id', 's.id'))
			->where($qb->expr()->eq('s.library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->in('fv.voice_id', $qb->createNamedParameter($voiceIds, IQueryBuilder::PARAM_INT_ARRAY)))
			->andWhere($qb->expr()->isNull('f.deleted_at'))
			->andWhere($qb->expr()->isNull('s.deleted_at'));

		$result = $qb->executeQuery();
		$songIds = [];
		while ($row = $result->fetchAssociative()) {
			$songIds[(int)$row['song_id']] = true;
		}
		$result->closeCursor();

		return $songIds;
	}

	public function updateCropBoxesByFileId(int $fileId, ?string $cropBoxesJson, ?int $cropBoxesHash): int {
		$qb = $this->db->getQueryBuilder();
		$qb->update(self::TABLE_NAME)
			->set('crop_boxes', $qb->createNamedParameter($cropBoxesJson, IQueryBuilder::PARAM_STR))
			->set('crop_boxes_hash', $qb->createNamedParameter($cropBoxesHash, IQueryBuilder::PARAM_INT))
			->where($qb->expr()->eq('file_id', $qb->createNamedParameter($fileId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->isNull('deleted_at'));

		return $qb->executeStatement();
	}

	public function invalidateCropBoxesByFileId(int $fileId): int {
		return $this->updateCropBoxesByFileId($fileId, null, null);
	}

	/**
	 * Find distinct active PDF files that have no crop boxes yet (or whose cached hash is stale).
	 *
	 * @return list<array{userId: string, fileId: int}>
	 */
	public function findUncroppedPdfFiles(int $limit = 2): array {
		$limit = max(1, $limit);
		$qb = $this->db->getQueryBuilder();
		$qb->selectDistinct('l.user_id', 'f.file_id')
			->from(self::TABLE_NAME, 'f')
			->innerJoin('f', InternalSongMapper::TABLE_NAME, 's', $qb->expr()->eq('f.song_id', 's.id'))
			->innerJoin('s', LibraryMapper::TABLE_NAME, 'l', $qb->expr()->eq('s.library_id', 'l.id'))
			->where($qb->expr()->eq('f.type', $qb->createNamedParameter(InternalSongFile::FILE_TYPE_PDF, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->isNull('f.deleted_at'))
			->andWhere($qb->expr()->isNull('s.deleted_at'))
			->andWhere(
				$qb->expr()->orX(
					$qb->expr()->isNull('f.crop_boxes'),
					$qb->expr()->eq('f.crop_boxes', $qb->createNamedParameter('', IQueryBuilder::PARAM_STR)),
					$qb->expr()->andX(
						$qb->expr()->isNotNull('f.file_hash'),
						$qb->expr()->isNotNull('f.crop_boxes_hash'),
						$qb->expr()->neq('f.crop_boxes_hash', 'f.file_hash'),
					),
				),
			)
			->orderBy('f.file_id', 'ASC')
			->setMaxResults($limit);

		$result = $qb->executeQuery();
		$items = [];
		while ($row = $result->fetchAssociative()) {
			$userId = (string)($row['user_id'] ?? '');
			$fileId = (int)($row['file_id'] ?? 0);
			if ($userId !== '' && $fileId > 0) {
				$items[] = ['userId' => $userId, 'fileId' => $fileId];
			}
		}
		$result->closeCursor();

		return $items;
	}

	public function delete(int $id, bool $hardDelete = false): bool {
		$file = $this->findById($id);
		$now = time();

		if ($file !== null) {
			$this->deleteAssociatedMiscFileRecord($file, $hardDelete, $now);
		}

		if ($hardDelete) {
			$qbVoices = $this->db->getQueryBuilder();
			$qbVoices->delete(self::VOICE_JUNCTION_TABLE_NAME)
				->where($qbVoices->expr()->eq('song_file_id', $qbVoices->createNamedParameter($id, IQueryBuilder::PARAM_INT)))
				->executeStatement();
		}

		$qb = $this->db->getQueryBuilder();
		if ($hardDelete) {
			$qb->delete(self::TABLE_NAME);
		} else {
			$qb->update(self::TABLE_NAME)
				->set('deleted_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
				->set('updated_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT));
		}
		$qb->where($qb->expr()->eq('id', $qb->createNamedParameter($id, IQueryBuilder::PARAM_INT)));

		return $qb->executeStatement() > 0;
	}

	public function deleteAllForSong(int $songId, bool $hardDelete = false): void {
		if ($hardDelete) {
			$existing = $this->findAllForSong($songId, true);
			$sfIds = array_values(array_filter(array_column($existing, 'id'), static fn (?int $id): bool => $id !== null));
			if ($sfIds !== []) {
				$qbVoices = $this->db->getQueryBuilder();
				$qbVoices->delete(self::VOICE_JUNCTION_TABLE_NAME)
					->where($qbVoices->expr()->in('song_file_id', $qbVoices->createNamedParameter($sfIds, IQueryBuilder::PARAM_INT_ARRAY)))
					->executeStatement();
			}
		}

		$qb = $this->db->getQueryBuilder();
		if ($hardDelete) {
			$qb->delete(self::TABLE_NAME);
		} else {
			$now = time();
			$qb->update(self::TABLE_NAME)
				->set('deleted_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
				->set('updated_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT));
		}
		$qb->where($qb->expr()->eq('song_id', $qb->createNamedParameter($songId, IQueryBuilder::PARAM_INT)));
		$qb->executeStatement();
	}

	/**
	 * @return list<InternalSongFile>
	 */
	public function findAllForLibrary(int $libraryId, bool $includeDeleted = false): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('f.*')
			->from(self::TABLE_NAME, 'f')
			->innerJoin('f', 'sheetmusic_songs', 's', $qb->expr()->eq('f.song_id', 's.id'))
			->where($qb->expr()->eq('s.library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)));

		if (!$includeDeleted) {
			$qb->andWhere($qb->expr()->isNull('f.deleted_at'))
				->andWhere($qb->expr()->isNull('s.deleted_at'));
		}

		return $this->fetchFiles($qb);
	}

	private function deleteAssociatedMiscFileRecord(InternalSongFile $file, bool $hardDelete, int $now): void {
		if ($file->clientId === null) {
			return;
		}

		$songQb = $this->db->getQueryBuilder();
		$songQb->select('library_id')
			->from(InternalSongMapper::TABLE_NAME)
			->where($songQb->expr()->eq('id', $songQb->createNamedParameter($file->songId, IQueryBuilder::PARAM_INT)))
			->setMaxResults(1);
		$libId = $songQb->executeQuery()->fetchOne();
		if ($libId === false) {
			return;
		}

		$miscQb = $this->db->getQueryBuilder();
		if ($hardDelete) {
			$miscQb->delete(InternalMiscMapper::DATA_TABLE_NAME);
		} else {
			$miscQb->update(InternalMiscMapper::DATA_TABLE_NAME)
				->set('deleted_at', $miscQb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
				->set('updated_at', $miscQb->createNamedParameter($now, IQueryBuilder::PARAM_INT));
		}

		$miscQb->where($miscQb->expr()->eq('library_id', $miscQb->createNamedParameter((int)$libId, IQueryBuilder::PARAM_INT)))
			->andWhere($miscQb->expr()->eq('table_name', $miscQb->createNamedParameter('Files', IQueryBuilder::PARAM_STR)))
			->andWhere($miscQb->expr()->eq('record_id', $miscQb->createNamedParameter((string)$file->clientId, IQueryBuilder::PARAM_STR)));
		$miscQb->executeStatement();
	}

	/**
	 * @return list<InternalSongFile>
	 */
	private function fetchFiles(IQueryBuilder $qb): array {
		$result = $qb->executeQuery();
		$files = [];
		while ($row = $result->fetchAssociative()) {
			$files[] = InternalSongFile::fromRow($row);
		}
		$result->closeCursor();

		$ids = array_values(array_filter(
			array_column($files, 'id'),
			static fn (?int $id): bool => $id !== null,
		));
		if ($ids !== []) {
			$voicesByFile = $this->getVoiceIdsForFiles($ids);
			foreach ($files as $file) {
				if ($file->id !== null) {
					$file->voiceIds = $voicesByFile[$file->id] ?? [];
				}
			}
		}

		return $files;
	}

	/**
	 * Find active file records whose song is deleted or does not exist in this library.
	 *
	 * @return list<OrphanSongFile>
	 */
	public function findOrphanSongFiles(int $libraryId): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('f.id', 'f.song_id', 'f.file_id', 'f.uuid')
			->from(self::TABLE_NAME, 'f')
			->leftJoin('f', 'sheetmusic_songs', 's', $qb->expr()->eq('f.song_id', 's.id'))
			->where($qb->expr()->isNull('f.deleted_at'))
			->andWhere(
				$qb->expr()->orX(
					$qb->expr()->andX(
						$qb->expr()->eq('s.library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)),
						$qb->expr()->isNotNull('s.deleted_at')
					),
					$qb->expr()->isNull('s.id')
				)
			)
			->orderBy('f.id', 'ASC');

		$result = $qb->executeQuery();
		$orphans = [];
		while ($row = $result->fetchAssociative()) {
			$orphans[] = new OrphanSongFile(
				id: (int)$row['id'],
				songId: (int)$row['song_id'],
				fileId: (int)$row['file_id'],
				uuid: (string)$row['uuid'],
			);
		}
		$result->closeCursor();

		return $orphans;
	}

	/**
	 * Soft delete file records whose song was deleted.
	 *
	 * @return int number of soft-deleted file rows
	 */
	public function removeOrphanSongFiles(int $libraryId): int {
		$orphans = $this->findOrphanSongFiles($libraryId);
		if ($orphans === []) {
			return 0;
		}

		$ids = array_column($orphans, 'id');
		$now = time();
		$qb = $this->db->getQueryBuilder();
		$qb->update(self::TABLE_NAME)
			->set('deleted_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
			->set('updated_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
			->where($qb->expr()->in('id', $qb->createNamedParameter($ids, IQueryBuilder::PARAM_INT_ARRAY)));

		return $qb->executeStatement();
	}
}
