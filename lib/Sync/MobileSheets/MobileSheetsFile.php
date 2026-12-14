<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Sync\MobileSheets;

class MobileSheetsFile {
	/**
	 * @param ?array<string, array{left: float, top: float, right: float, bottom: float}> $cropBoxes
	 * @param list<int> $voiceIds
	 * @param ?array{edition?: string, publisher?: string, editor?: string, license?: string, sourceUrl?: string, externalId?: string} $provenance
	 */
	public function __construct(
		public readonly int $id,
		public readonly string $path,
		public readonly ?string $pageOrder = null,
		public readonly int $pageCount = 0,
		public readonly int $fileId = 0,
		public readonly ?int $updatedAt = null,
		public readonly ?array $cropBoxes = null,
		public readonly string $category = 'score',
		public readonly ?string $audioRole = null,
		public readonly array $voiceIds = [],
		public readonly ?array $provenance = null,
	) {
	}
}
