<?php

declare(strict_types=1);

namespace OCA\SheetMusic\Tests\Unit\Service;

use OCA\SheetMusic\Db\InternalSongMapper;
use OCA\SheetMusic\Db\LibraryMapper;
use OCA\SheetMusic\Service\LibraryService;
use OCA\SheetMusic\Service\SongFileService;
use OCA\SheetMusic\Service\SongMergeService;
use OCP\IUser;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;

final class SongMergeServiceTest extends TestCase {
	public function testResolveBothSongsRejectsInvalidIds(): void {
		$service = new SongMergeService(
			$this->createMock(LibraryService::class),
			$this->createMock(SongFileService::class),
			$this->createMock(InternalSongMapper::class),
			$this->createMock(LibraryMapper::class),
			new NullLogger(),
		);

		$user = $this->createMock(IUser::class);
		$result = $service->resolveBothSongs($user, 1, ['id' => 0], ['id' => 2], static function (): void {
		});
		self::assertSame(['error' => 'Invalid song IDs provided for conflict resolution.'], $result);
	}

	public function testMergeSongCallsMapperAndSyncsWhenTitleEmpty(): void {
		$libraryService = $this->createMock(LibraryService::class);
		$libraryService->method('resolveWritableLibraryId')->with('alice', 1)->willReturn(1);

		$songMapper = $this->createMock(InternalSongMapper::class);
		$songMapper->expects(self::once())->method('mergeSongs')->with(1, 10, 20);

		$libraryMapper = $this->createMock(LibraryMapper::class);
		$libraryMapper->expects(self::once())->method('touch')->with(1);

		$service = new SongMergeService(
			$libraryService,
			$this->createMock(SongFileService::class),
			$songMapper,
			$libraryMapper,
			new NullLogger(),
		);

		$user = $this->createMock(IUser::class);
		$user->method('getUID')->willReturn('alice');

		$synced = false;
		$result = $service->mergeSong(
			$user,
			1,
			10,
			20,
			[],
			static function (): void {
			},
			static function () use (&$synced): void {
				$synced = true;
			},
		);

		self::assertSame(1, $result);
		self::assertTrue($synced);
	}
}
