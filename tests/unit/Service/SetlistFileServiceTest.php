<?php

declare(strict_types=1);

namespace OCA\SheetMusic\Tests\Unit\Service;

use OCA\SheetMusic\Db\InternalEntity;
use OCA\SheetMusic\Db\InternalEntityMapper;
use OCA\SheetMusic\Db\InternalSetlistFileMapper;
use OCA\SheetMusic\Db\LibraryMapper;
use OCA\SheetMusic\Service\SetlistFileService;
use OCP\Files\IRootFolder;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;

final class SetlistFileServiceTest extends TestCase {
	public function testResolveMimeTypeMapsAllowedExtensionsAndFallback(): void {
		$service = new SetlistFileService(
			$this->createMock(LibraryMapper::class),
			$this->createMock(InternalEntityMapper::class),
			new NullLogger(),
		);

		self::assertSame('application/pdf', $service->resolveMimeType('pdf', ''));
		self::assertSame('application/vnd.openxmlformats-officedocument.wordprocessingml.document', $service->resolveMimeType('docx', ''));
		self::assertSame('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', $service->resolveMimeType('xlsx', ''));
		self::assertSame('text/plain', $service->resolveMimeType('txt', 'text/plain'));
		self::assertSame('application/octet-stream', $service->resolveMimeType('bin', ''));
	}

	public function testAddUploadedFileThrowsWhenStorageNotConfigured(): void {
		$service = new SetlistFileService(
			$this->createMock(LibraryMapper::class),
			$this->createMock(InternalEntityMapper::class),
			new NullLogger(),
		);

		$this->expectException(\RuntimeException::class);
		$this->expectExceptionMessage('Setlist file storage is not configured');

		$service->addUploadedFile(1, new InternalEntity(), 10, null);
	}

	public function testAddUploadedFileRejectsUnsupportedExtension(): void {
		$tmpFile = tempnam(sys_get_temp_dir(), 'sm-setlist-');
		file_put_contents($tmpFile, 'hello');

		try {
			$service = new SetlistFileService(
				$this->createMock(LibraryMapper::class),
				$this->createMock(InternalEntityMapper::class),
				new NullLogger(),
				$this->createMock(InternalSetlistFileMapper::class),
				$this->createMock(IRootFolder::class),
			);

			$this->expectException(\InvalidArgumentException::class);
			$this->expectExceptionMessage('Unsupported file type');

			$service->addUploadedFile(1, new InternalEntity(), 10, [
				'tmp_name' => $tmpFile,
				'name' => 'script.exe',
				'error' => UPLOAD_ERR_OK,
			]);
		} finally {
			@unlink($tmpFile);
		}
	}
}
