<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Tests\Unit\Service;

use OCA\SheetMusic\Db\InternalSongFile;
use OCA\SheetMusic\Service\FileMetadataSyncer;
use OCA\SheetMusic\Service\SyncException;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsComposer;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsFile;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsFileLogEntry;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsPdfMetadata;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsSong;
use OCP\Files\Folder;
use OCP\IUser;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use TestSupport\RealMobileSheetsTestTrait;

final class FileMetadataSyncerTest extends TestCase {
	use RealMobileSheetsTestTrait;

	private FileMetadataSyncer $syncer;
	private IUser $user;
	private Folder $testFolder;

	protected function setUp(): void {
		parent::setUp();
		$this->setUpRealMobileSheetsEnvironment();

		$this->user = $this->userManager->get('admin');
		$this->syncer = new FileMetadataSyncer(
			$this->rootFolder,
			$this->pathResolver,
			new NullLogger(),
			$this->songFileMapper,
			null,
			$this->songMapper,
		);

		$userFolder = $this->rootFolder->getUserFolder('admin');
		if ($userFolder->nodeExists('TestMetaSyncDir')) {
			$userFolder->get('TestMetaSyncDir')->delete();
		}
		$this->testFolder = $userFolder->newFolder('TestMetaSyncDir');
		$this->createdUserNodes[] = $this->testFolder;
	}

	protected function tearDown(): void {
		$this->tearDownRealMobileSheetsEnvironment();
		parent::tearDown();
	}

	public function testSkipsNonPdfFiles(): void {
		$song = new MobileSheetsSong(1, 'Backing Track', []);
		$file = new MobileSheetsFile(10, '/remote.php/dav/files/admin/TestMetaSyncDir/track.mp3');

		$code = $this->syncer->syncMetadataIntoFile($song, $file, $this->user, '');
		self::assertSame(MobileSheetsFileLogEntry::CODE_NOT_PDF, $code);
	}

	public function testRejectsStoredPathOutsideUserWebdavRoot(): void {
		$song = new MobileSheetsSong(1, 'Outside', []);
		$file = new MobileSheetsFile(10, '/outside/other-user/score.pdf');

		try {
			$this->syncer->syncMetadataIntoFile($song, $file, $this->user, '');
			self::fail('Expected SyncException for path outside WebDAV root');
		} catch (SyncException $e) {
			self::assertSame(MobileSheetsFileLogEntry::CODE_SOURCE_OUTSIDE_LIBRARY, $e->errorCode());
		}
	}

	public function testThrowsWhenTargetPdfIsMissingOrEmpty(): void {
		$song = new MobileSheetsSong(1, 'Missing Score', []);
		$missing = new MobileSheetsFile(11, '/remote.php/dav/files/admin/TestMetaSyncDir/missing.pdf');

		try {
			$this->syncer->syncMetadataIntoFile($song, $missing, $this->user, '');
			self::fail('Expected SyncException for missing PDF');
		} catch (SyncException $e) {
			self::assertSame(MobileSheetsFileLogEntry::CODE_METADATA_FILE_MISSING, $e->errorCode());
		}

		$this->testFolder->newFile('empty.pdf', '');
		$empty = new MobileSheetsFile(12, '/remote.php/dav/files/admin/TestMetaSyncDir/empty.pdf');
		try {
			$this->syncer->syncMetadataIntoFile($song, $empty, $this->user, '');
			self::fail('Expected SyncException for empty PDF');
		} catch (SyncException $e) {
			self::assertSame(MobileSheetsFileLogEntry::CODE_METADATA_UNREADABLE, $e->errorCode());
		}
	}

	public function testWritesMetadataUpdatesSongFileRecordAndBecomesIdempotent(): void {
		$library = $this->createTestLibrary('TestMetaSyncDir/mobilesheets.db');
		$internalSong = $this->insertTestSong((int)$library->id, 'Blue Bossa');
		$pdfNode = $this->testFolder->newFile('blue-bossa.pdf', self::minimalPdf());

		$songFileRecord = $this->songFileMapper->insert(new InternalSongFile(
			id: null,
			uuid: 'meta-sync-file-1',
			songId: (int)$internalSong->id,
			fileId: (int)$pdfNode->getId(),
			pageOrder: '1-1',
			pageCount: 1,
			fileSize: (int)$pdfNode->getSize(),
			fileHash: 123,
			updatedAt: 1000,
		));

		$songDto = new MobileSheetsSong(
			(int)$internalSong->id,
			'Blue Bossa',
			[],
			[new MobileSheetsComposer(1, 'Kenny Dorham')],
		);
		$fileDto = new MobileSheetsFile(
			(int)$songFileRecord->id,
			'/remote.php/dav/files/admin/TestMetaSyncDir/blue-bossa.pdf',
			'1-1',
			1,
			(int)$pdfNode->getId(),
		);

		$firstCode = $this->syncer->syncMetadataIntoFile($songDto, $fileDto, $this->user, '');
		self::assertSame(MobileSheetsFileLogEntry::CODE_METADATA_UPDATED, $firstCode);

		$writtenBytes = $pdfNode->getContent();
		$prefill = MobileSheetsPdfMetadata::prefillFor($writtenBytes);
		self::assertSame('Blue Bossa', $prefill['title']);
		self::assertSame(['Kenny Dorham'], $prefill['composers']);

		$reloadedRecord = $this->songFileMapper->findById((int)$songFileRecord->id);
		self::assertNotNull($reloadedRecord);
		self::assertSame(strlen($writtenBytes), $reloadedRecord->fileSize);
		self::assertGreaterThan(1000, $reloadedRecord->updatedAt);

		// Second call sees up-to-date PDF metadata and returns CODE_METADATA_CURRENT without rewriting
		$secondCode = $this->syncer->syncMetadataIntoFile($songDto, $fileDto, $this->user, '');
		self::assertSame(MobileSheetsFileLogEntry::CODE_METADATA_CURRENT, $secondCode);
	}

	private static function minimalPdf(
		string $infoBody = '/Title (Old title) /Creator (Unit test)',
	): string {
		$objects = "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n"
			. "2 0 obj << /Type /Pages /Count 1 /Kids [3 0 R] >> endobj\n"
			. "3 0 obj << /Type /Page /Parent 2 0 R >> endobj\n"
			. '4 0 obj << ' . $infoBody . " >> endobj\n";

		$xrefOffset = strlen("%PDF-1.4\n" . $objects);

		return "%PDF-1.4\n"
			. $objects
			. "xref\n0 5\n0000000000 65535 f \n"
			. "trailer << /Size 5 /Root 1 0 R /Info 4 0 R >>\n"
			. "startxref\n{$xrefOffset}\n%%EOF\n";
	}
}
