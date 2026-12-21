<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace Db;

use OCA\SheetMusic\Db\FileSettingsMapper;
use OCA\SheetMusic\Db\TransactionHelper;
use PHPUnit\Framework\TestCase;
use TestSupport\RealMobileSheetsTestTrait;

final class TransactionHelperTest extends TestCase {
	use RealMobileSheetsTestTrait;

	private FileSettingsMapper $mapper;
	private int $testFileId = 88776655;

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

	public function testCommitsNestedTransactionsAndRollsBackOnException(): void {
		$result = TransactionHelper::runInTransaction($this->dbConn, function (): string {
			$this->mapper->setMusicFont($this->testFileId, 'petaluma');
			return TransactionHelper::runInTransaction($this->dbConn, function (): string {
				$this->mapper->setAnnotationLayersJson($this->testFileId, '[{"id":0,"name":"Default","visible":true,"order":0}]');
				return 'committed';
			});
		});

		self::assertSame('committed', $result);
		self::assertSame('petaluma', $this->mapper->getMusicFont($this->testFileId));

		// Now verify rollback on exception reverts outer + inner writes
		try {
			TransactionHelper::runInTransaction($this->dbConn, function (): void {
				$this->mapper->setMusicFont($this->testFileId, 'leland');
				TransactionHelper::runInTransaction($this->dbConn, static function (): void {
					throw new \RuntimeException('Simulated failure');
				});
			});
			self::fail('Expected RuntimeException');
		} catch (\RuntimeException $e) {
			self::assertSame('Simulated failure', $e->getMessage());
		}

		self::assertSame('petaluma', $this->mapper->getMusicFont($this->testFileId));
	}
}
