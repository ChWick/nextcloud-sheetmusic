<?php

declare(strict_types=1);

namespace Service;

use OC\AppFramework\Http\Request;
use OCA\SheetMusic\Controller\SongController;
use OCA\SheetMusic\Db\InternalSongHistoryMapper;
use OCA\SheetMusic\Db\LibraryData;
use OCA\SheetMusic\Service\FileManager;
use OCA\SheetMusic\Service\LibraryService;
use OCA\SheetMusic\Service\PublicDomain\MusicalKeyNormalizer;
use OCA\SheetMusic\Service\SongFileService;
use OCA\SheetMusic\Service\SongHistoryService;
use OCA\SheetMusic\Service\SongKeyStore;
use OCA\SheetMusic\Service\SongService;
use OCP\AppFramework\Http;
use OCP\IConfig;
use OCP\IRequestId;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use TestSupport\FakeUserSession;
use TestSupport\RealMobileSheetsTestTrait;

final class SongKeyStoreTest extends TestCase {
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

	public function testMusicalKeyNormalizerParsesAllModesGermanNotationAndAccidentals(): void {
		$eb = MusicalKeyNormalizer::parse('Eb');
		self::assertSame(-3, $eb['accidentals']);
		self::assertSame('major', $eb['mode']);
		self::assertSame('Eb', $eb['canonicalName']);

		$fSharpMinor = MusicalKeyNormalizer::parse('F#m');
		self::assertSame(3, $fSharpMinor['accidentals']);
		self::assertSame('minor', $fSharpMinor['mode']);
		self::assertSame('F#m', $fSharpMinor['canonicalName']);

		$gDorian = MusicalKeyNormalizer::parse('G Dorian');
		self::assertSame(-1, $gDorian['accidentals']);
		self::assertSame('dorian', $gDorian['mode']);
		self::assertSame('G Dorian', $gDorian['canonicalName']);

		$ePhrygian = MusicalKeyNormalizer::parse('E Phrygian');
		self::assertSame(0, $ePhrygian['accidentals']);
		self::assertSame('phrygian', $ePhrygian['mode']);
		self::assertSame('E Phrygian', $ePhrygian['canonicalName']);

		$bbLydian = MusicalKeyNormalizer::parse('Bb Lydian');
		self::assertSame(-1, $bbLydian['accidentals']);
		self::assertSame('lydian', $bbLydian['mode']);
		self::assertSame('Bb Lydian', $bbLydian['canonicalName']);

		// German notation (B = Bb, H = B, fis = F#)
		$bDur = MusicalKeyNormalizer::parse('B-Dur');
		self::assertSame(-2, $bDur['accidentals']);
		self::assertSame('major', $bDur['mode']);
		self::assertSame('Bb', $bDur['canonicalName']);

		$hMoll = MusicalKeyNormalizer::parse('h-Moll');
		self::assertSame(2, $hMoll['accidentals']);
		self::assertSame('minor', $hMoll['mode']);
		self::assertSame('Bm', $hMoll['canonicalName']);

		$dDorisch = MusicalKeyNormalizer::parse('d-Dorisch');
		self::assertSame(0, $dDorisch['accidentals']);
		self::assertSame('dorian', $dDorisch['mode']);
		self::assertSame('D Dorian', $dDorisch['canonicalName']);

		// Accidental shorthand
		$threeFlatsMinor = MusicalKeyNormalizer::parse('3b minor');
		self::assertSame(-3, $threeFlatsMinor['accidentals']);
		self::assertSame('minor', $threeFlatsMinor['mode']);
		self::assertSame('Cm', $threeFlatsMinor['canonicalName']);

		// Freeform fallback
		$atonal = MusicalKeyNormalizer::parse('Atonal');
		self::assertNull($atonal['accidentals']);
		self::assertSame('', $atonal['mode']);
		self::assertSame('Atonal', $atonal['customLabel']);
		self::assertSame('Atonal', $atonal['canonicalName']);
	}

	public function testSongControllerPersistsStructuredMainAndSecondaryKeysWithRealRequestAndDb(): void {
		$lib = $this->createTestLibrary('Structured Keys Controller Lib');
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

		// Create song with Main Key = G Dorian (1b dorian) and Secondary Key = D major (2# major)
		$createReq = $this->createRealRequest([
			'libraryId' => $libraryId,
			'title' => 'Choralvorspiel',
			'musicalKeys' => [
				['accidentals' => -1, 'mode' => 'dorian'],
				['accidentals' => 2, 'mode' => 'major'],
			],
		]);
		$createCtrl = new SongController('sheetmusic', $createReq, $songService, $userSession, $historyService);

		$createRes = $createCtrl->createSong($libraryId, 'Choralvorspiel');
		self::assertSame(Http::STATUS_CREATED, $createRes->getStatus());
		$data = $createRes->getData();
		self::assertInstanceOf(LibraryData::class, $data);
		$songId = (int)$data->createdSongId;

		$song = $data->songs[0];
		self::assertCount(2, $song->keys);
		self::assertSame('G Dorian', $song->keys[0]->name);
		self::assertSame(-1, $song->keys[0]->accidentals);
		self::assertSame('dorian', $song->keys[0]->mode);
		self::assertTrue($song->keys[0]->isPrimary);

		self::assertSame('D', $song->keys[1]->name);
		self::assertSame(2, $song->keys[1]->accidentals);
		self::assertSame('major', $song->keys[1]->mode);
		self::assertFalse($song->keys[1]->isPrimary);

		// Library keys are sorted by Circle of Fifths: D (2#) before G Dorian (1b)
		self::assertSame(['D', 'G Dorian'], array_map(static fn ($k): string => $k->name, $data->keys));

		// Update song to a single custom key -> replaces previous keys cleanly
		$updateReq = $this->createRealRequest([
			'libraryId' => $libraryId,
			'title' => 'Choralvorspiel',
			'musicalKeys' => [['customLabel' => 'Atonal']],
		]);
		$updateCtrl = new SongController('sheetmusic', $updateReq, $songService, $userSession, $historyService);

		$updateRes = $updateCtrl->updateSong($songId, $libraryId, 'Choralvorspiel');
		self::assertSame(Http::STATUS_OK, $updateRes->getStatus());
		$updatedData = $updateRes->getData();
		self::assertInstanceOf(LibraryData::class, $updatedData);
		self::assertCount(1, $updatedData->songs[0]->keys);
		self::assertSame('Atonal', $updatedData->songs[0]->keys[0]->name);
		self::assertNull($updatedData->songs[0]->keys[0]->accidentals);
		self::assertSame('Atonal', $updatedData->songs[0]->keys[0]->customLabel);

		$store = new SongKeyStore($this->dbConn);
		self::assertCount(1, $store->getKeysForSong($songId));

		// Clearing musicalKeys removes structured rows cleanly
		$clearReq = $this->createRealRequest([
			'libraryId' => $libraryId,
			'title' => 'Choralvorspiel',
			'musicalKeys' => [],
		]);
		$clearCtrl = new SongController('sheetmusic', $clearReq, $songService, $userSession, $historyService);
		$clearRes = $clearCtrl->updateSong($songId, $libraryId, 'Choralvorspiel');
		self::assertSame(Http::STATUS_OK, $clearRes->getStatus());
		$clearedData = $clearRes->getData();
		self::assertInstanceOf(LibraryData::class, $clearedData);
		self::assertCount(0, $clearedData->songs[0]->keys);
		self::assertCount(0, $store->getKeysForSong($songId));
	}
}
