<?php

declare(strict_types=1);

namespace OCA\SheetMusic\Tests\Unit\Service;

use OCA\SheetMusic\Db\InternalSong;
use OCA\SheetMusic\Db\InternalSongFileMapper;
use OCA\SheetMusic\Db\InternalSongMapper;
use OCA\SheetMusic\Db\LibraryMapper;
use OCA\SheetMusic\Service\LibraryService;
use OCA\SheetMusic\Service\SongClusterService;
use OCP\IUser;
use PHPUnit\Framework\TestCase;

final class SongClusterServiceTest extends TestCase {
	public function testLinkRelatedSongsRejectsSelfLink(): void {
		$service = new SongClusterService(
			$this->createMock(LibraryService::class),
			$this->createMock(InternalSongMapper::class),
			$this->createMock(InternalSongFileMapper::class),
			$this->createMock(LibraryMapper::class),
		);

		$user = $this->createMock(IUser::class);
		self::assertNull($service->linkRelatedSongs($user, 1, 10, 10));
	}

	public function testBatchClusterSongsRequiresAtLeastTwoSongsForNewCluster(): void {
		$service = new SongClusterService(
			$this->createMock(LibraryService::class),
			$this->createMock(InternalSongMapper::class),
			$this->createMock(InternalSongFileMapper::class),
			$this->createMock(LibraryMapper::class),
		);

		$user = $this->createMock(IUser::class);
		self::assertNull($service->batchClusterSongs($user, 1, [10], null));
	}

	public function testLinkRelatedSongsLinksValidPairAndTouchesLibrary(): void {
		$libraryService = $this->createMock(LibraryService::class);
		$libraryService->method('resolveWritableLibraryId')->with('alice', 1)->willReturn(1);

		$songA = new InternalSong();
		$songA->id = 10;
		$songA->libraryId = 1;
		$songB = new InternalSong();
		$songB->id = 20;
		$songB->libraryId = 1;

		$songMapper = $this->createMock(InternalSongMapper::class);
		$songMapper->method('findById')->willReturnMap([[10, $songA], [20, $songB]]);
		$songMapper->expects(self::once())->method('linkSongsInCluster')->with(1, 10, 20, null);

		$libraryMapper = $this->createMock(LibraryMapper::class);
		$libraryMapper->expects(self::once())->method('touch')->with(1);

		$service = new SongClusterService(
			$libraryService,
			$songMapper,
			$this->createMock(InternalSongFileMapper::class),
			$libraryMapper,
		);

		$user = $this->createMock(IUser::class);
		$user->method('getUID')->willReturn('alice');

		self::assertSame(1, $service->linkRelatedSongs($user, 1, 10, 20));
	}
}
