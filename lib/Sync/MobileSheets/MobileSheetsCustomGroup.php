<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Sync\MobileSheets;

use JsonSerializable;

class MobileSheetsCustomGroup implements JsonSerializable {
	public function __construct(
		public int $id,
		public string $name,
		public ?string $clef = null,
		public ?string $transposition = null,
		public ?string $role = null,
	) {
	}

	/**
	 * @return array<string, int|string>
	 */
	public function jsonSerialize(): array {
		$out = [
			'id' => $this->id,
			'name' => $this->name,
		];
		if ($this->clef !== null && $this->clef !== '') {
			$out['clef'] = $this->clef;
		}
		if ($this->transposition !== null && $this->transposition !== '') {
			$out['transposition'] = $this->transposition;
		}
		if ($this->role !== null && $this->role !== '') {
			$out['role'] = $this->role;
		}
		return $out;
	}
}
