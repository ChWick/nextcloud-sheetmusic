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

class Version1014Date20261128120000 extends SimpleMigrationStep {
	#[\Override]
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();

		if (!$schema->hasTable('sheetmusic_practice_sessions')) {
			$table = $schema->createTable('sheetmusic_practice_sessions');
			$table->addColumn('id', Types::BIGINT, [
				'autoincrement' => true,
				'notnull' => true,
			]);
			$table->addColumn('user_id', Types::STRING, [
				'length' => 64,
				'notnull' => true,
			]);
			$table->addColumn('library_id', Types::BIGINT, [
				'notnull' => true,
			]);
			$table->addColumn('song_id', Types::BIGINT, [
				'notnull' => true,
				'default' => 0,
			]);
			$table->addColumn('song_title', Types::STRING, [
				'length' => 255,
				'notnull' => true,
				'default' => '',
			]);
			$table->addColumn('setlist_id', Types::BIGINT, [
				'notnull' => false,
			]);
			$table->addColumn('setlist_name', Types::STRING, [
				'length' => 255,
				'notnull' => false,
			]);
			$table->addColumn('started_at', Types::BIGINT, [
				'notnull' => true,
			]);
			$table->addColumn('ended_at', Types::BIGINT, [
				'notnull' => true,
			]);
			$table->addColumn('duration_seconds', Types::INTEGER, [
				'notnull' => true,
				'default' => 0,
			]);
			$table->setPrimaryKey(['id']);
			$table->addIndex(['user_id', 'library_id'], 'sm_practice_user_lib_idx');
			$table->addIndex(['user_id', 'library_id', 'song_id'], 'sm_practice_song_idx');
		}

		if (!$schema->hasTable('sheetmusic_smart_collections')) {
			$table = $schema->createTable('sheetmusic_smart_collections');
			$table->addColumn('id', Types::BIGINT, [
				'autoincrement' => true,
				'notnull' => true,
			]);
			$table->addColumn('client_id', Types::STRING, [
				'length' => 64,
				'notnull' => true,
			]);
			$table->addColumn('user_id', Types::STRING, [
				'length' => 64,
				'notnull' => true,
			]);
			$table->addColumn('library_id', Types::BIGINT, [
				'notnull' => true,
			]);
			$table->addColumn('name', Types::STRING, [
				'length' => 255,
				'notnull' => true,
			]);
			$table->addColumn('match_mode', Types::STRING, [
				'length' => 16,
				'notnull' => true,
				'default' => 'all',
			]);
			$table->addColumn('rules_json', Types::TEXT, [
				'notnull' => true,
			]);
			$table->addColumn('filter_query_json', Types::TEXT, [
				'notnull' => false,
			]);
			$table->addColumn('created_at', Types::BIGINT, [
				'notnull' => true,
				'default' => 0,
			]);
			$table->addColumn('updated_at', Types::BIGINT, [
				'notnull' => true,
				'default' => 0,
			]);
			$table->setPrimaryKey(['id']);
			$table->addIndex(['user_id', 'library_id'], 'sm_smart_col_user_lib_idx');
			$table->addUniqueIndex(['user_id', 'library_id', 'client_id'], 'sm_smart_col_uniq_idx');
		}

		return $schema;
	}
}
