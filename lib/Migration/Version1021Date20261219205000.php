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

class Version1021Date20261219205000 extends SimpleMigrationStep {
	#[\Override]
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();

		if (!$schema->hasTable('sheetmusic_midi_presets')) {
			$table = $schema->createTable('sheetmusic_midi_presets');
			$table->addColumn('id', Types::BIGINT, [
				'autoincrement' => true,
				'notnull' => true,
				'unsigned' => true,
			]);
			$table->addColumn('user_id', Types::STRING, [
				'length' => 64,
				'notnull' => true,
			]);
			$table->addColumn('client_id', Types::STRING, [
				'length' => 64,
				'notnull' => true,
			]);
			$table->addColumn('label', Types::STRING, [
				'length' => 255,
				'notnull' => true,
			]);
			$table->addColumn('type', Types::STRING, [
				'length' => 16,
				'notnull' => true,
				'default' => 'pc',
			]);
			$table->addColumn('channel', Types::INTEGER, [
				'notnull' => true,
				'default' => 1,
			]);
			$table->addColumn('data1', Types::INTEGER, [
				'notnull' => true,
				'default' => 0,
			]);
			$table->addColumn('data2', Types::INTEGER, [
				'notnull' => false,
			]);
			$table->addColumn('bank_msb', Types::INTEGER, [
				'notnull' => false,
			]);
			$table->addColumn('bank_lsb', Types::INTEGER, [
				'notnull' => false,
			]);
			$table->addColumn('raw_hex', Types::TEXT, [
				'notnull' => false,
			]);
			$table->addColumn('sort_order', Types::INTEGER, [
				'notnull' => true,
				'default' => 0,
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
			$table->addUniqueIndex(['user_id', 'client_id'], 'sm_mp_user_client_uniq');
			$table->addIndex(['user_id'], 'sm_mp_user_idx');
		}

		return $schema;
	}
}
