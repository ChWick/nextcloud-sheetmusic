<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace Migration;

use OCA\SheetMusic\Db\InternalEntity;
use OCA\SheetMusic\Db\InternalSong;
use OCA\SheetMusic\Migration\Version1024Date20261222160000;
use OCP\DB\ISchemaWrapper;
use OCP\Migration\IOutput;
use PHPUnit\Framework\TestCase;
use TestSupport\RealMobileSheetsTestTrait;

final class Version1024MigrationTest extends TestCase {
	use RealMobileSheetsTestTrait;

	protected function setUp(): void {
		parent::setUp();
		$this->setUpRealMobileSheetsEnvironment();
	}

	protected function tearDown(): void {
		$this->tearDownRealMobileSheetsEnvironment();
		parent::tearDown();
	}

	public function testPostSchemaChangeMigratesEntitiesDeduplicatesCollectionsAndRemapsFilters(): void {
		$lib = $this->createTestLibrary('/Migration1024Test_' . bin2hex(random_bytes(4)));
		$libId = (int)$lib->id;
		$now = time();

		$songA = $this->songMapper->insert(new InternalSong(null, 'mig-song-a', $libId, 'Song A'));
		$songB = $this->songMapper->insert(new InternalSong(null, 'mig-song-b', $libId, 'Song B'));

		// Existing book "Christmas Book" + duplicate collection "christmas book" + unique collection "Opera Anthology"
		$existingBook = $this->entityMapper->insert(new InternalEntity(null, 'mig-book-1', $libId, 'book', 'Christmas Book'));
		$dupCollection = $this->entityMapper->insert(new InternalEntity(null, 'mig-col-1', $libId, 'collection', 'christmas book'));
		$uniqCollection = $this->entityMapper->insert(new InternalEntity(null, 'mig-col-2', $libId, 'collection', 'Opera Anthology'));
		$customGroup = $this->entityMapper->insert(new InternalEntity(null, 'mig-cg-1', $libId, 'customgroup', 'Audition'));
		$sourceType = $this->entityMapper->insert(new InternalEntity(null, 'mig-st-1', $libId, 'sourcetype', 'Melodie'));

		// Song A is in both existingBook and dupCollection; Song B is only in dupCollection and uniqCollection
		$this->entityMapper->linkSongEntity((int)$songA->id, (int)$existingBook->id);
		$this->entityMapper->linkSongEntity((int)$songA->id, (int)$dupCollection->id);
		$this->entityMapper->linkSongEntity((int)$songB->id, (int)$dupCollection->id);
		$this->entityMapper->linkSongEntity((int)$songB->id, (int)$uniqCollection->id);
		$this->entityMapper->linkSongEntity((int)$songA->id, (int)$customGroup->id);
		$this->entityMapper->linkSongEntity((int)$songA->id, (int)$sourceType->id);

		// Sublibrary with legacy filter keys
		$this->dbConn->executeStatement(
			'INSERT INTO *PREFIX*sheetmusic_sublibraries (library_id, name, slug, filters_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
			[$libId, 'Legacy Sub', 'legacy-sub-' . bin2hex(random_bytes(3)), json_encode(['collection' => ['Christmas Book'], 'customgroup' => ['Audition'], 'sourcetype' => ['Melodie']]), $now, $now],
		);
		$subId = (int)$this->dbConn->lastInsertId('*PREFIX*sheetmusic_sublibraries');

		// Smart collection with legacy query keys
		$this->dbConn->executeStatement(
			'INSERT INTO *PREFIX*sheetmusic_smart_collections (client_id, user_id, library_id, name, match_mode, rules_json, filter_query_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
			['sc-' . bin2hex(random_bytes(3)), 'admin', $libId, 'Legacy Smart', 'all', '[]', json_encode(['collections' => '1', 'customgroups' => '2', 'sourcetypes' => '3']), $now, $now],
		);
		$scId = (int)$this->dbConn->lastInsertId('*PREFIX*sheetmusic_smart_collections');

		try {
			$schema = $this->createMock(ISchemaWrapper::class);
			$schema->method('hasTable')->willReturnCallback(static fn (string $t): bool => in_array($t, [
				'sheetmusic_entities',
				'sheetmusic_sublibraries',
				'sheetmusic_smart_collections',
			], true));

			$migration = new Version1024Date20261222160000($this->dbConn);
			$migration->postSchemaChange($this->createMock(IOutput::class), static fn () => $schema, []);

			// Duplicate collection removed; Song A has single link to existingBook; Song B repointed to existingBook
			self::assertNull($this->entityMapper->findById((int)$dupCollection->id));
			$migratedUniq = $this->entityMapper->findById((int)$uniqCollection->id);
			self::assertNotNull($migratedUniq);
			self::assertSame('book', $migratedUniq->type);

			$songABooks = $this->entityMapper->findEntitiesForSong((int)$songA->id, 'book');
			self::assertCount(1, $songABooks);
			self::assertSame((int)$existingBook->id, $songABooks[0]->id);

			$songBBooks = $this->entityMapper->findEntitiesForSong((int)$songB->id, 'book');
			self::assertCount(2, $songBBooks);

			// CustomGroup -> tag, SourceType -> versionlabel
			self::assertSame('tag', $this->entityMapper->findById((int)$customGroup->id)?->type);
			self::assertSame('versionlabel', $this->entityMapper->findById((int)$sourceType->id)?->type);

			// Sublibrary filters remapped
			$subFilters = json_decode((string)$this->dbConn->executeQuery(
				'SELECT filters_json FROM *PREFIX*sheetmusic_sublibraries WHERE id = ?',
				[$subId],
			)->fetchOne(), true);
			self::assertSame(['book' => ['Christmas Book'], 'tag' => ['Audition'], 'versionlabel' => ['Melodie']], $subFilters);

			// Smart collection filter_query_json remapped
			$scQuery = json_decode((string)$this->dbConn->executeQuery(
				'SELECT filter_query_json FROM *PREFIX*sheetmusic_smart_collections WHERE id = ?',
				[$scId],
			)->fetchOne(), true);
			self::assertSame(['books' => '1', 'tags' => '2', 'versionlabels' => '3'], $scQuery);
		} finally {
			$this->dbConn->executeStatement('DELETE FROM *PREFIX*sheetmusic_sublibraries WHERE id = ?', [$subId]);
			$this->dbConn->executeStatement('DELETE FROM *PREFIX*sheetmusic_smart_collections WHERE id = ?', [$scId]);
		}
	}
}
