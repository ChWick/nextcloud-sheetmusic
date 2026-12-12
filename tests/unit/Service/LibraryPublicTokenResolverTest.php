<?php

declare(strict_types=1);

namespace OCA\SheetMusic\Tests\Unit\Service;

use OCA\SheetMusic\Db\InternalLibrary;
use OCA\SheetMusic\Db\InternalSublibrary;
use OCA\SheetMusic\Db\LibraryMapper;
use OCA\SheetMusic\Db\SublibraryMapper;
use OCA\SheetMusic\Service\LibraryPublicTokenResolver;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Share\IManager as IShareManager;
use OCP\Share\IShare;
use PHPUnit\Framework\TestCase;

final class LibraryPublicTokenResolverTest extends TestCase {
	public function testFindLibraryByPublicTokenReturnsNullWithoutShareManager(): void {
		$resolver = new LibraryPublicTokenResolver(
			$this->createMock(LibraryMapper::class),
			$this->createMock(IRootFolder::class),
		);

		self::assertNull($resolver->findLibraryByPublicToken('abc', static fn (string $u): string => $u, static fn () => new InternalLibrary()));
	}

	public function testFindSublibraryByPublicTokenResolvesMatchingFolder(): void {
		$sub = new InternalSublibrary();
		$sub->id = 7;
		$sub->libraryId = 3;
		$sub->name = 'Organ';

		$lib = new InternalLibrary();
		$lib->id = 3;
		$lib->userId = 'alice';

		$folder = $this->createMock(Folder::class);
		$folder->method('getId')->willReturn(99);

		$share = $this->createMock(IShare::class);
		$share->method('getNode')->willReturn($folder);

		$shareManager = $this->createMock(IShareManager::class);
		$shareManager->method('getShareByToken')->with('tok99')->willReturn($share);

		$subMapper = $this->createMock(SublibraryMapper::class);
		$subMapper->method('findByFolderId')->with(99)->willReturn($sub);

		$libMapper = $this->createMock(LibraryMapper::class);
		$libMapper->method('findById')->with(3)->willReturn($lib);

		$resolver = new LibraryPublicTokenResolver(
			$libMapper,
			$this->createMock(IRootFolder::class),
			$shareManager,
			$subMapper,
		);

		$result = $resolver->findSublibraryByPublicToken('tok99');
		self::assertNotNull($result);
		self::assertSame($sub, $result['sublibrary']);
		self::assertSame($lib, $result['library']);
		self::assertSame('tok99', $result['token']);
	}
}
