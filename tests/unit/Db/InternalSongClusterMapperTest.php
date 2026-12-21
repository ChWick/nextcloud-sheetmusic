<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace Db;

use OCA\SheetMusic\Db\InternalSong;
use OCA\SheetMusic\Db\InternalSongClusterMapper;
use PHPUnit\Framework\TestCase;
use TestSupport\RealMobileSheetsTestTrait;

final class InternalSongClusterMapperTest extends TestCase {
	use RealMobileSheetsTestTrait;

	private InternalSongClusterMapper $clusterMapper;
	private int $libraryId;

	protected function setUp(): void {
		parent::setUp();
		$this->setUpRealMobileSheetsEnvironment();
		$lib = $this->createTestLibrary('ClusterMapper Test Lib');
		$this->libraryId = (int)$lib->id;
		$this->clusterMapper = new InternalSongClusterMapper($this->dbConn);
	}

	protected function tearDown(): void {
		$this->tearDownRealMobileSheetsEnvironment();
		parent::tearDown();
	}

	public function testLinkUnlinkCleanupSingletonAndMergeClusterMemberships(): void {
		$s1 = (int)$this->songMapper->insert(new InternalSong(id: null, uuid: 'cl-s1', libraryId: $this->libraryId, title: 'Choral'))->id;
		$s2 = (int)$this->songMapper->insert(new InternalSong(id: null, uuid: 'cl-s2', libraryId: $this->libraryId, title: 'Vorspiel'))->id;
		$s3 = (int)$this->songMapper->insert(new InternalSong(id: null, uuid: 'cl-s3', libraryId: $this->libraryId, title: 'Fughetta'))->id;
		$s4 = (int)$this->songMapper->insert(new InternalSong(id: null, uuid: 'cl-s4', libraryId: $this->libraryId, title: 'Alt Version'))->id;

		$cid = $this->clusterMapper->linkSongs($this->libraryId, $s1, $s2);
		self::assertNotEmpty($cid);
		// Re-linking same pair is idempotent and returns shared cluster ID
		self::assertSame($cid, $this->clusterMapper->linkSongs($this->libraryId, $s1, $s2));

		// Linking s2 and s3 joins existing cluster
		self::assertSame($cid, $this->clusterMapper->linkSongs($this->libraryId, $s2, $s3));
		$allMap = $this->clusterMapper->findAllClusterIdsForLibrary($this->libraryId);
		self::assertSame([$cid], $allMap[$s1]);
		self::assertSame([$cid], $allMap[$s2]);
		self::assertSame([$cid], $allMap[$s3]);

		// Unlinking s3 leaves 2 members (s1, s2), so cluster persists
		$this->clusterMapper->unlinkSongs($s1, $s3);
		self::assertSame([], $this->clusterMapper->findClusterIdsForSong($s3));
		self::assertSame([$cid], $this->clusterMapper->findClusterIdsForSong($s1));

		// Unlinking s2 drops cluster below 2 members, dissolving singleton cluster automatically
		$this->clusterMapper->unlinkSongs($s1, $s2);
		self::assertSame([], $this->clusterMapper->findClusterIdsForSong($s1));
		self::assertSame([], $this->clusterMapper->findClusterIdsForSong($s2));

		// mergeSongs transfers cluster membership from dropped song to kept song
		$c2 = $this->clusterMapper->addSongsToCluster($this->libraryId, [$s2, $s3]);
		$this->clusterMapper->mergeSongs($this->libraryId, $s4, $s3);
		self::assertSame([], $this->clusterMapper->findClusterIdsForSong($s3));
		self::assertSame([$c2], $this->clusterMapper->findClusterIdsForSong($s4));
		self::assertSame([$c2], $this->clusterMapper->findClusterIdsForSong($s2));
	}
}
