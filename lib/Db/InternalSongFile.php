<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Db;

use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsPdf;
use OCA\SheetMusic\Util\SongFileClassifier;

class InternalSongFile {
	public const FILE_TYPE_OTHER = 0;
	public const FILE_TYPE_PDF = 1;
	public const FILE_TYPE_IMAGE = 2;
	public const FILE_TYPE_TEXT = 3;
	public const FILE_TYPE_ABC = 4;
	public const FILE_TYPE_AUDIO = 5;
	public const FILE_TYPE_MIDI = 6;
	public const FILE_TYPE_SOURCE = 7;

	public const CATEGORY_SCORE = 'score';
	public const CATEGORY_AUDIO = 'audio';
	public const CATEGORY_SOURCE = 'source';
	public const CATEGORY_SUPPLEMENTAL = 'supplemental';
	public const VALID_CATEGORIES = [
		self::CATEGORY_SCORE,
		self::CATEGORY_AUDIO,
		self::CATEGORY_SOURCE,
		self::CATEGORY_SUPPLEMENTAL,
	];

	public const AUDIO_ROLE_FULL_MIX = 'full_mix';
	public const AUDIO_ROLE_BACKING = 'backing';
	public const AUDIO_ROLE_STEM = 'stem';
	public const AUDIO_ROLE_PRACTICE = 'practice';
	public const AUDIO_ROLE_MIDI = 'midi';
	public const VALID_AUDIO_ROLES = [
		self::AUDIO_ROLE_FULL_MIX,
		self::AUDIO_ROLE_BACKING,
		self::AUDIO_ROLE_STEM,
		self::AUDIO_ROLE_PRACTICE,
		self::AUDIO_ROLE_MIDI,
	];

	public static function determineFileType(string $path): int {
		return SongFileClassifier::classifyPath($path)['type'];
	}

	public static function normalizeCategory(?string $category, int $type = self::FILE_TYPE_PDF): string {
		if ($category !== null && in_array($category, self::VALID_CATEGORIES, true)) {
			return $category;
		}
		return match ($type) {
			self::FILE_TYPE_AUDIO, self::FILE_TYPE_MIDI => self::CATEGORY_AUDIO,
			self::FILE_TYPE_SOURCE => self::CATEGORY_SOURCE,
			self::FILE_TYPE_OTHER => self::CATEGORY_SUPPLEMENTAL,
			default => self::CATEGORY_SCORE,
		};
	}

	public static function normalizeAudioRole(?string $audioRole): ?string {
		if ($audioRole === null || trim($audioRole) === '') {
			return null;
		}
		$trimmed = strtolower(trim($audioRole));
		return in_array($trimmed, self::VALID_AUDIO_ROLES, true) ? $trimmed : null;
	}

	/**
	 * @param list<int> $voiceIds
	 */
	public function __construct(
		public ?int $id = null,
		public string $uuid = '',
		public int $songId = 0,
		public int $fileId = 0,
		public ?string $pageOrder = null,
		public int $pageCount = 0,
		public int $fileSize = 0,
		public ?int $fileHash = null,
		public int $type = 0,
		public ?int $clientId = null,
		public int $createdAt = 0,
		public int $updatedAt = 0,
		public ?int $deletedAt = null,
		public ?string $cropBoxes = null,
		public ?int $cropBoxesHash = null,
		public string $category = self::CATEGORY_SCORE,
		public ?string $audioRole = null,
		public array $voiceIds = [],
	) {
	}

	/**
	 * Validate and normalize a map of 1-indexed page numbers to normalized [0..1] crop boxes.
	 *
	 * @param array<mixed> $raw
	 * @return array<string, array{left: float, top: float, right: float, bottom: float}>
	 */
	public static function sanitizeCropBoxes(array $raw): array {
		$clean = [];
		foreach ($raw as $pageKey => $box) {
			if (!is_numeric($pageKey)) {
				continue;
			}
			$pageNum = (int)$pageKey;
			if ($pageNum < 1 || $pageNum > 5000 || !is_array($box)) {
				continue;
			}
			$left = isset($box['left']) && is_numeric($box['left']) ? (float)$box['left'] : null;
			$top = isset($box['top']) && is_numeric($box['top']) ? (float)$box['top'] : null;
			$right = isset($box['right']) && is_numeric($box['right']) ? (float)$box['right'] : null;
			$bottom = isset($box['bottom']) && is_numeric($box['bottom']) ? (float)$box['bottom'] : null;
			if ($left === null || $top === null || $right === null || $bottom === null) {
				continue;
			}
			$left = max(0.0, min(1.0, round($left, 4)));
			$top = max(0.0, min(1.0, round($top, 4)));
			$right = max(0.0, min(1.0, round($right, 4)));
			$bottom = max(0.0, min(1.0, round($bottom, 4)));
			if ($right <= $left || $bottom <= $top) {
				continue;
			}
			$clean[(string)$pageNum] = [
				'left' => $left,
				'top' => $top,
				'right' => $right,
				'bottom' => $bottom,
			];
		}
		return $clean;
	}

	/**
	 * Decode cached per-page tight crop boxes if present and matching the current file hash.
	 *
	 * @return ?array<string, array{left: float, top: float, right: float, bottom: float}>
	 */
	public function getCropBoxesMap(): ?array {
		if ($this->cropBoxes === null || $this->cropBoxes === '') {
			return null;
		}
		if ($this->fileHash !== null && $this->cropBoxesHash !== null && $this->cropBoxesHash !== $this->fileHash) {
			return null;
		}
		$decoded = json_decode($this->cropBoxes, true);
		if (!is_array($decoded) || $decoded === []) {
			return null;
		}
		$valid = self::sanitizeCropBoxes($decoded);
		return $valid !== [] ? $valid : null;
	}

	public function invalidateCropBoxes(): void {
		$this->cropBoxes = null;
		$this->cropBoxesHash = null;
	}

	/**
	 * Normalizes a page order string.
	 * If empty, defaults to '1-N' (or '1-1').
	 * If provided, preserves whatever MobileSheets uploaded (e.g. '1', '1-1', '1,2,3').
	 */
	public static function normalizePageOrder(?string $pageOrder, int $pageCount = 1): ?string {
		if ($pageOrder === null) {
			return null;
		}
		$trimmed = trim($pageOrder);
		if ($trimmed === '') {
			return MobileSheetsPdf::pageOrder($pageCount);
		}
		return $trimmed;
	}

	/**
	 * Page order to keep after a file's page count changed.
	 */
	public static function refreshPageOrder(?string $currentOrder, int $oldPageCount, int $newPageCount): string {
		$current = trim((string)$currentOrder);
		if ($current === ''
			|| $current === MobileSheetsPdf::pageOrder($oldPageCount)
			|| $current === MobileSheetsPdf::pageOrder(1)
			|| $current === '1') {
			return MobileSheetsPdf::pageOrder($newPageCount);
		}
		return $current;
	}

	/**
	 * @param array<string, mixed> $row
	 */
	public static function fromRow(array $row): self {
		$pageCount = isset($row['page_count']) ? (int)$row['page_count'] : 0;
		$rawPageOrder = isset($row['page_order']) && $row['page_order'] !== null ? (string)$row['page_order'] : null;
		$pageOrder = self::normalizePageOrder($rawPageOrder, $pageCount);
		$type = isset($row['type']) ? (int)$row['type'] : 0;
		$rawCategory = isset($row['category']) && $row['category'] !== null ? (string)$row['category'] : null;
		$rawAudioRole = isset($row['audio_role']) && $row['audio_role'] !== null ? (string)$row['audio_role'] : null;

		return new self(
			id: isset($row['id']) ? (int)$row['id'] : null,
			uuid: (string)$row['uuid'],
			songId: (int)$row['song_id'],
			fileId: (int)$row['file_id'],
			pageOrder: $pageOrder,
			pageCount: $pageCount,
			fileSize: isset($row['file_size']) ? (int)$row['file_size'] : 0,
			fileHash: isset($row['file_hash']) && $row['file_hash'] !== null ? (int)$row['file_hash'] : null,
			type: $type,
			clientId: isset($row['client_id']) && $row['client_id'] !== null ? (int)$row['client_id'] : null,
			createdAt: isset($row['created_at']) ? (int)$row['created_at'] : 0,
			updatedAt: isset($row['updated_at']) ? (int)$row['updated_at'] : 0,
			deletedAt: isset($row['deleted_at']) && $row['deleted_at'] !== null ? (int)$row['deleted_at'] : null,
			cropBoxes: isset($row['crop_boxes']) && $row['crop_boxes'] !== null ? (string)$row['crop_boxes'] : null,
			cropBoxesHash: isset($row['crop_boxes_hash']) && $row['crop_boxes_hash'] !== null ? (int)$row['crop_boxes_hash'] : null,
			category: self::normalizeCategory($rawCategory, $type),
			audioRole: self::normalizeAudioRole($rawAudioRole),
		);
	}

	/**
	 * @return array<string, mixed>
	 */
	public function toRow(): array {
		return [
			'id' => $this->id,
			'uuid' => $this->uuid,
			'song_id' => $this->songId,
			'file_id' => $this->fileId,
			'page_order' => $this->pageOrder,
			'page_count' => $this->pageCount,
			'file_size' => $this->fileSize,
			'file_hash' => $this->fileHash,
			'type' => $this->type,
			'client_id' => $this->clientId,
			'created_at' => $this->createdAt,
			'updated_at' => $this->updatedAt,
			'deleted_at' => $this->deletedAt,
			'crop_boxes' => $this->cropBoxes,
			'crop_boxes_hash' => $this->cropBoxesHash,
			'category' => $this->category,
			'audio_role' => $this->audioRole,
		];
	}
}
