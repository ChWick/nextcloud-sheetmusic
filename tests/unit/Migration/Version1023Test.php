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
use OCA\SheetMusic\Migration\Version1023Date20261221100000;
use PHPUnit\Framework\TestCase;
use TestSupport\RealMobileSheetsTestTrait;

final class Version1023Test extends TestCase {
	use RealMobileSheetsTestTrait;

	protected function setUp(): void {
		parent::setUp();
		$this->setUpRealMobileSheetsEnvironment();
	}

	protected function tearDown(): void {
		$this->tearDownRealMobileSheetsEnvironment();
		parent::tearDown();
	}

	public function testChangeSchemaCreatesFileSettingsAndEntityMetaTables(): void {
		$output = new NullOutput();
		$connection = \OC::$server->get(\OC\DB\Connection::class);
		$schema = new SchemaWrapper($connection, new Schema());

		$migration = new Version1023Date20261221100000($this->dbConn);
		$res = $migration->changeSchema($output, fn () => $schema, []);

		self::assertSame($schema, $res);
		self::assertTrue($schema->hasTable('sheetmusic_file_settings'));
		$fsTable = $schema->getTable('sheetmusic_file_settings');
		self::assertTrue($fsTable->hasColumn('file_id'));
		self::assertTrue($fsTable->hasColumn('music_font'));
		self::assertTrue($fsTable->hasColumn('annotation_layers'));

		self::assertTrue($schema->hasTable('sheetmusic_entity_meta'));
		$emTable = $schema->getTable('sheetmusic_entity_meta');
		self::assertTrue($emTable->hasColumn('library_id'));
		self::assertTrue($emTable->hasColumn('entity_kind'));
		self::assertTrue($emTable->hasColumn('entity_id'));
		self::assertTrue($emTable->hasColumn('is_draft'));
		self::assertTrue($emTable->hasColumn('reference_book_id'));
		self::assertTrue($emTable->hasColumn('clef'));
		self::assertTrue($emTable->hasColumn('transposition'));
		self::assertTrue($emTable->hasColumn('role'));
	}
}
