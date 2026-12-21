<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Db;

use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

class CustomStampMapper {
	public const TABLE_NAME = 'sheetmusic_custom_stamps';
	private const MAX_STAMPS = 200;
	private const MAX_CONTENT_BYTES = 262144; // 256 KB per stamp

	public function __construct(
		private IDBConnection $db,
	) {
	}

	/**
	 * @return list<array<string, mixed>>
	 */
	public function findForUser(string $userId): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from(self::TABLE_NAME)
			->where($qb->expr()->eq('user_id', $qb->createNamedParameter($userId)))
			->orderBy('sort_order', 'ASC')
			->addOrderBy('id', 'ASC');

		$result = $qb->executeQuery();
		$items = [];
		while ($row = $result->fetchAssociative()) {
			$items[] = $this->formatRow($row);
		}
		$result->closeCursor();

		return $items;
	}

	/**
	 * Replace all saved custom stamps for a user with the sanitized list.
	 *
	 * @param array<mixed> $rawStamps
	 * @return list<array<string, mixed>>
	 */
	public function replaceForUser(string $userId, array $rawStamps): array {
		$sanitized = self::sanitizeStamps(array_slice($rawStamps, 0, self::MAX_STAMPS));
		$now = time();

		TransactionHelper::runInTransaction($this->db, function () use ($userId, $sanitized, $now): void {
			$delQb = $this->db->getQueryBuilder();
			$delQb->delete(self::TABLE_NAME)
				->where($delQb->expr()->eq('user_id', $delQb->createNamedParameter($userId)))
				->executeStatement();

			foreach ($sanitized as $sortOrder => $stamp) {
				$insQb = $this->db->getQueryBuilder();
				$insQb->insert(self::TABLE_NAME)
					->values([
						'user_id' => $insQb->createNamedParameter($userId),
						'client_id' => $insQb->createNamedParameter(mb_substr((string)$stamp['id'], 0, 64)),
						'name' => $insQb->createNamedParameter(mb_substr((string)$stamp['name'], 0, 255)),
						'category' => $insQb->createNamedParameter(mb_substr((string)$stamp['category'], 0, 64)),
						'kind' => $insQb->createNamedParameter((string)$stamp['kind']),
						'content' => $insQb->createNamedParameter((string)$stamp['content']),
						'aspect_ratio' => $insQb->createNamedParameter((float)$stamp['aspectRatio']),
						'tintable' => $insQb->createNamedParameter((bool)$stamp['tintable'], IQueryBuilder::PARAM_BOOL),
						'sort_order' => $insQb->createNamedParameter($sortOrder, IQueryBuilder::PARAM_INT),
						'created_at' => $insQb->createNamedParameter($now, IQueryBuilder::PARAM_INT),
						'updated_at' => $insQb->createNamedParameter($now, IQueryBuilder::PARAM_INT),
					])
					->executeStatement();
			}
		});

		return $sanitized;
	}

	/**
	 * @param array<mixed> $raw
	 * @return list<array<string, mixed>>
	 */
	public static function sanitizeStamps(array $raw): array {
		$stamps = [];
		$seenIds = [];
		foreach ($raw as $idx => $item) {
			if (!is_array($item)) {
				continue;
			}
			$kind = isset($item['kind']) && is_string($item['kind']) ? strtolower(trim($item['kind'])) : 'svg';
			if (!in_array($kind, ['image', 'svg', 'drawing'], true)) {
				continue;
			}

			$rawContent = isset($item['content']) && is_string($item['content']) ? trim($item['content']) : '';
			if ($rawContent === '' || strlen($rawContent) > self::MAX_CONTENT_BYTES) {
				continue;
			}

			$content = $kind === 'image'
				? self::sanitizeImageDataUrl($rawContent)
				: self::sanitizeSvgMarkup($rawContent);
			if ($content === '') {
				continue;
			}

			$id = isset($item['id']) && is_string($item['id']) ? mb_substr(trim($item['id']), 0, 64) : '';
			if ($id === '' || isset($seenIds[$id])) {
				$id = 'stamp_' . ($idx + 1);
				while (isset($seenIds[$id])) {
					$id .= '_x';
				}
			}
			$seenIds[$id] = true;

			$name = isset($item['name']) && is_string($item['name']) ? mb_substr(trim($item['name']), 0, 255) : '';
			if ($name === '') {
				$name = 'Custom Stamp ' . (count($stamps) + 1);
			}

			$category = isset($item['category']) && is_string($item['category']) ? mb_substr(trim($item['category']), 0, 64) : '';
			if ($category === '') {
				$category = 'General';
			}

			$aspectRatio = isset($item['aspectRatio']) && is_numeric($item['aspectRatio'])
				? (float)$item['aspectRatio']
				: 1.0;
			if (!is_finite($aspectRatio) || $aspectRatio <= 0.0) {
				$aspectRatio = 1.0;
			}
			$aspectRatio = round(max(0.1, min(10.0, $aspectRatio)), 4);

			$tintable = $kind !== 'image' && !empty($item['tintable']);

			$stamps[] = [
				'id' => $id,
				'name' => $name,
				'category' => $category,
				'kind' => $kind,
				'content' => $content,
				'aspectRatio' => $aspectRatio,
				'tintable' => $tintable,
			];
		}

		return $stamps;
	}

	/**
	 * Validate a raster image data URL (PNG, JPEG, or WebP).
	 */
	public static function sanitizeImageDataUrl(string $raw): string {
		if (!preg_match('#^data:image/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=\s]+$#', $raw)) {
			return '';
		}
		return preg_replace('/\s+/', '', $raw) ?? '';
	}

	/**
	 * Strip dangerous elements/attributes from inline SVG markup.
	 */
	public static function sanitizeSvgMarkup(string $raw): string {
		$trimmed = trim($raw);
		if (!preg_match('/<svg\b/i', $trimmed)) {
			return '';
		}
		// Remove XML processing instructions / DOCTYPE / comments
		$clean = preg_replace('/<\?xml[\s\S]*?\?>/i', '', $trimmed) ?? $trimmed;
		$clean = preg_replace('/<!DOCTYPE[\s\S]*?>/i', '', $clean) ?? $clean;
		$clean = preg_replace('/<!--[\s\S]*?-->/', '', $clean) ?? $clean;
		// Strip dangerous tags and their bodies
		$clean = preg_replace('/<\s*(script|foreignObject|iframe|object|embed|style|link|meta)\b[\s\S]*?<\s*\/\s*\1\s*>/i', '', $clean) ?? $clean;
		$clean = preg_replace('/<\s*(script|foreignObject|iframe|object|embed|link|meta)\b[^>]*\/?\s*>/i', '', $clean) ?? $clean;
		// Strip inline event handlers (on*)
		$clean = preg_replace('/\s+on[a-z]+\s*=\s*(?:"[^"]*"|\'[^\']*\'|[^\s>]+)/i', '', $clean) ?? $clean;
		// Strip javascript: / data:text/html / external http(s) hrefs
		$clean = preg_replace('/\s+(?:xlink:)?href\s*=\s*(?:"\s*(?:javascript:|data:\s*text\/html|https?:\/\/|\/\/)[^"]*"|\'\s*(?:javascript:|data:\s*text\/html|https?:\/\/|\/\/)[^\']*\')/i', '', $clean) ?? $clean;
		$clean = trim($clean);
		if (!preg_match('/^<svg\b[\s\S]*<\/svg>$/i', $clean)) {
			return '';
		}
		return $clean;
	}

	/**
	 * @param array<string, mixed> $row
	 * @return array<string, mixed>
	 */
	private function formatRow(array $row): array {
		return [
			'id' => (string)$row['client_id'],
			'name' => (string)$row['name'],
			'category' => (string)$row['category'],
			'kind' => (string)$row['kind'],
			'content' => (string)$row['content'],
			'aspectRatio' => (float)$row['aspect_ratio'],
			'tintable' => (bool)$row['tintable'],
		];
	}
}
