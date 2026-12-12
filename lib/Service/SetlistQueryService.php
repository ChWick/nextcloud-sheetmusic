<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Service;

use OCA\SheetMusic\Db\InternalEntity;
use OCA\SheetMusic\Db\InternalEntityMapper;
use OCA\SheetMusic\Db\InternalSetlistFileMapper;
use OCA\SheetMusic\Db\InternalSetlistItem;
use OCA\SheetMusic\Db\InternalSetlistItemMapper;

/**
 * Reads and hydrates setlist summaries and details, applying sub-library song filtering
 * and draft visibility rules uniformly for authenticated and public-token views.
 */
class SetlistQueryService {
	public function __construct(
		private InternalEntityMapper $internalEntityMapper,
		private InternalSetlistItemMapper $internalSetlistItemMapper,
		private ?InternalSetlistFileMapper $internalSetlistFileMapper = null,
		private ?SublibraryService $sublibraryService = null,
		private ?EntityMetadataStore $entityMetadataStore = null,
	) {
	}

	/**
	 * @return list<array<string, mixed>>
	 */
	public function listSetlists(int $libraryId, int $targetLibraryId, bool $includeDrafts): array {
		$setlists = $this->internalEntityMapper->findAllForLibrary($targetLibraryId, 'setlist', includeDeleted: false);
		if (empty($setlists)) {
			return [];
		}

		$metaMap = $this->entityMetadataStore?->getSetlistMetaMap($targetLibraryId) ?? [];
		$setlistIds = array_map(static fn ($s): int => (int)$s->id, $setlists);
		$counts = $this->internalSetlistItemMapper->getItemCountForSetlists($setlistIds);
		$allowedSongs = $this->resolveSublibrarySongFilter($libraryId);
		if ($allowedSongs !== null) {
			$groupedItems = $this->internalSetlistItemMapper->findForSetlists($setlistIds);
			$counts = [];
			foreach ($setlistIds as $sid) {
				$filtered = array_filter(
					$groupedItems[$sid] ?? [],
					static fn (InternalSetlistItem $it): bool => isset($allowedSongs[$it->songId]),
				);
				$counts[$sid] = count($filtered);
			}
		}
		$fileCounts = $this->internalSetlistFileMapper?->getFileCountForSetlists($setlistIds) ?? [];

		$result = [];
		foreach ($setlists as $s) {
			$id = (int)$s->id;
			$meta = $metaMap[$id] ?? ['isDraft' => false, 'referenceBookId' => null];
			if ($meta['isDraft'] && !$includeDrafts) {
				continue;
			}
			$result[] = [
				'id' => $id,
				'uuid' => $s->uuid,
				'name' => $s->name,
				'sortBy' => $s->sortBy,
				'ascending' => $s->ascending,
				'isDraft' => $includeDrafts ? $meta['isDraft'] : false,
				'referenceBookId' => $meta['referenceBookId'],
				'itemCount' => $counts[$id] ?? 0,
				'fileCount' => $fileCounts[$id] ?? 0,
				'createdAt' => $s->createdAt,
				'updatedAt' => $s->updatedAt,
			];
		}

		return $result;
	}

	/**
	 * @return array<string, mixed>|null
	 */
	public function getSetlistDetail(InternalEntity $setlist, int $libraryId, int $targetLibraryId, int $id, bool $includeDrafts): ?array {
		$meta = $this->entityMetadataStore?->getSetlistMeta($targetLibraryId, $id) ?? ['isDraft' => false, 'referenceBookId' => null];
		if ($meta['isDraft'] && !$includeDrafts) {
			return null;
		}

		$items = $this->internalSetlistItemMapper->findForSetlist($id);
		$allowedSongs = $this->resolveSublibrarySongFilter($libraryId);
		if ($allowedSongs !== null) {
			$items = array_values(array_filter(
				$items,
				static fn (InternalSetlistItem $it): bool => isset($allowedSongs[$it->songId]),
			));
		}
		$files = $this->internalSetlistFileMapper?->findForSetlist($id) ?? [];

		return [
			'id' => $setlist->id,
			'uuid' => $setlist->uuid,
			'name' => $setlist->name,
			'sortBy' => $setlist->sortBy,
			'ascending' => $setlist->ascending,
			'isDraft' => $includeDrafts ? $meta['isDraft'] : false,
			'referenceBookId' => $meta['referenceBookId'],
			'items' => $items,
			'files' => $files,
			'createdAt' => $setlist->createdAt,
			'updatedAt' => $setlist->updatedAt,
		];
	}

	/**
	 * @return array<int, bool>|null
	 */
	private function resolveSublibrarySongFilter(int $libraryId): ?array {
		if ($this->sublibraryService === null || $libraryId < LibraryShareService::SUBLIBRARY_ID_OFFSET) {
			return null;
		}
		$sub = $this->sublibraryService->getSublibrary($libraryId - LibraryShareService::SUBLIBRARY_ID_OFFSET);
		if ($sub === null) {
			return null;
		}
		return $this->sublibraryService->getMatchingSongIds($sub);
	}
}
