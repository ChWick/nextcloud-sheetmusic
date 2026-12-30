<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace Service;

use OCA\SheetMusic\Service\BookMetadataStore;
use OCA\SheetMusic\Service\IntegrityIssue;
use OCA\SheetMusic\Service\LibraryIntegrityFixer;
use OCA\SheetMusic\Service\LibraryIntegrityService;
use OCA\SheetMusic\Service\LibraryOrphanScanner;
use OCA\SheetMusic\Service\LibraryService;
use OCA\SheetMusic\Service\WorkMetadataStore;
use OCA\SheetMusic\Util\SongReferenceLinks;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use TestSupport\RealMobileSheetsTestTrait;

final class BookIntegrityAuditTest extends TestCase {
	use RealMobileSheetsTestTrait;

	protected function setUp(): void {
		parent::setUp();
		$this->setUpRealMobileSheetsEnvironment();
	}

	protected function tearDown(): void {
		$this->tearDownRealMobileSheetsEnvironment();
		parent::tearDown();
	}

	private function createIntegrityPair(): array {
		$logger = new NullLogger();
		$libraryService = new LibraryService($this->libraryMapper, $this->rootFolder, $logger);
		$fileManager = new \OCA\SheetMusic\Service\FileManager(
			$this->libraryMapper,
			$this->rootFolder,
			$this->pathResolver,
			$logger,
			$libraryService,
			$this->songFileMapper,
			$this->songMapper,
		);
		$workMetaStore = new WorkMetadataStore($this->dbConn);
		$bookMetaStore = new BookMetadataStore($this->dbConn);
		$orphanScanner = new LibraryOrphanScanner($fileManager, $this->rootFolder, $this->pathResolver);
		$fixer = new LibraryIntegrityFixer(
			$libraryService,
			$fileManager,
			$this->rootFolder,
			$this->pathResolver,
			$logger,
			$this->entityMapper,
			$this->songMapper,
			$this->songFileMapper,
			$this->libraryMapper,
			$this->attributeMapper,
			$orphanScanner,
			null,
			$workMetaStore,
			$bookMetaStore,
		);
		$service = new LibraryIntegrityService(
			$libraryService,
			$fileManager,
			$this->rootFolder,
			$this->pathResolver,
			$logger,
			$this->entityMapper,
			$this->songMapper,
			$this->songFileMapper,
			$this->libraryMapper,
			$this->attributeMapper,
			$orphanScanner,
			$fixer,
			$workMetaStore,
			$bookMetaStore,
		);
		$fixer->setIntegrityService($service);

		return [$service, $fixer, $bookMetaStore];
	}

	public function testAuditDetectsAndFixesBookPublisherDuplicationPromotionAndOrphanMeta(): void {
		$lib = $this->createTestLibrary('/BookIntegrityTest_' . bin2hex(random_bytes(4)));
		$libId = (int)$lib->id;
		[$service, $fixer, $bookMetaStore] = $this->createIntegrityPair();

		// 1. Book WITH publisher -> song duplicating it should be flagged & cleared on fix
		$realBook = $this->insertTestEntity($libId, 'book', 'Real Book Vol. 1');
		$bookMetaStore->setBookMeta($libId, (int)$realBook->id, ['publisher' => 'Hal Leonard', 'edition' => '6th Ed.']);

		$songDup = $this->insertTestSong($libId, 'Autumn Leaves');
		$this->attachTestFileToSong($songDup, 'autumn.pdf');
		$this->entityMapper->linkSongEntity((int)$songDup->id, (int)$realBook->id, '36', updateEntryNumber: true);
		$this->attributeMapper->setAttribute((int)$songDup->id, SongReferenceLinks::ATTR_PUBLISHER, 'hal leonard');

		// Song with a DIFFERENT publisher in the same book must NOT be flagged
		$songDifferentPub = $this->insertTestSong($libId, 'All The Things You Are');
		$this->attachTestFileToSong($songDifferentPub, 'allthings.pdf');
		$this->entityMapper->linkSongEntity((int)$songDifferentPub->id, (int)$realBook->id, '19', updateEntryNumber: true);
		$this->attributeMapper->setAttribute((int)$songDifferentPub->id, SongReferenceLinks::ATTR_PUBLISHER, 'Edition Peters');

		// 2. Book WITHOUT publisher where 2 songs share the same uniform publisher -> promote to book
		$hymnal = $this->insertTestEntity($libId, 'book', 'Gotteslob');
		$hymn1 = $this->insertTestSong($libId, 'Lobe den Herren');
		$this->attachTestFileToSong($hymn1, 'hymn1.pdf');
		$this->entityMapper->linkSongEntity((int)$hymn1->id, (int)$hymnal->id, '392', updateEntryNumber: true);
		$this->attributeMapper->setAttribute((int)$hymn1->id, SongReferenceLinks::ATTR_PUBLISHER, 'Katholisches Bibelwerk');

		$hymn2 = $this->insertTestSong($libId, 'Großer Gott');
		$this->attachTestFileToSong($hymn2, 'hymn2.pdf');
		$this->entityMapper->linkSongEntity((int)$hymn2->id, (int)$hymnal->id, '380', updateEntryNumber: true);
		$this->attributeMapper->setAttribute((int)$hymn2->id, SongReferenceLinks::ATTR_PUBLISHER, 'Katholisches Bibelwerk');

		// 3. Orphan book_meta row referencing a deleted/nonexistent book_id
		$this->dbConn->executeStatement(
			'INSERT INTO *PREFIX*sheetmusic_book_meta (library_id, book_id, publisher, edition, editor, isbn, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
			[$libId, 888888, 'Ghost Publisher', '', '', '', time()],
		);

		$bookIssueTypes = [
			IntegrityIssue::TYPE_BOOK_PUBLISHER_DUPLICATION,
			IntegrityIssue::TYPE_ORPHAN_BOOK_META,
		];
		$issues = array_values(array_filter(
			$service->checkIntegrity($libId, 'admin'),
			static fn (IntegrityIssue $i): bool => in_array($i->type, $bookIssueTypes, true),
		));

		self::assertCount(3, $issues);

		$dupIssues = array_values(array_filter(
			$issues,
			static fn (IntegrityIssue $i): bool => $i->type === IntegrityIssue::TYPE_BOOK_PUBLISHER_DUPLICATION,
		));
		self::assertCount(2, $dupIssues);
		$clearIssue = array_values(array_filter($dupIssues, static fn (IntegrityIssue $i): bool => ($i->details['action'] ?? '') === 'clear_song_duplicate'));
		$promoteIssue = array_values(array_filter($dupIssues, static fn (IntegrityIssue $i): bool => ($i->details['action'] ?? '') === 'promote_to_book'));
		self::assertCount(1, $clearIssue);
		self::assertSame((int)$songDup->id, $clearIssue[0]->songId);
		self::assertCount(1, $promoteIssue);
		self::assertSame((int)$hymnal->id, $promoteIssue[0]->details['bookId']);

		$orphanIssues = array_values(array_filter(
			$issues,
			static fn (IntegrityIssue $i): bool => $i->type === IntegrityIssue::TYPE_ORPHAN_BOOK_META,
		));
		self::assertCount(1, $orphanIssues);

		// Auto-fix all book publisher duplications and orphan book metadata
		$resDup = $fixer->fixAllIssues($libId, 'admin', IntegrityIssue::TYPE_BOOK_PUBLISHER_DUPLICATION);
		self::assertTrue($resDup['success']);
		self::assertSame(2, $resDup['fixedCount']);

		$resOrphan = $fixer->fixIssue($libId, 'admin', IntegrityIssue::TYPE_ORPHAN_BOOK_META);
		self::assertTrue($resOrphan['success']);

		// Verify DB state after auto-fix
		self::assertNull($this->attributeMapper->findForSong((int)$songDup->id, SongReferenceLinks::ATTR_PUBLISHER));
		self::assertSame('Edition Peters', $this->attributeMapper->findForSong((int)$songDifferentPub->id, SongReferenceLinks::ATTR_PUBLISHER));
		self::assertSame('Katholisches Bibelwerk', $bookMetaStore->getBookMeta($libId, (int)$hymnal->id)['publisher']);
		self::assertNull($this->attributeMapper->findForSong((int)$hymn1->id, SongReferenceLinks::ATTR_PUBLISHER));
		self::assertNull($this->attributeMapper->findForSong((int)$hymn2->id, SongReferenceLinks::ATTR_PUBLISHER));
		self::assertSame([], $bookMetaStore->findOrphanBookMeta($libId));

		// Re-audit must report 0 remaining book integrity issues
		$remaining = array_values(array_filter(
			$service->checkIntegrity($libId, 'admin'),
			static fn (IntegrityIssue $i): bool => in_array($i->type, $bookIssueTypes, true),
		));
		self::assertCount(0, $remaining);
	}
}
