<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace Service;

use OCA\SheetMusic\Service\EntityService;
use OCA\SheetMusic\Service\IntegrityIssue;
use OCA\SheetMusic\Service\LibraryIntegrityFixer;
use OCA\SheetMusic\Service\LibraryIntegrityService;
use OCA\SheetMusic\Service\LibraryOrphanScanner;
use OCA\SheetMusic\Service\LibraryService;
use OCA\SheetMusic\Service\WorkMetadataStore;
use OCP\IUser;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use TestSupport\RealMobileSheetsTestTrait;

final class WorkIntegrityAuditTest extends TestCase {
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
		);
		$fixer->setIntegrityService($service);

		return [$service, $fixer, $workMetaStore, $libraryService];
	}

	public function testAuditDetectsAndFixesWorkComposerMismatchMixedComposersCatalogDuplicationAndOrphans(): void {
		$lib = $this->createTestLibrary('/WorkIntegrityTest_' . bin2hex(random_bytes(4)));
		$libId = (int)$lib->id;
		[$service, $fixer, $workMetaStore] = $this->createIntegrityPair();

		$mozart = $this->insertTestEntity($libId, 'composer', 'W. A. Mozart');
		$rossini = $this->insertTestEntity($libId, 'composer', 'Gioachino Rossini');
		$elton = $this->insertTestEntity($libId, 'composer', 'Elton John');
		$bowie = $this->insertTestEntity($libId, 'composer', 'David Bowie');

		// 1. Single-composer work with K. 620
		$opera = $this->insertTestEntity($libId, 'work', 'Die Zauberflöte');
		$workMetaStore->setWorkMeta($libId, (int)$opera->id, [
			'workType' => 'opera',
			'catalogNumber' => 'K. 620',
			'composerIds' => [(int)$mozart->id],
		]);

		// Song A: missing composer (fixable!) + duplicates K. 620 (fixable!)
		$songMissingComp = $this->insertTestSong($libId, 'Der Hölle Rache');
		$songMissingComp->catalogNumber = 'K. 620';
		$this->songMapper->update($songMissingComp);
		$this->attachTestFileToSong($songMissingComp, 'aria1.pdf');
		$this->entityMapper->linkSongEntity((int)$songMissingComp->id, (int)$opera->id, 'Act II, No. 14', updateEntryNumber: true);

		// Song B: intentional different composer (guest aria -> warning, NOT auto-fixable!)
		$songGuestAria = $this->insertTestSong($libId, 'Guest Aria');
		$this->attachTestFileToSong($songGuestAria, 'aria2.pdf');
		$this->entityMapper->linkSongEntity((int)$songGuestAria->id, (int)$opera->id);
		$this->entityMapper->linkSongEntity((int)$songGuestAria->id, (int)$rossini->id);

		// 2. Multi-composer work mistakenly given BOTH composers on work_composers
		$jukebox = $this->insertTestEntity($libId, 'work', 'Moulin Rouge!');
		$workMetaStore->setWorkMeta($libId, (int)$jukebox->id, [
			'workType' => 'musical',
			'composerIds' => [(int)$elton->id, (int)$bowie->id],
		]);
		$jSong1 = $this->insertTestSong($libId, 'Your Song');
		$jSong2 = $this->insertTestSong($libId, 'Heroes');
		$this->attachTestFileToSong($jSong1, 'j1.pdf');
		$this->attachTestFileToSong($jSong2, 'j2.pdf');
		$this->entityMapper->linkSongEntity((int)$jSong1->id, (int)$jukebox->id);
		$this->entityMapper->linkSongEntity((int)$jSong2->id, (int)$jukebox->id);
		$this->entityMapper->linkSongEntity((int)$jSong1->id, (int)$elton->id);
		$this->entityMapper->linkSongEntity((int)$jSong2->id, (int)$bowie->id);

		// 3. Work missing opus while both songs repeat "Op. 89"
		$cycle = $this->insertTestEntity($libId, 'work', 'Winterreise');
		$cSong1 = $this->insertTestSong($libId, 'Gute Nacht');
		$cSong1->opus = 'Op. 89';
		$this->songMapper->update($cSong1);
		$cSong2 = $this->insertTestSong($libId, 'Die Wetterfahne');
		$cSong2->opus = 'Op. 89';
		$this->songMapper->update($cSong2);
		$this->attachTestFileToSong($cSong1, 'c1.pdf');
		$this->attachTestFileToSong($cSong2, 'c2.pdf');
		$this->entityMapper->linkSongEntity((int)$cSong1->id, (int)$cycle->id);
		$this->entityMapper->linkSongEntity((int)$cSong2->id, (int)$cycle->id);

		// 4. Orphan work_meta row
		$workMetaStore->setWorkMeta($libId, 777777, ['workType' => 'opera', 'composerIds' => [666666]]);

		$issues = $service->checkIntegrity($libId, 'admin', autoMatchOrphans: false);

		$byType = [];
		foreach ($issues as $issue) {
			$byType[$issue->type][] = $issue;
		}

		// Verify all 4 issue types detected accurately
		self::assertCount(2, $byType[IntegrityIssue::TYPE_WORK_COMPOSER_MISMATCH] ?? []);
		$missingCompIssue = null;
		$guestAriaIssue = null;
		foreach ($byType[IntegrityIssue::TYPE_WORK_COMPOSER_MISMATCH] as $iss) {
			if ($iss->songId === (int)$songMissingComp->id) {
				$missingCompIssue = $iss;
			} elseif ($iss->songId === (int)$songGuestAria->id) {
				$guestAriaIssue = $iss;
			}
		}
		self::assertNotNull($missingCompIssue);
		self::assertTrue($missingCompIssue->fixable);
		self::assertNotNull($guestAriaIssue);
		self::assertFalse($guestAriaIssue->fixable);

		self::assertCount(1, $byType[IntegrityIssue::TYPE_WORK_MIXED_COMPOSERS] ?? []);
		self::assertTrue($byType[IntegrityIssue::TYPE_WORK_MIXED_COMPOSERS][0]->fixable);

		self::assertCount(2, $byType[IntegrityIssue::TYPE_WORK_CATALOG_DUPLICATION] ?? []);
		self::assertCount(1, $byType[IntegrityIssue::TYPE_ORPHAN_WORK_META] ?? []);

		// Verify DTO hydration includes work meta + partNumber
		$user = $this->createMock(IUser::class);
		$user->method('getUID')->willReturn('admin');
		$libData = $this->songMapper->findLibraryData($libId, $user);
		$hydratedSongA = array_values(array_filter($libData->songs, fn ($s) => $s->id === (int)$songMissingComp->id))[0];
		self::assertSame('Act II, No. 14', $hydratedSongA->works[0]->partNumber);
		self::assertSame('K. 620', $hydratedSongA->works[0]->catalogNumber);
		self::assertSame([(int)$mozart->id], $hydratedSongA->works[0]->composerIds);

		// Run Fix All — fixes all fixable issues without touching intentional guest aria
		$fixRes = $fixer->fixAllIssues($libId, 'admin');
		self::assertTrue($fixRes['success']);
		self::assertGreaterThanOrEqual(5, $fixRes['fixedCount']);

		// Verify fixes took effect
		self::assertSame([(int)$mozart->id], $this->entityMapper->findEntityIdsForSong((int)$songMissingComp->id, 'composer'));
		self::assertSame([(int)$rossini->id], $this->entityMapper->findEntityIdsForSong((int)$songGuestAria->id, 'composer'));
		self::assertNull($this->songMapper->findById((int)$songMissingComp->id)?->catalogNumber);
		self::assertSame([], $workMetaStore->getWorkMeta($libId, (int)$jukebox->id)['composerIds']);
		self::assertSame('Op. 89', $workMetaStore->getWorkMeta($libId, (int)$cycle->id)['opus']);
		self::assertNull($this->songMapper->findById((int)$cSong1->id)?->opus);
		self::assertNull($this->songMapper->findById((int)$cSong2->id)?->opus);
		self::assertSame(['metaIds' => [], 'composerLinkIds' => []], $workMetaStore->findOrphanWorkMeta($libId));

		// Re-audit: only the intentional non-fixable guest aria mismatch remains among work integrity issues
		$workTypes = [
			IntegrityIssue::TYPE_WORK_COMPOSER_MISMATCH,
			IntegrityIssue::TYPE_WORK_MIXED_COMPOSERS,
			IntegrityIssue::TYPE_WORK_CATALOG_DUPLICATION,
			IntegrityIssue::TYPE_ORPHAN_WORK_META,
		];
		$remaining = array_values(array_filter(
			$service->checkIntegrity($libId, 'admin', autoMatchOrphans: false),
			static fn (IntegrityIssue $i): bool => in_array($i->type, $workTypes, true),
		));
		self::assertCount(1, $remaining);
		self::assertSame(IntegrityIssue::TYPE_WORK_COMPOSER_MISMATCH, $remaining[0]->type);
		self::assertSame((int)$songGuestAria->id, $remaining[0]->songId);
	}

	public function testEntityServiceUpdateWorkMetaOptionallySyncsSongComposers(): void {
		$lib = $this->createTestLibrary('/WorkMetaSyncTest_' . bin2hex(random_bytes(4)));
		$libId = (int)$lib->id;
		$logger = new NullLogger();
		$libraryService = new LibraryService($this->libraryMapper, $this->rootFolder, $logger);
		$workMetaStore = new WorkMetadataStore($this->dbConn);
		$entityService = new EntityService(
			$libraryService,
			$logger,
			$this->entityMapper,
			$this->songMapper,
			$this->libraryMapper,
			null,
			null,
			null,
			$workMetaStore,
		);

		$user = $this->createMock(IUser::class);
		$user->method('getUID')->willReturn('admin');

		$bizet = $this->insertTestEntity($libId, 'composer', 'Georges Bizet');
		$carmen = $this->insertTestEntity($libId, 'work', 'Carmen');
		$habanera = $this->insertTestSong($libId, 'Habanera');
		$this->entityMapper->linkSongEntity((int)$habanera->id, (int)$carmen->id);

		$data = $entityService->updateWorkMeta($user, $libId, (int)$carmen->id, [
			'workType' => 'opera',
			'opus' => '',
			'catalogNumber' => 'WD 31',
			'altTitles' => 'Carmen Opera',
			'composerIds' => [(int)$bizet->id],
		], syncSongComposers: true);

		self::assertNotNull($data);
		self::assertSame([(int)$bizet->id], $this->entityMapper->findEntityIdsForSong((int)$habanera->id, 'composer'));
		$hydratedWork = array_values(array_filter($data->works, fn ($w) => $w->id === (int)$carmen->id))[0];
		self::assertSame('opera', $hydratedWork->workType);
		self::assertSame('WD 31', $hydratedWork->catalogNumber);
		self::assertSame([(int)$bizet->id], $hydratedWork->composerIds);
	}

	public function testSongServicePersistsUpdatesAndClearsWorkPartNumbers(): void {
		$lib = $this->createTestLibrary('/WorkPartNumTest_' . bin2hex(random_bytes(4)));
		$libId = (int)$lib->id;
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
		$songFileService = new \OCA\SheetMusic\Service\SongFileService(
			$libraryService,
			$fileManager,
			$this->rootFolder,
			$logger,
			$this->songFileMapper,
			$this->songMapper,
			$this->libraryMapper,
		);
		$songService = new \OCA\SheetMusic\Service\SongService(
			$libraryService,
			$songFileService,
			$fileManager,
			$logger,
			$this->songMapper,
			$this->entityMapper,
			$this->songFileMapper,
			$this->libraryMapper,
			$this->rootFolder,
		);

		$user = $this->createMock(IUser::class);
		$user->method('getUID')->willReturn('admin');

		$schubert = $this->insertTestEntity($libId, 'composer', 'Franz Schubert');
		$winterreise = $this->insertTestEntity($libId, 'work', 'Winterreise');
		(new WorkMetadataStore($this->dbConn))->setWorkMeta($libId, (int)$winterreise->id, [
			'workType' => 'song_cycle',
			'opus' => 'Op. 89',
			'catalogNumber' => 'D. 911',
			'composerIds' => [(int)$schubert->id],
		]);

		// Create song with work + workNumbers
		$createdData = $songService->createSong(
			user: $user,
			libraryId: $libId,
			title: 'Gute Nacht',
			composerIds: [(int)$schubert->id],
			workIds: [(int)$winterreise->id],
			workNumbers: [(int)$winterreise->id => 'No. 1'],
		);
		self::assertNotNull($createdData);
		$songId = (int)$createdData->createdSongId;
		self::assertGreaterThan(0, $songId);

		// Verify single-song hydration and library hydration both carry work meta + partNumber
		$single = $this->songMapper->findSong($songId, $user);
		self::assertNotNull($single);
		self::assertSame('No. 1', $single->works[0]->partNumber);
		self::assertSame('Op. 89', $single->works[0]->opus);
		self::assertSame('D. 911', $single->works[0]->catalogNumber);

		// Update partNumber to No. 2, then clear to empty
		$songService->updateSong(
			user: $user,
			songId: $songId,
			libraryId: $libId,
			title: 'Gute Nacht',
			composerIds: [(int)$schubert->id],
			workIds: [(int)$winterreise->id],
			workNumbers: [(int)$winterreise->id => 'No. 2'],
		);
		self::assertSame('No. 2', $this->songMapper->findSong($songId, $user)?->works[0]->partNumber);

		$songService->updateSong(
			user: $user,
			songId: $songId,
			libraryId: $libId,
			title: 'Gute Nacht',
			composerIds: [(int)$schubert->id],
			workIds: [(int)$winterreise->id],
			workNumbers: [],
		);
		self::assertNull($this->songMapper->findSong($songId, $user)?->works[0]->partNumber);
	}
}
