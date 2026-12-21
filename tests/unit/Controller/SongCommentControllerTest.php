<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace Controller;

use OCA\SheetMusic\Controller\SongCommentController;
use OCA\SheetMusic\Db\InternalSong;
use OCA\SheetMusic\Service\LibraryService;
use OCP\AppFramework\Http;
use OCP\Comments\IComment;
use OCP\Comments\ICommentsManager;
use OCP\Comments\NotFoundException;
use OCP\IUser;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use TestSupport\FakeRequest;
use TestSupport\FakeUserSession;
use TestSupport\RealMobileSheetsTestTrait;

final class SongCommentControllerTest extends TestCase {
	use RealMobileSheetsTestTrait;

	private IUser $owner;
	private FakeUserSession $userSession;
	private FakeRequest $request;
	private InternalSong $song;
	private LibraryService $libraryService;

	/** @var array<string, IComment> */
	private array $commentsStore = [];

	protected function setUp(): void {
		parent::setUp();
		$this->setUpRealMobileSheetsEnvironment();
		$library = $this->createTestLibrary('SongCommentController Test Lib');
		$this->owner = $this->userManager->get($library->userId);
		$this->userSession = new FakeUserSession($this->owner);
		$this->request = new FakeRequest();
		$this->libraryService = new LibraryService($this->libraryMapper, $this->rootFolder, new NullLogger(), exporter: $this->exporter);
		$this->song = $this->songMapper->insert(new InternalSong(
			id: null,
			uuid: 'comment-test-song',
			libraryId: (int)$library->id,
			title: 'Ave Verum Corpus',
		));
		$this->commentsStore = [];
	}

	protected function tearDown(): void {
		$this->tearDownRealMobileSheetsEnvironment();
		parent::tearDown();
	}

	private function createController(): SongCommentController {
		$manager = $this->createMock(ICommentsManager::class);
		$nextId = 1;

		$manager->method('create')
			->willReturnCallback(static function (string $actorType, string $actorId, string $objectType, string $objectId) use (&$nextId): IComment {
				$comment = new \OC\Comments\Comment();
				$comment->setId((string)($nextId++));
				$comment->setActor($actorType, $actorId);
				$comment->setObject($objectType, $objectId);
				return $comment;
			});

		$manager->method('save')
			->willReturnCallback(function (IComment $c): bool {
				$this->commentsStore[$c->getId()] = $c;
				return true;
			});

		$manager->method('getForObject')
			->willReturnCallback(fn (string $type, string $objId): array => array_values(array_filter(
				$this->commentsStore,
				static fn (IComment $c): bool => $c->getObjectType() === $type && $c->getObjectId() === $objId,
			)));

		$manager->method('get')
			->willReturnCallback(function (string $id): IComment {
				if (!isset($this->commentsStore[$id])) {
					throw new NotFoundException();
				}
				return $this->commentsStore[$id];
			});

		$manager->method('delete')
			->willReturnCallback(function (string $id): bool {
				unset($this->commentsStore[$id]);
				return true;
			});

		return new SongCommentController(
			'sheetmusic',
			$this->request,
			$this->userSession,
			$manager,
			$this->userManager,
			$this->songMapper,
			$this->libraryService,
		);
	}

	public function testCommentLifecycleAccessControlAndLengthTruncation(): void {
		$ctrl = $this->createController();
		$songId = (int)$this->song->id;

		// 1. Unauthenticated rejected
		$this->userSession->setUser(null);
		self::assertSame(Http::STATUS_UNAUTHORIZED, $ctrl->getComments($songId)->getStatus());
		self::assertSame(Http::STATUS_UNAUTHORIZED, $ctrl->createComment($songId, 'Hello')->getStatus());
		self::assertSame(Http::STATUS_UNAUTHORIZED, $ctrl->deleteComment($songId, '1')->getStatus());

		// 2. Non-member user receives 404 (no existence leak)
		$outsider = $this->createMock(IUser::class);
		$outsider->method('getUID')->willReturn('outsider');
		$this->userSession->setUser($outsider);
		self::assertSame(Http::STATUS_NOT_FOUND, $ctrl->getComments($songId)->getStatus());
		self::assertSame(Http::STATUS_NOT_FOUND, $ctrl->createComment($songId, 'Intrude')->getStatus());

		// 3. Owner creates, truncates >2000 chars, lists, and deletes
		$this->userSession->setUser($this->owner);
		self::assertSame(Http::STATUS_BAD_REQUEST, $ctrl->createComment($songId, '   ')->getStatus());

		$longMsg = str_repeat('a', 2105);
		$createRes = $ctrl->createComment($songId, $longMsg);
		self::assertSame(Http::STATUS_CREATED, $createRes->getStatus());
		self::assertSame(2000, mb_strlen($createRes->getData()['message']));
		self::assertTrue($createRes->getData()['canDelete']);

		$commentId = (string)$createRes->getData()['id'];
		$listRes = $ctrl->getComments($songId);
		self::assertSame(Http::STATUS_OK, $listRes->getStatus());
		self::assertCount(1, $listRes->getData());

		$delRes = $ctrl->deleteComment($songId, $commentId);
		self::assertSame(Http::STATUS_OK, $delRes->getStatus());
		self::assertSame([], $ctrl->getComments($songId)->getData());
		self::assertSame(Http::STATUS_NOT_FOUND, $ctrl->deleteComment($songId, '999')->getStatus());
	}
}
