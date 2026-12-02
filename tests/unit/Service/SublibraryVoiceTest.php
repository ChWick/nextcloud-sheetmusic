<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace Service;

use OCA\SheetMusic\Db\InternalSongFile;
use OCA\SheetMusic\Db\SublibraryMapper;
use OCA\SheetMusic\Service\LibraryShareService;
use OCA\SheetMusic\Service\SetlistService;
use OCA\SheetMusic\Service\SublibraryService;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use TestSupport\RealMobileSheetsTestTrait;

final class SublibraryVoiceTest extends TestCase {
	use RealMobileSheetsTestTrait;

	private SublibraryService $sublibraryService;
	private int $testLibId;

	protected function setUp(): void {
		parent::setUp();
		$this->setUpRealMobileSheetsEnvironment();
		$sublibraryMapper = new SublibraryMapper($this->dbConn);
		$this->sublibraryService = new SublibraryService($sublibraryMapper, $this->entityMapper, $this->dbConn);

		$lib = $this->createTestLibrary('/SublibVoiceTest/scores.db');
		$this->testLibId = (int)$lib->id;
	}

	protected function tearDown(): void {
		$this->cleanupLibraryData($this->testLibId);
		$this->tearDownRealMobileSheetsEnvironment();
		parent::tearDown();
	}

	public function testPerFileMultiVoiceSublibraryPrioritizesAndStrictlyFiltersFiles(): void {
		$voiceAlto = $this->insertTestEntity($this->testLibId, 'voice', 'Alto');
		$voiceTenor = $this->insertTestEntity($this->testLibId, 'voice', 'Tenor');

		$song1 = $this->insertTestSong($this->testLibId, 'Choral Anthem');
		$globalScore = $this->attachTestFileToSong($song1, 'full_score.pdf');
		$tenorScore = $this->attachTestFileToSong($song1, 'tenor.pdf');
		$this->songFileMapper->setFileVoices((int)$tenorScore->id, [(int)$voiceTenor->id]);
		$altoTenorScore = $this->attachTestFileToSong($song1, 'alto_tenor.pdf');
		$this->songFileMapper->setFileVoices((int)$altoTenorScore->id, [(int)$voiceAlto->id, (int)$voiceTenor->id]);

		$song2 = $this->insertTestSong($this->testLibId, 'Tenor Solo');
		$soloFile = $this->attachTestFileToSong($song2, 'solo_tenor.pdf');
		$this->songFileMapper->setFileVoices((int)$soloFile->id, [(int)$voiceTenor->id]);

		// Non-strict Alto sublibrary: matches song1 (not song2), puts Alto file FIRST ahead of Global & Tenor
		$subAlto = $this->sublibraryService->createSublibrary($this->testLibId, 'Alto Book', 'alto-book', [
			'voice' => ['Alto'],
		]);
		$matches = $this->sublibraryService->getMatchingSongIds($subAlto);
		self::assertArrayHasKey((int)$song1->id, $matches);
		self::assertArrayNotHasKey((int)$song2->id, $matches);

		$data = $this->songMapper->findLibraryData($this->testLibId, null, null, null, $subAlto);
		self::assertCount(1, $data->songs);
		self::assertCount(3, $data->songs[0]->files);
		self::assertSame((int)$altoTenorScore->id, $data->songs[0]->files[0]->id);

		// Strict Alto sublibrary: hides Tenor-only file, keeps Alto+Tenor file and Global file
		$subAltoStrict = $this->sublibraryService->createSublibrary($this->testLibId, 'Alto Strict', 'alto-strict', [
			'voice' => ['Alto'],
			'strictVoiceFiles' => true,
		]);
		$strictData = $this->songMapper->findLibraryData($this->testLibId, null, null, null, $subAltoStrict);
		self::assertCount(1, $strictData->songs);
		$returnedIds = array_map(static fn ($f): int => $f->id, $strictData->songs[0]->files);
		self::assertSame([(int)$altoTenorScore->id, (int)$globalScore->id], $returnedIds);
	}

	public function testSetlistServiceFiltersSetlistItemsForSharedSublibrary(): void {
		$voiceAlto = $this->insertTestEntity($this->testLibId, 'voice', 'Alto');
		$voiceBass = $this->insertTestEntity($this->testLibId, 'voice', 'Bass');

		$songAlto = $this->insertTestSong($this->testLibId, 'Alto Piece');
		$fAlto = $this->attachTestFileToSong($songAlto, 'alto.pdf');
		$this->songFileMapper->setFileVoices((int)$fAlto->id, [(int)$voiceAlto->id]);

		$songBass = $this->insertTestSong($this->testLibId, 'Bass Piece');
		$fBass = $this->attachTestFileToSong($songBass, 'bass.pdf');
		$this->songFileMapper->setFileVoices((int)$fBass->id, [(int)$voiceBass->id]);

		$subAlto = $this->sublibraryService->createSublibrary($this->testLibId, 'Alto Only', 'alto-only', [
			'voice' => ['Alto'],
		]);

		$user = $this->userManager->get('admin');
		self::assertNotNull($user);

		$setlistService = new SetlistService(
			$this->libraryMapper,
			$this->entityMapper,
			$this->setlistItemMapper,
			$this->songMapper,
			$this->bookmarkMapper,
			new NullLogger(),
			null,
			null,
			$this->rootFolder,
			$this->sublibraryService,
		);

		$setlist = $setlistService->createSetlist($user, $this->testLibId, 'Sunday Concert');
		self::assertNotNull($setlist);
		$setlistService->addItem($user, $this->testLibId, (int)$setlist->id, (int)$songAlto->id, null, 0, (int)$fAlto->id);
		$setlistService->addItem($user, $this->testLibId, (int)$setlist->id, (int)$songBass->id, null, 1, (int)$fBass->id);

		$virtualLibId = LibraryShareService::SUBLIBRARY_ID_OFFSET + (int)$subAlto->id;
		$filteredSetlist = $setlistService->getSetlistForPublicToken($virtualLibId, (int)$setlist->id);
		self::assertNotNull($filteredSetlist);
		self::assertCount(1, $filteredSetlist['items']);
		self::assertSame((int)$songAlto->id, $filteredSetlist['items'][0]->songId);
		self::assertSame((int)$fAlto->id, $filteredSetlist['items'][0]->preferredFileId);

		$allSetlists = $setlistService->getSetlistsForPublicToken($virtualLibId);
		self::assertCount(1, $allSetlists);
		self::assertSame(1, $allSetlists[0]['itemCount']);
	}
}
