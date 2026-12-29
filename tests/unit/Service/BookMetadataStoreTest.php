<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace Service;

use Doctrine\DBAL\Schema\Schema;
use OC\DB\SchemaWrapper;
use OC\Migration\NullOutput;
use OCA\SheetMusic\Controller\EntityController;
use OCA\SheetMusic\Migration\Version1027Date20261229180000;
use OCA\SheetMusic\Service\BookMetadataStore;
use OCA\SheetMusic\Service\EntityService;
use OCA\SheetMusic\Service\LibraryService;
use OCP\AppFramework\Http;
use OCP\IRequest;
use OCP\IUser;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use TestSupport\FakeUserSession;
use TestSupport\RealMobileSheetsTestTrait;

final class BookMetadataStoreTest extends TestCase {
	use RealMobileSheetsTestTrait;

	protected function setUp(): void {
		parent::setUp();
		$this->setUpRealMobileSheetsEnvironment();
	}

	protected function tearDown(): void {
		$this->tearDownRealMobileSheetsEnvironment();
		parent::tearDown();
	}

	public function testMigrationCreatesBookMetaTable(): void {
		$connection = \OC::$server->get(\OC\DB\Connection::class);
		$schema = new SchemaWrapper($connection, new Schema());
		$migration = new Version1027Date20261229180000();

		$res = $migration->changeSchema(new NullOutput(), fn () => $schema, []);
		self::assertSame($schema, $res);
		self::assertTrue($schema->hasTable('sheetmusic_book_meta'));
		$table = $schema->getTable('sheetmusic_book_meta');
		self::assertTrue($table->hasColumn('library_id'));
		self::assertTrue($table->hasColumn('book_id'));
		self::assertTrue($table->hasColumn('publisher'));
		self::assertTrue($table->hasColumn('edition'));
		self::assertTrue($table->hasColumn('editor'));
		self::assertTrue($table->hasColumn('isbn'));
	}

	public function testPersistsHydratesMergesDuplicatesAndUpdatesBookMetaViaController(): void {
		$lib = $this->createTestLibrary('/BookMetaTest_' . bin2hex(random_bytes(4)));
		$libId = (int)$lib->id;
		$store = new BookMetadataStore($this->dbConn);

		$book1 = $this->insertTestEntity($libId, 'book', '24 Italian Songs and Arias');
		$book2 = $this->insertTestEntity($libId, 'book', 'Italian Anthology Dup');
		$song = $this->insertTestSong($libId, 'Caro mio ben');
		$this->entityMapper->linkSongEntity((int)$song->id, (int)$book1->id, 'No. 4', updateEntryNumber: true);

		$logger = new NullLogger();
		$libraryService = new LibraryService($this->libraryMapper, $this->rootFolder, $logger);
		$entityService = new EntityService(
			$libraryService,
			$logger,
			$this->entityMapper,
			$this->songMapper,
			$this->libraryMapper,
			null,
			null,
			null,
			null,
			$store,
		);
		$user = $this->createMock(IUser::class);
		$user->method('getUID')->willReturn('admin');
		$userSession = new FakeUserSession($user);

		$params = [
			'libraryId' => $libId,
			'publisher' => 'G. Schirmer',
			'edition' => 'Medium High',
			'editor' => 'John Glenn Paton',
			'isbn' => 'HL50261140',
		];
		$req = $this->createMock(IRequest::class);
		$req->method('getParams')->willReturn($params);
		$req->method('getParam')->willReturnCallback(static fn (string $k, mixed $d = null): mixed => $params[$k] ?? $d);
		$ctrl = new EntityController('sheetmusic', $req, $entityService, $userSession);

		$res = $ctrl->updateBookMeta((int)$book1->id, $libId);
		self::assertSame(Http::STATUS_OK, $res->getStatus());

		// LibraryData and single song hydration both carry book metadata
		$libData = $this->songMapper->findLibraryData($libId, $user);
		$hydratedBook = array_values(array_filter($libData->books, fn ($b) => $b->id === (int)$book1->id))[0];
		self::assertSame('G. Schirmer', $hydratedBook->publisher);
		self::assertSame('Medium High', $hydratedBook->edition);
		self::assertSame('John Glenn Paton', $hydratedBook->editor);
		self::assertSame('HL50261140', $hydratedBook->isbn);

		$single = $this->songMapper->findSong((int)$song->id, $user);
		self::assertSame('No. 4', $single?->books[0]->songNumber);
		self::assertSame('G. Schirmer', $single?->books[0]->publisher);

		// Duplicating a book preserves its metadata
		$dupData = $entityService->duplicateBook($user, $libId, (int)$book1->id, '24 Italian Songs v2');
		self::assertNotNull($dupData);
		$v2Book = array_values(array_filter($dupData->books, fn ($b) => $b->title === '24 Italian Songs v2'))[0];
		self::assertSame('G. Schirmer', $v2Book->publisher);
		self::assertSame('Medium High', $v2Book->edition);

		// Merging duplicate book into book2 preserves metadata and cleans up source
		$store->setBookMeta($libId, (int)$book2->id, ['publisher' => 'Alfred']);
		$this->entityMapper->mergeEntities($libId, 'book', (int)$book2->id, [(int)$book1->id]);
		$merged = $store->getBookMeta($libId, (int)$book2->id);
		self::assertSame('Alfred', $merged['publisher']);
		self::assertSame('Medium High', $merged['edition']);
		self::assertSame('', $store->getBookMeta($libId, (int)$book1->id)['publisher']);
	}
}
