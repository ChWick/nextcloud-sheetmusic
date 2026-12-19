<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Db;

class InternalSong {
	public function __construct(
		public ?int $id = null,
		public string $uuid = '',
		public int $libraryId = 0,
		public string $title = '',
		public ?string $sortTitle = null,
		public ?int $rating = null,
		public ?int $difficulty = null,
		public ?int $duration = null,
		public ?string $keywords = null,
		public ?string $notes = null,
		public ?string $opus = null,
		public ?string $catalogNumber = null,
		public ?string $songNumber = null,
		public ?int $clientId = null,
		public int $createdAt = 0,
		public int $updatedAt = 0,
		public ?int $deletedAt = null,
		public ?int $folderId = null,
		public ?string $midiCommandsJson = null,
	) {
	}

	/**
	 * @param array<mixed> $raw
	 * @return list<array<string, mixed>>
	 */
	public static function sanitizeMidiCommands(array $raw): array {
		$clean = [];
		foreach ($raw as $idx => $entry) {
			if (!is_array($entry)) {
				continue;
			}
			$type = isset($entry['type']) && is_string($entry['type']) ? strtolower(trim($entry['type'])) : 'pc';
			if (!in_array($type, ['pc', 'cc', 'note', 'raw'], true)) {
				$type = 'pc';
			}
			$trigger = isset($entry['trigger']) && is_string($entry['trigger']) ? strtolower(trim($entry['trigger'])) : 'on_load';
			if (!in_array($trigger, ['on_load', 'on_page', 'manual'], true)) {
				$trigger = 'on_load';
			}
			$pageNum = isset($entry['pageNum']) && is_numeric($entry['pageNum']) && (int)$entry['pageNum'] >= 1
				? (int)$entry['pageNum']
				: null;
			$id = isset($entry['id']) && is_string($entry['id']) && trim($entry['id']) !== ''
				? trim($entry['id'])
				: ('midi_' . ($idx + 1));
			$label = isset($entry['label']) && is_string($entry['label']) ? trim($entry['label']) : '';
			$channel = isset($entry['channel']) && is_numeric($entry['channel'])
				? max(1, min(16, (int)$entry['channel']))
				: 1;
			$data1 = isset($entry['data1']) && is_numeric($entry['data1'])
				? max(0, min(127, (int)$entry['data1']))
				: 0;
			$data2 = isset($entry['data2']) && is_numeric($entry['data2'])
				? max(0, min(127, (int)$entry['data2']))
				: null;
			$bankMsb = isset($entry['bankMsb']) && is_numeric($entry['bankMsb'])
				? max(0, min(127, (int)$entry['bankMsb']))
				: null;
			$bankLsb = isset($entry['bankLsb']) && is_numeric($entry['bankLsb'])
				? max(0, min(127, (int)$entry['bankLsb']))
				: null;
			$rawHex = isset($entry['rawHex']) && is_string($entry['rawHex'])
				? trim($entry['rawHex'])
				: null;
			$voiceId = isset($entry['voiceId']) && is_numeric($entry['voiceId']) && (int)$entry['voiceId'] > 0
				? (int)$entry['voiceId']
				: null;
			$fileId = isset($entry['fileId']) && is_numeric($entry['fileId']) && (int)$entry['fileId'] > 0
				? (int)$entry['fileId']
				: null;

			$item = [
				'id' => $id,
				'label' => $label,
				'type' => $type,
				'channel' => $channel,
				'data1' => $data1,
				'trigger' => $trigger,
			];
			if ($data2 !== null) {
				$item['data2'] = $data2;
			}
			if ($bankMsb !== null) {
				$item['bankMsb'] = $bankMsb;
			}
			if ($bankLsb !== null) {
				$item['bankLsb'] = $bankLsb;
			}
			if ($rawHex !== null && $rawHex !== '') {
				$item['rawHex'] = $rawHex;
			}
			if ($voiceId !== null) {
				$item['voiceId'] = $voiceId;
			}
			if ($fileId !== null) {
				$item['fileId'] = $fileId;
			}
			if ($trigger === 'on_page' && $pageNum !== null) {
				$item['pageNum'] = $pageNum;
			}
			$clean[] = $item;
		}
		return $clean;
	}

	/**
	 * @return list<array<string, mixed>>
	 */
	public function getMidiCommands(): array {
		if ($this->midiCommandsJson === null || trim($this->midiCommandsJson) === '') {
			return [];
		}
		$decoded = json_decode($this->midiCommandsJson, true);
		if (!is_array($decoded)) {
			return [];
		}
		return self::sanitizeMidiCommands($decoded);
	}

	/**
	 * @param array<string, mixed> $row
	 */
	public static function fromRow(array $row): self {
		return new self(
			id: isset($row['id']) ? (int)$row['id'] : null,
			uuid: (string)$row['uuid'],
			libraryId: (int)$row['library_id'],
			title: (string)$row['title'],
			sortTitle: isset($row['sort_title']) && $row['sort_title'] !== null ? (string)$row['sort_title'] : null,
			rating: isset($row['rating']) && (int)$row['rating'] > 0 ? (int)$row['rating'] : null,
			difficulty: isset($row['difficulty']) && (int)$row['difficulty'] > 0 ? (int)$row['difficulty'] : null,
			duration: isset($row['duration']) && (int)$row['duration'] > 0 ? (int)$row['duration'] : null,
			keywords: isset($row['keywords']) && $row['keywords'] !== null ? (string)$row['keywords'] : null,
			notes: isset($row['notes']) && $row['notes'] !== null ? (string)$row['notes'] : null,
			opus: isset($row['opus']) && $row['opus'] !== null ? (string)$row['opus'] : null,
			catalogNumber: isset($row['catalog_number']) && $row['catalog_number'] !== null ? (string)$row['catalog_number'] : null,
			songNumber: isset($row['song_number']) && $row['song_number'] !== null ? (string)$row['song_number'] : null,
			clientId: isset($row['client_id']) && $row['client_id'] !== null ? (int)$row['client_id'] : null,
			createdAt: isset($row['created_at']) ? (int)$row['created_at'] : 0,
			updatedAt: isset($row['updated_at']) ? (int)$row['updated_at'] : 0,
			deletedAt: isset($row['deleted_at']) && $row['deleted_at'] !== null ? (int)$row['deleted_at'] : null,
			folderId: isset($row['folder_id']) && $row['folder_id'] !== null && (int)$row['folder_id'] > 0 ? (int)$row['folder_id'] : null,
			midiCommandsJson: isset($row['midi_commands_json']) && $row['midi_commands_json'] !== null ? (string)$row['midi_commands_json'] : null,
		);
	}

	/**
	 * @return array<string, mixed>
	 */
	public function toRow(): array {
		return [
			'id' => $this->id,
			'uuid' => $this->uuid,
			'library_id' => $this->libraryId,
			'title' => $this->title,
			'sort_title' => $this->sortTitle,
			'rating' => $this->rating,
			'difficulty' => $this->difficulty,
			'duration' => $this->duration,
			'keywords' => $this->keywords,
			'notes' => $this->notes,
			'opus' => $this->opus,
			'catalog_number' => $this->catalogNumber,
			'song_number' => $this->songNumber,
			'client_id' => $this->clientId,
			'created_at' => $this->createdAt,
			'updated_at' => $this->updatedAt,
			'deleted_at' => $this->deletedAt,
			'folder_id' => $this->folderId,
			'midi_commands_json' => $this->midiCommandsJson,
		];
	}
}
