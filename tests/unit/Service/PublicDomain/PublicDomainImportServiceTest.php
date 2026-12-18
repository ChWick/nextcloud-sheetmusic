<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Tests\Unit\Service\PublicDomain;

use OCA\SheetMusic\Db\InternalEntity;
use OCA\SheetMusic\Db\InternalEntityMapper;
use OCA\SheetMusic\Db\LibraryData;
use OCA\SheetMusic\Service\EntityService;
use OCA\SheetMusic\Service\LibraryService;
use OCA\SheetMusic\Service\PublicDomain\ImslpClient;
use OCA\SheetMusic\Service\PublicDomain\MutopiaClient;
use OCA\SheetMusic\Service\PublicDomain\PublicDomainImportService;
use OCA\SheetMusic\Service\SongFileService;
use OCA\SheetMusic\Service\SongService;
use OCP\Http\Client\IClient;
use OCP\Http\Client\IClientService;
use OCP\Http\Client\IResponse;
use OCP\IUser;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;

class PublicDomainImportServiceTest extends TestCase {
	public function testSearchAggregatesMutopiaAndImslpWhenSourceIsAll(): void {
		$mutopia = $this->createMock(MutopiaClient::class);
		$mutopia->expects($this->once())
			->method('searchPage')
			->with('Bach', 10, 0)
			->willReturn([
				'results' => [['source' => 'mutopia', 'title' => 'Prelude in C']],
				'hasMore' => true,
				'nextStartAt' => 1,
			]);

		$imslp = $this->createMock(ImslpClient::class);
		$imslp->expects($this->once())
			->method('search')
			->with('Bach', 9)
			->willReturn([['source' => 'imslp', 'title' => 'Well-Tempered Clavier']]);

		$service = new PublicDomainImportService(
			$mutopia,
			$imslp,
			$this->createMock(LibraryService::class),
			$this->createMock(EntityService::class),
			$this->createMock(InternalEntityMapper::class),
			$this->createMock(SongService::class),
			$this->createMock(SongFileService::class),
			new NullLogger(),
		);

		$result = $service->search('all', 'Bach', 10);
		$this->assertSame('all', $result['source']);
		$this->assertSame('Bach', $result['query']);
		$this->assertTrue($result['hasMore']);
		$this->assertSame(1, $result['nextStartAt']);
		$this->assertCount(2, $result['results']);
	}

	public function testImportScoreCreatesEntitiesSongAndAttachesValidatedMutopiaPdf(): void {
		$httpClient = $this->createMock(IClient::class);
		$httpClient->method('get')->willReturnCallback(function (): IResponse {
			$res = $this->createMock(IResponse::class);
			$res->method('getStatusCode')->willReturn(200);
			$res->method('getBody')->willReturn("%PDF-1.4\n%sample-pdf");
			return $res;
		});
		$clientService = $this->createMock(IClientService::class);
		$clientService->method('newClient')->willReturn($httpClient);

		$mutopiaClient = new MutopiaClient($clientService, new NullLogger());
		$imslpClient = new ImslpClient($clientService, new NullLogger());

		$libraryService = $this->createMock(LibraryService::class);
		$libraryService->method('resolveWritableLibraryId')->with('alice', 5)->willReturn(5);

		$existingComposer = new InternalEntity(id: 11, uuid: 'u1', libraryId: 5, type: 'composer', name: 'L. V. Beethoven');
		$entityMapper = $this->createMock(InternalEntityMapper::class);
		$entityMapper->method('findByName')->willReturnCallback(
			static fn (int $libId, string $type, string $name): ?InternalEntity => $type === 'composer' ? $existingComposer : null
		);

		$entityService = $this->createMock(EntityService::class);
		$entityService->expects($this->once())
			->method('createEntity')
			->with($this->anything(), 5, 'genre', 'Classical')
			->willReturn(['id' => 22, 'name' => 'Classical']);

		$createdData = new LibraryData();
		$createdData->createdSongId = 99;

		$capturedCreate = [];
		$songService = $this->createMock(SongService::class);
		$songService->expects($this->once())
			->method('createSong')
			->willReturnCallback(function (
				IUser $user,
				int $libraryId,
				string $title,
				array $composerIds = [],
				array $bookIds = [],
				array $collectionIds = [],
				array $artistIds = [],
				array $genreIds = [],
				array $keyIds = [],
				array $customGroupIds = [],
				array $yearIds = [],
				array $signatureIds = [],
				array $sourceTypeIds = [],
				?int $stars = null,
				?int $difficulty = null,
				?int $duration = null,
				string $keywords = '',
				string $custom = '',
				string $custom2 = '',
				string $sortTitle = '',
				array $bookmarks = [],
				array $audioFiles = [],
				string $opus = '',
				string $catalogNumber = '',
				string $songNumber = '',
				array $instrumentIds = [],
				array $arrangerIds = [],
				?array $midiCommands = null,
				?array $bookNumbers = null,
				?string $publisher = null,
				?string $proId = null,
				?string $medleyContents = null,
				?array $referenceAudioLinks = null,
				?array $externalIds = null,
			) use (&$capturedCreate, $createdData): LibraryData {
				$capturedCreate = [
					'libraryId' => $libraryId,
					'title' => $title,
					'composerIds' => $composerIds,
					'genreIds' => $genreIds,
					'custom' => $custom,
					'opus' => $opus,
					'publisher' => $publisher,
					'referenceAudioLinks' => $referenceAudioLinks,
					'externalIds' => $externalIds,
				];
				return $createdData;
			});

		$capturedProvenance = null;
		$songService->expects($this->once())
			->method('setFileProvenance')
			->willReturnCallback(static function (int $songId, int $songFileId, ?array $prov) use (&$capturedProvenance): void {
				$capturedProvenance = ['songId' => $songId, 'songFileId' => $songFileId, 'provenance' => $prov];
			});

		$afterUpload = new LibraryData();
		$afterUpload->songs = [
			new \OCA\SheetMusic\Sync\MobileSheets\MobileSheetsSong(
				id: 99,
				title: 'Sonata No. 1',
				files: [
					new \OCA\SheetMusic\Sync\MobileSheets\MobileSheetsFile(
						id: 501,
						path: 'Songs/Sonata No. 1/score-a4.pdf',
					),
				],
			),
		];
		$capturedUpload = [];
		$songFileService = $this->createMock(SongFileService::class);
		$songFileService->expects($this->once())
			->method('uploadSongFile')
			->willReturnCallback(function (
				IUser $user,
				int $libraryId,
				int $songId,
				?array $fileInfo,
				?int $explicitPageCount = null,
				?string $explicitPageOrder = null,
				?string $category = null,
			) use (&$capturedUpload, $afterUpload): LibraryData {
				$capturedUpload = [
					'libraryId' => $libraryId,
					'songId' => $songId,
					'fileName' => $fileInfo['name'] ?? '',
					'mimeType' => $fileInfo['type'] ?? '',
					'category' => $category,
				];
				return $afterUpload;
			});

		$service = new PublicDomainImportService(
			$mutopiaClient,
			$imslpClient,
			$libraryService,
			$entityService,
			$entityMapper,
			$songService,
			$songFileService,
			new NullLogger(),
		);

		$user = $this->createMock(IUser::class);
		$user->method('getUID')->willReturn('alice');

		$result = $service->importScore($user, 5, [
			'source' => 'mutopia',
			'title' => 'Sonata No. 1',
			'composer' => 'L. V. Beethoven',
			'opus' => 'Op. 2, No. 1',
			'genre' => 'Classical',
			'publisher' => 'Breitkopf',
			'license' => 'Public Domain',
			'sourceUrl' => 'https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1211',
			'externalId' => '1211',
			'fileUrls' => [
				'https://www.mutopiaproject.org/ftp/BeethovenLv/O2/score-a4.pdf',
				'https://evil.example.com/bad.pdf',
			],
		]);

		$this->assertNotNull($result);
		$this->assertSame(99, $result['createdSongId']);
		$this->assertSame(1, $result['downloadedFiles']);
		$this->assertCount(1, $result['warnings']);
		$this->assertSame([11], $capturedCreate['composerIds']);
		$this->assertSame([22], $capturedCreate['genreIds']);
		$this->assertSame('Op. 2, No. 1', $capturedCreate['opus']);
		$this->assertSame('Breitkopf', $capturedCreate['publisher']);
		$this->assertSame(['mutopia' => '1211'], $capturedCreate['externalIds']);
		$this->assertSame('score-a4.pdf', $capturedUpload['fileName']);
		$this->assertSame('score', $capturedUpload['category']);
		$this->assertSame(99, $capturedProvenance['songId'] ?? null);
		$this->assertSame(501, $capturedProvenance['songFileId'] ?? null);
		$this->assertSame('Mutopia Typeset', $capturedProvenance['provenance']['edition'] ?? null);
		$this->assertSame('Public Domain', $capturedProvenance['provenance']['license'] ?? null);
	}
}
