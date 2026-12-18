<?php

declare(strict_types=1);

namespace Service;

use OCA\SheetMusic\Db\InternalEntity;
use OCA\SheetMusic\Db\InternalSong;
use OCA\SheetMusic\Db\InternalSongFile;
use OCA\SheetMusic\Db\InternalSongHistory;
use OCA\SheetMusic\Db\InternalSongHistoryMapper;
use OCA\SheetMusic\Db\LibraryData;
use OCA\SheetMusic\Db\SublibraryMapper;
use OCA\SheetMusic\Service\FileManager;
use OCA\SheetMusic\Service\LibraryService;
use OCA\SheetMusic\Service\LibraryShareService;
use OCA\SheetMusic\Service\SongFileService;
use OCA\SheetMusic\Service\SongHistoryService;
use OCA\SheetMusic\Service\SongPathNamingRule;
use OCA\SheetMusic\Service\SongService;
use OCA\SheetMusic\Service\SublibraryService;
use OCP\Files\Folder;
use OCP\IUser;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use TestSupport\RealMobileSheetsTestTrait;

final class SongServiceTest extends TestCase {
	use RealMobileSheetsTestTrait;

	private int $libraryId;
	private IUser $user;
	private SongService $service;
	private SongHistoryService $historyService;
	private SublibraryService $sublibraryService;

	protected function setUp(): void {
		parent::setUp();
		$this->setUpRealMobileSheetsEnvironment();
		$library = $this->createTestLibrary('SongService Test Lib');
		$this->libraryId = (int)$library->id;

		$user = $this->userManager->get($library->userId);
		self::assertNotNull($user);
		$this->user = $user;
		$userFolder = $this->rootFolder->getUserFolder($library->userId);
		if (!$userFolder->nodeExists('SongService Test Lib')) {
			$this->createdUserNodes[] = $userFolder->newFolder('SongService Test Lib');
		}

		$logger = new NullLogger();
		$sublibraryMapper = new SublibraryMapper($this->dbConn);
		$shareService = new LibraryShareService(
			$this->libraryMapper,
			$this->rootFolder,
			null,
			$this->userManager,
			null,
			null,
			$sublibraryMapper,
		);
		$this->sublibraryService = new SublibraryService($sublibraryMapper, $this->entityMapper, $this->dbConn);

		$libraryService = new LibraryService(
			$this->libraryMapper,
			$this->rootFolder,
			$logger,
			exporter: $this->exporter,
			shareService: $shareService,
		);
		$fileManager = new FileManager(
			$this->libraryMapper,
			$this->rootFolder,
			$this->pathResolver,
			$logger,
			$libraryService,
			$this->songFileMapper,
			$this->songMapper,
		);
		$songFileService = new SongFileService(
			$libraryService,
			$fileManager,
			$this->rootFolder,
			$logger,
			$this->songFileMapper,
			$this->songMapper,
			$this->libraryMapper,
			sublibraryService: $this->sublibraryService,
		);
		$integrityService = $this->createLibraryIntegrityService($libraryService);

		$historyMapper = new InternalSongHistoryMapper($this->dbConn);
		$this->historyService = new SongHistoryService(
			$historyMapper,
			$this->songMapper,
			$this->entityMapper,
			$this->songFileMapper,
			$this->libraryMapper,
			$this->dbConn,
			$logger,
		);

		$this->service = new SongService(
			$libraryService,
			$songFileService,
			$fileManager,
			$logger,
			$this->songMapper,
			$this->entityMapper,
			$this->songFileMapper,
			$this->libraryMapper,
			$this->rootFolder,
			$integrityService,
			$this->historyService,
			$this->bookmarkMapper,
			sublibraryService: $this->sublibraryService,
			internalSongAttributeMapper: $this->attributeMapper,
		);
	}

	protected function tearDown(): void {
		$this->tearDownRealMobileSheetsEnvironment();
		parent::tearDown();
	}

	public function testGetSongsReturnsLibraryData(): void {
		$this->songMapper->insert(new InternalSong(
			id: null,
			uuid: 's1-uuid',
			libraryId: $this->libraryId,
			title: 'Song One',
		));

		$data = $this->service->getSongs($this->user, $this->libraryId);
		self::assertNotNull($data);
		self::assertCount(1, $data->songs);
		self::assertSame('Song One', $data->songs[0]->title);
	}

	public function testCreateSongReturnsCreatedIdAndData(): void {
		$book = $this->entityMapper->insert(new InternalEntity(
			id: null,
			uuid: InternalEntity::generateUuid(),
			libraryId: $this->libraryId,
			type: 'book',
			name: 'Real Book',
		));
		$res = $this->service->createSong(
			$this->user,
			$this->libraryId,
			'Take Five',
			bookIds: [(int)$book->id],
			opus: 'Op. 27 No. 2',
			catalogNumber: 'BWV 565',
			bookNumbers: [(int)$book->id => '88'],
		);

		self::assertNotNull($res);
		$createdId = $res->createdSongId;
		self::assertNotNull($createdId);
		self::assertGreaterThan(0, $createdId);

		$savedSong = $this->songMapper->findById($createdId);
		self::assertNotNull($savedSong);
		self::assertSame('Take Five', $savedSong->title);
		self::assertSame('Op. 27 No. 2', $savedSong->opus);
		self::assertSame('BWV 565', $savedSong->catalogNumber);
		self::assertSame('88', $savedSong->songNumber);
		self::assertSame([(int)$book->id => '88'], $this->entityMapper->findBookNumbersForSong($createdId));
	}

	public function testCreateSongWithBookmarksAndMovements(): void {
		$res = $this->service->createSong(
			$this->user,
			$this->libraryId,
			'Moonlight Sonata',
			bookmarks: [
				['name' => 'I. Adagio sostenuto', 'pageNum' => 1, 'endPage' => 4],
				['name' => 'II. Allegretto', 'pageNum' => 5, 'endPage' => 7],
				['name' => 'III. Presto agitato', 'pageNum' => 8, 'endPage' => 15],
			],
		);

		self::assertNotNull($res);
		$createdId = $res->createdSongId;
		self::assertNotNull($createdId);

		$bms = $this->bookmarkMapper->findForSong($createdId);
		self::assertCount(3, $bms);
		self::assertSame('I. Adagio sostenuto', $bms[0]->name);
		self::assertSame(1, $bms[0]->pageNum);
		self::assertSame(4, $bms[0]->endPage);

		$data = $this->service->getSongs($this->user, $this->libraryId);
		self::assertNotNull($data);
		$found = null;
		foreach ($data->songs as $s) {
			if ($s->id === $createdId) {
				$found = $s;
				break;
			}
		}
		self::assertNotNull($found);
		self::assertCount(3, $found->bookmarks);
		self::assertSame('III. Presto agitato', $found->bookmarks[2]->name);
		self::assertSame(15, $found->bookmarks[2]->endPage);
	}

	public function testUpdateSongSyncsMetadata(): void {
		$song = $this->songMapper->insert(new InternalSong(
			id: null,
			uuid: 'update-uuid',
			libraryId: $this->libraryId,
			title: 'Original Title',
		));

		$res = $this->service->updateSong(
			$this->user,
			(int)$song->id,
			$this->libraryId,
			'Updated Title',
			stars: 4,
			difficulty: 2,
		);

		self::assertNotNull($res);
		self::assertNotEmpty($res->songs);
		$reloaded = $this->songMapper->findById((int)$song->id);
		self::assertNotNull($reloaded);
		self::assertSame('Updated Title', $reloaded->title);
		self::assertSame(4, $reloaded->rating);
		self::assertSame(2, $reloaded->difficulty);

		// Verify history snapshots: should contain 2 entries (initial baseline + updated)
		$timeline = $this->historyService->getTimelineForSong((int)$song->id);
		self::assertCount(2, $timeline);
		// Timeline is in descending order: index 0 is updated, index 1 is initial
		self::assertSame(InternalSongHistory::ACTION_UPDATED, $timeline[0]['action']);
		self::assertSame('Updated Title', $timeline[0]['snapshot']['title']);
		self::assertSame(InternalSongHistory::ACTION_CREATED, $timeline[1]['action']);
		self::assertSame('Original Title', $timeline[1]['snapshot']['title']);
	}

	public function testBatchUpdateSongsCallsBatchUpdateAndSyncsFiles(): void {
		$s1 = $this->songMapper->insert(new InternalSong(
			id: null,
			uuid: 'b1-uuid',
			libraryId: $this->libraryId,
			title: 'Batch Song 1',
		));
		$s2 = $this->songMapper->insert(new InternalSong(
			id: null,
			uuid: 'b2-uuid',
			libraryId: $this->libraryId,
			title: 'Batch Song 2',
		));

		$composer = $this->entityMapper->insert(new InternalEntity(
			id: null,
			uuid: 'comp-uuid',
			libraryId: $this->libraryId,
			type: 'composer',
			name: 'Gershwin',
		));
		$arranger = $this->entityMapper->insert(new InternalEntity(
			id: null,
			uuid: 'arr-uuid',
			libraryId: $this->libraryId,
			type: 'arranger',
			name: 'Quincy Jones',
		));

		$result = $this->service->batchUpdateSongs(
			$this->user,
			$this->libraryId,
			[(int)$s1->id, (int)$s2->id],
			composers: ['action' => 'add', 'ids' => [(int)$composer->id]],
			arrangers: ['action' => 'add', 'ids' => [(int)$arranger->id]],
			scalars: [
				'opus' => 'Op. 42',
				'stars' => 4,
				'duration' => 195,
				'keywords' => 'swing, bigband',
			],
		);

		self::assertNotNull($result);
		self::assertCount(2, $result->songs);

		$s1Composers = $this->entityMapper->findEntityIdsForSong((int)$s1->id, 'composer');
		$s2Composers = $this->entityMapper->findEntityIdsForSong((int)$s2->id, 'composer');
		self::assertSame([(int)$composer->id], $s1Composers);
		self::assertSame([(int)$composer->id], $s2Composers);

		$s1Arrangers = $this->entityMapper->findEntityIdsForSong((int)$s1->id, 'arranger');
		$s2Arrangers = $this->entityMapper->findEntityIdsForSong((int)$s2->id, 'arranger');
		self::assertSame([(int)$arranger->id], $s1Arrangers);
		self::assertSame([(int)$arranger->id], $s2Arrangers);

		$updatedS1 = $this->songMapper->findById((int)$s1->id);
		$updatedS2 = $this->songMapper->findById((int)$s2->id);
		self::assertSame('Op. 42', $updatedS1?->opus);
		self::assertSame('Op. 42', $updatedS2?->opus);
		self::assertSame(4, $updatedS1?->rating);
		self::assertSame(4, $updatedS2?->rating);
		self::assertSame(195, $updatedS1?->duration);
		self::assertSame(195, $updatedS2?->duration);
		self::assertSame('swing, bigband', $updatedS1?->keywords);
		self::assertSame('swing, bigband', $updatedS2?->keywords);
	}

	public function testResolveBothSongsPreservesSharedFileOnDetach(): void {
		$songA = $this->songMapper->insert(new InternalSong(
			id: null,
			uuid: 'u-60',
			libraryId: $this->libraryId,
			title: 'Old Song A',
		));
		$songB = $this->songMapper->insert(new InternalSong(
			id: null,
			uuid: 'u-61',
			libraryId: $this->libraryId,
			title: 'Song B',
		));

		$file = $this->songFileMapper->insert(new InternalSongFile(
			id: null,
			uuid: 'f-60',
			songId: (int)$songA->id,
			fileId: 207,
		));

		$res = $this->service->resolveBothSongs(
			$this->user,
			$this->libraryId,
			['id' => (int)$songA->id, 'title' => 'Song A', 'detachFileIds' => [(int)$file->id]],
			['id' => (int)$songB->id, 'title' => 'Song B Renamed', 'detachFileIds' => []],
		);

		self::assertInstanceOf(LibraryData::class, $res);
		self::assertCount(2, $res->songs);

		$reloadedA = $this->songMapper->findById((int)$songA->id);
		$reloadedB = $this->songMapper->findById((int)$songB->id);
		self::assertSame('Song A', $reloadedA->title);
		self::assertSame('Song B Renamed', $reloadedB->title);

		// File is detached (soft-deleted)
		$reloadedFile = $this->songFileMapper->findById((int)$file->id);
		self::assertNotNull($reloadedFile);
		self::assertNotNull($reloadedFile->deletedAt);
	}

	public function testDeleteSongWithInternalDatabase(): void {
		$song = $this->songMapper->insert(new InternalSong(
			id: null,
			uuid: 'del-uuid',
			libraryId: $this->libraryId,
			title: 'Song To Delete',
		));

		$result = $this->service->deleteSong($this->user, (int)$song->id, $this->libraryId);
		self::assertNotNull($result);
		self::assertEmpty($result->songs);

		$reloaded = $this->songMapper->findById((int)$song->id);
		self::assertNotNull($reloaded);
		self::assertNotNull($reloaded->deletedAt);
	}

	public function testBatchDeleteSongsDeletesMultipleSongs(): void {
		$s1 = $this->songMapper->insert(new InternalSong(
			id: null,
			uuid: 'bdel-1',
			libraryId: $this->libraryId,
			title: 'Delete 1',
		));
		$s2 = $this->songMapper->insert(new InternalSong(
			id: null,
			uuid: 'bdel-2',
			libraryId: $this->libraryId,
			title: 'Delete 2',
		));

		$result = $this->service->batchDeleteSongs(
			$this->user,
			$this->libraryId,
			[(int)$s1->id, (int)$s2->id],
			deleteFiles: false,
		);

		self::assertNotNull($result);
		self::assertEmpty($result->songs);

		$reloaded1 = $this->songMapper->findById((int)$s1->id);
		$reloaded2 = $this->songMapper->findById((int)$s2->id);
		self::assertNotNull($reloaded1->deletedAt);
		self::assertNotNull($reloaded2->deletedAt);
	}

	public function testMergeSongMergesRecords(): void {
		$keep = $this->songMapper->insert(new InternalSong(
			id: null,
			uuid: 'm-keep',
			libraryId: $this->libraryId,
			title: 'Keep Song',
		));
		$drop = $this->songMapper->insert(new InternalSong(
			id: null,
			uuid: 'm-drop',
			libraryId: $this->libraryId,
			title: 'Drop Song',
		));

		$composer = $this->entityMapper->insert(new InternalEntity(
			id: null,
			uuid: 'c-drop',
			libraryId: $this->libraryId,
			type: 'composer',
			name: 'Ravel',
		));
		$this->entityMapper->linkSongEntity((int)$drop->id, (int)$composer->id);

		$result = $this->service->mergeSong($this->user, $this->libraryId, (int)$keep->id, (int)$drop->id, []);
		self::assertNotNull($result);

		// Keep song now has the composer
		$keepComposers = $this->entityMapper->findEntityIdsForSong((int)$keep->id, 'composer');
		self::assertSame([(int)$composer->id], $keepComposers);

		// Dropped song is deleted
		$droppedSong = $this->songMapper->findById((int)$drop->id);
		self::assertNotNull($droppedSong->deletedAt);
	}

	public function testMergeSongAppliesMergedMetadataAndEntities(): void {
		$keep = $this->songMapper->insert(new InternalSong(
			id: null,
			uuid: 'm-keep-2',
			libraryId: $this->libraryId,
			title: 'Original Keep',
			duration: 120,
			rating: 3,
		));
		$drop = $this->songMapper->insert(new InternalSong(
			id: null,
			uuid: 'm-drop-2',
			libraryId: $this->libraryId,
			title: 'Original Drop',
			duration: 240,
			rating: 5,
		));

		$composerA = $this->entityMapper->insert(new InternalEntity(
			id: null,
			uuid: 'comp-a',
			libraryId: $this->libraryId,
			type: 'composer',
			name: 'Bach',
		));
		$composerB = $this->entityMapper->insert(new InternalEntity(
			id: null,
			uuid: 'comp-b',
			libraryId: $this->libraryId,
			type: 'composer',
			name: 'Handel',
		));
		$arrangerB = $this->entityMapper->insert(new InternalEntity(
			id: null,
			uuid: 'arr-b',
			libraryId: $this->libraryId,
			type: 'arranger',
			name: 'Busoni',
		));
		$this->entityMapper->linkSongEntity((int)$keep->id, (int)$composerA->id);
		$this->entityMapper->linkSongEntity((int)$drop->id, (int)$composerB->id);
		$this->entityMapper->linkSongEntity((int)$drop->id, (int)$arrangerB->id);

		$result = $this->service->mergeSong($this->user, $this->libraryId, (int)$keep->id, (int)$drop->id, [
			'title' => 'Merged Bach-Busoni',
			'composerIds' => [(int)$composerA->id],
			'arrangerIds' => [(int)$arrangerB->id],
			'duration' => 240,
			'stars' => 5,
			'opus' => 'BWV 1004',
		]);
		self::assertNotNull($result);

		$updatedKeep = $this->songMapper->findById((int)$keep->id);
		self::assertNotNull($updatedKeep);
		self::assertSame('Merged Bach-Busoni', $updatedKeep->title);
		self::assertSame(240, $updatedKeep->duration);
		self::assertSame(5, $updatedKeep->rating);
		self::assertNull($updatedKeep->difficulty);
		self::assertSame('BWV 1004', $updatedKeep->opus);

		// Only the selected composer (composerA) and arranger (arrangerB) are linked to keep song
		self::assertSame([(int)$composerA->id], $this->entityMapper->findEntityIdsForSong((int)$keep->id, 'composer'));
		self::assertSame([(int)$arrangerB->id], $this->entityMapper->findEntityIdsForSong((int)$keep->id, 'arranger'));
	}

	public function testUpdateSongWithSharedSublibrary(): void {
		$song = $this->songMapper->insert(new InternalSong(
			id: null,
			uuid: 'sub-song-1',
			libraryId: $this->libraryId,
			title: 'Sublib Original Song',
		));

		$sub = $this->sublibraryService->createSublibrary($this->libraryId, 'Violin Sublib', 'violin', []);
		$subLibraryId = LibraryShareService::SUBLIBRARY_ID_OFFSET + (int)$sub->id;

		$result = $this->service->updateSong(
			$this->user,
			(int)$song->id,
			$subLibraryId,
			'Sublib Updated Song',
			opus: 'Op. 12',
		);

		self::assertNotNull($result);
		$updated = $this->songMapper->findById((int)$song->id);
		self::assertNotNull($updated);
		self::assertSame('Sublib Updated Song', $updated->title);
		self::assertSame('Op. 12', $updated->opus);
		self::assertSame($this->libraryId, $updated->libraryId);

		// Returns the updated library data
		self::assertCount(1, $result->songs);
		self::assertSame('Sublib Updated Song', $result->songs[0]->title);
	}

	public function testDeleteSongWithSharedSublibrary(): void {
		$song = $this->songMapper->insert(new InternalSong(
			id: null,
			uuid: 'sub-song-2',
			libraryId: $this->libraryId,
			title: 'Sublib Song To Delete',
		));

		$sub = $this->sublibraryService->createSublibrary($this->libraryId, 'Cello Sublib', 'cello', []);
		$subLibraryId = LibraryShareService::SUBLIBRARY_ID_OFFSET + (int)$sub->id;

		$result = $this->service->deleteSong($this->user, (int)$song->id, $subLibraryId);
		self::assertNotNull($result);

		$deletedSong = $this->songMapper->findById((int)$song->id);
		self::assertNotNull($deletedSong->deletedAt);
	}

	public function testUpdateSongRegeneratesFilePathsAndSyncsPdfMetadataWhenEnabled(): void {
		$song = $this->songMapper->insert(new InternalSong(
			id: null,
			uuid: 'sync-files-update-uuid',
			libraryId: $this->libraryId,
			title: 'Original Title',
		));

		$libraryService = $this->createMock(LibraryService::class);
		$libraryService->method('resolveWritableLibraryId')->with($this->user->getUID(), $this->libraryId)->willReturn($this->libraryId);
		$libraryService->method('isAutoPathsEnabled')->with($this->user->getUID(), $this->libraryId)->willReturn(true);
		$libraryService->method('getNamingRulePreset')->with($this->user->getUID(), $this->libraryId)->willReturn(SongPathNamingRule::PRESET_AUTO);

		$targetFolder = $this->createMock(Folder::class);
		$fileManager = $this->createMock(FileManager::class);
		$fileManager->expects(self::once())
			->method('libraryFolder')
			->with($this->libraryId, $this->user)
			->willReturn($targetFolder);
		$fileManager->expects(self::once())
			->method('regenerateSongFilePaths')
			->with((int)$song->id, $this->user, $targetFolder, '', null, SongPathNamingRule::PRESET_AUTO);

		$songFileService = $this->getMockBuilder(SongFileService::class)
			->setConstructorArgs([
				$libraryService,
				$fileManager,
				$this->rootFolder,
				new NullLogger(),
				$this->songFileMapper,
				$this->songMapper,
				$this->libraryMapper,
			])
			->onlyMethods(['syncSongFileMetadata'])
			->getMock();
		$songFileService->expects(self::once())
			->method('syncSongFileMetadata')
			->with($this->user, '', (int)$song->id, $this->libraryId, null);

		$service = new SongService(
			$libraryService,
			$songFileService,
			$fileManager,
			new NullLogger(),
			$this->songMapper,
			$this->entityMapper,
			$this->songFileMapper,
			$this->libraryMapper,
			$this->rootFolder,
		);

		$result = $service->updateSong($this->user, (int)$song->id, $this->libraryId, 'Renamed Title');
		self::assertNotNull($result);
	}

	public function testBatchUpdateSongsSkipsPathRegenerationWhenAutoPathsDisabled(): void {
		$song = $this->songMapper->insert(new InternalSong(
			id: null,
			uuid: 'sync-files-batch-uuid',
			libraryId: $this->libraryId,
			title: 'Batch Song',
		));

		$libraryService = $this->createMock(LibraryService::class);
		$libraryService->method('resolveWritableLibraryId')->with($this->user->getUID(), $this->libraryId)->willReturn($this->libraryId);
		$libraryService->method('isAutoPathsEnabled')->with($this->user->getUID(), $this->libraryId)->willReturn(false);

		$fileManager = $this->createMock(FileManager::class);
		$fileManager->expects(self::never())->method('regenerateSongFilePaths');

		$songFileService = $this->getMockBuilder(SongFileService::class)
			->setConstructorArgs([
				$libraryService,
				$fileManager,
				$this->rootFolder,
				new NullLogger(),
				$this->songFileMapper,
				$this->songMapper,
				$this->libraryMapper,
			])
			->onlyMethods(['syncSongFileMetadata'])
			->getMock();
		$songFileService->expects(self::once())
			->method('syncSongFileMetadata')
			->with($this->user, '', (int)$song->id, $this->libraryId, null);

		$service = new SongService(
			$libraryService,
			$songFileService,
			$fileManager,
			new NullLogger(),
			$this->songMapper,
			$this->entityMapper,
			$this->songFileMapper,
			$this->libraryMapper,
			$this->rootFolder,
		);

		$result = $service->batchUpdateSongs($this->user, $this->libraryId, [(int)$song->id], scalars: ['stars' => 5]);
		self::assertNotNull($result);
	}

	public function testPerBookSongNumbersAndClearingWithoutBooks(): void {
		$bookCH = $this->entityMapper->insert(new InternalEntity(
			id: null,
			uuid: InternalEntity::generateUuid(),
			libraryId: $this->libraryId,
			type: 'book',
			name: 'Schweizerisches Gotteslob',
		));
		$bookDE = $this->entityMapper->insert(new InternalEntity(
			id: null,
			uuid: InternalEntity::generateUuid(),
			libraryId: $this->libraryId,
			type: 'book',
			name: 'Deutsches Gotteslob',
		));
		$bookFR = $this->entityMapper->insert(new InternalEntity(
			id: null,
			uuid: InternalEntity::generateUuid(),
			libraryId: $this->libraryId,
			type: 'book',
			name: 'Franzoesisches Gotteslob',
		));

		$res = $this->service->createSong(
			$this->user,
			$this->libraryId,
			'Lobe den Herren',
			bookIds: [(int)$bookCH->id, (int)$bookDE->id, (int)$bookFR->id],
			bookNumbers: [
				(int)$bookCH->id => '201',
				(int)$bookDE->id => '540',
				(int)$bookFR->id => '422',
			],
		);
		self::assertNotNull($res);
		$songId = (int)$res->createdSongId;

		$hydrated = $this->songMapper->findSong($songId, $this->user);
		self::assertNotNull($hydrated);
		self::assertCount(3, $hydrated->books);
		$byTitle = [];
		foreach ($hydrated->books as $b) {
			$byTitle[$b->title] = $b->songNumber;
		}
		self::assertSame('201', $byTitle['Schweizerisches Gotteslob']);
		self::assertSame('540', $byTitle['Deutsches Gotteslob']);
		self::assertSame('422', $byTitle['Franzoesisches Gotteslob']);

		// Removing all books clears songNumber
		$this->service->updateSong(
			$this->user,
			$songId,
			$this->libraryId,
			'Lobe den Herren',
			bookIds: [],
			bookNumbers: [],
		);
		$hydratedAfter = $this->songMapper->findSong($songId, $this->user);
		self::assertNotNull($hydratedAfter);
		self::assertSame([], $hydratedAfter->books);
		self::assertSame('', $hydratedAfter->songNumber);
	}

	public function testSongClusterLinkingUnlinkingAndMultiClusterMembership(): void {
		$songA = (int)$this->service->createSong($this->user, $this->libraryId, 'Lobe den Herren')?->createdSongId;
		$songB = (int)$this->service->createSong($this->user, $this->libraryId, 'Lobe den Herren - Choralvorspiel Bach')?->createdSongId;
		$songC = (int)$this->service->createSong($this->user, $this->libraryId, 'Lobe den Herren - Orgelchoral Pachelbel')?->createdSongId;
		$songD = (int)$this->service->createSong($this->user, $this->libraryId, 'Stille Nacht')?->createdSongId;

		// Link A <-> B, then A <-> C -> all three share the same cluster
		self::assertNotNull($this->service->linkRelatedSongs($this->user, $this->libraryId, $songA, $songB));
		self::assertNotNull($this->service->linkRelatedSongs($this->user, $this->libraryId, $songA, $songC));

		$hydratedA = $this->songMapper->findSong($songA, $this->user);
		$hydratedB = $this->songMapper->findSong($songB, $this->user);
		$hydratedC = $this->songMapper->findSong($songC, $this->user);
		self::assertCount(1, $hydratedA?->clusterIds ?? []);
		self::assertSame($hydratedA?->clusterIds, $hydratedB?->clusterIds);
		self::assertSame($hydratedA?->clusterIds, $hydratedC?->clusterIds);

		// Removing B keeps A and C linked in the same cluster
		self::assertNotNull($this->service->unlinkRelatedSongs($this->user, $this->libraryId, $songA, $songB));
		self::assertSame([], $this->songMapper->findSong($songB, $this->user)?->clusterIds);
		self::assertSame($hydratedA?->clusterIds, $this->songMapper->findSong($songA, $this->user)?->clusterIds);
		self::assertSame($hydratedA?->clusterIds, $this->songMapper->findSong($songC, $this->user)?->clusterIds);

		// Removing C leaves only A -> singleton cluster is auto-cleaned
		self::assertNotNull($this->service->unlinkRelatedSongs($this->user, $this->libraryId, $songA, $songC));
		self::assertSame([], $this->songMapper->findSong($songA, $this->user)?->clusterIds);

		// Self-linking is rejected
		self::assertNull($this->service->linkRelatedSongs($this->user, $this->libraryId, $songA, $songA));

		// Song can belong to multiple clusters (e.g. a medley)
		self::assertNotNull($this->service->linkRelatedSongs($this->user, $this->libraryId, $songA, $songB, 'cluster-1'));
		self::assertNotNull($this->service->linkRelatedSongs($this->user, $this->libraryId, $songB, $songD, 'cluster-2'));
		self::assertSame(['cluster-1', 'cluster-2'], $this->songMapper->findSong($songB, $this->user)?->clusterIds);
	}

	public function testBatchClusterSongsCreatesNewAndAddsToExistingCluster(): void {
		$songA = (int)$this->service->createSong($this->user, $this->libraryId, 'Song A')?->createdSongId;
		$songB = (int)$this->service->createSong($this->user, $this->libraryId, 'Song B')?->createdSongId;
		$songC = (int)$this->service->createSong($this->user, $this->libraryId, 'Song C')?->createdSongId;

		// Creating a new cluster requires at least 2 distinct songs
		self::assertNull($this->service->batchClusterSongs($this->user, $this->libraryId, [$songA]));

		// Create a new cluster with A and B
		$res1 = $this->service->batchClusterSongs($this->user, $this->libraryId, [$songA, $songB]);
		self::assertNotNull($res1);
		$clustersA = $this->songMapper->findSong($songA, $this->user)?->clusterIds ?? [];
		$clustersB = $this->songMapper->findSong($songB, $this->user)?->clusterIds ?? [];
		self::assertCount(1, $clustersA);
		self::assertSame($clustersA, $clustersB);
		$firstClusterId = $clustersA[0];

		// Add B and C to that existing cluster -> A, B, C all share $firstClusterId without duplicating B
		$res2 = $this->service->batchClusterSongs($this->user, $this->libraryId, [$songB, $songC], $firstClusterId);
		self::assertNotNull($res2);
		self::assertSame([$firstClusterId], $this->songMapper->findSong($songA, $this->user)?->clusterIds);
		self::assertSame([$firstClusterId], $this->songMapper->findSong($songB, $this->user)?->clusterIds);
		self::assertSame([$firstClusterId], $this->songMapper->findSong($songC, $this->user)?->clusterIds);

		// Creating a brand-new cluster from A and C adds a second distinct cluster to both
		$res3 = $this->service->batchClusterSongs($this->user, $this->libraryId, [$songA, $songC], null);
		self::assertNotNull($res3);
		$clustersAAfter = $this->songMapper->findSong($songA, $this->user)?->clusterIds ?? [];
		$clustersCAfter = $this->songMapper->findSong($songC, $this->user)?->clusterIds ?? [];
		self::assertCount(2, $clustersAAfter);
		self::assertSame($clustersAAfter, $clustersCAfter);
		self::assertSame([$firstClusterId], $this->songMapper->findSong($songB, $this->user)?->clusterIds);
	}

	public function testUpdateAudioPageTurnCuesPersistsHydratesAndClears(): void {
		$songId = (int)$this->service->createSong($this->user, $this->libraryId, 'Audio Sync Piece')?->createdSongId;
		self::assertGreaterThan(0, $songId);

		$updated = $this->service->updateAudioPageTurnCues($this->user, $this->libraryId, $songId, [
			'55' => [
				['time' => 32.5, 'page' => 3],
				['time' => 14.0, 'page' => 2],
			],
		]);
		self::assertNotNull($updated);

		$hydrated = $this->songMapper->findSong($songId, $this->user);
		self::assertSame([
			'55' => [
				['time' => 14.0, 'page' => 2],
				['time' => 32.5, 'page' => 3],
			],
		], $hydrated?->audioPageTurnCues);

		// Clearing cues removes stored attribute cleanly
		self::assertNotNull($this->service->updateAudioPageTurnCues($this->user, $this->libraryId, $songId, []));
		self::assertSame([], $this->songMapper->findSong($songId, $this->user)?->audioPageTurnCues);
	}

	public function testExternalIdsAndFileProvenancePersistAndHydrate(): void {
		$created = $this->service->createSong(
			user: $this->user,
			libraryId: $this->libraryId,
			title: 'Moonlight Sonata',
			externalIds: [
				'imslp' => 'Piano_Sonata_No.14,_Op.27_No.2_(Beethoven,_Ludwig_van)',
				'invalid_key' => 'ignored',
			],
		);
		$songId = (int)$created?->createdSongId;
		self::assertGreaterThan(0, $songId);

		$sf = $this->songFileMapper->insert(new \OCA\SheetMusic\Db\InternalSongFile(
			uuid: \OCA\SheetMusic\Db\InternalEntity::generateUuid(),
			songId: $songId,
			fileId: 9001,
			pageOrder: '1-6',
			pageCount: 6,
			fileSize: 1024,
			type: \OCA\SheetMusic\Db\InternalSongFile::FILE_TYPE_PDF,
			createdAt: time(),
			updatedAt: time(),
		));
		$sfId = (int)$sf->id;

		$this->service->setFileProvenance($songId, $sfId, [
			'edition' => 'Henle Urtext',
			'editor' => 'Otto von Irmer',
			'license' => 'Public Domain',
			'sourceUrl' => 'https://imslp.org/wiki/Special:ImagefromIndex/12345',
		]);

		$hydrated = $this->songMapper->findSong($songId, $this->user);
		self::assertSame([
			'imslp' => 'Piano_Sonata_No.14,_Op.27_No.2_(Beethoven,_Ludwig_van)',
		], $hydrated?->externalIds);
		self::assertCount(1, $hydrated?->files ?? []);
		self::assertSame([
			'edition' => 'Henle Urtext',
			'editor' => 'Otto von Irmer',
			'license' => 'Public Domain',
			'sourceUrl' => 'https://imslp.org/wiki/Special:ImagefromIndex/12345',
		], $hydrated?->files[0]->provenance);

		// Clearing file provenance removes it from hydration
		$this->service->setFileProvenance($songId, $sfId, null);
		self::assertNull($this->songMapper->findSong($songId, $this->user)?->files[0]->provenance);
	}
}
