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

class Version1022Date20261219220000 extends SimpleMigrationStep {
	#[\Override]
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();

		if (!$schema->hasTable('sheetmusic_custom_stamps')) {
			$table = $schema->createTable('sheetmusic_custom_stamps');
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
			$table->addColumn('name', Types::STRING, [
				'length' => 255,
				'notnull' => true,
			]);
			$table->addColumn('category', Types::STRING, [
				'length' => 64,
				'notnull' => true,
				'default' => 'General',
			]);
			$table->addColumn('kind', Types::STRING, [
				'length' => 16,
				'notnull' => true,
				'default' => 'svg',
			]);
			$table->addColumn('content', Types::TEXT, [
				'notnull' => true,
			]);
			$table->addColumn('aspect_ratio', Types::FLOAT, [
				'notnull' => true,
				'default' => 1.0,
			]);
			$table->addColumn('tintable', Types::BOOLEAN, [
				'notnull' => true,
				'default' => false,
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
			$table->addUniqueIndex(['user_id', 'client_id'], 'sm_cs_user_client_uniq');
			$table->addIndex(['user_id'], 'sm_cs_user_idx');
		}

		return $schema;
	}
}
