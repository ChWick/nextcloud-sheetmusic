<?php

declare(strict_types=1);

namespace Migration;

use Doctrine\DBAL\Schema\Schema;
use OC\DB\Connection;
use OC\DB\SchemaWrapper;
use OC\Migration\NullOutput;
use OCA\SheetMusic\Migration\Version1028Date20261230180000;
use OCA\SheetMusic\Service\SongKeyStore;
use OCP\DB\ISchemaWrapper;
use PHPUnit\Framework\TestCase;
use TestSupport\RealMobileSheetsTestTrait;

final class Version1028MigrationTest extends TestCase {
	use RealMobileSheetsTestTrait;

	protected function setUp(): void {
		parent::setUp();
		$this->setUpRealMobileSheetsEnvironment();
	}

	protected function tearDown(): void {
		$this->tearDownRealMobileSheetsEnvironment();
		parent::tearDown();
	}

	public function testChangeSchemaCreatesSongKeysTableAndIsIdempotent(): void {
		$connection = \OC::$server->get(Connection::class);
		$schema = new SchemaWrapper($connection, new Schema());
		$output = new NullOutput();
		$migration = new Version1028Date20261230180000($this->dbConn);

		$result = $migration->changeSchema($output, static fn (): ISchemaWrapper => $schema, []);
		self::assertNotNull($result);
		self::assertTrue($result->hasTable('sheetmusic_song_keys'));

		$table = $result->getTable('sheetmusic_song_keys');
		foreach (['id', 'library_id', 'song_id', 'accidentals', 'mode', 'custom_label', 'sort_order', 'updated_at'] as $col) {
			self::assertTrue($table->hasColumn($col), "Expected column '$col'");
		}

		// Re-running on a schema that already has sheetmusic_song_keys is a safe no-op
		$second = $migration->changeSchema($output, static fn (): ISchemaWrapper => $result, []);
		self::assertNotNull($second);
		self::assertTrue($second->hasTable('sheetmusic_song_keys'));
	}

	public function testPostSchemaChangeMigratesExistingSongKeysPreservingMainAndSecondaryOrder(): void {
		$lib = $this->createTestLibrary('Key Migration Lib');
		$libId = (int)$lib->id;

		$kDm = $this->insertTestEntity($libId, 'key', 'Dm');
		$kDDorian = $this->insertTestEntity($libId, 'key', 'D Dorian');
		$kGerman = $this->insertTestEntity($libId, 'key', 'fis-Moll');
		$kCustom = $this->insertTestEntity($libId, 'key', 'Atonal');

		$songMulti = $this->insertTestSong($libId, 'Modulating Chorale');
		$this->entityMapper->linkSongEntity((int)$songMulti->id, (int)$kDm->id);
		$this->entityMapper->linkSongEntity((int)$songMulti->id, (int)$kDDorian->id);

		$songGerman = $this->insertTestSong($libId, 'Prelude in F#m');
		$this->entityMapper->linkSongEntity((int)$songGerman->id, (int)$kGerman->id);

		$songCustom = $this->insertTestSong($libId, 'Modern Piece');
		$this->entityMapper->linkSongEntity((int)$songCustom->id, (int)$kCustom->id);

		$output = new NullOutput();
		$connection = \OC::$server->get(Connection::class);
		$schema = new SchemaWrapper($connection, new Schema());
		$migration = new Version1028Date20261230180000($this->dbConn);
		$migration->postSchemaChange($output, static fn (): ISchemaWrapper => $schema, []);

		$store = new SongKeyStore($this->dbConn);
		$multiKeys = $store->getKeysForSong((int)$songMulti->id);
		self::assertCount(2, $multiKeys);
		self::assertSame(-1, $multiKeys[0]['accidentals']);
		self::assertSame('minor', $multiKeys[0]['mode']);
		self::assertSame('Dm', $multiKeys[0]['name']);
		self::assertSame(0, $multiKeys[0]['sortOrder']);
		self::assertSame(0, $multiKeys[1]['accidentals']);
		self::assertSame('dorian', $multiKeys[1]['mode']);
		self::assertSame('D Dorian', $multiKeys[1]['name']);
		self::assertSame(1, $multiKeys[1]['sortOrder']);

		$germanKeys = $store->getKeysForSong((int)$songGerman->id);
		self::assertCount(1, $germanKeys);
		self::assertSame(3, $germanKeys[0]['accidentals']);
		self::assertSame('minor', $germanKeys[0]['mode']);
		self::assertSame('F#m', $germanKeys[0]['name']);

		$customKeys = $store->getKeysForSong((int)$songCustom->id);
		self::assertCount(1, $customKeys);
		self::assertNull($customKeys[0]['accidentals']);
		self::assertSame('', $customKeys[0]['mode']);
		self::assertSame('Atonal', $customKeys[0]['customLabel']);

		// Re-running postSchemaChange is idempotent and does not duplicate rows
		$migration->postSchemaChange($output, static fn (): ISchemaWrapper => $schema, []);
		self::assertCount(2, $store->getKeysForSong((int)$songMulti->id));
	}
}
