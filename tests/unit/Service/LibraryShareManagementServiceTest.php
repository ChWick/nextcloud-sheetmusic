<?php

declare(strict_types=1);

namespace OCA\SheetMusic\Tests\Unit\Service;

use OCA\SheetMusic\Db\InternalLibrary;
use OCA\SheetMusic\Db\LibraryMapper;
use OCA\SheetMusic\Exception\SecurityException;
use OCA\SheetMusic\Service\LibraryShareManagementService;
use OCP\Constants;
use OCP\IURLGenerator;
use OCP\IUser;
use OCP\IUserManager;
use OCP\Share\IShare;
use PHPUnit\Framework\TestCase;

final class LibraryShareManagementServiceTest extends TestCase {
	public function testFormatShareFormatsPublicLinkAndUserDisplayName(): void {
		$user = $this->createMock(IUser::class);
		$user->method('getDisplayName')->willReturn('Alice Smith');

		$userManager = $this->createMock(IUserManager::class);
		$userManager->method('get')->with('alice')->willReturn($user);

		$urlGenerator = $this->createMock(IURLGenerator::class);
		$urlGenerator->method('getAbsoluteURL')->willReturnCallback(static fn (string $path): string => 'https://cloud.test' . $path);

		$service = new LibraryShareManagementService(
			$this->createMock(LibraryMapper::class),
			null,
			$userManager,
			$urlGenerator,
		);

		$share = $this->createMock(IShare::class);
		$share->method('getId')->willReturn('12');
		$share->method('getFullId')->willReturn('ocinternal:12');
		$share->method('getShareType')->willReturn(IShare::TYPE_USER);
		$share->method('getSharedWith')->willReturn('alice');
		$share->method('getPermissions')->willReturn(Constants::PERMISSION_READ | Constants::PERMISSION_UPDATE);
		$share->method('getToken')->willReturn('tok123');

		$formatted = $service->formatShare($share);
		self::assertSame('Alice Smith', $formatted['shareWithDisplayName']);
		self::assertSame('write', $formatted['permission']);
		self::assertTrue($formatted['canWrite']);
		self::assertSame('https://cloud.test/s/tok123', $formatted['publicUrl']);
		self::assertSame('https://cloud.test/public.php/dav/files/tok123', $formatted['webdavUrl']);
	}

	public function testGetSharesThrowsForNonOwner(): void {
		$lib = new InternalLibrary();
		$lib->id = 1;
		$lib->userId = 'owner';

		$mapper = $this->createMock(LibraryMapper::class);
		$mapper->method('findById')->with(1)->willReturn($lib);

		$service = new LibraryShareManagementService($mapper);

		$this->expectException(SecurityException::class);
		$service->getShares(1, 'intruder', static fn () => null);
	}
}
