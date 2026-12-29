<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace Migration;

use Doctrine\DBAL\Schema\Schema;
use OC\DB\SchemaWrapper;
use OC\Migration\NullOutput;
use OCA\SheetMusic\Db\InternalEntity;
use OCA\SheetMusic\Db\InternalSong;
use OCA\SheetMusic\Migration\Version1026Date20261229173000;
use OCA\SheetMusic\Service\WorkMetadataStore;
use OCP\DB\ISchemaWrapper;
use OCP\Migration\IOutput;
use PHPUnit\Framework\TestCase;
use TestSupport\RealMobileSheetsTestTrait;

final class Version1026MigrationTest extends TestCase {
	use RealMobileSheetsTestTrait;

	protected function setUp(): void {
		parent::setUp();
		$this->setUpRealMobileSheetsEnvironment();
	}

	protected function tearDown(): void {
		$this->tearDownRealMobileSheetsEnvironment();
		parent::tearDown();
	}

	public function testChangeSchemaCreatesWorkMetaAndWorkComposersTables(): void {
		$output = new NullOutput();
		$connection = \OC::$server->get(\OC\DB\Connection::class);
		$schema = new SchemaWrapper($connection, new Schema());

		$migration = new Version1026Date20261229173000($this->dbConn);
		$res = $migration->changeSchema($output, fn () => $schema, []);

		self::assertSame($schema, $res);
		self::assertTrue($schema->hasTable('sheetmusic_work_meta'));
		$metaTable = $schema->getTable('sheetmusic_work_meta');
		self::assertTrue($metaTable->hasColumn('library_id'));
		self::assertTrue($metaTable->hasColumn('work_id'));
		self::assertTrue($metaTable->hasColumn('work_type'));
		self::assertTrue($metaTable->hasColumn('opus'));
		self::assertTrue($metaTable->hasColumn('catalog_number'));
		self::assertTrue($metaTable->hasColumn('alt_titles'));

		self::assertTrue($schema->hasTable('sheetmusic_work_composers'));
		$compTable = $schema->getTable('sheetmusic_work_composers');
		self::assertTrue($compTable->hasColumn('library_id'));
		self::assertTrue($compTable->hasColumn('work_id'));
		self::assertTrue($compTable->hasColumn('composer_id'));
	}

	public function testPostSchemaChangeBackfillsUnambiguousWorkComposersAndUniformCatalogWithoutMixing(): void {
		$lib = $this->createTestLibrary('/Migration1026Test_' . bin2hex(random_bytes(4)));
		$libId = (int)$lib->id;

		$mozart = $this->entityMapper->insert(new InternalEntity(null, 'm1026-c1', $libId, 'composer', 'W. A. Mozart'));
		$elton = $this->entityMapper->insert(new InternalEntity(null, 'm1026-c2', $libId, 'composer', 'Elton John'));
		$bowie = $this->entityMapper->insert(new InternalEntity(null, 'm1026-c3', $libId, 'composer', 'David Bowie'));

		// Single-composer opera with uniform K. 620 on both arias
		$zauberfloete = $this->entityMapper->insert(new InternalEntity(null, 'm1026-w1', $libId, 'work', 'Die Zauberflöte'));
		$aria1 = $this->songMapper->insert(new InternalSong(null, 'm1026-s1', $libId, 'Der Hölle Rache', catalogNumber: 'K. 620'));
		$aria2 = $this->songMapper->insert(new InternalSong(null, 'm1026-s2', $libId, 'Dies Bildnis', catalogNumber: 'K. 620'));
		$this->entityMapper->linkSongEntity((int)$aria1->id, (int)$zauberfloete->id);
		$this->entityMapper->linkSongEntity((int)$aria2->id, (int)$zauberfloete->id);
		$this->entityMapper->linkSongEntity((int)$aria1->id, (int)$mozart->id);
		$this->entityMapper->linkSongEntity((int)$aria2->id, (int)$mozart->id);

		// Multi-composer jukebox musical with different composers & different catalog values
		$jukebox = $this->entityMapper->insert(new InternalEntity(null, 'm1026-w2', $libId, 'work', 'Moulin Rouge!'));
		$jSong1 = $this->songMapper->insert(new InternalSong(null, 'm1026-s3', $libId, 'Your Song', opus: 'Op. 1'));
		$jSong2 = $this->songMapper->insert(new InternalSong(null, 'm1026-s4', $libId, 'Heroes', opus: 'Op. 2'));
		$this->entityMapper->linkSongEntity((int)$jSong1->id, (int)$jukebox->id);
		$this->entityMapper->linkSongEntity((int)$jSong2->id, (int)$jukebox->id);
		$this->entityMapper->linkSongEntity((int)$jSong1->id, (int)$elton->id);
		$this->entityMapper->linkSongEntity((int)$jSong2->id, (int)$bowie->id);

		$schema = $this->createMock(ISchemaWrapper::class);
		$schema->method('hasTable')->willReturn(true);

		$migration = new Version1026Date20261229173000($this->dbConn);
		$migration->postSchemaChange($this->createMock(IOutput::class), static fn () => $schema, []);

		$store = new WorkMetadataStore($this->dbConn);

		// Single-composer work gets Mozart + promoted K. 620; redundant K. 620 cleared from both arias
		$zMeta = $store->getWorkMeta($libId, (int)$zauberfloete->id);
		self::assertSame([(int)$mozart->id], $zMeta['composerIds']);
		self::assertSame('K. 620', $zMeta['catalogNumber']);
		self::assertNull($this->songMapper->findById((int)$aria1->id)?->catalogNumber);
		self::assertNull($this->songMapper->findById((int)$aria2->id)?->catalogNumber);

		// Multi-composer work stays empty (never mixes composers!) and differing opus values stay on songs
		$jMeta = $store->getWorkMeta($libId, (int)$jukebox->id);
		self::assertSame([], $jMeta['composerIds']);
		self::assertSame('', $jMeta['opus']);
		self::assertSame('Op. 1', $this->songMapper->findById((int)$jSong1->id)?->opus);
		self::assertSame('Op. 2', $this->songMapper->findById((int)$jSong2->id)?->opus);
	}
}
