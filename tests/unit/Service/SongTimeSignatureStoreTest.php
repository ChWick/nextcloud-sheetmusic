<?php

declare(strict_types=1);

namespace Service;

use OC\AppFramework\Http\Request;
use OCA\SheetMusic\Controller\SongController;
use OCA\SheetMusic\Db\InternalSongHistoryMapper;
use OCA\SheetMusic\Db\LibraryData;
use OCA\SheetMusic\Service\FileManager;
use OCA\SheetMusic\Service\LibraryService;
use OCA\SheetMusic\Service\PublicDomain\TimeSignatureNormalizer;
use OCA\SheetMusic\Service\SongFileService;
use OCA\SheetMusic\Service\SongHistoryService;
use OCA\SheetMusic\Service\SongService;
use OCA\SheetMusic\Service\SongTimeSignatureStore;
use OCP\AppFramework\Http;
use OCP\IConfig;
use OCP\IRequestId;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use TestSupport\FakeUserSession;
use TestSupport\RealMobileSheetsTestTrait;

final class SongTimeSignatureStoreTest extends TestCase {
	use RealMobileSheetsTestTrait;

	protected function setUp(): void {
		parent::setUp();
		$this->setUpRealMobileSheetsEnvironment();
	}

	protected function tearDown(): void {
		$this->tearDownRealMobileSheetsEnvironment();
		parent::tearDown();
	}

	private function createRealRequest(array $postParams): Request {
		return new Request(
			['post' => $postParams, 'method' => 'POST'],
			\OC::$server->get(IRequestId::class),
			\OC::$server->get(IConfig::class),
		);
	}

	public function testTimeSignatureNormalizerParsesStandardSymbolsAdditiveAndFree(): void {
		$sixEight = TimeSignatureNormalizer::parse('6/8');
		self::assertSame(6, $sixEight['numerator']);
		self::assertSame(8, $sixEight['denominator']);
		self::assertSame('', $sixEight['symbol']);
		self::assertSame('6/8', $sixEight['canonicalName']);

		$common = TimeSignatureNormalizer::parse('Common time');
		self::assertSame(4, $common['numerator']);
		self::assertSame(4, $common['denominator']);
		self::assertSame('common', $common['symbol']);
		self::assertSame('C', $common['canonicalName']);

		$cut = TimeSignatureNormalizer::parse('Alla breve');
		self::assertSame(2, $cut['numerator']);
		self::assertSame(2, $cut['denominator']);
		self::assertSame('cut', $cut['symbol']);
		self::assertSame('¢', $cut['canonicalName']);

		$additive = TimeSignatureNormalizer::parse('3+2+2/8');
		self::assertSame(7, $additive['numerator']);
		self::assertSame(8, $additive['denominator']);
		self::assertSame('3+2+2/8', $additive['customLabel']);
		self::assertSame('3+2+2/8', $additive['canonicalName']);

		$combinedSameDen = TimeSignatureNormalizer::parse('3/2+2/2');
		self::assertSame(5, $combinedSameDen['numerator']);
		self::assertSame(2, $combinedSameDen['denominator']);
		self::assertSame('3/2 + 2/2', $combinedSameDen['customLabel']);
		self::assertSame('3/2 + 2/2', $combinedSameDen['canonicalName']);

		$combinedMixedDen = TimeSignatureNormalizer::parse('3/4 + 6/8');
		self::assertNull($combinedMixedDen['numerator']);
		self::assertNull($combinedMixedDen['denominator']);
		self::assertSame('3/4 + 6/8', $combinedMixedDen['customLabel']);
		self::assertSame('3/4 + 6/8', $combinedMixedDen['canonicalName']);

		$free = TimeSignatureNormalizer::parse('Senza misura');
		self::assertNull($free['numerator']);
		self::assertNull($free['denominator']);
		self::assertSame('free', $free['symbol']);
		self::assertSame('Senza misura', $free['canonicalName']);
	}

	public function testSongControllerPersistsStructuredMainAndSecondaryTimeSignaturesWithRealRequestAndDb(): void {
		$lib = $this->createTestLibrary('Structured TimeSigs Controller Lib');
		$libraryId = (int)$lib->id;
		$user = $this->userManager->get($lib->userId);

		$logger = new NullLogger();
		$libraryService = new LibraryService($this->libraryMapper, $this->rootFolder, $logger);
		$fileManager = new FileManager($this->libraryMapper, $this->rootFolder, $this->pathResolver, $logger, $libraryService, $this->songFileMapper, $this->songMapper);
		$songFileService = new SongFileService($libraryService, $fileManager, $this->rootFolder, $logger, $this->songFileMapper, $this->songMapper, $this->libraryMapper);
		$historyService = new SongHistoryService(
			new InternalSongHistoryMapper($this->dbConn),
			$this->songMapper,
			$this->entityMapper,
			$this->songFileMapper,
			$this->libraryMapper,
			$this->dbConn,
			$logger,
		);
		$songService = new SongService(
			$libraryService,
			$songFileService,
			$fileManager,
			$logger,
			$this->songMapper,
			$this->entityMapper,
			$this->songFileMapper,
			$this->libraryMapper,
			$this->rootFolder,
			$this->createLibraryIntegrityService($libraryService),
			$historyService,
			internalSongAttributeMapper: $this->attributeMapper,
		);
		$userSession = new FakeUserSession($user);

		// Create song with Main = 6/8 and Secondary = Cut time (¢)
		$createReq = $this->createRealRequest([
			'libraryId' => $libraryId,
			'title' => 'Barcarolle & Finale',
			'timeSignatures' => [
				['numerator' => 6, 'denominator' => 8],
				['symbol' => 'cut'],
			],
		]);
		$createCtrl = new SongController('sheetmusic', $createReq, $songService, $userSession, $historyService);

		$createRes = $createCtrl->createSong($libraryId, 'Barcarolle & Finale');
		self::assertSame(Http::STATUS_CREATED, $createRes->getStatus());
		$data = $createRes->getData();
		self::assertInstanceOf(LibraryData::class, $data);
		$songId = (int)$data->createdSongId;

		$song = $data->songs[0];
		self::assertCount(2, $song->signatures);
		self::assertSame('6/8', $song->signatures[0]->name);
		self::assertSame(6, $song->signatures[0]->numerator);
		self::assertSame(8, $song->signatures[0]->denominator);
		self::assertTrue($song->signatures[0]->isPrimary);

		self::assertSame('¢', $song->signatures[1]->name);
		self::assertSame(2, $song->signatures[1]->numerator);
		self::assertSame(2, $song->signatures[1]->denominator);
		self::assertSame('cut', $song->signatures[1]->symbol);
		self::assertFalse($song->signatures[1]->isPrimary);

		// Library signatures sorted musically: 2-beat family (¢) before 8-beat family (6/8)
		self::assertSame(['¢', '6/8'], array_map(static fn ($s): string => $s->name, $data->signatures));

		// Update to additive meter 3+2+2/8 and secondary combined meter 3/2 + 2/2
		$updateReq = $this->createRealRequest([
			'libraryId' => $libraryId,
			'title' => 'Barcarolle & Finale',
			'timeSignatures' => [
				['customLabel' => '3+2+2/8'],
				['customLabel' => '3/2 + 2/2'],
			],
		]);
		$updateCtrl = new SongController('sheetmusic', $updateReq, $songService, $userSession, $historyService);
		$updateRes = $updateCtrl->updateSong($songId, $libraryId, 'Barcarolle & Finale');
		self::assertSame(Http::STATUS_OK, $updateRes->getStatus());
		$updatedData = $updateRes->getData();
		self::assertInstanceOf(LibraryData::class, $updatedData);
		self::assertCount(2, $updatedData->songs[0]->signatures);
		self::assertSame('3+2+2/8', $updatedData->songs[0]->signatures[0]->name);
		self::assertSame(7, $updatedData->songs[0]->signatures[0]->numerator);
		self::assertSame(8, $updatedData->songs[0]->signatures[0]->denominator);
		self::assertSame('3+2+2/8', $updatedData->songs[0]->signatures[0]->customLabel);
		self::assertSame('3/2 + 2/2', $updatedData->songs[0]->signatures[1]->name);
		self::assertSame(5, $updatedData->songs[0]->signatures[1]->numerator);
		self::assertSame(2, $updatedData->songs[0]->signatures[1]->denominator);
		self::assertSame('3/2 + 2/2', $updatedData->songs[0]->signatures[1]->customLabel);

		// Clear time signatures cleanly
		$clearReq = $this->createRealRequest([
			'libraryId' => $libraryId,
			'title' => 'Barcarolle & Finale',
			'timeSignatures' => [],
		]);
		$clearCtrl = new SongController('sheetmusic', $clearReq, $songService, $userSession, $historyService);
		$clearRes = $clearCtrl->updateSong($songId, $libraryId, 'Barcarolle & Finale');
		self::assertSame(Http::STATUS_OK, $clearRes->getStatus());
		$clearedData = $clearRes->getData();
		self::assertInstanceOf(LibraryData::class, $clearedData);
		self::assertCount(0, $clearedData->songs[0]->signatures);

		$store = new SongTimeSignatureStore($this->dbConn);
		self::assertCount(0, $store->getSignaturesForSong($songId));
	}
}
