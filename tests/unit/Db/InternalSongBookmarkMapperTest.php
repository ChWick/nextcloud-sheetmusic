<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace Db;

use OCA\SheetMusic\Db\InternalSong;
use PHPUnit\Framework\TestCase;
use TestSupport\RealMobileSheetsTestTrait;

final class InternalSongBookmarkMapperTest extends TestCase {
	use RealMobileSheetsTestTrait;

	private int $libraryId;
	private InternalSong $song;

	protected function setUp(): void {
		parent::setUp();
		$this->setUpRealMobileSheetsEnvironment();
		$library = $this->createTestLibrary('BookmarkMapper Test Lib');
		$this->libraryId = (int)$library->id;
		$this->song = $this->songMapper->insert(new InternalSong(
			id: null,
			uuid: 'bm-test-song-uuid',
			libraryId: $this->libraryId,
			title: 'Sonata in C Major',
		));
	}

	protected function tearDown(): void {
		$this->tearDownRealMobileSheetsEnvironment();
		parent::tearDown();
	}

	public function testSetBookmarksAndFindForSong(): void {
		$songId = (int)$this->song->id;

		self::assertEmpty($this->bookmarkMapper->findForSong($songId));

		$bookmarksData = [
			[
				'name' => 'I. Allegro',
				'pageNum' => 1,
				'endPage' => 4,
				'position' => 0,
			],
			[
				'name' => 'II. Andante',
				'pageNum' => 5,
				'endPage' => 8,
				'position' => 1,
			],
			[
				'name' => 'III. Rondo',
				'pageNum' => 9,
				'endPage' => 12,
				'position' => 2,
			],
		];

		$this->bookmarkMapper->setBookmarksForSong($songId, $bookmarksData);

		$bms = $this->bookmarkMapper->findForSong($songId);
		self::assertCount(3, $bms);
		self::assertSame('I. Allegro', $bms[0]->name);
		self::assertSame(1, $bms[0]->pageNum);
		self::assertSame(4, $bms[0]->endPage);
		self::assertSame(0, $bms[0]->position);

		self::assertSame('II. Andante', $bms[1]->name);
		self::assertSame(5, $bms[1]->pageNum);
		self::assertSame(8, $bms[1]->endPage);

		self::assertSame('III. Rondo', $bms[2]->name);
		self::assertSame(9, $bms[2]->pageNum);
		self::assertSame(12, $bms[2]->endPage);
	}

	public function testUpdateReplacesExistingBookmarks(): void {
		$songId = (int)$this->song->id;

		$this->bookmarkMapper->setBookmarksForSong($songId, [
			['name' => 'Old Movement', 'pageNum' => 1, 'endPage' => 2],
		]);
		self::assertCount(1, $this->bookmarkMapper->findForSong($songId));

		$this->bookmarkMapper->setBookmarksForSong($songId, [
			['name' => 'New Movement 1', 'pageNum' => 1, 'endPage' => 3],
			['name' => 'New Movement 2', 'pageNum' => 4, 'endPage' => 6],
		]);
		$bms = $this->bookmarkMapper->findForSong($songId);
		self::assertCount(2, $bms);
		self::assertSame('New Movement 1', $bms[0]->name);
		self::assertSame('New Movement 2', $bms[1]->name);
	}

	public function testFindForSongsAndFindAllForLibrary(): void {
		$song1Id = (int)$this->song->id;
		$song2 = $this->songMapper->insert(new InternalSong(
			id: null,
			uuid: 'bm-test-song-2-uuid',
			libraryId: $this->libraryId,
			title: 'Symphony No. 5',
		));
		$song2Id = (int)$song2->id;

		$this->bookmarkMapper->setBookmarksForSong($song1Id, [
			['name' => 'Song 1 Mvt 1', 'pageNum' => 1, 'endPage' => 5],
		]);
		$this->bookmarkMapper->setBookmarksForSong($song2Id, [
			['name' => 'Song 2 Mvt 1', 'pageNum' => 1, 'endPage' => 10],
			['name' => 'Song 2 Mvt 2', 'pageNum' => 11, 'endPage' => 20],
		]);

		$grouped = $this->bookmarkMapper->findForSongs([$song1Id, $song2Id]);
		self::assertCount(1, $grouped[$song1Id]);
		self::assertCount(2, $grouped[$song2Id]);

		$libBookmarks = $this->bookmarkMapper->findAllForLibrary($this->libraryId);
		self::assertArrayHasKey($song1Id, $libBookmarks);
		self::assertArrayHasKey($song2Id, $libBookmarks);
		self::assertCount(1, $libBookmarks[$song1Id]);
		self::assertCount(2, $libBookmarks[$song2Id]);
	}

	public function testDeleteForSong(): void {
		$songId = (int)$this->song->id;
		$this->bookmarkMapper->setBookmarksForSong($songId, [
			['name' => 'Movement to Delete', 'pageNum' => 1],
		]);
		self::assertCount(1, $this->bookmarkMapper->findForSong($songId));

		$this->bookmarkMapper->deleteForSong($songId);
		self::assertEmpty($this->bookmarkMapper->findForSong($songId));
	}

	public function testEmptyNamesAndSanitization(): void {
		$songId = (int)$this->song->id;
		$this->bookmarkMapper->setBookmarksForSong($songId, [
			['name' => '   ', 'pageNum' => 1],
			['name' => 'Valid Mvt', 'pageNum' => -5, 'endPage' => 2],
		]);

		$bms = $this->bookmarkMapper->findForSong($songId);
		self::assertCount(1, $bms);
		self::assertSame('Valid Mvt', $bms[0]->name);
		self::assertSame(1, $bms[0]->pageNum); // Clamped to 1
		self::assertSame(2, $bms[0]->endPage);
	}

	public function testInsertUpdateAndDelete(): void {
		$songId = (int)$this->song->id;

		$bm = new \OCA\SheetMusic\Db\InternalSongBookmark(
			id: null,
			songId: $songId,
			name: 'Adagio',
			pageNum: 3,
			endPage: 6,
			position: 1,
			showInLibrary: 1,
		);

		$inserted = $this->bookmarkMapper->insert($bm);
		self::assertNotNull($inserted->id);
		self::assertGreaterThan(0, $inserted->id);

		$fetched = $this->bookmarkMapper->findById($inserted->id);
		self::assertNotNull($fetched);
		self::assertSame('Adagio', $fetched->name);
		self::assertSame(3, $fetched->pageNum);

		$fetched->name = 'Adagio maestoso';
		$fetched->pageNum = 4;
		$this->bookmarkMapper->update($fetched);

		$updated = $this->bookmarkMapper->findById($inserted->id);
		self::assertSame('Adagio maestoso', $updated->name);
		self::assertSame(4, $updated->pageNum);

		$this->bookmarkMapper->delete($inserted->id);
		self::assertNull($this->bookmarkMapper->findById($inserted->id));
	}

	public function testSetBookmarksPreservesExistingIds(): void {
		$songId = (int)$this->song->id;

		$this->bookmarkMapper->setBookmarksForSong($songId, [
			['name' => 'Mvt 1', 'pageNum' => 1, 'endPage' => 3],
			['name' => 'Mvt 2', 'pageNum' => 4, 'endPage' => 6],
		]);

		$initial = $this->bookmarkMapper->findForSong($songId);
		self::assertCount(2, $initial);
		$id1 = $initial[0]->id;
		$id2 = $initial[1]->id;

		// Update Mvt 1 by name without id, and add Mvt 3
		$this->bookmarkMapper->setBookmarksForSong($songId, [
			['name' => 'Mvt 1', 'pageNum' => 2, 'endPage' => 4],
			['id' => $id2, 'name' => 'Mvt 2 Renamed', 'pageNum' => 5, 'endPage' => 7],
			['name' => 'Mvt 3', 'pageNum' => 8, 'endPage' => 10],
		]);

		$updated = $this->bookmarkMapper->findForSong($songId);
		self::assertCount(3, $updated);
		self::assertSame($id1, $updated[0]->id);
		self::assertSame(2, $updated[0]->pageNum);
		self::assertSame($id2, $updated[1]->id);
		self::assertSame('Mvt 2 Renamed', $updated[1]->name);
		self::assertNotSame($id1, $updated[2]->id);
		self::assertNotSame($id2, $updated[2]->id);
	}

	public function testPerFileBookmarkPageMappingsRoundTripAndCascade(): void {
		$songId = (int)$this->song->id;

		// Ensure table exists in test DB if running before occ upgrade
		$this->dbConn->executeStatement('
			CREATE TABLE IF NOT EXISTS *PREFIX*sheetmusic_bookmark_pages (
				id INTEGER PRIMARY KEY AUTOINCREMENT,
				bookmark_id INTEGER NOT NULL,
				song_file_id INTEGER NOT NULL,
				page_num INTEGER NOT NULL DEFAULT 1,
				end_page INTEGER DEFAULT NULL,
				created_at INTEGER NOT NULL DEFAULT 0,
				updated_at INTEGER NOT NULL DEFAULT 0
			)
		');

		$this->bookmarkMapper->setBookmarksForSong($songId, [
			[
				'name' => 'II. Andante',
				'pageNum' => 5,
				'endPage' => 8,
				'filePages' => [
					101 => ['pageNum' => 5, 'endPage' => 8],
					102 => ['pageNum' => 2, 'endPage' => 3],
				],
			],
		]);

		$bms = $this->bookmarkMapper->findForSong($songId);
		self::assertCount(1, $bms);
		$bmId = (int)$bms[0]->id;
		self::assertSame(['pageNum' => 5, 'endPage' => 8], $bms[0]->filePages[101]);
		self::assertSame(['pageNum' => 2, 'endPage' => 3], $bms[0]->filePages[102]);

		// Updating without filePages preserves existing per-file mappings
		$this->bookmarkMapper->setBookmarksForSong($songId, [
			[
				'id' => $bmId,
				'name' => 'II. Andante (Revised)',
				'pageNum' => 5,
				'endPage' => 8,
			],
		]);
		$afterPreserve = $this->bookmarkMapper->findById($bmId);
		self::assertNotNull($afterPreserve);
		self::assertSame('II. Andante (Revised)', $afterPreserve->name);
		self::assertSame(['pageNum' => 2, 'endPage' => 3], $afterPreserve->filePages[102]);

		// Pinning & unpinning a single file
		$this->bookmarkMapper->setBookmarkPageForFile($bmId, 103, 4, null);
		$afterPin = $this->bookmarkMapper->findById($bmId);
		self::assertSame(['pageNum' => 4, 'endPage' => null], $afterPin?->filePages[103]);

		$this->bookmarkMapper->setBookmarkPageForFile($bmId, 102, null);
		$afterUnpin = $this->bookmarkMapper->findById($bmId);
		self::assertArrayNotHasKey(102, $afterUnpin?->filePages ?? []);
		self::assertArrayHasKey(101, $afterUnpin?->filePages ?? []);

		// Deleting bookmark cleans up its file page rows
		$this->bookmarkMapper->delete($bmId);
		self::assertNull($this->bookmarkMapper->findById($bmId));
	}
}
