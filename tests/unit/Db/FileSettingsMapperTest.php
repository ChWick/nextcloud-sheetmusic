<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace Db;

use OCA\SheetMusic\Db\FileSettingsMapper;
use PHPUnit\Framework\TestCase;
use TestSupport\RealMobileSheetsTestTrait;

final class FileSettingsMapperTest extends TestCase {
	use RealMobileSheetsTestTrait;

	private FileSettingsMapper $mapper;
	private int $testFileId = 99112233;

	protected function setUp(): void {
		parent::setUp();
		$this->setUpRealMobileSheetsEnvironment();
		$this->mapper = new FileSettingsMapper($this->dbConn);
		$this->mapper->deleteForFile($this->testFileId);
	}

	protected function tearDown(): void {
		$this->mapper->deleteForFile($this->testFileId);
		$this->tearDownRealMobileSheetsEnvironment();
		parent::tearDown();
	}

	public function testPersistsUpdatesAndDeletesMusicFontAndAnnotationLayers(): void {
		self::assertSame('bravura', $this->mapper->getMusicFont($this->testFileId));
		self::assertSame('', $this->mapper->getAnnotationLayersJson($this->testFileId));

		$this->mapper->setMusicFont($this->testFileId, 'petaluma');
		self::assertSame('petaluma', $this->mapper->getMusicFont($this->testFileId));

		$layersJson = '[{"id":0,"name":"Default","visible":true,"order":0},{"id":1,"name":"Cue","visible":false,"order":1}]';
		$this->mapper->setAnnotationLayersJson($this->testFileId, $layersJson);
		self::assertSame('petaluma', $this->mapper->getMusicFont($this->testFileId));
		self::assertSame($layersJson, $this->mapper->getAnnotationLayersJson($this->testFileId));

		$this->mapper->setMusicFont($this->testFileId, 'leland');
		self::assertSame('leland', $this->mapper->getMusicFont($this->testFileId));
		self::assertSame($layersJson, $this->mapper->getAnnotationLayersJson($this->testFileId));

		$this->mapper->deleteForFile($this->testFileId);
		self::assertSame('bravura', $this->mapper->getMusicFont($this->testFileId));
		self::assertSame('', $this->mapper->getAnnotationLayersJson($this->testFileId));
	}
}
