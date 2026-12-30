<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Service;

use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/**
 * Normalized persistence store for Book / Album metadata (`sheetmusic_book_meta`).
 */
class BookMetadataStore {
	public const TABLE_NAME = 'sheetmusic_book_meta';

	public function __construct(
		private IDBConnection $db,
	) {
	}

	/**
	 * @return array<int, array{publisher: string, edition: string, editor: string, isbn: string}>
	 */
	public function getBooksMetaMap(int $libraryId): array {
		$qb = $this->db->getQueryBuilder();
		$rows = $qb->select('book_id', 'publisher', 'edition', 'editor', 'isbn')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->executeQuery()
			->fetchAllAssociative();

		$out = [];
		foreach ($rows as $row) {
			$bid = (int)$row['book_id'];
			if ($bid <= 0) {
				continue;
			}
			$publisher = trim((string)($row['publisher'] ?? ''));
			$edition = trim((string)($row['edition'] ?? ''));
			$editor = trim((string)($row['editor'] ?? ''));
			$isbn = trim((string)($row['isbn'] ?? ''));
			if ($publisher === '' && $edition === '' && $editor === '' && $isbn === '') {
				continue;
			}
			$out[$bid] = [
				'publisher' => $publisher,
				'edition' => $edition,
				'editor' => $editor,
				'isbn' => $isbn,
			];
		}

		return $out;
	}

	/**
	 * @return array{publisher: string, edition: string, editor: string, isbn: string}
	 */
	public function getBookMeta(int $libraryId, int $bookId): array {
		$empty = [
			'publisher' => '',
			'edition' => '',
			'editor' => '',
			'isbn' => '',
		];
		if ($bookId <= 0) {
			return $empty;
		}

		$qb = $this->db->getQueryBuilder();
		$row = $qb->select('publisher', 'edition', 'editor', 'isbn')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('book_id', $qb->createNamedParameter($bookId, IQueryBuilder::PARAM_INT)))
			->setMaxResults(1)
			->executeQuery()
			->fetchAssociative();

		if ($row === false) {
			return $empty;
		}

		return [
			'publisher' => trim((string)($row['publisher'] ?? '')),
			'edition' => trim((string)($row['edition'] ?? '')),
			'editor' => trim((string)($row['editor'] ?? '')),
			'isbn' => trim((string)($row['isbn'] ?? '')),
		];
	}

	/**
	 * @param array<string, mixed> $meta
	 * @return array{publisher: string, edition: string, editor: string, isbn: string}
	 */
	public function setBookMeta(int $libraryId, int $bookId, array $meta): array {
		$current = $this->getBookMeta($libraryId, $bookId);

		$publisher = array_key_exists('publisher', $meta)
			? mb_substr(trim((string)($meta['publisher'] ?? '')), 0, 128)
			: $current['publisher'];
		$edition = array_key_exists('edition', $meta)
			? mb_substr(trim((string)($meta['edition'] ?? '')), 0, 128)
			: $current['edition'];
		$editor = array_key_exists('editor', $meta)
			? mb_substr(trim((string)($meta['editor'] ?? '')), 0, 128)
			: $current['editor'];
		$isbn = array_key_exists('isbn', $meta)
			? mb_substr(trim((string)($meta['isbn'] ?? '')), 0, 64)
			: $current['isbn'];

		if ($publisher === '' && $edition === '' && $editor === '' && $isbn === '') {
			$this->deleteForBook($bookId);
		} else {
			$now = time();
			$chk = $this->db->getQueryBuilder();
			$existingId = $chk->select('id')
				->from(self::TABLE_NAME)
				->where($chk->expr()->eq('library_id', $chk->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
				->andWhere($chk->expr()->eq('book_id', $chk->createNamedParameter($bookId, IQueryBuilder::PARAM_INT)))
				->setMaxResults(1)
				->executeQuery()
				->fetchOne();

			if ($existingId !== false) {
				$up = $this->db->getQueryBuilder();
				$up->update(self::TABLE_NAME)
					->set('publisher', $up->createNamedParameter($publisher))
					->set('edition', $up->createNamedParameter($edition))
					->set('editor', $up->createNamedParameter($editor))
					->set('isbn', $up->createNamedParameter($isbn))
					->set('updated_at', $up->createNamedParameter($now, IQueryBuilder::PARAM_INT))
					->where($up->expr()->eq('id', $up->createNamedParameter((int)$existingId, IQueryBuilder::PARAM_INT)))
					->executeStatement();
			} else {
				$ins = $this->db->getQueryBuilder();
				$ins->insert(self::TABLE_NAME)
					->values([
						'library_id' => $ins->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT),
						'book_id' => $ins->createNamedParameter($bookId, IQueryBuilder::PARAM_INT),
						'publisher' => $ins->createNamedParameter($publisher),
						'edition' => $ins->createNamedParameter($edition),
						'editor' => $ins->createNamedParameter($editor),
						'isbn' => $ins->createNamedParameter($isbn),
						'updated_at' => $ins->createNamedParameter($now, IQueryBuilder::PARAM_INT),
					])
					->executeStatement();
			}
		}

		return [
			'publisher' => $publisher,
			'edition' => $edition,
			'editor' => $editor,
			'isbn' => $isbn,
		];
	}

	public function deleteForBook(int $bookId): void {
		$del = $this->db->getQueryBuilder();
		$del->delete(self::TABLE_NAME)
			->where($del->expr()->eq('book_id', $del->createNamedParameter($bookId, IQueryBuilder::PARAM_INT)))
			->executeStatement();
	}

	/**
	 * @param list<int> $duplicateBookIds
	 */
	public function mergeBooks(int $libraryId, int $keepBookId, array $duplicateBookIds): void {
		$keepMeta = $this->getBookMeta($libraryId, $keepBookId);
		$publisher = $keepMeta['publisher'];
		$edition = $keepMeta['edition'];
		$editor = $keepMeta['editor'];
		$isbn = $keepMeta['isbn'];

		foreach ($duplicateBookIds as $dupId) {
			if ($dupId === $keepBookId || $dupId <= 0) {
				continue;
			}
			$dupMeta = $this->getBookMeta($libraryId, $dupId);
			if ($publisher === '' && $dupMeta['publisher'] !== '') {
				$publisher = $dupMeta['publisher'];
			}
			if ($edition === '' && $dupMeta['edition'] !== '') {
				$edition = $dupMeta['edition'];
			}
			if ($editor === '' && $dupMeta['editor'] !== '') {
				$editor = $dupMeta['editor'];
			}
			if ($isbn === '' && $dupMeta['isbn'] !== '') {
				$isbn = $dupMeta['isbn'];
			}
			$this->deleteForBook($dupId);
		}

		$this->setBookMeta($libraryId, $keepBookId, [
			'publisher' => $publisher,
			'edition' => $edition,
			'editor' => $editor,
			'isbn' => $isbn,
		]);
	}

	/**
	 * Finds `sheetmusic_book_meta` row IDs whose `book_id` no longer exists as a book entity in the library.
	 *
	 * @return list<int>
	 */
	public function findOrphanBookMeta(int $libraryId): array {
		$rows = $this->db->executeQuery(
			'SELECT bm.id FROM *PREFIX*sheetmusic_book_meta bm '
			. 'LEFT JOIN *PREFIX*sheetmusic_entities e ON e.id = bm.book_id AND e.library_id = bm.library_id AND e.type = ? '
			. 'WHERE bm.library_id = ? AND e.id IS NULL',
			['book', $libraryId],
		)->fetchFirstColumn();

		return array_values(array_map('intval', $rows));
	}

	/**
	 * Removes orphaned `sheetmusic_book_meta` rows for the given library.
	 */
	public function removeOrphanBookMeta(int $libraryId): int {
		$orphanIds = $this->findOrphanBookMeta($libraryId);
		if ($orphanIds === []) {
			return 0;
		}
		$qb = $this->db->getQueryBuilder();
		return (int)$qb->delete(self::TABLE_NAME)
			->where($qb->expr()->in('id', $qb->createNamedParameter($orphanIds, IQueryBuilder::PARAM_INT_ARRAY)))
			->executeStatement();
	}
}
