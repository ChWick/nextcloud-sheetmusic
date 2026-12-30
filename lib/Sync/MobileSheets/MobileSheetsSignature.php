<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Sync\MobileSheets;

class MobileSheetsSignature {
	public function __construct(
		public readonly int $id,
		public readonly string $name,
		public readonly ?int $numerator = null,
		public readonly ?int $denominator = null,
		public readonly string $symbol = '',
		public readonly string $customLabel = '',
		public readonly bool $isPrimary = true,
	) {
	}
}
