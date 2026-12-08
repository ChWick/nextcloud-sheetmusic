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

class Version1019Date20261208141000 extends SimpleMigrationStep {
	#[\Override]
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();

		if ($schema->hasTable('sheetmusic_songs')) {
			$songsTable = $schema->getTable('sheetmusic_songs');
			if (!$songsTable->hasColumn('parent_relation_label')) {
				$songsTable->addColumn('parent_relation_label', Types::STRING, [
					'length' => 64,
					'notnull' => false,
				]);
			}
		}

		return $schema;
	}
}
