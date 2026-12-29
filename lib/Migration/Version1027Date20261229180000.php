<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Migration;

use Closure;
use OCP\DB\ISchemaWrapper;
use OCP\DB\Types;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

/**
 * Adds normalized book metadata (`sheetmusic_book_meta`) storing optional
 * publisher, edition/volume, editor/author, and ISBN/catalog number per book entity.
 */
class Version1027Date20261229180000 extends SimpleMigrationStep {
	#[\Override]
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();

		if (!$schema->hasTable('sheetmusic_book_meta')) {
			$table = $schema->createTable('sheetmusic_book_meta');
			$table->addColumn('id', Types::BIGINT, [
				'autoincrement' => true,
				'notnull' => true,
				'unsigned' => true,
			]);
			$table->addColumn('library_id', Types::BIGINT, [
				'notnull' => true,
			]);
			$table->addColumn('book_id', Types::BIGINT, [
				'notnull' => true,
			]);
			$table->addColumn('publisher', Types::STRING, [
				'length' => 128,
				'notnull' => true,
				'default' => '',
			]);
			$table->addColumn('edition', Types::STRING, [
				'length' => 128,
				'notnull' => true,
				'default' => '',
			]);
			$table->addColumn('editor', Types::STRING, [
				'length' => 128,
				'notnull' => true,
				'default' => '',
			]);
			$table->addColumn('isbn', Types::STRING, [
				'length' => 64,
				'notnull' => true,
				'default' => '',
			]);
			$table->addColumn('updated_at', Types::BIGINT, [
				'notnull' => true,
				'default' => 0,
			]);
			$table->setPrimaryKey(['id']);
			$table->addUniqueIndex(['library_id', 'book_id'], 'sm_bm_lib_book_uniq');
			$table->addIndex(['library_id'], 'sm_bm_lib_idx');
		}

		return $schema;
	}
}
