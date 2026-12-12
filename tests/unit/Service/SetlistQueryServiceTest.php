<?php

declare(strict_types=1);

namespace OCA\SheetMusic\Tests\Unit\Service;

use OCA\SheetMusic\Db\InternalEntity;
use OCA\SheetMusic\Db\InternalEntityMapper;
use OCA\SheetMusic\Db\InternalSetlistItemMapper;
use OCA\SheetMusic\Service\EntityMetadataStore;
use OCA\SheetMusic\Service\SetlistQueryService;
use PHPUnit\Framework\TestCase;

final class SetlistQueryServiceTest extends TestCase {
	public function testListSetlistsFiltersDraftsWhenIncludeDraftsIsFalse(): void {
		$s1 = new InternalEntity(id: 1, libraryId: 5, type: 'setlist', name: 'Public Concert');
		$s2 = new InternalEntity(id: 2, libraryId: 5, type: 'setlist', name: 'Draft Rehearsal');

		$entityMapper = $this->createMock(InternalEntityMapper::class);
		$entityMapper->method('findAllForLibrary')->with(5, 'setlist', false)->willReturn([$s1, $s2]);

		$itemMapper = $this->createMock(InternalSetlistItemMapper::class);
		$itemMapper->method('getItemCountForSetlists')->with([1, 2])->willReturn([1 => 3, 2 => 1]);

		$metaStore = $this->createMock(EntityMetadataStore::class);
		$metaStore->method('getSetlistMetaMap')->with(5)->willReturn([
			1 => ['isDraft' => false, 'referenceBookId' => null],
			2 => ['isDraft' => true, 'referenceBookId' => 9],
		]);

		$service = new SetlistQueryService($entityMapper, $itemMapper, null, null, $metaStore);

		$publicList = $service->listSetlists(5, 5, false);
		self::assertCount(1, $publicList);
		self::assertSame('Public Concert', $publicList[0]['name']);
		self::assertSame(3, $publicList[0]['itemCount']);

		$writerList = $service->listSetlists(5, 5, true);
		self::assertCount(2, $writerList);
		self::assertTrue($writerList[1]['isDraft']);
		self::assertSame(9, $writerList[1]['referenceBookId']);
	}

	public function testGetSetlistDetailHidesDraftsFromReadOnlyUsers(): void {
		$setlist = new InternalEntity(id: 2, libraryId: 5, type: 'setlist', name: 'Secret Draft');

		$metaStore = $this->createMock(EntityMetadataStore::class);
		$metaStore->method('getSetlistMeta')->with(5, 2)->willReturn(['isDraft' => true, 'referenceBookId' => null]);

		$service = new SetlistQueryService(
			$this->createMock(InternalEntityMapper::class),
			$this->createMock(InternalSetlistItemMapper::class),
			null,
			null,
			$metaStore,
		);

		self::assertNull($service->getSetlistDetail($setlist, 5, 5, 2, false));
	}
}
