<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace Tests\Unit\Service;

use OCA\SheetMusic\Service\PdfThumbnailService;
use OCP\Files\File;
use OCP\Files\IAppData;
use OCP\Files\IRootFolder;
use OCP\Files\IUserFolder;
use OCP\Files\NotFoundException;
use OCP\Files\SimpleFS\ISimpleFile;
use OCP\Files\SimpleFS\ISimpleFolder;
use OCP\IUser;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

class PdfThumbnailServiceTest extends TestCase {
	public function testBuildFolderKeySanitizesEtag(): void {
		self::assertSame('42-abc123_def', PdfThumbnailService::buildFolderKey(42, 'abc123_def/..'));
		self::assertSame('7-default', PdfThumbnailService::buildFolderKey(7, ''));
	}

	public function testEncodeGdImageToThumbnailScalesDownAndEncodes(): void {
		if (!function_exists('imagecreatetruecolor')) {
			self::markTestSkipped('GD extension not available');
		}

		$img = imagecreatetruecolor(300, 420);
		$white = imagecolorallocate($img, 255, 255, 255);
		imagefilledrectangle($img, 0, 0, 299, 419, $white);

		$encoded = PdfThumbnailService::encodeGdImageToThumbnail($img, 132);
		self::assertNotNull($encoded);
		self::assertNotEmpty($encoded['bytes']);
		self::assertContains($encoded['mimeType'], ['image/webp', 'image/jpeg']);
		self::assertContains($encoded['ext'], ['webp', 'jpg']);
	}

	public function testStoreAndGetThumbnailForUserFile(): void {
		if (!function_exists('imagecreatetruecolor')) {
			self::markTestSkipped('GD extension not available');
		}

		$storedContent = '';
		$storedFileName = '';

		$simpleFile = $this->createMock(ISimpleFile::class);
		$simpleFile->method('putContent')->willReturnCallback(function (string $data) use (&$storedContent): void {
			$storedContent = $data;
		});
		$simpleFile->method('getContent')->willReturnCallback(function () use (&$storedContent): string {
			return $storedContent;
		});

		$subFolder = $this->createMock(ISimpleFolder::class);
		$subFolder->method('getFile')->willReturnCallback(function (string $name) use (&$storedFileName, $simpleFile): ISimpleFile {
			if ($name === $storedFileName && $storedFileName !== '') {
				return $simpleFile;
			}
			throw new NotFoundException();
		});
		$subFolder->method('newFile')->willReturnCallback(function (string $name) use (&$storedFileName, $simpleFile): ISimpleFile {
			$storedFileName = $name;
			return $simpleFile;
		});

		$rootAppFolder = $this->createMock(ISimpleFolder::class);
		$rootAppFolder->method('getFolder')->willReturn($subFolder);

		$appData = $this->createMock(IAppData::class);
		$appData->method('getFolder')->willReturnCallback(function (string $path) use ($rootAppFolder, $subFolder): ISimpleFolder {
			if ($path === 'pdf-thumbnails') {
				return $rootAppFolder;
			}
			return $subFolder;
		});

		$fileNode = $this->createMock(File::class);
		$fileNode->method('getEtag')->willReturn('etag-123');

		$userFolder = $this->createMock(IUserFolder::class);
		$userFolder->method('getById')->with(42)->willReturn([$fileNode]);

		$rootFolder = $this->createMock(IRootFolder::class);
		$rootFolder->method('getUserFolder')->with('alice')->willReturn($userFolder);

		$user = $this->createMock(IUser::class);
		$user->method('getUID')->willReturn('alice');

		$service = new PdfThumbnailService($appData, $rootFolder, $this->createMock(LoggerInterface::class));

		$img = imagecreatetruecolor(200, 280);
		self::assertTrue($service->storeThumbnailForFile(42, 'etag-123', 1, $img));
		self::assertNotEmpty($storedContent);

		$fetched = $service->getThumbnailForUserFile($user, 42, 1);
		self::assertNotNull($fetched);
		self::assertSame($storedContent, $fetched['bytes']);
		self::assertSame('etag-123', $fetched['etag']);

		// Missing page returns null
		self::assertNull($service->getThumbnailForUserFile($user, 42, 99));
	}

	public function testDeleteThumbnailsForFilePrunesStaleFoldersOnly(): void {
		$staleFolder = $this->createMock(ISimpleFolder::class);
		$staleFolder->method('getName')->willReturn('42-old_etag');
		$staleFolder->expects(self::once())->method('delete');

		$currentFolder = $this->createMock(ISimpleFolder::class);
		$currentFolder->method('getName')->willReturn('42-new_etag');
		$currentFolder->expects(self::never())->method('delete');

		$otherFileFolder = $this->createMock(ISimpleFolder::class);
		$otherFileFolder->method('getName')->willReturn('99-old_etag');
		$otherFileFolder->expects(self::never())->method('delete');

		$rootAppFolder = $this->createMock(ISimpleFolder::class);
		$rootAppFolder->method('getDirectoryListing')->willReturn([$staleFolder, $currentFolder, $otherFileFolder]);

		$appData = $this->createMock(IAppData::class);
		$appData->method('getFolder')->with('pdf-thumbnails')->willReturn($rootAppFolder);

		$service = new PdfThumbnailService(
			$appData,
			$this->createMock(IRootFolder::class),
			$this->createMock(LoggerInterface::class),
		);
		$service->deleteThumbnailsForFile(42, 'new_etag');
	}
}
