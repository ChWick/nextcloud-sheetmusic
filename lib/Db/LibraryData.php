<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Db;

use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsArtist;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsBook;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsComposer;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsCustomGroup;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsGenre;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsKey;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsSignature;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsSourceType;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsYear;

class LibraryData implements \JsonSerializable {
	/**
	 * @param list<Song> $songs
	 * @param list<MobileSheetsComposer> $composers
	 * @param list<MobileSheetsBook> $books
	 * @param list<MobileSheetsCustomGroup> $works
	 * @param list<MobileSheetsArtist> $artists
	 * @param list<MobileSheetsGenre> $genres
	 * @param list<MobileSheetsKey> $keys
	 * @param list<MobileSheetsCustomGroup> $tags
	 * @param list<MobileSheetsYear> $years
	 * @param list<MobileSheetsSignature> $signatures
	 * @param list<MobileSheetsSourceType> $versionLabels
	 * @param list<object> $arrangers
	 * @param list<object> $voices
	 */
	public function __construct(
		public array $songs = [],
		public array $composers = [],
		public array $books = [],
		public array $works = [],
		public array $artists = [],
		public array $genres = [],
		public array $keys = [],
		public array $tags = [],
		public array $years = [],
		public array $signatures = [],
		public array $versionLabels = [],
		public array $arrangers = [],
		public ?int $createdSongId = null,
		public array $voices = [],
	) {
	}

	/**
	 * @param array<string, mixed> $data
	 */
	public static function fromArray(array $data): self {
		return new self(
			songs: $data['songs'] ?? [],
			composers: $data['composers'] ?? [],
			books: $data['books'] ?? [],
			works: $data['works'] ?? [],
			artists: $data['artists'] ?? [],
			genres: $data['genres'] ?? [],
			keys: $data['keys'] ?? [],
			tags: $data['tags'] ?? [],
			years: $data['years'] ?? [],
			signatures: $data['signatures'] ?? [],
			versionLabels: $data['versionLabels'] ?? [],
			arrangers: $data['arrangers'] ?? [],
			createdSongId: isset($data['createdSongId']) ? (int)$data['createdSongId'] : null,
			voices: $data['voices'] ?? ($data['instruments'] ?? []),
		);
	}

	/**
	 * @return array<string, mixed>
	 */
	public function toArray(): array {
		$data = [
			'songs' => $this->songs,
			'composers' => $this->composers,
			'books' => $this->books,
			'works' => $this->works,
			'artists' => $this->artists,
			'genres' => $this->genres,
			'keys' => $this->keys,
			'tags' => $this->tags,
			'years' => $this->years,
			'signatures' => $this->signatures,
			'versionLabels' => $this->versionLabels,
			'voices' => $this->voices,
			'arrangers' => $this->arrangers,
		];
		if ($this->createdSongId !== null) {
			$data['createdSongId'] = $this->createdSongId;
		}
		return $data;
	}

	/**
	 * @return array<string, mixed>
	 */
	public function jsonSerialize(): array {
		return $this->toArray();
	}
}
