<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace Controller;

use OCA\SheetMusic\Controller\SetlistController;
use OCA\SheetMusic\Db\InternalLibrary;
use OCA\SheetMusic\Db\InternalSong;
use OCA\SheetMusic\Service\EntityMetadataStore;
use OCA\SheetMusic\Service\LibraryService;
use OCA\SheetMusic\Service\LibraryShareService;
use OCA\SheetMusic\Service\SetlistService;
use OCP\AppFramework\Http;
use OCP\IUser;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use TestSupport\FakeRequest;
use TestSupport\FakeUserSession;
use TestSupport\RealMobileSheetsTestTrait;

final class SetlistControllerTest extends TestCase {
	use RealMobileSheetsTestTrait;

	private InternalLibrary $library;
	private IUser $user;
	private FakeUserSession $userSession;
	private FakeRequest $request;
	private SetlistService $setlistService;
	private SetlistController $controller;

	protected function setUp(): void {
		parent::setUp();
		$this->setUpRealMobileSheetsEnvironment();
		$this->library = $this->createTestLibrary('SetlistController Test Lib');
		$this->user = $this->userManager->get($this->library->userId);
		$this->userSession = new FakeUserSession($this->user);
		$this->request = new FakeRequest();

		$logger = new NullLogger();
		$libraryService = new LibraryService($this->libraryMapper, $this->rootFolder, $logger, exporter: $this->exporter);
		$metadataStore = new EntityMetadataStore(null, $this->dbConn);

		$this->setlistService = new SetlistService(
			$this->libraryMapper,
			$this->entityMapper,
			$this->setlistItemMapper,
			$this->songMapper,
			$this->bookmarkMapper,
			$logger,
			libraryService: $libraryService,
			entityMetadataStore: $metadataStore,
		);

		$this->controller = new SetlistController(
			'sheetmusic',
			$this->request,
			$this->setlistService,
			$this->userSession,
		);
	}

	protected function tearDown(): void {
		$this->tearDownRealMobileSheetsEnvironment();
		parent::tearDown();
	}

	public function testRejectsUnauthenticatedAndInvalidPublicTokens(): void {
		$libId = (int)$this->library->id;
		$this->userSession->setUser(null);

		self::assertSame(Http::STATUS_UNAUTHORIZED, $this->controller->getSetlists($libId)->getStatus());
		self::assertSame(Http::STATUS_UNAUTHORIZED, $this->controller->getSetlist($libId, 1)->getStatus());
		self::assertSame(Http::STATUS_UNAUTHORIZED, $this->controller->createSetlist($libId, 'Concert')->getStatus());
		self::assertSame(Http::STATUS_UNAUTHORIZED, $this->controller->updateSetlist(1, $libId, 'Renamed')->getStatus());
		self::assertSame(Http::STATUS_UNAUTHORIZED, $this->controller->deleteSetlist(1, $libId)->getStatus());

		// Query-param ?token=... fallback is validated against LibraryShareService
		$shareService = $this->createMock(LibraryShareService::class);
		$shareService->method('findLibraryByPublicToken')
			->willReturnCallback(fn (string $tok) => $tok === 'valid-tok' ? ['library' => $this->library, 'sublibrary' => null] : null);

		$pubController = new SetlistController('sheetmusic', $this->request, $this->setlistService, $this->userSession, $shareService);
		$this->request->setParam('token', 'invalid-tok');
		self::assertSame(Http::STATUS_FORBIDDEN, $pubController->getSetlists($libId)->getStatus());

		$this->request->setParam('token', 'valid-tok');
		self::assertSame(Http::STATUS_OK, $pubController->getSetlists($libId)->getStatus());
		self::assertSame(Http::STATUS_FORBIDDEN, $pubController->getSetlists($libId + 999)->getStatus());
	}

	public function testFullSetlistAndItemsCrudLifecycle(): void {
		$libId = (int)$this->library->id;

		$songA = $this->songMapper->insert(new InternalSong(id: null, uuid: 'sl-song-a', libraryId: $libId, title: 'Prelude'));
		$songB = $this->songMapper->insert(new InternalSong(id: null, uuid: 'sl-song-b', libraryId: $libId, title: 'Fugue'));

		self::assertSame(Http::STATUS_BAD_REQUEST, $this->controller->createSetlist($libId, '   ')->getStatus());

		$createRes = $this->controller->createSetlist($libId, 'Sunday Recital');
		self::assertSame(Http::STATUS_CREATED, $createRes->getStatus());
		$setlistId = (int)$createRes->getData()['id'];
		self::assertSame('Sunday Recital', $createRes->getData()['name']);

		// Add two items
		$addA = $this->controller->addItem($setlistId, $libId, (int)$songA->id);
		$addB = $this->controller->addItem($setlistId, $libId, (int)$songB->id);
		self::assertSame(Http::STATUS_CREATED, $addA->getStatus());
		self::assertSame(Http::STATUS_CREATED, $addB->getStatus());
		$itemAId = (int)$addA->getData()->id;
		$itemBId = (int)$addB->getData()->id;

		// Reorder items (B before A)
		$reorderRes = $this->controller->reorderItems($setlistId, $libId, [$itemBId, $itemAId]);
		self::assertSame(Http::STATUS_OK, $reorderRes->getStatus());

		$fullRes = $this->controller->getSetlist($libId, $setlistId);
		self::assertSame(Http::STATUS_OK, $fullRes->getStatus());
		$items = $fullRes->getData()['items'];
		self::assertCount(2, $items);
		self::assertSame((int)$songB->id, $items[0]->songId);
		self::assertSame((int)$songA->id, $items[1]->songId);

		// Update metadata (draft mode)
		$this->request->setParam('isDraft', true);
		$metaRes = $this->controller->updateSetlistMeta($libId, $setlistId);
		self::assertSame(Http::STATUS_OK, $metaRes->getStatus());
		self::assertTrue($metaRes->getData()['isDraft']);

		// Rename setlist, remove item, and delete setlist
		$renameRes = $this->controller->updateSetlist($setlistId, $libId, 'Evening Recital');
		self::assertSame('Evening Recital', $renameRes->getData()['name']);

		self::assertSame(Http::STATUS_OK, $this->controller->removeItem($setlistId, $itemBId, $libId)->getStatus());
		self::assertSame(Http::STATUS_OK, $this->controller->deleteSetlist($setlistId, $libId)->getStatus());
		self::assertSame(Http::STATUS_NOT_FOUND, $this->controller->getSetlist($libId, $setlistId)->getStatus());
	}
}
