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
use OCA\SheetMusic\Migration\Version1027Date20261229180000;
use PHPUnit\Framework\TestCase;

final class Version1027MigrationTest extends TestCase {
	public function testChangeSchemaCreatesBookMetaTableAndIsIdempotent(): void {
		$output = new NullOutput();
		$connection = \OC::$server->get(\OC\DB\Connection::class);
		$schema = new SchemaWrapper($connection, new Schema());

		$migration = new Version1027Date20261229180000();
		$res = $migration->changeSchema($output, fn () => $schema, []);

		self::assertSame($schema, $res);
		self::assertTrue($schema->hasTable('sheetmusic_book_meta'));
		$table = $schema->getTable('sheetmusic_book_meta');
		self::assertTrue($table->hasColumn('id'));
		self::assertTrue($table->hasColumn('library_id'));
		self::assertTrue($table->hasColumn('book_id'));
		self::assertTrue($table->hasColumn('publisher'));
		self::assertTrue($table->hasColumn('edition'));
		self::assertTrue($table->hasColumn('editor'));
		self::assertTrue($table->hasColumn('isbn'));
		self::assertTrue($table->hasColumn('updated_at'));

		// Re-running on a schema that already has sheetmusic_book_meta is a safe no-op
		$resAgain = $migration->changeSchema($output, fn () => $schema, []);
		self::assertSame($schema, $resAgain);
	}
}
