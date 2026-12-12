<?php

declare(strict_types=1);

namespace OCA\SheetMusic\Tests\Unit\Service;

use OCA\SheetMusic\Db\InternalSong;
use OCA\SheetMusic\Db\InternalSongFileMapper;
use OCA\SheetMusic\Db\InternalSongMapper;
use OCA\SheetMusic\Db\LibraryMapper;
use OCA\SheetMusic\Service\LibraryService;
use OCA\SheetMusic\Service\SongBatchService;
use OCA\SheetMusic\Service\SongFileService;
use OCP\Files\IRootFolder;
use OCP\IUser;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;

final class SongBatchServiceTest extends TestCase {
	private function createService(?LibraryService $libraryService = null): SongBatchService {
		return new SongBatchService(
			$libraryService ?? $this->createMock(LibraryService::class),
			$this->createMock(SongFileService::class),
			$this->createMock(InternalSongMapper::class),
			$this->createMock(InternalSongFileMapper::class),
			$this->createMock(LibraryMapper::class),
			$this->createMock(IRootFolder::class),
			new NullLogger(),
		);
	}

	public function testApplyBatchScalarUpdatesNormalizesStringsAndIntegers(): void {
		$service = $this->createService();
		$song = new InternalSong();
		$song->opus = 'Op. 1';
		$song->rating = 5;

		$service->applyBatchScalarUpdates($song, [
			'opus' => '   ',
			'catalogNumber' => 'BWV 565',
			'custom' => 'Concert version',
			'stars' => 4,
			'difficulty' => 0,
			'duration' => '240',
		]);

		self::assertNull($song->opus);
		self::assertSame('BWV 565', $song->catalogNumber);
		self::assertSame('Concert version', $song->notes);
		self::assertSame(4, $song->rating);
		self::assertNull($song->difficulty);
		self::assertSame(240, $song->duration);
	}

	public function testBatchDeleteReturnsTargetLibraryIdImmediatelyWhenSongIdsEmpty(): void {
		$libraryService = $this->createMock(LibraryService::class);
		$libraryService->method('resolveWritableLibraryId')->with('alice', 3)->willReturn(3);

		$user = $this->createMock(IUser::class);
		$user->method('getUID')->willReturn('alice');

		$service = $this->createService($libraryService);
		self::assertSame(3, $service->batchDeleteSongs($user, 3, [], true));
	}
}
