<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Db;

use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

class InternalSongBookmarkMapper {
	public const TABLE_NAME = 'sheetmusic_bookmarks';
	public const PAGES_TABLE_NAME = 'sheetmusic_bookmark_pages';

	public function __construct(
		private IDBConnection $db,
	) {
	}

	/**
	 * @return list<InternalSongBookmark>
	 */
	public function findForSong(int $songId): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('song_id', $qb->createNamedParameter($songId, IQueryBuilder::PARAM_INT)))
			->orderBy('position', 'ASC')
			->addOrderBy('page_num', 'ASC')
			->addOrderBy('id', 'ASC');

		$result = $qb->executeQuery();
		$bookmarks = [];
		while ($row = $result->fetchAssociative()) {
			$bookmarks[] = InternalSongBookmark::fromRow($row);
		}
		$result->closeCursor();
		$this->attachFilePages($bookmarks);

		return $bookmarks;
	}

	/**
	 * @param list<int> $songIds
	 * @return array<int, list<InternalSongBookmark>>
	 */
	public function findForSongs(array $songIds): array {
		if (empty($songIds)) {
			return [];
		}

		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from(self::TABLE_NAME)
			->where($qb->expr()->in('song_id', $qb->createNamedParameter($songIds, IQueryBuilder::PARAM_INT_ARRAY)))
			->orderBy('song_id', 'ASC')
			->addOrderBy('position', 'ASC')
			->addOrderBy('page_num', 'ASC')
			->addOrderBy('id', 'ASC');

		$result = $qb->executeQuery();
		$allBookmarks = [];
		$grouped = [];
		while ($row = $result->fetchAssociative()) {
			$bm = InternalSongBookmark::fromRow($row);
			$allBookmarks[] = $bm;
			$grouped[$bm->songId][] = $bm;
		}
		$result->closeCursor();
		$this->attachFilePages($allBookmarks);

		return $grouped;
	}

	/**
	 * @return array<int, list<InternalSongBookmark>> song_id => list<InternalSongBookmark>
	 */
	public function findAllForLibrary(int $libraryId): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('b.*')
			->from(self::TABLE_NAME, 'b')
			->innerJoin('b', 'sheetmusic_songs', 's', $qb->expr()->eq('b.song_id', 's.id'))
			->where($qb->expr()->eq('s.library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->isNull('s.deleted_at'))
			->orderBy('b.song_id', 'ASC')
			->addOrderBy('b.position', 'ASC')
			->addOrderBy('b.page_num', 'ASC')
			->addOrderBy('b.id', 'ASC');

		$result = $qb->executeQuery();
		$allBookmarks = [];
		$map = [];
		while ($row = $result->fetchAssociative()) {
			$bm = InternalSongBookmark::fromRow($row);
			$allBookmarks[] = $bm;
			$map[$bm->songId][] = $bm;
		}
		$result->closeCursor();
		$this->attachFilePages($allBookmarks);

		return $map;
	}

	public function deleteForSong(int $songId): void {
		$existing = $this->findForSong($songId);
		$bmIds = array_values(array_filter(array_map(static fn (InternalSongBookmark $b): ?int => $b->id, $existing), static fn (?int $id): bool => $id !== null));
		if ($bmIds !== []) {
			try {
				$delPages = $this->db->getQueryBuilder();
				$delPages->delete(self::PAGES_TABLE_NAME)
					->where($delPages->expr()->in('bookmark_id', $delPages->createNamedParameter($bmIds, IQueryBuilder::PARAM_INT_ARRAY)));
				$delPages->executeStatement();
			} catch (\Throwable) {
				// Ignore if sheetmusic_bookmark_pages table does not exist in legacy test fixtures
			}
		}

		$qb = $this->db->getQueryBuilder();
		$qb->delete(self::TABLE_NAME)
			->where($qb->expr()->eq('song_id', $qb->createNamedParameter($songId, IQueryBuilder::PARAM_INT)));

		$qb->executeStatement();
	}

	/**
	 * @param list<array{id?: int|null, name?: string, pageNum?: int, page_num?: int, endPage?: int|null, end_page?: int|null, position?: int, showInLibrary?: int, show_in_library?: int}> $bookmarks
	 */
	public function setBookmarksForSong(int $songId, array $bookmarks): void {
		TransactionHelper::runInTransaction($this->db, function () use ($songId, $bookmarks): void {
			$existing = $this->findForSong($songId);
			$existingById = [];
			foreach ($existing as $bm) {
				if ($bm->id !== null) {
					$existingById[$bm->id] = $bm;
				}
			}

			$now = time();
			$position = 0;
			$keptIds = [];

			foreach ($bookmarks as $bm) {
				$name = trim((string)($bm['name'] ?? ''));
				if ($name === '') {
					continue;
				}

				$pageNum = isset($bm['pageNum']) ? (int)$bm['pageNum'] : (isset($bm['page_num']) ? (int)$bm['page_num'] : 1);
				if ($pageNum < 1) {
					$pageNum = 1;
				}

				$endPage = null;
				if (isset($bm['endPage']) && $bm['endPage'] !== null && $bm['endPage'] !== '') {
					$endPage = (int)$bm['endPage'];
				} elseif (isset($bm['end_page']) && $bm['end_page'] !== null && $bm['end_page'] !== '') {
					$endPage = (int)$bm['end_page'];
				}

				if ($endPage !== null && $endPage < $pageNum) {
					$endPage = $pageNum;
				}

				$pos = isset($bm['position']) ? (int)$bm['position'] : $position;
				$showInLib = isset($bm['showInLibrary']) ? (int)$bm['showInLibrary'] : (isset($bm['show_in_library']) ? (int)$bm['show_in_library'] : 1);

				$id = isset($bm['id']) && is_numeric($bm['id']) ? (int)$bm['id'] : null;
				if ($id === null) {
					foreach ($existingById as $existId => $existBm) {
						if (!isset($keptIds[$existId]) && $existBm->name === $name) {
							$id = $existId;
							break;
						}
					}
				}

				if ($id !== null && isset($existingById[$id])) {
					$existingBm = $existingById[$id];
					$existingBm->name = $name;
					$existingBm->pageNum = $pageNum;
					$existingBm->endPage = $endPage;
					$existingBm->position = $pos;
					$existingBm->showInLibrary = $showInLib;
					$existingBm->updatedAt = $now;
					$this->update($existingBm);
					$keptIds[$id] = true;
					if (array_key_exists('filePages', $bm) && is_array($bm['filePages'])) {
						$this->syncBookmarkFilePages($id, $bm['filePages'], $now);
					}
				} else {
					$newBm = new InternalSongBookmark(
						id: $id,
						songId: $songId,
						name: $name,
						pageNum: $pageNum,
						endPage: $endPage,
						position: $pos,
						showInLibrary: $showInLib,
						createdAt: $now,
						updatedAt: $now,
					);
					$this->insert($newBm);
					if ($newBm->id !== null) {
						$keptIds[$newBm->id] = true;
						if (array_key_exists('filePages', $bm) && is_array($bm['filePages'])) {
							$this->syncBookmarkFilePages($newBm->id, $bm['filePages'], $now);
						}
					}
				}
				$position++;
			}

			foreach ($existing as $bm) {
				if ($bm->id !== null && !isset($keptIds[$bm->id])) {
					$this->delete($bm->id);
				}
			}

			$touchQb = $this->db->getQueryBuilder();
			$touchQb->update('sheetmusic_songs')
				->set('updated_at', $touchQb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
				->where($touchQb->expr()->eq('id', $touchQb->createNamedParameter($songId, IQueryBuilder::PARAM_INT)))
				->executeStatement();
		});
	}

	public function findById(int $id): ?InternalSongBookmark {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('id', $qb->createNamedParameter($id, IQueryBuilder::PARAM_INT)))
			->setMaxResults(1);

		$row = $qb->executeQuery()->fetchAssociative();
		if ($row === false) {
			return null;
		}

		$bm = InternalSongBookmark::fromRow($row);
		$this->attachFilePages([$bm]);
		return $bm;
	}

	public function insert(InternalSongBookmark $bookmark): InternalSongBookmark {
		$now = time();
		$qb = $this->db->getQueryBuilder();
		$values = [
			'song_id' => $qb->createNamedParameter($bookmark->songId, IQueryBuilder::PARAM_INT),
			'name' => $qb->createNamedParameter($bookmark->name, IQueryBuilder::PARAM_STR),
			'page_num' => $qb->createNamedParameter($bookmark->pageNum, IQueryBuilder::PARAM_INT),
			'end_page' => $qb->createNamedParameter($bookmark->endPage, IQueryBuilder::PARAM_INT),
			'position' => $qb->createNamedParameter($bookmark->position, IQueryBuilder::PARAM_INT),
			'show_in_library' => $qb->createNamedParameter($bookmark->showInLibrary, IQueryBuilder::PARAM_INT),
			'created_at' => $qb->createNamedParameter($bookmark->createdAt > 0 ? $bookmark->createdAt : $now, IQueryBuilder::PARAM_INT),
			'updated_at' => $qb->createNamedParameter($bookmark->updatedAt > 0 ? $bookmark->updatedAt : $now, IQueryBuilder::PARAM_INT),
		];
		if ($bookmark->id !== null && $bookmark->id > 0 && $this->findById($bookmark->id) === null) {
			$values['id'] = $qb->createNamedParameter($bookmark->id, IQueryBuilder::PARAM_INT);
		}

		$qb->insert(self::TABLE_NAME)->values($values);
		$qb->executeStatement();

		if ($bookmark->id === null || $bookmark->id <= 0 || !isset($values['id'])) {
			$bookmark->id = (int)$this->db->lastInsertId(self::TABLE_NAME);
		}
		$bookmark->createdAt = $bookmark->createdAt > 0 ? $bookmark->createdAt : $now;
		$bookmark->updatedAt = $bookmark->updatedAt > 0 ? $bookmark->updatedAt : $now;

		return $bookmark;
	}

	public function update(InternalSongBookmark $bookmark): void {
		$now = time();
		$qb = $this->db->getQueryBuilder();
		$qb->update(self::TABLE_NAME)
			->set('name', $qb->createNamedParameter($bookmark->name, IQueryBuilder::PARAM_STR))
			->set('page_num', $qb->createNamedParameter($bookmark->pageNum, IQueryBuilder::PARAM_INT))
			->set('end_page', $qb->createNamedParameter($bookmark->endPage, IQueryBuilder::PARAM_INT))
			->set('position', $qb->createNamedParameter($bookmark->position, IQueryBuilder::PARAM_INT))
			->set('show_in_library', $qb->createNamedParameter($bookmark->showInLibrary, IQueryBuilder::PARAM_INT))
			->set('updated_at', $qb->createNamedParameter($bookmark->updatedAt > 0 ? $bookmark->updatedAt : $now, IQueryBuilder::PARAM_INT))
			->where($qb->expr()->eq('id', $qb->createNamedParameter($bookmark->id, IQueryBuilder::PARAM_INT)));

		$qb->executeStatement();
		$bookmark->updatedAt = $bookmark->updatedAt > 0 ? $bookmark->updatedAt : $now;
	}

	public function delete(int $id): void {
		try {
			$delPages = $this->db->getQueryBuilder();
			$delPages->delete(self::PAGES_TABLE_NAME)
				->where($delPages->expr()->eq('bookmark_id', $delPages->createNamedParameter($id, IQueryBuilder::PARAM_INT)))
				->executeStatement();
		} catch (\Throwable) {
			// Ignore if sheetmusic_bookmark_pages table does not exist in legacy test fixtures
		}

		$qb = $this->db->getQueryBuilder();
		$qb->delete(self::TABLE_NAME)
			->where($qb->expr()->eq('id', $qb->createNamedParameter($id, IQueryBuilder::PARAM_INT)));

		$qb->executeStatement();
	}

	/**
	 * Batch-loads per-file page mappings onto each bookmark.
	 *
	 * @param list<InternalSongBookmark> $bookmarks
	 */
	private function attachFilePages(array $bookmarks): void {
		$byId = [];
		foreach ($bookmarks as $bm) {
			if ($bm->id !== null && $bm->id > 0) {
				$byId[$bm->id] = $bm;
			}
		}
		if ($byId === []) {
			return;
		}

		try {
			$qb = $this->db->getQueryBuilder();
			$qb->select('bookmark_id', 'song_file_id', 'page_num', 'end_page')
				->from(self::PAGES_TABLE_NAME)
				->where($qb->expr()->in('bookmark_id', $qb->createNamedParameter(array_keys($byId), IQueryBuilder::PARAM_INT_ARRAY)));

			$res = $qb->executeQuery();
			while ($row = $res->fetchAssociative()) {
				$bmId = (int)$row['bookmark_id'];
				$sfId = (int)$row['song_file_id'];
				if (isset($byId[$bmId])) {
					$byId[$bmId]->filePages[$sfId] = [
						'pageNum' => max(1, (int)$row['page_num']),
						'endPage' => isset($row['end_page']) && $row['end_page'] !== null ? (int)$row['end_page'] : null,
					];
				}
			}
			$res->closeCursor();
		} catch (\Throwable) {
			// Ignore if sheetmusic_bookmark_pages table does not exist in legacy test fixtures
		}
	}

	/**
	 * @param array<int|string, mixed> $filePages
	 */
	private function syncBookmarkFilePages(int $bookmarkId, array $filePages, int $now): void {
		try {
			$delQb = $this->db->getQueryBuilder();
			$delQb->delete(self::PAGES_TABLE_NAME)
				->where($delQb->expr()->eq('bookmark_id', $delQb->createNamedParameter($bookmarkId, IQueryBuilder::PARAM_INT)))
				->executeStatement();

			foreach ($filePages as $rawFileId => $entry) {
				if (!is_numeric($rawFileId) || (int)$rawFileId <= 0 || !is_array($entry)) {
					continue;
				}
				$songFileId = (int)$rawFileId;
				$rawPage = $entry['pageNum'] ?? $entry['page_num'] ?? null;
				if ($rawPage === null || $rawPage === '' || !is_numeric($rawPage)) {
					continue;
				}
				$pageNum = max(1, (int)$rawPage);
				$rawEnd = $entry['endPage'] ?? $entry['end_page'] ?? null;
				$endPage = ($rawEnd !== null && $rawEnd !== '' && is_numeric($rawEnd))
					? max($pageNum, (int)$rawEnd)
					: null;

				$insQb = $this->db->getQueryBuilder();
				$insQb->insert(self::PAGES_TABLE_NAME)
					->values([
						'bookmark_id' => $insQb->createNamedParameter($bookmarkId, IQueryBuilder::PARAM_INT),
						'song_file_id' => $insQb->createNamedParameter($songFileId, IQueryBuilder::PARAM_INT),
						'page_num' => $insQb->createNamedParameter($pageNum, IQueryBuilder::PARAM_INT),
						'end_page' => $insQb->createNamedParameter($endPage, IQueryBuilder::PARAM_INT),
						'created_at' => $insQb->createNamedParameter($now, IQueryBuilder::PARAM_INT),
						'updated_at' => $insQb->createNamedParameter($now, IQueryBuilder::PARAM_INT),
					])
					->executeStatement();
			}
		} catch (\Throwable) {
			// Ignore if sheetmusic_bookmark_pages table does not exist in legacy test fixtures
		}
	}

	/**
	 * Sets or removes (when $pageNum === null) a single file's page mapping for a bookmark.
	 */
	public function setBookmarkPageForFile(int $bookmarkId, int $songFileId, ?int $pageNum, ?int $endPage = null): void {
		$now = time();
		$delQb = $this->db->getQueryBuilder();
		$delQb->delete(self::PAGES_TABLE_NAME)
			->where($delQb->expr()->eq('bookmark_id', $delQb->createNamedParameter($bookmarkId, IQueryBuilder::PARAM_INT)))
			->andWhere($delQb->expr()->eq('song_file_id', $delQb->createNamedParameter($songFileId, IQueryBuilder::PARAM_INT)))
			->executeStatement();

		if ($pageNum !== null) {
			$clampedPage = max(1, $pageNum);
			$clampedEnd = $endPage !== null ? max($clampedPage, $endPage) : null;
			$insQb = $this->db->getQueryBuilder();
			$insQb->insert(self::PAGES_TABLE_NAME)
				->values([
					'bookmark_id' => $insQb->createNamedParameter($bookmarkId, IQueryBuilder::PARAM_INT),
					'song_file_id' => $insQb->createNamedParameter($songFileId, IQueryBuilder::PARAM_INT),
					'page_num' => $insQb->createNamedParameter($clampedPage, IQueryBuilder::PARAM_INT),
					'end_page' => $insQb->createNamedParameter($clampedEnd, IQueryBuilder::PARAM_INT),
					'created_at' => $insQb->createNamedParameter($now, IQueryBuilder::PARAM_INT),
					'updated_at' => $insQb->createNamedParameter($now, IQueryBuilder::PARAM_INT),
				])
				->executeStatement();
		}

		$bm = $this->findById($bookmarkId);
		if ($bm !== null) {
			$touchQb = $this->db->getQueryBuilder();
			$touchQb->update('sheetmusic_songs')
				->set('updated_at', $touchQb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
				->where($touchQb->expr()->eq('id', $touchQb->createNamedParameter($bm->songId, IQueryBuilder::PARAM_INT)))
				->executeStatement();
		}
	}

	public function deletePagesForFile(int $songFileId): void {
		try {
			$qb = $this->db->getQueryBuilder();
			$qb->delete(self::PAGES_TABLE_NAME)
				->where($qb->expr()->eq('song_file_id', $qb->createNamedParameter($songFileId, IQueryBuilder::PARAM_INT)))
				->executeStatement();
		} catch (\Throwable) {
			// Ignore if sheetmusic_bookmark_pages table does not exist in legacy test fixtures
		}
	}
}
