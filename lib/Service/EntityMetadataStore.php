<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Service;

use OCA\SheetMusic\AppInfo\Application;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IConfig;
use OCP\IDBConnection;

/**
 * Per-library metadata store for setlist visibility/binder links (#78, #80)
 * and structured voice variants (#81).
 *
 * Uses the normalized `sheetmusic_entity_meta` database table when IDBConnection
 * is injected, with a backwards-compatible IConfig fallback for legacy mock-only unit tests.
 */
class EntityMetadataStore {
	public const TABLE_NAME = 'sheetmusic_entity_meta';
	private const KIND_SETLIST = 'setlist';
	private const KIND_VOICE = 'voice';
	private const ALLOWED_CLEFS = ['', 'G', 'F', 'C'];
	private const ALLOWED_ROLES = ['', 'part', 'full_score', 'condensed_score', 'vocal_score', 'lead_sheet'];

	public function __construct(
		private ?IConfig $config = null,
		private ?IDBConnection $db = null,
	) {
	}

	/**
	 * @return array<int, array{isDraft: bool, referenceBookId: ?int}>
	 */
	public function getSetlistMetaMap(int $libraryId): array {
		if ($this->db !== null) {
			$qb = $this->db->getQueryBuilder();
			$rows = $qb->select('entity_id', 'is_draft', 'reference_book_id')
				->from(self::TABLE_NAME)
				->where($qb->expr()->eq('library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
				->andWhere($qb->expr()->eq('entity_kind', $qb->createNamedParameter(self::KIND_SETLIST)))
				->executeQuery()
				->fetchAllAssociative();

			$out = [];
			foreach ($rows as $row) {
				$sid = (int)$row['entity_id'];
				if ($sid <= 0) {
					continue;
				}
				$refBook = isset($row['reference_book_id']) && (int)$row['reference_book_id'] > 0
					? (int)$row['reference_book_id']
					: null;
				$isDraft = (bool)$row['is_draft'];
				if ($isDraft || $refBook !== null) {
					$out[$sid] = [
						'isDraft' => $isDraft,
						'referenceBookId' => $refBook,
					];
				}
			}
			return $out;
		}

		if ($this->config === null) {
			return [];
		}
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
		$current = $this->getSetlistMeta($libraryId, $setlistId);

		if ($isDraft !== null) {
			$current['isDraft'] = $isDraft;
		}
		if ($clearReferenceBook) {
			$current['referenceBookId'] = null;
		} elseif ($referenceBookId !== null) {
			$current['referenceBookId'] = $referenceBookId > 0 ? $referenceBookId : null;
		}

		if ($this->db !== null) {
			if (!$current['isDraft'] && $current['referenceBookId'] === null) {
				$this->deleteEntityMetaRow($libraryId, self::KIND_SETLIST, $setlistId);
			} else {
				$this->upsertEntityMetaRow(
					$libraryId,
					self::KIND_SETLIST,
					$setlistId,
					$current['isDraft'],
					$current['referenceBookId'],
					'',
					'',
					'',
				);
			}
			return $current;
		}

		$map = $this->getSetlistMetaMap($libraryId);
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
		if ($this->db !== null) {
			$qb = $this->db->getQueryBuilder();
			$rows = $qb->select('entity_id', 'clef', 'transposition', 'role')
				->from(self::TABLE_NAME)
				->where($qb->expr()->eq('library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
				->andWhere($qb->expr()->eq('entity_kind', $qb->createNamedParameter(self::KIND_VOICE)))
				->executeQuery()
				->fetchAllAssociative();

			$out = [];
			foreach ($rows as $row) {
				$vid = (int)$row['entity_id'];
				if ($vid <= 0) {
					continue;
				}
				$clean = $this->sanitizeVoiceVariant($row);
				if ($clean['clef'] !== '' || $clean['transposition'] !== '' || $clean['role'] !== '') {
					$out[$vid] = $clean;
				}
			}
			return $out;
		}

		if ($this->config === null) {
			return [];
		}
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
		$clean = $this->sanitizeVoiceVariant($variant);

		if ($this->db !== null) {
			if ($clean['clef'] === '' && $clean['transposition'] === '' && $clean['role'] === '') {
				$this->deleteEntityMetaRow($libraryId, self::KIND_VOICE, $voiceId);
			} else {
				$this->upsertEntityMetaRow(
					$libraryId,
					self::KIND_VOICE,
					$voiceId,
					false,
					null,
					$clean['clef'],
					$clean['transposition'],
					$clean['role'],
				);
			}
			return $clean;
		}

		$map = $this->getVoiceVariantsMap($libraryId);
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

	private function deleteEntityMetaRow(int $libraryId, string $kind, int $entityId): void {
		if ($this->db === null) {
			return;
		}
		$qb = $this->db->getQueryBuilder();
		$qb->delete(self::TABLE_NAME)
			->where($qb->expr()->eq('library_id', $qb->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('entity_kind', $qb->createNamedParameter($kind)))
			->andWhere($qb->expr()->eq('entity_id', $qb->createNamedParameter($entityId, IQueryBuilder::PARAM_INT)))
			->executeStatement();
	}

	private function upsertEntityMetaRow(
		int $libraryId,
		string $kind,
		int $entityId,
		bool $isDraft,
		?int $refBook,
		string $clef,
		string $transposition,
		string $role,
	): void {
		if ($this->db === null) {
			return;
		}
		$now = time();
		$chk = $this->db->getQueryBuilder();
		$existingId = $chk->select('id')
			->from(self::TABLE_NAME)
			->where($chk->expr()->eq('library_id', $chk->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($chk->expr()->eq('entity_kind', $chk->createNamedParameter($kind)))
			->andWhere($chk->expr()->eq('entity_id', $chk->createNamedParameter($entityId, IQueryBuilder::PARAM_INT)))
			->setMaxResults(1)
			->executeQuery()
			->fetchOne();

		if ($existingId !== false) {
			$up = $this->db->getQueryBuilder();
			$up->update(self::TABLE_NAME)
				->set('is_draft', $up->createNamedParameter($isDraft, IQueryBuilder::PARAM_BOOL))
				->set('reference_book_id', $up->createNamedParameter($refBook, $refBook !== null ? IQueryBuilder::PARAM_INT : IQueryBuilder::PARAM_NULL))
				->set('clef', $up->createNamedParameter($clef))
				->set('transposition', $up->createNamedParameter($transposition))
				->set('role', $up->createNamedParameter($role))
				->set('updated_at', $up->createNamedParameter($now, IQueryBuilder::PARAM_INT))
				->where($up->expr()->eq('id', $up->createNamedParameter((int)$existingId, IQueryBuilder::PARAM_INT)))
				->executeStatement();
			return;
		}

		$ins = $this->db->getQueryBuilder();
		$ins->insert(self::TABLE_NAME)
			->values([
				'library_id' => $ins->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT),
				'entity_kind' => $ins->createNamedParameter($kind),
				'entity_id' => $ins->createNamedParameter($entityId, IQueryBuilder::PARAM_INT),
				'is_draft' => $ins->createNamedParameter($isDraft, IQueryBuilder::PARAM_BOOL),
				'reference_book_id' => $ins->createNamedParameter($refBook, $refBook !== null ? IQueryBuilder::PARAM_INT : IQueryBuilder::PARAM_NULL),
				'clef' => $ins->createNamedParameter($clef),
				'transposition' => $ins->createNamedParameter($transposition),
				'role' => $ins->createNamedParameter($role),
				'updated_at' => $ins->createNamedParameter($now, IQueryBuilder::PARAM_INT),
			])
			->executeStatement();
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
		if ($this->config === null) {
			return;
		}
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
