<?php

declare(strict_types=1);

namespace Service;

use OCA\SheetMusic\Db\InternalEntity;
use OCA\SheetMusic\Db\InternalSong;
use OCA\SheetMusic\Db\LibraryData;
use OCA\SheetMusic\Service\BookMetadataStore;
use OCA\SheetMusic\Service\EntityService;
use OCA\SheetMusic\Service\LibraryService;
use OCA\SheetMusic\Service\SongService;
use OCA\SheetMusic\Service\WorkMetadataStore;
use OCP\IUser;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use TestSupport\RealMobileSheetsTestTrait;

final class EntityServiceTest extends TestCase {
	use RealMobileSheetsTestTrait;

	private int $libraryId;
	private IUser $user;
	private EntityService $service;

	protected function setUp(): void {
		parent::setUp();
		$this->setUpRealMobileSheetsEnvironment();
		$library = $this->createTestLibrary('EntityService Test Lib');
		$this->libraryId = (int)$library->id;

		$this->user = $this->userManager->get($library->userId);

		$libraryService = new LibraryService(
			$this->libraryMapper,
			$this->rootFolder,
			new NullLogger(),
		);

		$this->service = new EntityService(
			$libraryService,
			new NullLogger(),
			$this->entityMapper,
			$this->songMapper,
			$this->libraryMapper,
		);
	}

	protected function tearDown(): void {
		$this->tearDownRealMobileSheetsEnvironment();
		parent::tearDown();
	}

	public function testCreateEntityValidatesEmptyValueAndUnknownLibrary(): void {
		self::assertNull($this->service->createEntity($this->user, $this->libraryId, 'composer', '  '));
		self::assertNull($this->service->createEntity($this->user, 999999, 'composer', 'Bach'));
	}

	public function testCreateEntitySupportsAllTypes(): void {
		$composer = $this->service->createEntity($this->user, $this->libraryId, 'composer', 'Bach');
		$book = $this->service->createEntity($this->user, $this->libraryId, 'book', 'Real Book');
		$collection = $this->service->createEntity($this->user, $this->libraryId, 'collection', 'Jazz');
		$artist = $this->service->createEntity($this->user, $this->libraryId, 'artist', 'Miles');
		$signature = $this->service->createEntity($this->user, $this->libraryId, 'signature', '3/4');
		$sourceType = $this->service->createEntity($this->user, $this->libraryId, 'sourcetype', 'Lead Sheet');
		$instrument = $this->service->createEntity($this->user, $this->libraryId, 'instrument', 'Organ');
		$arranger = $this->service->createEntity($this->user, $this->libraryId, 'arranger', 'Quincy Jones');
		$year = $this->service->createEntity($this->user, $this->libraryId, 'year', '1959');

		self::assertNotNull($composer);
		self::assertSame('Bach', $composer['name']);
		self::assertGreaterThan(0, $composer['id']);

		self::assertNotNull($book);
		self::assertSame('Real Book', $book['title']);

		self::assertNotNull($collection);
		self::assertSame('Jazz', $collection['name']);

		self::assertNotNull($artist);
		self::assertSame('Miles', $artist['name']);

		self::assertNotNull($signature);
		self::assertSame('3/4', $signature['name']);

		self::assertNotNull($sourceType);
		self::assertSame('Lead Sheet', $sourceType['type']);

		self::assertNotNull($instrument);
		self::assertSame('Organ', $instrument['name']);

		self::assertNotNull($arranger);
		self::assertSame('Quincy Jones', $arranger['name']);

		self::assertNotNull($year);
		self::assertSame(1959, $year['year']);

		$composers = $this->entityMapper->findAllForLibrary($this->libraryId, 'composer');
		self::assertCount(1, $composers);
		// Legacy 'collection' normalizes to 'book' in v0.3.0 taxonomy (Real Book + Jazz)
		$books = $this->entityMapper->findAllForLibrary($this->libraryId, 'book');
		self::assertCount(2, $books);
		$artists = $this->entityMapper->findAllForLibrary($this->libraryId, 'artist');
		self::assertCount(1, $artists);
	}

	public function testDeleteEntityRemovesFromDbAndReturnsLibraryData(): void {
		$composer = $this->service->createEntity($this->user, $this->libraryId, 'composer', 'Chopin');
		self::assertNotNull($composer);
		$composerId = $composer['id'];

		$result = $this->service->deleteEntity($this->user, $this->libraryId, 'composers', $composerId);
		self::assertInstanceOf(LibraryData::class, $result);
		self::assertIsArray($result->songs);

		// Entity should be soft-deleted in the database
		$deleted = $this->entityMapper->findById($composerId);
		self::assertNotNull($deleted);
		self::assertNotNull($deleted->deletedAt);
		self::assertEmpty($this->entityMapper->findAllForLibrary($this->libraryId, 'composer'));

		// Deleting non-existent returns null
		self::assertNull($this->service->deleteEntity($this->user, $this->libraryId, 'composers', 999999));
	}

	public function testMergeEntitiesReassignsSongsAndDeletesDuplicates(): void {
		$keep = $this->service->createEntity($this->user, $this->libraryId, 'composer', 'Johann Sebastian Bach');
		$duplicate = $this->service->createEntity($this->user, $this->libraryId, 'composer', 'J.S. Bach');
		self::assertNotNull($keep);
		self::assertNotNull($duplicate);

		$song = $this->songMapper->insert(new InternalSong(
			id: null,
			uuid: 's-bach',
			libraryId: $this->libraryId,
			title: 'Toccata and Fugue',
		));

		$this->entityMapper->linkSongEntity((int)$song->id, (int)$duplicate['id']);

		// Verify initial link
		$linkedBefore = $this->entityMapper->findEntityIdsForSong((int)$song->id, 'composer');
		self::assertSame([$duplicate['id']], $linkedBefore);

		// Merge duplicate into keep
		$result = $this->service->mergeEntities($this->user, $this->libraryId, 'composers', $keep['id'], [$duplicate['id']]);
		self::assertNotNull($result);
		self::assertSame(1, $result['mergedCount']);
		self::assertInstanceOf(LibraryData::class, $result['libraryData']);
		self::assertIsArray($result['libraryData']->songs);

		// Song is now linked to keep
		$linkedAfter = $this->entityMapper->findEntityIdsForSong((int)$song->id, 'composer');
		self::assertSame([$keep['id']], $linkedAfter);

		// Duplicate entity was soft-deleted
		$deletedDuplicate = $this->entityMapper->findById($duplicate['id']);
		self::assertNotNull($deletedDuplicate);
		self::assertNotNull($deletedDuplicate->deletedAt);
	}

	public function testUpdateEntityRenamesAndRejectsDuplicateName(): void {
		$first = $this->service->createEntity($this->user, $this->libraryId, 'composers', 'J.S. Bach');
		$second = $this->service->createEntity($this->user, $this->libraryId, 'composers', 'Mozart');
		self::assertNotNull($first);
		self::assertNotNull($second);

		// Renaming to an existing entity name returns an error
		$conflict = $this->service->updateEntity($this->user, $this->libraryId, 'composers', (int)$first['id'], 'Mozart');
		self::assertIsArray($conflict);
		self::assertArrayHasKey('error', $conflict);

		// Renaming to a unique name updates the entity and returns LibraryData
		$updated = $this->service->updateEntity($this->user, $this->libraryId, 'composers', (int)$first['id'], 'Johann Sebastian Bach');
		self::assertInstanceOf(LibraryData::class, $updated);
		$reloaded = $this->entityMapper->findById((int)$first['id']);
		self::assertNotNull($reloaded);
		self::assertSame('Johann Sebastian Bach', $reloaded->name);
	}

	public function testUpdateEntitySyncsLinkedSongFilesViaSongService(): void {
		$song1 = $this->songMapper->insert(new InternalSong(id: null, uuid: 'es-sync-1', libraryId: $this->libraryId, title: 'Fugue 1'));
		$song2 = $this->songMapper->insert(new InternalSong(id: null, uuid: 'es-sync-2', libraryId: $this->libraryId, title: 'Fugue 2'));
		$composer = $this->service->createEntity($this->user, $this->libraryId, 'composers', 'Bach');
		self::assertNotNull($composer);

		$this->entityMapper->linkSongEntity((int)$song1->id, (int)$composer['id']);
		$this->entityMapper->linkSongEntity((int)$song2->id, (int)$composer['id']);

		$songService = $this->createMock(SongService::class);
		$songService->expects(self::once())
			->method('syncMultipleSongFilesAfterUpdate')
			->with(
				$this->user,
				self::callback(static fn (array $ids): bool => count($ids) === 2
					&& in_array((int)$song1->id, $ids, true)
					&& in_array((int)$song2->id, $ids, true)),
				$this->libraryId,
			);

		$libraryService = new LibraryService($this->libraryMapper, $this->rootFolder, new NullLogger());
		$serviceWithSongSync = new EntityService(
			$libraryService,
			new NullLogger(),
			$this->entityMapper,
			$this->songMapper,
			$this->libraryMapper,
			null,
			$songService,
		);

		$result = $serviceWithSongSync->updateEntity($this->user, $this->libraryId, 'composers', (int)$composer['id'], 'J. S. Bach');
		self::assertInstanceOf(LibraryData::class, $result);
	}

	public function testDeleteEntityRejectsEntityBelongingToAnotherLibraryOrMismatchedType(): void {
		$otherLib = $this->createTestLibrary('OtherLib/mobilesheets.db');
		$otherComposer = $this->service->createEntity($this->user, (int)$otherLib->id, 'composers', 'Foreign Composer');
		$ownBook = $this->service->createEntity($this->user, $this->libraryId, 'books', 'My Fake Book');
		self::assertNotNull($otherComposer);
		self::assertNotNull($ownBook);

		// Attempting to delete another library's entity via $this->libraryId must return null and leave it intact
		self::assertNull($this->service->deleteEntity($this->user, $this->libraryId, 'composers', (int)$otherComposer['id']));
		$stillThere = $this->entityMapper->findById((int)$otherComposer['id']);
		self::assertNotNull($stillThere);
		self::assertNull($stillThere->deletedAt);

		// Attempting to delete a book via the 'composers' endpoint must return null and leave it intact
		self::assertNull($this->service->deleteEntity($this->user, $this->libraryId, 'composers', (int)$ownBook['id']));
		$bookStillThere = $this->entityMapper->findById((int)$ownBook['id']);
		self::assertNotNull($bookStillThere);
		self::assertNull($bookStillThere->deletedAt);
	}

	public function testConvertBookToWorkPreservesLinksAndNumbersClearsBookMetaAndSyncsSongs(): void {
		$book = $this->entityMapper->insert(new InternalEntity(
			id: null,
			uuid: 'conv-book-1',
			libraryId: $this->libraryId,
			type: 'book',
			name: 'Winterreise',
			clientId: 77,
		));
		$otherBook = $this->entityMapper->insert(new InternalEntity(
			id: null,
			uuid: 'conv-book-other',
			libraryId: $this->libraryId,
			type: 'book',
			name: 'Lieder Anthology',
		));
		$bookMetaStore = new BookMetadataStore($this->dbConn);
		$bookMetaStore->setBookMeta($this->libraryId, (int)$book->id, [
			'publisher' => 'Peters',
			'edition' => 'Urtext',
		]);

		$song1 = $this->songMapper->insert(new InternalSong(
			id: null,
			uuid: 'conv-song-1',
			libraryId: $this->libraryId,
			title: 'Gute Nacht',
			songNumber: '1',
		));
		$song2 = $this->songMapper->insert(new InternalSong(
			id: null,
			uuid: 'conv-song-2',
			libraryId: $this->libraryId,
			title: 'Der Lindenbaum',
			songNumber: '5',
		));
		$this->entityMapper->linkSongEntity((int)$song1->id, (int)$book->id, '1');
		$this->entityMapper->linkSongEntity((int)$song2->id, (int)$book->id, '5');
		$this->entityMapper->linkSongEntity((int)$song2->id, (int)$otherBook->id, '42');

		$songService = $this->createMock(SongService::class);
		$songService->expects(self::once())
			->method('syncMultipleSongFilesAfterUpdate')
			->with(
				$this->user,
				self::callback(static fn (array $ids): bool => count($ids) === 2
					&& in_array((int)$song1->id, $ids, true)
					&& in_array((int)$song2->id, $ids, true)),
				$this->libraryId,
			);

		$libraryService = new LibraryService($this->libraryMapper, $this->rootFolder, new NullLogger());
		$serviceWithSync = new EntityService(
			$libraryService,
			new NullLogger(),
			$this->entityMapper,
			$this->songMapper,
			$this->libraryMapper,
			null,
			$songService,
			null,
			new WorkMetadataStore($this->dbConn),
			$bookMetaStore,
		);

		$result = $serviceWithSync->convertEntity($this->user, $this->libraryId, (int)$book->id, 'work');
		self::assertInstanceOf(LibraryData::class, $result);

		// Entity is now a work with cleared client_id and cleaned-up book meta
		$reloaded = $this->entityMapper->findById((int)$book->id);
		self::assertNotNull($reloaded);
		self::assertSame('work', $reloaded->type);
		self::assertNull($reloaded->clientId);
		self::assertSame([], $bookMetaStore->findOrphanBookMeta($this->libraryId));
		self::assertSame('', $bookMetaStore->getBookMeta($this->libraryId, (int)$book->id)['publisher']);

		self::assertCount(1, $result->works);
		self::assertSame('Winterreise', $result->works[0]->name);
		self::assertCount(1, $result->books);
		self::assertSame('Lieder Anthology', $result->books[0]->title);

		$songsById = [];
		foreach ($result->songs as $s) {
			$songsById[$s->id] = $s;
		}
		self::assertCount(1, $songsById[(int)$song1->id]->works);
		self::assertSame('1', $songsById[(int)$song1->id]->works[0]->partNumber);
		self::assertSame([], $songsById[(int)$song1->id]->books);
		self::assertSame('', $songsById[(int)$song1->id]->songNumber);

		self::assertCount(1, $songsById[(int)$song2->id]->works);
		self::assertSame('5', $songsById[(int)$song2->id]->works[0]->partNumber);
		self::assertCount(1, $songsById[(int)$song2->id]->books);
		self::assertSame('42', $songsById[(int)$song2->id]->books[0]->songNumber);
		self::assertSame('42', $songsById[(int)$song2->id]->songNumber);
	}

	public function testConvertBookToWorkRejectsWhenAnyActiveSongAlreadyHasAWork(): void {
		$book = $this->insertTestEntity($this->libraryId, 'book', 'Opera Favorites');
		$existingWork = $this->insertTestEntity($this->libraryId, 'work', 'Die Zauberflöte');

		$cleanSong = $this->insertTestSong($this->libraryId, 'Overture');
		$conflictingSong = $this->insertTestSong($this->libraryId, 'Der Hölle Rache');
		$this->entityMapper->linkSongEntity((int)$cleanSong->id, (int)$book->id);
		$this->entityMapper->linkSongEntity((int)$conflictingSong->id, (int)$book->id);
		$this->entityMapper->linkSongEntity((int)$conflictingSong->id, (int)$existingWork->id);

		$result = $this->service->convertEntity($this->user, $this->libraryId, (int)$book->id, 'work');
		self::assertIsArray($result);
		self::assertSame(409, $result['status']);
		self::assertStringContainsString('Der Hölle Rache', $result['error']);
		self::assertSame([(int)$conflictingSong->id], $result['conflictingSongIds']);
		self::assertSame(['Der Hölle Rache'], $result['conflictingSongTitles']);

		// Entity type must remain unchanged
		self::assertSame('book', $this->entityMapper->findById((int)$book->id)?->type);

		// Soft-deleting the conflicting song allows the book to convert
		$this->songMapper->delete((int)$conflictingSong->id);
		$afterDelete = $this->service->convertEntity($this->user, $this->libraryId, (int)$book->id, 'work');
		self::assertInstanceOf(LibraryData::class, $afterDelete);
		self::assertSame('work', $this->entityMapper->findById((int)$book->id)?->type);
	}

	public function testConvertWorkToBookPreservesPartNumbersClearsWorkMetaAndAllowsExistingBooks(): void {
		$composer = $this->insertTestEntity($this->libraryId, 'composer', 'W. A. Mozart');
		$existingBook = $this->insertTestEntity($this->libraryId, 'book', 'Classical Anthology');
		$work = $this->entityMapper->insert(new InternalEntity(
			id: null,
			uuid: 'conv-work-1',
			libraryId: $this->libraryId,
			type: 'work',
			name: 'Mozart Arias',
			clientId: 88,
		));

		$workMetaStore = new WorkMetadataStore($this->dbConn);
		$workMetaStore->setWorkMeta($this->libraryId, (int)$work->id, [
			'workType' => 'collection',
			'opus' => 'Op. 1',
			'catalogNumber' => 'K. 620',
			'altTitles' => 'Arias',
			'composerIds' => [(int)$composer->id],
		]);

		$song = $this->insertTestSong($this->libraryId, 'Ach, ich fühl\'s');
		$this->entityMapper->linkSongEntity((int)$song->id, (int)$existingBook->id, '10');
		$this->entityMapper->linkSongEntity((int)$song->id, (int)$work->id, '17');

		$result = $this->service->convertEntity($this->user, $this->libraryId, (int)$work->id, 'book');
		self::assertInstanceOf(LibraryData::class, $result);

		$reloaded = $this->entityMapper->findById((int)$work->id);
		self::assertNotNull($reloaded);
		self::assertSame('book', $reloaded->type);
		self::assertNull($reloaded->clientId);
		self::assertSame(['metaIds' => [], 'composerLinkIds' => []], $workMetaStore->findOrphanWorkMeta($this->libraryId));
		self::assertSame('', $workMetaStore->getWorkMeta($this->libraryId, (int)$work->id)['opus']);
		self::assertSame([], $workMetaStore->getWorkMeta($this->libraryId, (int)$work->id)['composerIds']);

		self::assertCount(0, $result->works);
		self::assertCount(2, $result->books);
		self::assertCount(1, $result->songs);
		self::assertSame([], $result->songs[0]->works);
		self::assertCount(2, $result->songs[0]->books);

		$bookNumsByTitle = [];
		foreach ($result->songs[0]->books as $b) {
			$bookNumsByTitle[$b->title] = $b->songNumber;
		}
		self::assertSame('10', $bookNumsByTitle['Classical Anthology']);
		self::assertSame('17', $bookNumsByTitle['Mozart Arias']);
	}

	public function testConvertEntityHandlesEmptyEntitiesDuplicateNamesAndValidation(): void {
		$emptyBook = $this->insertTestEntity($this->libraryId, 'book', 'Empty Cycle');
		$converted = $this->service->convertEntity($this->user, $this->libraryId, (int)$emptyBook->id, 'work');
		self::assertInstanceOf(LibraryData::class, $converted);
		self::assertSame('work', $this->entityMapper->findById((int)$emptyBook->id)?->type);

		// Convert back to book
		$convertedBack = $this->service->convertEntity($this->user, $this->libraryId, (int)$emptyBook->id, 'book');
		self::assertInstanceOf(LibraryData::class, $convertedBack);
		self::assertSame('book', $this->entityMapper->findById((int)$emptyBook->id)?->type);

		// Case-insensitive name collision in target type -> 409
		$this->insertTestEntity($this->libraryId, 'work', 'empty cycle');
		$conflict = $this->service->convertEntity($this->user, $this->libraryId, (int)$emptyBook->id, 'work');
		self::assertIsArray($conflict);
		self::assertSame(409, $conflict['status']);
		self::assertStringContainsString('already exists', $conflict['error']);

		// Same type -> 400
		$sameType = $this->service->convertEntity($this->user, $this->libraryId, (int)$emptyBook->id, 'book');
		self::assertIsArray($sameType);
		self::assertSame(400, $sameType['status']);

		// Non book/work entity -> 400
		$composer = $this->insertTestEntity($this->libraryId, 'composer', 'Bach');
		$badSource = $this->service->convertEntity($this->user, $this->libraryId, (int)$composer->id, 'work');
		self::assertIsArray($badSource);
		self::assertSame(400, $badSource['status']);

		// Foreign library -> null
		$otherLib = $this->createTestLibrary('Foreign Convert Lib');
		$foreignBook = $this->insertTestEntity((int)$otherLib->id, 'book', 'Foreign Book');
		self::assertNull($this->service->convertEntity($this->user, $this->libraryId, (int)$foreignBook->id, 'work'));
	}

	public function testConvertBookToWorkFormatsMultipleConflictsWithEllipsisAndAllowsSoftDeletedTargetName(): void {
		$book = $this->insertTestEntity($this->libraryId, 'book', 'Big Opera Compilation');
		$work = $this->insertTestEntity($this->libraryId, 'work', 'Carmen');

		$songIds = [];
		for ($i = 1; $i <= 4; $i++) {
			$song = $this->insertTestSong($this->libraryId, "Aria {$i}");
			$songIds[] = (int)$song->id;
			$this->entityMapper->linkSongEntity((int)$song->id, (int)$book->id);
			$this->entityMapper->linkSongEntity((int)$song->id, (int)$work->id);
		}

		$result = $this->service->convertEntity($this->user, $this->libraryId, (int)$book->id, 'works');
		self::assertIsArray($result);
		self::assertSame(409, $result['status']);
		self::assertSame($songIds, $result['conflictingSongIds']);
		self::assertSame(['Aria 1', 'Aria 2', 'Aria 3', 'Aria 4'], $result['conflictingSongTitles']);
		self::assertStringContainsString('4 songs already have a work assigned', $result['error']);
		self::assertStringContainsString('"Aria 1", "Aria 2", "Aria 3", …', $result['error']);

		// Soft-deleted work with same name does not block conversion once song conflicts are cleared
		$deletedTargetWork = $this->insertTestEntity($this->libraryId, 'work', 'Big Opera Compilation');
		$this->entityMapper->delete((int)$deletedTargetWork->id);
		foreach ($songIds as $sid) {
			$this->entityMapper->unlinkSongEntity($sid, (int)$work->id);
		}

		$ok = $this->service->convertEntity($this->user, $this->libraryId, (int)$book->id, 'works');
		self::assertInstanceOf(LibraryData::class, $ok);
		self::assertSame('work', $this->entityMapper->findById((int)$book->id)?->type);
	}

	public function testConvertWorkToBookUpdatesLegacySongNumberAndSyncsSongsAndSkipsSyncForEmptyWork(): void {
		$work = $this->insertTestEntity($this->libraryId, 'work', 'Lieder eines fahrenden Gesellen');
		$emptyWork = $this->insertTestEntity($this->libraryId, 'work', 'Empty Work');
		$song = $this->insertTestSong($this->libraryId, 'Wenn mein Schatz Hochzeit macht');
		$this->entityMapper->linkSongEntity((int)$song->id, (int)$work->id, '1');

		$songService = $this->createMock(SongService::class);
		$songService->expects(self::once())
			->method('syncMultipleSongFilesAfterUpdate')
			->with($this->user, [(int)$song->id], $this->libraryId);

		$libraryService = new LibraryService($this->libraryMapper, $this->rootFolder, new NullLogger());
		$serviceWithSync = new EntityService(
			$libraryService,
			new NullLogger(),
			$this->entityMapper,
			$this->songMapper,
			$this->libraryMapper,
			null,
			$songService,
		);

		$converted = $serviceWithSync->convertEntity($this->user, $this->libraryId, (int)$work->id, 'books');
		self::assertInstanceOf(LibraryData::class, $converted);
		self::assertCount(1, $converted->songs);
		self::assertSame('1', $converted->songs[0]->songNumber);
		self::assertSame('1', $converted->songs[0]->books[0]->songNumber);
		self::assertSame('1', $this->songMapper->findById((int)$song->id)?->songNumber);

		// Empty work conversion must not call syncMultipleSongFilesAfterUpdate a second time
		$convertedEmpty = $serviceWithSync->convertEntity($this->user, $this->libraryId, (int)$emptyWork->id, 'book');
		self::assertInstanceOf(LibraryData::class, $convertedEmpty);
		self::assertSame('book', $this->entityMapper->findById((int)$emptyWork->id)?->type);
	}

	public function testConvertEntityAppliesTargetRenameAndMetadataInBothDirections(): void {
		$schubert = $this->insertTestEntity($this->libraryId, 'composer', 'Franz Schubert');
		$foreignLib = $this->createTestLibrary('Foreign Composer Lib');
		$foreignComposer = $this->insertTestEntity((int)$foreignLib->id, 'composer', 'Foreign Composer');

		// Existing work "Winterreise" causes name collision unless renamed during conversion
		$this->insertTestEntity($this->libraryId, 'work', 'Winterreise');

		$book = $this->insertTestEntity($this->libraryId, 'book', 'Winterreise');
		$song = $this->insertTestSong($this->libraryId, 'Gute Nacht');
		$this->entityMapper->linkSongEntity((int)$song->id, (int)$book->id, '1');

		// Without renaming -> 409 conflict
		$conflict = $this->service->convertEntity($this->user, $this->libraryId, (int)$book->id, 'work');
		self::assertIsArray($conflict);
		self::assertSame(409, $conflict['status']);

		// Convert Book -> Work with new name, work metadata, and syncSongComposers (ignoring foreign composer)
		$toWork = $this->service->convertEntity(
			$this->user,
			$this->libraryId,
			(int)$book->id,
			'work',
			'Winterreise (Complete)',
			[
				'workType' => 'song_cycle',
				'opus' => 'Op. 89',
				'catalogNumber' => 'D. 911',
				'altTitles' => 'Winter Journey',
				'composerIds' => [(int)$schubert->id, (int)$foreignComposer->id],
			],
			syncSongComposers: true,
		);
		self::assertInstanceOf(LibraryData::class, $toWork);

		$reloadedWork = $this->entityMapper->findById((int)$book->id);
		self::assertSame('work', $reloadedWork?->type);
		self::assertSame('Winterreise (Complete)', $reloadedWork?->name);

		$workMetaStore = new WorkMetadataStore($this->dbConn);
		$savedWorkMeta = $workMetaStore->getWorkMeta($this->libraryId, (int)$book->id);
		self::assertSame('song_cycle', $savedWorkMeta['workType']);
		self::assertSame('Op. 89', $savedWorkMeta['opus']);
		self::assertSame('D. 911', $savedWorkMeta['catalogNumber']);
		self::assertSame('Winter Journey', $savedWorkMeta['altTitles']);
		self::assertSame([(int)$schubert->id], $savedWorkMeta['composerIds']);
		self::assertSame([(int)$schubert->id], $this->entityMapper->findEntityIdsForSong((int)$song->id, 'composer'));

		// Convert Work -> Book with rename and book metadata
		$toBook = $this->service->convertEntity(
			$this->user,
			$this->libraryId,
			(int)$book->id,
			'book',
			'Schubert Lieder Band 1',
			[
				'publisher' => 'Peters',
				'edition' => 'High Voice',
				'editor' => 'Max Friedlaender',
				'isbn' => 'EP 20a',
			],
		);
		self::assertInstanceOf(LibraryData::class, $toBook);

		$reloadedBook = $this->entityMapper->findById((int)$book->id);
		self::assertSame('book', $reloadedBook?->type);
		self::assertSame('Schubert Lieder Band 1', $reloadedBook?->name);
		self::assertSame(['metaIds' => [], 'composerLinkIds' => []], $workMetaStore->findOrphanWorkMeta($this->libraryId));

		$bookMetaStore = new BookMetadataStore($this->dbConn);
		$savedBookMeta = $bookMetaStore->getBookMeta($this->libraryId, (int)$book->id);
		self::assertSame('Peters', $savedBookMeta['publisher']);
		self::assertSame('High Voice', $savedBookMeta['edition']);
		self::assertSame('Max Friedlaender', $savedBookMeta['editor']);
		self::assertSame('EP 20a', $savedBookMeta['isbn']);
	}

	public function testConvertBookToWorkSupportsSelectiveOverwriteSongIdsAndOverwriteAll(): void {
		$schubert = $this->insertTestEntity($this->libraryId, 'composer', 'Franz Schubert');
		$mozart = $this->insertTestEntity($this->libraryId, 'composer', 'W. A. Mozart');
		$workA = $this->insertTestEntity($this->libraryId, 'work', 'Die Zauberflöte');
		$workB = $this->insertTestEntity($this->libraryId, 'work', 'Don Giovanni');
		$book1 = $this->insertTestEntity($this->libraryId, 'book', 'Mixed Opera Set');

		$cleanSong = $this->insertTestSong($this->libraryId, 'Overture');
		$conflict1 = $this->insertTestSong($this->libraryId, 'Der Hölle Rache');
		$conflict2 = $this->insertTestSong($this->libraryId, 'Là ci darem la mano');

		$this->entityMapper->linkSongEntity((int)$cleanSong->id, (int)$book1->id, '1');
		$this->entityMapper->linkSongEntity((int)$conflict1->id, (int)$book1->id, '2');
		$this->entityMapper->linkSongEntity((int)$conflict1->id, (int)$workA->id);
		$this->entityMapper->linkSongEntity((int)$conflict2->id, (int)$book1->id, '3');
		$this->entityMapper->linkSongEntity((int)$conflict2->id, (int)$workB->id);
		$this->entityMapper->linkSongEntity((int)$conflict2->id, (int)$mozart->id);

		// Non-matching overwriteSongIds still returns 409 Conflict
		$badOverwrite = $this->service->convertEntity(
			$this->user,
			$this->libraryId,
			(int)$book1->id,
			'work',
			null,
			[],
			false,
			false,
			[999999],
		);
		self::assertIsArray($badOverwrite);
		self::assertSame(409, $badOverwrite['status']);

		// Selective overwrite: overwrite conflict1, keep conflict2 in workB (and unlink from converted work)
		$selective = $this->service->convertEntity(
			$this->user,
			$this->libraryId,
			(int)$book1->id,
			'work',
			null,
			['composerIds' => [(int)$schubert->id]],
			syncSongComposers: true,
			overwriteConflicts: false,
			overwriteSongIds: [(int)$conflict1->id],
		);
		self::assertInstanceOf(LibraryData::class, $selective);
		self::assertSame('work', $this->entityMapper->findById((int)$book1->id)?->type);

		// cleanSong & conflict1 now belong ONLY to book1 (now a work) and got synced composer Schubert
		self::assertSame([(int)$book1->id], $this->entityMapper->findEntityIdsForSong((int)$cleanSong->id, 'work'));
		self::assertSame([(int)$book1->id], $this->entityMapper->findEntityIdsForSong((int)$conflict1->id, 'work'));
		self::assertSame([(int)$schubert->id], $this->entityMapper->findEntityIdsForSong((int)$cleanSong->id, 'composer'));
		self::assertSame([(int)$schubert->id], $this->entityMapper->findEntityIdsForSong((int)$conflict1->id, 'composer'));

		// conflict2 kept workB and its original Mozart composer, and was unlinked from book1
		self::assertSame([(int)$workB->id], $this->entityMapper->findEntityIdsForSong((int)$conflict2->id, 'work'));
		self::assertSame([(int)$mozart->id], $this->entityMapper->findEntityIdsForSong((int)$conflict2->id, 'composer'));

		// Overwrite all conflicts on a second book
		$book2 = $this->insertTestEntity($this->libraryId, 'book', 'Complete Override Book');
		$this->entityMapper->linkSongEntity((int)$conflict1->id, (int)$book2->id);
		$this->entityMapper->linkSongEntity((int)$conflict2->id, (int)$book2->id);

		$overwriteAll = $this->service->convertEntity(
			$this->user,
			$this->libraryId,
			(int)$book2->id,
			'work',
			null,
			[],
			false,
			overwriteConflicts: true,
		);
		self::assertInstanceOf(LibraryData::class, $overwriteAll);
		self::assertSame([(int)$book2->id], $this->entityMapper->findEntityIdsForSong((int)$conflict1->id, 'work'));
		self::assertSame([(int)$book2->id], $this->entityMapper->findEntityIdsForSong((int)$conflict2->id, 'work'));

		// Skip all conflicts on a third book: clean song moves into converted work (with synced composer),
		// conflicting song keeps its existing work & composer and is unlinked from the converted work
		$book3 = $this->insertTestEntity($this->libraryId, 'book', 'Skip Conflicts Book');
		$cleanSong3 = $this->insertTestSong($this->libraryId, 'Clean Prelude');
		$this->entityMapper->linkSongEntity((int)$cleanSong3->id, (int)$book3->id, '1');
		$this->entityMapper->linkSongEntity((int)$conflict2->id, (int)$book3->id, '2');

		$skipped = $this->service->convertEntity(
			$this->user,
			$this->libraryId,
			(int)$book3->id,
			'work',
			null,
			['composerIds' => [(int)$schubert->id]],
			syncSongComposers: true,
			overwriteConflicts: false,
			overwriteSongIds: [],
			skipConflicts: true,
		);
		self::assertInstanceOf(LibraryData::class, $skipped);
		self::assertSame('work', $this->entityMapper->findById((int)$book3->id)?->type);
		self::assertSame([(int)$book3->id], $this->entityMapper->findEntityIdsForSong((int)$cleanSong3->id, 'work'));
		self::assertSame([(int)$schubert->id], $this->entityMapper->findEntityIdsForSong((int)$cleanSong3->id, 'composer'));
		self::assertSame([(int)$book2->id], $this->entityMapper->findEntityIdsForSong((int)$conflict2->id, 'work'));
		self::assertSame([(int)$mozart->id], $this->entityMapper->findEntityIdsForSong((int)$conflict2->id, 'composer'));
	}

	public function testConvertEntityRollsBackAtomicallyIfTargetMetadataWriteFails(): void {
		$book = $this->insertTestEntity($this->libraryId, 'book', 'Atomic Book');
		$song = $this->insertTestSong($this->libraryId, 'Atomic Song');
		$this->entityMapper->linkSongEntity((int)$song->id, (int)$book->id, '5');

		$bookMetaStore = new BookMetadataStore($this->dbConn);
		$bookMetaStore->setBookMeta($this->libraryId, (int)$book->id, ['publisher' => 'Henle']);

		// Real SQLite trigger that aborts when inserting into sheetmusic_work_meta (no mocks)
		$this->dbConn->executeStatement(
			"CREATE TRIGGER fail_work_meta_insert BEFORE INSERT ON `*PREFIX*sheetmusic_work_meta` BEGIN SELECT RAISE(ABORT, 'simulated work meta failure'); END"
		);

		try {
			$threw = false;
			try {
				$this->service->convertEntity(
					$this->user,
					$this->libraryId,
					(int)$book->id,
					'work',
					'Renamed Atomic Work',
					['opus' => 'Op. 99'],
				);
			} catch (\Throwable) {
				$threw = true;
			}

			self::assertTrue($threw, 'Expected conversion to propagate DB exception');

			// Entity type, name, old book metadata, and song link must all be rolled back intact
			$reloaded = $this->entityMapper->findById((int)$book->id);
			self::assertSame('book', $reloaded?->type);
			self::assertSame('Atomic Book', $reloaded?->name);
			self::assertSame('Henle', $bookMetaStore->getBookMeta($this->libraryId, (int)$book->id)['publisher']);
			self::assertSame([(int)$book->id], $this->entityMapper->findEntityIdsForSong((int)$song->id, 'book'));
			self::assertSame([], $this->entityMapper->findEntityIdsForSong((int)$song->id, 'work'));
		} finally {
			$this->dbConn->executeStatement('DROP TRIGGER IF EXISTS fail_work_meta_insert');
		}
	}
}
