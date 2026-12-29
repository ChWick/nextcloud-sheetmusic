<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace Service;

use OCA\SheetMusic\Service\WorkMetadataStore;
use PHPUnit\Framework\TestCase;
use TestSupport\RealMobileSheetsTestTrait;

final class WorkMetadataStoreTest extends TestCase {
	use RealMobileSheetsTestTrait;

	protected function setUp(): void {
		parent::setUp();
		$this->setUpRealMobileSheetsEnvironment();
	}

	protected function tearDown(): void {
		$this->tearDownRealMobileSheetsEnvironment();
		parent::tearDown();
	}

	public function testPersistsSanitizesMergesAndCleansWorkMetadata(): void {
		$lib = $this->createTestLibrary('/WorkMetaTest_' . bin2hex(random_bytes(4)));
		$libId = (int)$lib->id;
		$store = new WorkMetadataStore($this->dbConn);

		$comp1 = $this->insertTestEntity($libId, 'composer', 'Franz Schubert');
		$comp2 = $this->insertTestEntity($libId, 'composer', 'F. Schubert');
		$work1 = $this->insertTestEntity($libId, 'work', 'Winterreise');
		$work2 = $this->insertTestEntity($libId, 'work', 'Die Winterreise');

		$saved = $store->setWorkMeta($libId, (int)$work1->id, [
			'workType' => 'song_cycle',
			'opus' => '  Op. 89  ',
			'catalogNumber' => ' D. 911 ',
			'altTitles' => 'Winter Journey',
			'composerIds' => [(int)$comp1->id],
		]);
		self::assertSame([
			'workType' => 'song_cycle',
			'opus' => 'Op. 89',
			'catalogNumber' => 'D. 911',
			'altTitles' => 'Winter Journey',
			'composerIds' => [(int)$comp1->id],
		], $saved);

		// Invalid workType is sanitized to empty string
		$store->setWorkMeta($libId, (int)$work2->id, [
			'workType' => 'invalid_type',
			'opus' => 'Op. 89',
			'composerIds' => [(int)$comp2->id],
		]);
		self::assertSame('', $store->getWorkMeta($libId, (int)$work2->id)['workType']);

		// Merging duplicate composers repoints work_composers without duplicates
		$this->entityMapper->mergeEntities($libId, 'composer', (int)$comp1->id, [(int)$comp2->id]);
		self::assertSame([(int)$comp1->id], $store->getWorkMeta($libId, (int)$work2->id)['composerIds']);

		// Merging duplicate works preserves keep metadata and cleans up duplicate row
		$this->entityMapper->mergeEntities($libId, 'work', (int)$work1->id, [(int)$work2->id]);
		$merged = $store->getWorkMeta($libId, (int)$work1->id);
		self::assertSame('song_cycle', $merged['workType']);
		self::assertSame('D. 911', $merged['catalogNumber']);
		self::assertSame([(int)$comp1->id], $merged['composerIds']);
		self::assertSame([], $store->getWorkMeta($libId, (int)$work2->id)['composerIds']);

		// Clearing all fields removes meta row cleanly
		$store->setWorkMeta($libId, (int)$work1->id, [
			'workType' => '',
			'opus' => '',
			'catalogNumber' => '',
			'altTitles' => '',
			'composerIds' => [],
		]);
		self::assertSame([], $store->getWorksMetaMap($libId));
	}

	public function testDetectsAndRemovesOrphanWorkMeta(): void {
		$lib = $this->createTestLibrary('/WorkMetaOrphanTest_' . bin2hex(random_bytes(4)));
		$libId = (int)$lib->id;
		$store = new WorkMetadataStore($this->dbConn);

		$store->setWorkMeta($libId, 999999, [
			'workType' => 'opera',
			'opus' => 'Op. 1',
			'composerIds' => [888888],
		]);

		$orphans = $store->findOrphanWorkMeta($libId);
		self::assertCount(1, $orphans['metaIds']);
		self::assertCount(1, $orphans['composerLinkIds']);

		$removed = $store->removeOrphanWorkMeta($libId);
		self::assertSame(2, $removed);
		self::assertSame(['metaIds' => [], 'composerLinkIds' => []], $store->findOrphanWorkMeta($libId));
	}
}
