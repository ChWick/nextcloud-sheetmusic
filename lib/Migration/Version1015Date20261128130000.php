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

class Version1015Date20261128130000 extends SimpleMigrationStep {
	#[\Override]
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();

		if ($schema->hasTable('sheetmusic_practice_sessions')) {
			$table = $schema->getTable('sheetmusic_practice_sessions');
			if (!$table->hasColumn('tempo_bpm')) {
				$table->addColumn('tempo_bpm', Types::INTEGER, [
					'notnull' => false,
				]);
			}
			if (!$table->hasColumn('notes')) {
				$table->addColumn('notes', Types::TEXT, [
					'notnull' => false,
				]);
			}
		}

		return $schema;
	}
}
