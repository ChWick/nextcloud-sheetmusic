<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Sync\MobileSheets;

use JsonSerializable;

class MobileSheetsBook implements JsonSerializable {
	public function __construct(
		public readonly int $id,
		public readonly string $title,
		public readonly ?string $songNumber = null,
		public ?string $publisher = null,
		public ?string $edition = null,
		public ?string $editor = null,
		public ?string $isbn = null,
	) {
	}

	/**
	 * @return array<string, mixed>
	 */
	public function jsonSerialize(): array {
		$out = [
			'id' => $this->id,
			'title' => $this->title,
			'songNumber' => $this->songNumber,
		];
		if ($this->publisher !== null && $this->publisher !== '') {
			$out['publisher'] = $this->publisher;
		}
		if ($this->edition !== null && $this->edition !== '') {
			$out['edition'] = $this->edition;
		}
		if ($this->editor !== null && $this->editor !== '') {
			$out['editor'] = $this->editor;
		}
		if ($this->isbn !== null && $this->isbn !== '') {
			$out['isbn'] = $this->isbn;
		}
		return $out;
	}
}
