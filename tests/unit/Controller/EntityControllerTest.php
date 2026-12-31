<?php

declare(strict_types=1);

namespace Controller;

use OCA\SheetMusic\Controller\EntityController;
use OCA\SheetMusic\Db\InternalEntity;
use OCA\SheetMusic\Service\BookMetadataStore;
use OCA\SheetMusic\Service\EntityService;
use OCA\SheetMusic\Service\LibraryService;
use OCA\SheetMusic\Service\WorkMetadataStore;
use OCP\AppFramework\Http;
use OCP\IRequest;
use OCP\IUser;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use TestSupport\FakeUserSession;
use TestSupport\RealMobileSheetsTestTrait;

final class EntityControllerTest extends TestCase {
	use RealMobileSheetsTestTrait;

	private int $libraryId;
	private IUser $user;
	private FakeUserSession $userSession;
	private EntityService $entityService;
	private EntityController $controller;

	protected function setUp(): void {
		parent::setUp();
		$this->setUpRealMobileSheetsEnvironment();
		$library = $this->createTestLibrary('EntityController Test Lib');
		$this->libraryId = (int)$library->id;
		$this->user = $this->userManager->get($library->userId);

		$logger = new NullLogger();
		$libraryService = new LibraryService($this->libraryMapper, $this->rootFolder, $logger);
		$this->entityService = new EntityService(
			$libraryService,
			$logger,
			$this->entityMapper,
			$this->songMapper,
			$this->libraryMapper,
			null,
			null,
			null,
			new WorkMetadataStore($this->dbConn),
			new BookMetadataStore($this->dbConn),
		);

		$this->userSession = new FakeUserSession($this->user);
		$request = \OC::$server->get(IRequest::class);

		$this->controller = new EntityController(
			'sheetmusic',
			$request,
			$this->entityService,
			$this->userSession,
		);
	}

	protected function tearDown(): void {
		$this->tearDownRealMobileSheetsEnvironment();
		parent::tearDown();
	}

	public function testCreateEndpointsValidateParams(): void {
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller->createComposer(null, 'Bach')->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller->createComposer($this->libraryId, '  ')->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller->createBook($this->libraryId, null)->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller->createWork(null, 'Carmen')->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller->createTag(null, 'Audition')->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller->createArtist($this->libraryId, '')->getStatus());
	}

	public function testCreateComposer(): void {
		$res = $this->controller->createComposer($this->libraryId, 'Bach');
		$this->assertSame(Http::STATUS_CREATED, $res->getStatus());
		$data = $res->getData();
		$this->assertArrayHasKey('id', $data);
		$this->assertSame('Bach', $data['name']);

		$composers = $this->entityMapper->findAllForLibrary($this->libraryId, 'composer');
		$this->assertCount(1, $composers);
		$this->assertSame('Bach', $composers[0]->name);
	}

	public function testCreateAndDeleteArranger(): void {
		$res = $this->controller->createArranger($this->libraryId, 'Quincy Jones');
		$this->assertSame(Http::STATUS_CREATED, $res->getStatus());
		$data = $res->getData();
		$this->assertArrayHasKey('id', $data);
		$this->assertSame('Quincy Jones', $data['name']);

		$arrangers = $this->entityMapper->findAllForLibrary($this->libraryId, 'arranger');
		$this->assertCount(1, $arrangers);
		$this->assertSame('Quincy Jones', $arrangers[0]->name);

		$delRes = $this->controller->deleteArranger($arrangers[0]->id, $this->libraryId);
		$this->assertSame(Http::STATUS_OK, $delRes->getStatus());

		$this->assertEmpty($this->entityMapper->findAllForLibrary($this->libraryId, 'arranger'));
	}

	public function testDeleteEndpointsValidateParamsAndDeletes(): void {
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller->deleteComposer(10, null)->getStatus());

		$composer = $this->entityMapper->insert(new InternalEntity(
			uuid: 'composer-del-uuid',
			libraryId: $this->libraryId,
			type: 'composer',
			name: 'Beethoven',
		));

		$res = $this->controller->deleteComposer($composer->id, $this->libraryId);
		$this->assertSame(Http::STATUS_OK, $res->getStatus());

		$composers = $this->entityMapper->findAllForLibrary($this->libraryId, 'composer');
		$this->assertEmpty($composers);
	}

	public function testMergeEntitiesValidatesParams(): void {
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller->mergeEntities(null, null, null, null)->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller->mergeEntities($this->libraryId, 'composers', 5, [5])->getStatus()); // duplicateIds == keepId
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller->mergeEntities($this->libraryId, '', 5, [6])->getStatus());
	}

	public function testMergeEntities(): void {
		$c1 = $this->entityMapper->insert(new InternalEntity(
			uuid: 'merge-c1',
			libraryId: $this->libraryId,
			type: 'composer',
			name: 'Mozart',
		));
		$c2 = $this->entityMapper->insert(new InternalEntity(
			uuid: 'merge-c2',
			libraryId: $this->libraryId,
			type: 'composer',
			name: 'W. A. Mozart',
		));

		$res = $this->controller->mergeEntities($this->libraryId, 'composers', $c1->id, [$c2->id]);
		$this->assertSame(Http::STATUS_OK, $res->getStatus());
		$data = $res->getData();
		$this->assertSame(1, $data['mergedCount']);

		$composers = $this->entityMapper->findAllForLibrary($this->libraryId, 'composer');
		$this->assertCount(1, $composers);
		$this->assertSame('Mozart', $composers[0]->name);
	}

	public function testUpdateEntityValidatesParamsHandlesNotFoundConflictAndRenames(): void {
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller->updateEntity(0, $this->libraryId, 'tags', 'Jazz')->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller->updateEntity(1, null, 'tags', 'Jazz')->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller->updateEntity(1, $this->libraryId, '', 'Jazz')->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller->updateEntity(1, $this->libraryId, 'tags', '  ')->getStatus());

		$this->assertSame(Http::STATUS_NOT_FOUND, $this->controller->updateEntity(999999, $this->libraryId, 'tags', 'Jazz')->getStatus());

		$col1 = $this->entityMapper->insert(new InternalEntity(
			uuid: 'upd-col-1',
			libraryId: $this->libraryId,
			type: 'tag',
			name: 'Baroque',
		));
		$col2 = $this->entityMapper->insert(new InternalEntity(
			uuid: 'upd-col-2',
			libraryId: $this->libraryId,
			type: 'tag',
			name: 'Classical',
		));

		// Duplicate name -> 409 Conflict
		$conflictRes = $this->controller->updateEntity($col1->id, $this->libraryId, 'tags', 'Classical');
		$this->assertSame(Http::STATUS_CONFLICT, $conflictRes->getStatus());
		$this->assertArrayHasKey('error', $conflictRes->getData());

		// Rename tag -> 200 OK
		$okRes = $this->controller->updateEntity($col1->id, $this->libraryId, 'tags', 'Early Baroque');
		$this->assertSame(Http::STATUS_OK, $okRes->getStatus());
		$reloaded = $this->entityMapper->findById($col1->id);
		$this->assertSame('Early Baroque', $reloaded?->name);

		// Rename book via $title param -> 200 OK
		$book = $this->entityMapper->insert(new InternalEntity(
			uuid: 'upd-book-1',
			libraryId: $this->libraryId,
			type: 'book',
			name: 'Old Real Book',
		));
		$bookRes = $this->controller->updateEntity($book->id, $this->libraryId, 'books', null, 'New Real Book');
		$this->assertSame(Http::STATUS_OK, $bookRes->getStatus());
		$this->assertSame('New Real Book', $this->entityMapper->findById($book->id)?->name);
	}

	public function testUpdateWorkMetaValidatesPersistsAndOptionallySyncsSongComposers(): void {
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller->updateWorkMeta(0, $this->libraryId)->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller->updateWorkMeta(1, 0)->getStatus());

		$composer = $this->insertTestEntity($this->libraryId, 'composer', 'W. A. Mozart');
		$work = $this->insertTestEntity($this->libraryId, 'work', 'Die Zauberflöte');
		$song = $this->insertTestSong($this->libraryId, 'Der Hölle Rache');
		$this->entityMapper->linkSongEntity((int)$song->id, (int)$work->id);

		// Non-work entity returns 404
		$nonWorkReq = $this->createMock(IRequest::class);
		$nonWorkReq->method('getParams')->willReturn(['libraryId' => $this->libraryId, 'workType' => 'opera']);
		$nonWorkReq->method('getParam')->willReturnCallback(static fn (string $k, mixed $d = null): mixed => $k === 'libraryId' ? $this->libraryId : $d);
		$nonWorkCtrl = new EntityController('sheetmusic', $nonWorkReq, $this->entityService, $this->userSession);
		$this->assertSame(Http::STATUS_NOT_FOUND, $nonWorkCtrl->updateWorkMeta((int)$composer->id, $this->libraryId)->getStatus());

		// Valid work update with syncSongComposers
		$params = [
			'libraryId' => $this->libraryId,
			'workType' => 'opera',
			'opus' => '',
			'catalogNumber' => 'K. 620',
			'altTitles' => 'The Magic Flute',
			'composerIds' => [(int)$composer->id],
			'syncSongComposers' => true,
		];
		$req = $this->createMock(IRequest::class);
		$req->method('getParams')->willReturn($params);
		$req->method('getParam')->willReturnCallback(static fn (string $k, mixed $d = null): mixed => $params[$k] ?? $d);
		$ctrl = new EntityController('sheetmusic', $req, $this->entityService, $this->userSession);

		$res = $ctrl->updateWorkMeta((int)$work->id, $this->libraryId);
		$this->assertSame(Http::STATUS_OK, $res->getStatus());
		$this->assertSame([(int)$composer->id], $this->entityMapper->findEntityIdsForSong((int)$song->id, 'composer'));

		$store = new WorkMetadataStore($this->dbConn);
		$saved = $store->getWorkMeta($this->libraryId, (int)$work->id);
		$this->assertSame('opera', $saved['workType']);
		$this->assertSame('K. 620', $saved['catalogNumber']);
		$this->assertSame('The Magic Flute', $saved['altTitles']);
		$this->assertSame([(int)$composer->id], $saved['composerIds']);
	}

	public function testUpdateBookMetaValidatesPersistsAndDuplicateBookCopiesMetadata(): void {
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller->updateBookMeta(0, $this->libraryId)->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller->updateBookMeta(1, 0)->getStatus());

		$composer = $this->insertTestEntity($this->libraryId, 'composer', 'W. A. Mozart');
		$book = $this->insertTestEntity($this->libraryId, 'book', 'Real Book Vol. 1');

		// Non-book entity returns 404
		$nonBookReq = $this->createMock(IRequest::class);
		$nonBookReq->method('getParams')->willReturn(['libraryId' => $this->libraryId, 'publisher' => 'Hal Leonard']);
		$nonBookReq->method('getParam')->willReturnCallback(static fn (string $k, mixed $d = null): mixed => $k === 'libraryId' ? $this->libraryId : $d);
		$nonBookCtrl = new EntityController('sheetmusic', $nonBookReq, $this->entityService, $this->userSession);
		$this->assertSame(Http::STATUS_NOT_FOUND, $nonBookCtrl->updateBookMeta((int)$composer->id, $this->libraryId)->getStatus());

		// Valid book metadata update
		$params = [
			'libraryId' => $this->libraryId,
			'publisher' => 'Hal Leonard',
			'edition' => '6th Edition',
			'editor' => 'Hal Leonard Corp.',
			'isbn' => '978-0634060380',
		];
		$req = $this->createMock(IRequest::class);
		$req->method('getParams')->willReturn($params);
		$req->method('getParam')->willReturnCallback(static fn (string $k, mixed $d = null): mixed => $params[$k] ?? $d);
		$ctrl = new EntityController('sheetmusic', $req, $this->entityService, $this->userSession);

		$res = $ctrl->updateBookMeta((int)$book->id, $this->libraryId);
		$this->assertSame(Http::STATUS_OK, $res->getStatus());

		$store = new BookMetadataStore($this->dbConn);
		$saved = $store->getBookMeta($this->libraryId, (int)$book->id);
		$this->assertSame('Hal Leonard', $saved['publisher']);
		$this->assertSame('6th Edition', $saved['edition']);
		$this->assertSame('Hal Leonard Corp.', $saved['editor']);
		$this->assertSame('978-0634060380', $saved['isbn']);

		// Duplicating the book copies its structured book metadata to the new copy
		$dupRes = $this->controller->duplicateBook((int)$book->id, $this->libraryId, 'Real Book Vol. 1 (v2)');
		$this->assertSame(Http::STATUS_CREATED, $dupRes->getStatus());
		$copiedBook = $this->entityMapper->findByName($this->libraryId, 'book', 'Real Book Vol. 1 (v2)');
		$this->assertNotNull($copiedBook);
		$copiedMeta = $store->getBookMeta($this->libraryId, (int)$copiedBook->id);
		$this->assertSame('Hal Leonard', $copiedMeta['publisher']);
		$this->assertSame('6th Edition', $copiedMeta['edition']);
	}

	public function testConvertEntityValidatesParamsHandlesConflictsAndConvertsBothDirections(): void {
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller->convertEntity(0, $this->libraryId, 'work')->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller->convertEntity(1, 0, 'work')->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller->convertEntity(1, $this->libraryId, '')->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller->convertEntity(1, $this->libraryId, 'composer')->getStatus());
		$this->assertSame(Http::STATUS_NOT_FOUND, $this->controller->convertEntity(999999, $this->libraryId, 'work')->getStatus());

		$book = $this->insertTestEntity($this->libraryId, 'book', 'Schwanengesang');
		$otherWork = $this->insertTestEntity($this->libraryId, 'work', 'Winterreise');
		$song = $this->insertTestSong($this->libraryId, 'Ständchen');
		$this->entityMapper->linkSongEntity((int)$song->id, (int)$book->id, '4');
		$this->entityMapper->linkSongEntity((int)$song->id, (int)$otherWork->id);

		// Conflict: song already has a work assigned -> 409
		$conflictRes = $this->controller->convertEntity((int)$book->id, $this->libraryId, 'work');
		$this->assertSame(Http::STATUS_CONFLICT, $conflictRes->getStatus());
		$conflictData = $conflictRes->getData();
		$this->assertArrayHasKey('error', $conflictData);
		$this->assertSame([(int)$song->id], $conflictData['conflictingSongIds']);
		$this->assertSame(['Ständchen'], $conflictData['conflictingSongTitles']);

		// Unlink the other work -> conversion succeeds -> 200
		$this->entityMapper->unlinkSongEntity((int)$song->id, (int)$otherWork->id);
		$toWorkRes = $this->controller->convertEntity((int)$book->id, $this->libraryId, 'work');
		$this->assertSame(Http::STATUS_OK, $toWorkRes->getStatus());
		$this->assertSame('work', $this->entityMapper->findById((int)$book->id)?->type);

		// Convert back to book -> 200
		$toBookRes = $this->controller->convertEntity((int)$book->id, $this->libraryId, 'book');
		$this->assertSame(Http::STATUS_OK, $toBookRes->getStatus());
		$this->assertSame('book', $this->entityMapper->findById((int)$book->id)?->type);

		// Plural targetType works as well
		$pluralToWorkRes = $this->controller->convertEntity((int)$book->id, $this->libraryId, 'works');
		$this->assertSame(Http::STATUS_OK, $pluralToWorkRes->getStatus());
		$this->assertSame('work', $this->entityMapper->findById((int)$book->id)?->type);

		// Unauthenticated user -> 401 Unauthorized
		$anonCtrl = new EntityController(
			'sheetmusic',
			\OC::$server->get(IRequest::class),
			$this->entityService,
			new FakeUserSession(null),
		);
		$this->assertSame(Http::STATUS_UNAUTHORIZED, $anonCtrl->convertEntity((int)$book->id, $this->libraryId, 'book')->getStatus());

		// Passing target metadata & rename through controller persists both directions
		$composer = $this->insertTestEntity($this->libraryId, 'composer', 'Franz Schubert');
		$toBookParams = [
			'libraryId' => $this->libraryId,
			'targetType' => 'book',
			'title' => 'Schwanengesang Urtext',
			'publisher' => 'Henle',
			'edition' => 'Urtext',
			'editor' => 'Walther Dürr',
			'isbn' => 'HN 500',
		];
		$toBookReq = $this->createMock(IRequest::class);
		$toBookReq->method('getParams')->willReturn($toBookParams);
		$toBookReq->method('getParam')->willReturnCallback(static fn (string $k, mixed $d = null): mixed => $toBookParams[$k] ?? $d);
		$toBookCtrl = new EntityController('sheetmusic', $toBookReq, $this->entityService, $this->userSession);
		$this->assertSame(Http::STATUS_OK, $toBookCtrl->convertEntity((int)$book->id, $this->libraryId, 'book')->getStatus());
		$this->assertSame('Schwanengesang Urtext', $this->entityMapper->findById((int)$book->id)?->name);
		$bookStore = new BookMetadataStore($this->dbConn);
		$this->assertSame('Henle', $bookStore->getBookMeta($this->libraryId, (int)$book->id)['publisher']);

		$toWorkParams = [
			'libraryId' => $this->libraryId,
			'targetType' => 'work',
			'name' => 'Schwanengesang',
			'workType' => 'song_cycle',
			'catalogNumber' => 'D. 957',
			'composerIds' => [(int)$composer->id],
			'syncSongComposers' => true,
		];
		$toWorkReq = $this->createMock(IRequest::class);
		$toWorkReq->method('getParams')->willReturn($toWorkParams);
		$toWorkReq->method('getParam')->willReturnCallback(static fn (string $k, mixed $d = null): mixed => $toWorkParams[$k] ?? $d);
		$toWorkCtrl = new EntityController('sheetmusic', $toWorkReq, $this->entityService, $this->userSession);
		$this->assertSame(Http::STATUS_OK, $toWorkCtrl->convertEntity((int)$book->id, $this->libraryId, 'work')->getStatus());
		$workStore = new WorkMetadataStore($this->dbConn);
		$savedWork = $workStore->getWorkMeta($this->libraryId, (int)$book->id);
		$this->assertSame('song_cycle', $savedWork['workType']);
		$this->assertSame('D. 957', $savedWork['catalogNumber']);
		$this->assertSame([(int)$composer->id], $this->entityMapper->findEntityIdsForSong((int)$song->id, 'composer'));

		// Controller supports overwriteConflicts when converting a conflicting book to work
		$conflictingBook = $this->insertTestEntity($this->libraryId, 'book', 'Override Via Controller');
		$this->entityMapper->linkSongEntity((int)$song->id, (int)$conflictingBook->id);
		$overwriteParams = [
			'libraryId' => $this->libraryId,
			'targetType' => 'work',
			'overwriteConflicts' => true,
		];
		$overwriteReq = $this->createMock(IRequest::class);
		$overwriteReq->method('getParams')->willReturn($overwriteParams);
		$overwriteReq->method('getParam')->willReturnCallback(static fn (string $k, mixed $d = null): mixed => $overwriteParams[$k] ?? $d);
		$overwriteCtrl = new EntityController('sheetmusic', $overwriteReq, $this->entityService, $this->userSession);
		$this->assertSame(Http::STATUS_OK, $overwriteCtrl->convertEntity((int)$conflictingBook->id, $this->libraryId, 'work')->getStatus());
		$this->assertSame([(int)$conflictingBook->id], $this->entityMapper->findEntityIdsForSong((int)$song->id, 'work'));

		// Controller supports skipConflicts (keeps conflicting song in its existing work)
		$skipBook = $this->insertTestEntity($this->libraryId, 'book', 'Skip Via Controller');
		$this->entityMapper->linkSongEntity((int)$song->id, (int)$skipBook->id);
		$skipParams = [
			'libraryId' => $this->libraryId,
			'targetType' => 'work',
			'skipConflicts' => true,
		];
		$skipReq = $this->createMock(IRequest::class);
		$skipReq->method('getParams')->willReturn($skipParams);
		$skipReq->method('getParam')->willReturnCallback(static fn (string $k, mixed $d = null): mixed => $skipParams[$k] ?? $d);
		$skipCtrl = new EntityController('sheetmusic', $skipReq, $this->entityService, $this->userSession);
		$this->assertSame(Http::STATUS_OK, $skipCtrl->convertEntity((int)$skipBook->id, $this->libraryId, 'work')->getStatus());
		$this->assertSame('work', $this->entityMapper->findById((int)$skipBook->id)?->type);
		$this->assertSame([(int)$conflictingBook->id], $this->entityMapper->findEntityIdsForSong((int)$song->id, 'work'));
	}
}
