<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Service;

use OCA\SheetMusic\AppInfo\Application;
use OCP\IConfig;

/**
 * Lightweight, migration-free per-library metadata store backed by Nextcloud IConfig
 * for setlist visibility/binder links (#78, #80) and structured voice variants (#81).
 */
class EntityMetadataStore {
	private const ALLOWED_CLEFS = ['', 'G', 'F', 'C'];
	private const ALLOWED_ROLES = ['', 'part', 'full_score', 'condensed_score', 'vocal_score', 'lead_sheet'];

	public function __construct(
		private IConfig $config,
	) {
	}

	/**
	 * @return array<int, array{isDraft: bool, referenceBookId: ?int}>
	 */
	public function getSetlistMetaMap(int $libraryId): array {
		$raw = $this->config->getAppValue(Application::APP_ID, $this->setlistKey($libraryId), '');
		if ($raw === '') {
			return [];
		}
		$decoded = json_decode($raw, true);
		if (!is_array($decoded)) {
			return [];
		}
		$out = [];
		foreach ($decoded as $id => $entry) {
			$sid = (int)$id;
			if ($sid <= 0 || !is_array($entry)) {
				continue;
			}
			$refBook = isset($entry['referenceBookId']) && (int)$entry['referenceBookId'] > 0
				? (int)$entry['referenceBookId']
				: null;
			$out[$sid] = [
				'isDraft' => !empty($entry['isDraft']),
				'referenceBookId' => $refBook,
			];
		}
		return $out;
	}

	/**
	 * @return array{isDraft: bool, referenceBookId: ?int}
	 */
	public function getSetlistMeta(int $libraryId, int $setlistId): array {
		$map = $this->getSetlistMetaMap($libraryId);
		return $map[$setlistId] ?? ['isDraft' => false, 'referenceBookId' => null];
	}

	/**
	 * Update draft status and/or referenceBookId for a setlist.
	 *
	 * @return array{isDraft: bool, referenceBookId: ?int}
	 */
	public function updateSetlistMeta(
		int $libraryId,
		int $setlistId,
		?bool $isDraft = null,
		?int $referenceBookId = null,
		bool $clearReferenceBook = false,
	): array {
		$map = $this->getSetlistMetaMap($libraryId);
		$current = $map[$setlistId] ?? ['isDraft' => false, 'referenceBookId' => null];

		if ($isDraft !== null) {
			$current['isDraft'] = $isDraft;
		}
		if ($clearReferenceBook) {
			$current['referenceBookId'] = null;
		} elseif ($referenceBookId !== null) {
			$current['referenceBookId'] = $referenceBookId > 0 ? $referenceBookId : null;
		}

		if (!$current['isDraft'] && $current['referenceBookId'] === null) {
			unset($map[$setlistId]);
		} else {
			$map[$setlistId] = $current;
		}

		$this->persistMap($this->setlistKey($libraryId), $map);
		return $current;
	}

	/**
	 * @return array<int, array{clef: string, transposition: string, role: string}>
	 */
	public function getVoiceVariantsMap(int $libraryId): array {
		$raw = $this->config->getAppValue(Application::APP_ID, $this->voiceKey($libraryId), '');
		if ($raw === '') {
			return [];
		}
		$decoded = json_decode($raw, true);
		if (!is_array($decoded)) {
			return [];
		}
		$out = [];
		foreach ($decoded as $id => $entry) {
			$vid = (int)$id;
			if ($vid <= 0 || !is_array($entry)) {
				continue;
			}
			$out[$vid] = $this->sanitizeVoiceVariant($entry);
		}
		return $out;
	}

	/**
	 * @param array<string, mixed> $variant
	 * @return array{clef: string, transposition: string, role: string}
	 */
	public function setVoiceVariant(int $libraryId, int $voiceId, array $variant): array {
		$map = $this->getVoiceVariantsMap($libraryId);
		$clean = $this->sanitizeVoiceVariant($variant);

		if ($clean['clef'] === '' && $clean['transposition'] === '' && $clean['role'] === '') {
			unset($map[$voiceId]);
		} else {
			$map[$voiceId] = $clean;
		}

		$this->persistMap($this->voiceKey($libraryId), $map);
		return $clean;
	}

	/**
	 * @param array<string, mixed> $entry
	 * @return array{clef: string, transposition: string, role: string}
	 */
	private function sanitizeVoiceVariant(array $entry): array {
		$clef = trim((string)($entry['clef'] ?? ''));
		if (!in_array($clef, self::ALLOWED_CLEFS, true)) {
			$clef = '';
		}
		$role = trim((string)($entry['role'] ?? ''));
		if (!in_array($role, self::ALLOWED_ROLES, true)) {
			$role = '';
		}
		$transposition = mb_substr(trim((string)($entry['transposition'] ?? '')), 0, 24);
		return [
			'clef' => $clef,
			'transposition' => $transposition,
			'role' => $role,
		];
	}

	private function setlistKey(int $libraryId): string {
		return 'setlist_meta_' . $libraryId;
	}

	private function voiceKey(int $libraryId): string {
		return 'voice_variants_' . $libraryId;
	}

	/**
	 * @param array<int, mixed> $map
	 */
	private function persistMap(string $key, array $map): void {
		if ($map === []) {
			$this->config->deleteAppValue(Application::APP_ID, $key);
			return;
		}
		$this->config->setAppValue(
			Application::APP_ID,
			$key,
			json_encode($map, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
		);
	}
}
