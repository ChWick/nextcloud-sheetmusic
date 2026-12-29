<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Sync\MobileSheets;

use JsonSerializable;

class MobileSheetsCustomGroup implements JsonSerializable {
	/**
	 * @param list<int>|null $composerIds
	 */
	public function __construct(
		public int $id,
		public string $name,
		public ?string $clef = null,
		public ?string $transposition = null,
		public ?string $role = null,
		public ?string $workType = null,
		public ?string $opus = null,
		public ?string $catalogNumber = null,
		public ?string $altTitles = null,
		public ?array $composerIds = null,
		public ?string $partNumber = null,
	) {
	}

	/**
	 * @return array<string, mixed>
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
		if ($this->workType !== null && $this->workType !== '') {
			$out['workType'] = $this->workType;
		}
		if ($this->opus !== null && $this->opus !== '') {
			$out['opus'] = $this->opus;
		}
		if ($this->catalogNumber !== null && $this->catalogNumber !== '') {
			$out['catalogNumber'] = $this->catalogNumber;
		}
		if ($this->altTitles !== null && $this->altTitles !== '') {
			$out['altTitles'] = $this->altTitles;
		}
		if ($this->composerIds !== null && $this->composerIds !== []) {
			$out['composerIds'] = $this->composerIds;
		}
		if ($this->partNumber !== null && $this->partNumber !== '') {
			$out['partNumber'] = $this->partNumber;
		}
		return $out;
	}
}
