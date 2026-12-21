<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Migration;

use Closure;
use OCA\SheetMusic\AppInfo\Application;
use OCP\DB\ISchemaWrapper;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\DB\Types;
use OCP\IDBConnection;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

class Version1023Date20261221100000 extends SimpleMigrationStep {
	public function __construct(
		private ?IDBConnection $db = null,
	) {
	}

	#[\Override]
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();

		if (!$schema->hasTable('sheetmusic_file_settings')) {
			$table = $schema->createTable('sheetmusic_file_settings');
			$table->addColumn('id', Types::BIGINT, [
				'autoincrement' => true,
				'notnull' => true,
				'unsigned' => true,
			]);
			$table->addColumn('file_id', Types::BIGINT, [
				'notnull' => true,
			]);
			$table->addColumn('music_font', Types::STRING, [
				'length' => 32,
				'notnull' => true,
				'default' => 'bravura',
			]);
			$table->addColumn('annotation_layers', Types::TEXT, [
				'notnull' => false,
			]);
			$table->addColumn('updated_at', Types::BIGINT, [
				'notnull' => true,
				'default' => 0,
			]);
			$table->setPrimaryKey(['id']);
			$table->addUniqueIndex(['file_id'], 'sm_fs_file_uniq');
		}

		if (!$schema->hasTable('sheetmusic_entity_meta')) {
			$table = $schema->createTable('sheetmusic_entity_meta');
			$table->addColumn('id', Types::BIGINT, [
				'autoincrement' => true,
				'notnull' => true,
				'unsigned' => true,
			]);
			$table->addColumn('library_id', Types::BIGINT, [
				'notnull' => true,
			]);
			$table->addColumn('entity_kind', Types::STRING, [
				'length' => 32,
				'notnull' => true,
			]);
			$table->addColumn('entity_id', Types::BIGINT, [
				'notnull' => true,
			]);
			$table->addColumn('is_draft', Types::BOOLEAN, [
				'notnull' => true,
				'default' => false,
			]);
			$table->addColumn('reference_book_id', Types::BIGINT, [
				'notnull' => false,
			]);
			$table->addColumn('clef', Types::STRING, [
				'length' => 8,
				'notnull' => true,
				'default' => '',
			]);
			$table->addColumn('transposition', Types::STRING, [
				'length' => 32,
				'notnull' => true,
				'default' => '',
			]);
			$table->addColumn('role', Types::STRING, [
				'length' => 32,
				'notnull' => true,
				'default' => '',
			]);
			$table->addColumn('updated_at', Types::BIGINT, [
				'notnull' => true,
				'default' => 0,
			]);
			$table->setPrimaryKey(['id']);
			$table->addUniqueIndex(['library_id', 'entity_kind', 'entity_id'], 'sm_em_lib_kind_ent_uniq');
			$table->addIndex(['library_id', 'entity_kind'], 'sm_em_lib_kind_idx');
		}

		return $schema;
	}

	#[\Override]
	public function postSchemaChange(IOutput $output, Closure $schemaClosure, array $options): void {
		if ($this->db === null) {
			return;
		}
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();
		if (!$schema->hasTable('appconfig')) {
			return;
		}

		$now = time();
		$qb = $this->db->getQueryBuilder();
		$qb->select('configkey', 'configvalue')
			->from('appconfig')
			->where($qb->expr()->eq('appid', $qb->createNamedParameter(Application::APP_ID)))
			->andWhere($qb->expr()->orX(
				$qb->expr()->like('configkey', $qb->createNamedParameter('file_music_font_%')),
				$qb->expr()->like('configkey', $qb->createNamedParameter('file_annotation_layers_%')),
				$qb->expr()->like('configkey', $qb->createNamedParameter('setlist_meta_%')),
				$qb->expr()->like('configkey', $qb->createNamedParameter('voice_variants_%')),
			));

		$rows = $qb->executeQuery()->fetchAllAssociative();
		if ($rows === []) {
			return;
		}

		$fileSettings = [];
		$migratedKeys = [];

		foreach ($rows as $row) {
			$key = (string)($row['configkey'] ?? '');
			$val = (string)($row['configvalue'] ?? '');

			if (str_starts_with($key, 'file_music_font_')) {
				$fileId = (int)substr($key, strlen('file_music_font_'));
				if ($fileId > 0) {
					$fileSettings[$fileId]['music_font'] = in_array($val, ['bravura', 'leland', 'petaluma'], true) ? $val : 'bravura';
					$migratedKeys[] = $key;
				}
			} elseif (str_starts_with($key, 'file_annotation_layers_')) {
				$fileId = (int)substr($key, strlen('file_annotation_layers_'));
				if ($fileId > 0) {
					$fileSettings[$fileId]['annotation_layers'] = $val !== '' ? $val : null;
					$migratedKeys[] = $key;
				}
			} elseif (str_starts_with($key, 'setlist_meta_')) {
				$libraryId = (int)substr($key, strlen('setlist_meta_'));
				$decoded = json_decode($val, true);
				if ($libraryId > 0 && is_array($decoded)) {
					foreach ($decoded as $sid => $entry) {
						$entityId = (int)$sid;
						if ($entityId <= 0 || !is_array($entry)) {
							continue;
						}
						$isDraft = !empty($entry['isDraft']);
						$refBook = isset($entry['referenceBookId']) && (int)$entry['referenceBookId'] > 0 ? (int)$entry['referenceBookId'] : null;
						$this->upsertEntityMeta($libraryId, 'setlist', $entityId, $isDraft, $refBook, '', '', '', $now);
					}
					$migratedKeys[] = $key;
				}
			} elseif (str_starts_with($key, 'voice_variants_')) {
				$libraryId = (int)substr($key, strlen('voice_variants_'));
				$decoded = json_decode($val, true);
				if ($libraryId > 0 && is_array($decoded)) {
					foreach ($decoded as $vid => $entry) {
						$entityId = (int)$vid;
						if ($entityId <= 0 || !is_array($entry)) {
							continue;
						}
						$clef = trim((string)($entry['clef'] ?? ''));
						$transp = mb_substr(trim((string)($entry['transposition'] ?? '')), 0, 24);
						$role = trim((string)($entry['role'] ?? ''));
						$this->upsertEntityMeta($libraryId, 'voice', $entityId, false, null, $clef, $transp, $role, $now);
					}
					$migratedKeys[] = $key;
				}
			}
		}

		foreach ($fileSettings as $fileId => $data) {
			$this->upsertFileSettings($fileId, $data['music_font'] ?? 'bravura', $data['annotation_layers'] ?? null, $now);
		}

		foreach ($migratedKeys as $key) {
			$del = $this->db->getQueryBuilder();
			$del->delete('appconfig')
				->where($del->expr()->eq('appid', $del->createNamedParameter(Application::APP_ID)))
				->andWhere($del->expr()->eq('configkey', $del->createNamedParameter($key)))
				->executeStatement();
		}
	}

	private function upsertFileSettings(int $fileId, string $font, ?string $layersJson, int $now): void {
		if ($this->db === null) {
			return;
		}
		$chk = $this->db->getQueryBuilder();
		$existingId = $chk->select('id')
			->from('sheetmusic_file_settings')
			->where($chk->expr()->eq('file_id', $chk->createNamedParameter($fileId, IQueryBuilder::PARAM_INT)))
			->setMaxResults(1)
			->executeQuery()
			->fetchOne();

		if ($existingId !== false) {
			$up = $this->db->getQueryBuilder();
			$up->update('sheetmusic_file_settings')
				->set('music_font', $up->createNamedParameter($font))
				->set('annotation_layers', $up->createNamedParameter($layersJson))
				->set('updated_at', $up->createNamedParameter($now, IQueryBuilder::PARAM_INT))
				->where($up->expr()->eq('file_id', $up->createNamedParameter($fileId, IQueryBuilder::PARAM_INT)))
				->executeStatement();
		} else {
			$ins = $this->db->getQueryBuilder();
			$ins->insert('sheetmusic_file_settings')
				->values([
					'file_id' => $ins->createNamedParameter($fileId, IQueryBuilder::PARAM_INT),
					'music_font' => $ins->createNamedParameter($font),
					'annotation_layers' => $ins->createNamedParameter($layersJson),
					'updated_at' => $ins->createNamedParameter($now, IQueryBuilder::PARAM_INT),
				])
				->executeStatement();
		}
	}

	private function upsertEntityMeta(
		int $libraryId,
		string $kind,
		int $entityId,
		bool $isDraft,
		?int $refBook,
		string $clef,
		string $transposition,
		string $role,
		int $now,
	): void {
		if ($this->db === null) {
			return;
		}
		$chk = $this->db->getQueryBuilder();
		$existingId = $chk->select('id')
			->from('sheetmusic_entity_meta')
			->where($chk->expr()->eq('library_id', $chk->createNamedParameter($libraryId, IQueryBuilder::PARAM_INT)))
			->andWhere($chk->expr()->eq('entity_kind', $chk->createNamedParameter($kind)))
			->andWhere($chk->expr()->eq('entity_id', $chk->createNamedParameter($entityId, IQueryBuilder::PARAM_INT)))
			->setMaxResults(1)
			->executeQuery()
			->fetchOne();

		if ($existingId !== false) {
			return;
		}

		$ins = $this->db->getQueryBuilder();
		$ins->insert('sheetmusic_entity_meta')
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
}
