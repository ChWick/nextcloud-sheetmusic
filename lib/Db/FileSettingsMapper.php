<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Db;

use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/**
 * Normalized database mapper for per-file music font and annotation layer settings,
 * avoiding global oc_appconfig table bloat.
 */
class FileSettingsMapper {
	public const TABLE_NAME = 'sheetmusic_file_settings';

	public function __construct(
		private IDBConnection $db,
	) {
	}

	public function getMusicFont(int $fileId, string $default = 'bravura'): string {
		if ($fileId <= 0) {
			return $default;
		}
		$qb = $this->db->getQueryBuilder();
		$val = $qb->select('music_font')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('file_id', $qb->createNamedParameter($fileId, IQueryBuilder::PARAM_INT)))
			->setMaxResults(1)
			->executeQuery()
			->fetchOne();

		return is_string($val) && $val !== '' ? $val : $default;
	}

	public function setMusicFont(int $fileId, string $font): void {
		if ($fileId <= 0) {
			return;
		}
		$now = time();
		if ($this->rowExists($fileId)) {
			$qb = $this->db->getQueryBuilder();
			$qb->update(self::TABLE_NAME)
				->set('music_font', $qb->createNamedParameter($font))
				->set('updated_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
				->where($qb->expr()->eq('file_id', $qb->createNamedParameter($fileId, IQueryBuilder::PARAM_INT)))
				->executeStatement();
			return;
		}

		$qb = $this->db->getQueryBuilder();
		$qb->insert(self::TABLE_NAME)
			->values([
				'file_id' => $qb->createNamedParameter($fileId, IQueryBuilder::PARAM_INT),
				'music_font' => $qb->createNamedParameter($font),
				'annotation_layers' => $qb->createNamedParameter(null, IQueryBuilder::PARAM_NULL),
				'updated_at' => $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT),
			])
			->executeStatement();
	}

	public function getAnnotationLayersJson(int $fileId): string {
		if ($fileId <= 0) {
			return '';
		}
		$qb = $this->db->getQueryBuilder();
		$val = $qb->select('annotation_layers')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('file_id', $qb->createNamedParameter($fileId, IQueryBuilder::PARAM_INT)))
			->setMaxResults(1)
			->executeQuery()
			->fetchOne();

		return is_string($val) ? $val : '';
	}

	public function setAnnotationLayersJson(int $fileId, string $layersJson): void {
		if ($fileId <= 0) {
			return;
		}
		$now = time();
		if ($this->rowExists($fileId)) {
			$qb = $this->db->getQueryBuilder();
			$qb->update(self::TABLE_NAME)
				->set('annotation_layers', $qb->createNamedParameter($layersJson))
				->set('updated_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
				->where($qb->expr()->eq('file_id', $qb->createNamedParameter($fileId, IQueryBuilder::PARAM_INT)))
				->executeStatement();
			return;
		}

		$qb = $this->db->getQueryBuilder();
		$qb->insert(self::TABLE_NAME)
			->values([
				'file_id' => $qb->createNamedParameter($fileId, IQueryBuilder::PARAM_INT),
				'music_font' => $qb->createNamedParameter('bravura'),
				'annotation_layers' => $qb->createNamedParameter($layersJson),
				'updated_at' => $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT),
			])
			->executeStatement();
	}

	public function deleteForFile(int $fileId): void {
		if ($fileId <= 0) {
			return;
		}
		$qb = $this->db->getQueryBuilder();
		$qb->delete(self::TABLE_NAME)
			->where($qb->expr()->eq('file_id', $qb->createNamedParameter($fileId, IQueryBuilder::PARAM_INT)))
			->executeStatement();
	}

	private function rowExists(int $fileId): bool {
		$qb = $this->db->getQueryBuilder();
		return $qb->select('id')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('file_id', $qb->createNamedParameter($fileId, IQueryBuilder::PARAM_INT)))
			->setMaxResults(1)
			->executeQuery()
			->fetchOne() !== false;
	}
}
