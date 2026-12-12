<?php

declare(strict_types=1);

namespace OCA\SheetMusic\Tests\Unit\Service;

use OCA\SheetMusic\Service\SongFileVersionService;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\IUser;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;

final class SongFileVersionServiceTest extends TestCase {
	public function testListVersionsReturnsEmptyWhenRelativePathUnavailable(): void {
		$service = new SongFileVersionService(new NullLogger());

		$user = $this->createMock(IUser::class);
		$userFolder = $this->createMock(Folder::class);
		$node = $this->createMock(File::class);

		$node->method('getPath')->willReturn('/outside/score.pdf');
		$userFolder->method('getRelativePath')->with('/outside/score.pdf')->willReturn(null);

		self::assertSame([], $service->listVersions($user, $userFolder, $node, 42));
	}

	public function testRollbackVersionThrowsWhenRelativePathUnavailable(): void {
		$service = new SongFileVersionService(new NullLogger());

		$user = $this->createMock(IUser::class);
		$userFolder = $this->createMock(Folder::class);
		$node = $this->createMock(File::class);

		$node->method('getPath')->willReturn('/outside/score.pdf');
		$userFolder->method('getRelativePath')->with('/outside/score.pdf')->willReturn(null);

		$this->expectException(\RuntimeException::class);
		$this->expectExceptionMessage('Cannot determine relative path for file');

		$service->rollbackVersion($user, $userFolder, $node, 42, 123456);
	}

	public function testCaptureVersionSkipsEmptyFiles(): void {
		$service = new SongFileVersionService(new NullLogger());

		$user = $this->createMock(IUser::class);
		$userFolder = $this->createMock(Folder::class);
		$node = $this->createMock(File::class);

		$node->method('getSize')->willReturn(0);
		$userFolder->expects(self::never())->method('getRelativePath');

		$service->captureVersion($user, $userFolder, $node, 42);
	}
}
