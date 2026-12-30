<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Sync\MobileSheets;

class MobileSheetsKey {
	public function __construct(
		public readonly int $id,
		public readonly string $name,
		public readonly ?int $accidentals = null,
		public readonly string $mode = '',
		public readonly string $customLabel = '',
		public readonly bool $isPrimary = true,
	) {
	}
}
