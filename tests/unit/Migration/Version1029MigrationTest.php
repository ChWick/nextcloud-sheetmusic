<?php

declare(strict_types=1);

namespace Migration;

use Doctrine\DBAL\Schema\Schema;
use OC\DB\Connection;
use OC\DB\SchemaWrapper;
use OC\Migration\NullOutput;
use OCA\SheetMusic\Migration\Version1029Date20261230203000;
use OCA\SheetMusic\Service\SongTimeSignatureStore;
use PHPUnit\Framework\TestCase;
use TestSupport\RealMobileSheetsTestTrait;

final class Version1029MigrationTest extends TestCase {
	use RealMobileSheetsTestTrait;

	protected function setUp(): void {
		parent::setUp();
		$this->setUpRealMobileSheetsEnvironment();
	}

	protected function tearDown(): void {
		$this->tearDownRealMobileSheetsEnvironment();
		parent::tearDown();
	}

	public function testSchemaCreatesStructuredTimeSignaturesTable(): void {
		$migration = new Version1029Date20261230203000($this->dbConn);
		$schema = new SchemaWrapper(\OC::$server->get(Connection::class), new Schema());

		$result = $migration->changeSchema(new NullOutput(), static fn () => $schema, []);

		self::assertNotNull($result);
		self::assertTrue($result->hasTable('sheetmusic_song_signatures'));
		$table = $result->getTable('sheetmusic_song_signatures');
		self::assertTrue($table->hasColumn('library_id'));
		self::assertTrue($table->hasColumn('song_id'));
		self::assertTrue($table->hasColumn('numerator'));
		self::assertTrue($table->hasColumn('denominator'));
		self::assertTrue($table->hasColumn('symbol'));
		self::assertTrue($table->hasColumn('custom_label'));
		self::assertTrue($table->hasColumn('sort_order'));
	}

	public function testPostSchemaChangeMigratesExistingSignaturesPreservingMainAndSecondaryIdempotently(): void {
		$lib = $this->createTestLibrary('Sig Migration Test Lib');
		$libraryId = (int)$lib->id;

		$songA = $this->insertTestSong($libraryId, 'Waltz & March');
		$songB = $this->insertTestSong($libraryId, 'Alla Breve Piece');
		$songC = $this->insertTestSong($libraryId, 'Free Recitative');

		$sig34 = $this->insertTestEntity($libraryId, 'signature', '3/4');
		$sig68 = $this->insertTestEntity($libraryId, 'signature', '6/8');
		$sigCut = $this->insertTestEntity($libraryId, 'signature', 'Alla breve');
		$sigFree = $this->insertTestEntity($libraryId, 'signature', 'Free');

		$this->entityMapper->linkSongEntity((int)$songA->id, (int)$sig34->id);
		$this->entityMapper->linkSongEntity((int)$songA->id, (int)$sig68->id);
		$this->entityMapper->linkSongEntity((int)$songB->id, (int)$sigCut->id);
		$this->entityMapper->linkSongEntity((int)$songC->id, (int)$sigFree->id);

		$migration = new Version1029Date20261230203000($this->dbConn);
		$schema = new SchemaWrapper(\OC::$server->get(Connection::class), new Schema());
		$migration->postSchemaChange(new NullOutput(), static fn () => $schema, []);
		// Idempotent re-run
		$migration->postSchemaChange(new NullOutput(), static fn () => $schema, []);

		$store = new SongTimeSignatureStore($this->dbConn);

		$aSigs = $store->getSignaturesForSong((int)$songA->id);
		self::assertCount(2, $aSigs);
		self::assertSame(3, $aSigs[0]['numerator']);
		self::assertSame(4, $aSigs[0]['denominator']);
		self::assertSame(0, $aSigs[0]['sortOrder']);
		self::assertSame('3/4', $aSigs[0]['name']);
		self::assertSame(6, $aSigs[1]['numerator']);
		self::assertSame(8, $aSigs[1]['denominator']);
		self::assertSame(1, $aSigs[1]['sortOrder']);

		$bSigs = $store->getSignaturesForSong((int)$songB->id);
		self::assertCount(1, $bSigs);
		self::assertSame(2, $bSigs[0]['numerator']);
		self::assertSame(2, $bSigs[0]['denominator']);
		self::assertSame('cut', $bSigs[0]['symbol']);
		self::assertSame('¢', $bSigs[0]['name']);

		$cSigs = $store->getSignaturesForSong((int)$songC->id);
		self::assertCount(1, $cSigs);
		self::assertNull($cSigs[0]['numerator']);
		self::assertNull($cSigs[0]['denominator']);
		self::assertSame('free', $cSigs[0]['symbol']);
		self::assertSame('Free', $cSigs[0]['name']);
	}
}
