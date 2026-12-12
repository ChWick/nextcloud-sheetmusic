<?php

declare(strict_types=1);

namespace OCA\SheetMusic\Tests\Unit\Service;

use OCA\SheetMusic\Db\InternalSongFileMapper;
use OCA\SheetMusic\Db\InternalSongMapper;
use OCA\SheetMusic\Service\FileManager;
use OCA\SheetMusic\Service\LibraryService;
use OCA\SheetMusic\Service\SongFileSyncService;
use OCP\Files\IRootFolder;
use OCP\IUser;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;

final class SongFileSyncServiceTest extends TestCase {
	public function testEnsureSongFolderReturnsNullForInvalidSongId(): void {
		$service = new SongFileSyncService(
			$this->createMock(LibraryService::class),
			$this->createMock(FileManager::class),
			$this->createMock(IRootFolder::class),
			new NullLogger(),
			$this->createMock(InternalSongFileMapper::class),
			$this->createMock(InternalSongMapper::class),
		);

		$user = $this->createMock(IUser::class);
		self::assertNull($service->ensureSongFolderForSong($user, 1, 0));
	}

	public function testResolveSyncContextSkipsFolderLookupWhenAutoPathsDisabled(): void {
		$libraryService = $this->createMock(LibraryService::class);
		$libraryService->method('isAutoPathsEnabled')->with('alice', 5)->willReturn(false);

		$fileManager = $this->createMock(FileManager::class);
		$fileManager->expects(self::never())->method('libraryFolder');

		$service = new SongFileSyncService(
			$libraryService,
			$fileManager,
			$this->createMock(IRootFolder::class),
			new NullLogger(),
			$this->createMock(InternalSongFileMapper::class),
			$this->createMock(InternalSongMapper::class),
		);

		$user = $this->createMock(IUser::class);
		$user->method('getUID')->willReturn('alice');

		self::assertSame(
			['autoPaths' => false, 'preset' => null, 'targetFolder' => null],
			$service->resolveSyncContext($user, 5),
		);
	}

	public function testSyncSongFileMetadataReturnsEarlyWhenAutoPdfMetadataDisabled(): void {
		$libraryService = $this->createMock(LibraryService::class);
		$libraryService->method('isAutoPdfMetadataEnabled')->with('alice', 5)->willReturn(false);

		$songMapper = $this->createMock(InternalSongMapper::class);
		$songMapper->expects(self::never())->method('findSong');

		$service = new SongFileSyncService(
			$libraryService,
			$this->createMock(FileManager::class),
			$this->createMock(IRootFolder::class),
			new NullLogger(),
			$this->createMock(InternalSongFileMapper::class),
			$songMapper,
		);

		$user = $this->createMock(IUser::class);
		$user->method('getUID')->willReturn('alice');

		$service->syncSongFileMetadata($user, '', 10, 5);
	}
}
