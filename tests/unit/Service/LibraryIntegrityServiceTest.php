<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace Service;

use OCA\SheetMusic\Db\InternalEntity;
use OCA\SheetMusic\Db\InternalEntityMapper;
use OCA\SheetMusic\Db\InternalMiscMapper;
use OCA\SheetMusic\Db\InternalSong;
use OCA\SheetMusic\Db\InternalSongAttributeMapper;
use OCA\SheetMusic\Db\InternalSongFile;
use OCA\SheetMusic\Db\InternalSongFileMapper;
use OCA\SheetMusic\Db\InternalSongMapper;
use OCA\SheetMusic\Db\LibraryData;
use OCA\SheetMusic\Db\LibraryMapper;
use OCA\SheetMusic\Service\FileManager;
use OCA\SheetMusic\Service\IntegrityIssue;
use OCA\SheetMusic\Service\LibraryIntegrityService;
use OCA\SheetMusic\Service\LibraryService;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsComposer;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsCustomGroup;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsPathResolver;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsPdfMetadata;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsSong;
use OCA\SheetMusic\Sync\MobileSheets\SongFileMapper;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\IUserFolder;
use OCP\Files\Node;
use OCP\Files\NotFoundException;
use OCP\Files\Storage\IStorage;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;
use Psr\Log\NullLogger;
use TestSupport\RealMobileSheetsTestTrait;
use TestSupport\TestUtils;

final class LibraryIntegrityServiceTest extends TestCase {
	use RealMobileSheetsTestTrait;
	use TestUtils;

	protected function setUp(): void {
		parent::setUp();
		$this->setUpRealMobileSheetsEnvironment();
		$this->cleanupLibraryData(1, deleteLibraryRow: false);
		if ($this->libraryMapper->findById(1) === null) {
			$this->dbConn->executeStatement(
				'INSERT INTO *PREFIX*sheetmusic_libraries (id, user_id, path, created_at, updated_at) VALUES (1, ?, ?, ?, ?)',
				['user1', '/Noten/library.db', time(), time()]
			);
		}
	}

	protected function tearDown(): void {
		$this->cleanupLibraryData(1, deleteLibraryRow: true);
		$this->tearDownRealMobileSheetsEnvironment();
		parent::tearDown();
	}

	private function createIntegrityService(
		LibraryService $libraryService,
		FileManager $fileManager,
		IRootFolder $rootFolder,
		MobileSheetsPathResolver $pathResolver,
		?LoggerInterface $logger = null,
		?InternalEntityMapper $internalEntityMapper = null,
		?InternalSongMapper $internalSongMapper = null,
		?InternalSongFileMapper $internalSongFileMapper = null,
		?LibraryMapper $libraryMapper = null,
		?InternalSongAttributeMapper $internalSongAttributeMapper = null,
		?InternalMiscMapper $internalMiscMapper = null,
		?string $databasePath = null,
	): LibraryIntegrityService {
		if ($internalSongMapper === null) {
			if ($databasePath !== null) {
				$internalSongMapper = $this->createMock(InternalSongMapper::class);
				$songMapper = $this->createSongMapper();
				$internalSongMapper->method('findLibraryData')->willReturnCallback(function () use ($songMapper, $databasePath) {
					return new LibraryData(songs: $songMapper->findSongs($databasePath));
				});
				$internalSongMapper->method('findSong')->willReturnCallback(function (int $songId) use ($songMapper, $databasePath) {
					return $songMapper->findSong($databasePath, $songId);
				});
			} else {
				$internalSongMapper = $this->songMapper;
			}
		}

		return new LibraryIntegrityService(
			$libraryService,
			$fileManager,
			$rootFolder,
			$pathResolver,
			$logger ?? new NullLogger(),
			$internalEntityMapper ?? $this->entityMapper,
			$internalSongMapper,
			$internalSongFileMapper ?? $this->songFileMapper,
			$libraryMapper ?? $this->libraryMapper,
			$internalSongAttributeMapper ?? $this->attributeMapper,
			$internalMiscMapper ?? $this->miscMapper,
		);
	}

	public function testCheckIntegrityDetectsMissingFile(): void {
		$libraryService = $this->createLibraryService();
		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		$databasePath = $fixture['path'];
		$database = $fixture['connection'];
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (1, 'Test Song')");
		$database->exec("INSERT INTO Files (Id, SongId, Path) VALUES (10, 1, '/remote.php/dav/files/user1/Noten/missing.pdf')");
		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturn(false);
		$targetFolder->method('getDirectoryListing')->willReturn([]);
		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager($databasePath, $targetFolder);

		try {
			$service = $this->createIntegrityService($libraryService, $fileManager, $rootFolder, $pathResolver, databasePath: $databasePath);
			$issues = $service->checkIntegrity(1, 'user1');

			self::assertCount(1, $issues);
			self::assertSame(IntegrityIssue::TYPE_MISSING_FILE, $issues[0]->type);
			self::assertSame('Test Song', $issues[0]->songTitle);
		} finally {
			unlink($databasePath);
		}
	}

	public function testCheckIntegrityDoesNotReportInvalidNamingRuleIfFileIsMissing(): void {
		$libraryService = $this->createLibraryService();
		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		$databasePath = $fixture['path'];
		$database = $fixture['connection'];
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (1, 'Joshua')");
		$database->exec("INSERT INTO Files (Id, SongId, Path) VALUES (10, 1, '/remote.php/dav/files/user1/Noten/OldNonStandardName.pdf')");
		$database->exec("INSERT INTO Composer (Id, Name) VALUES (1, 'Georg Friedrich Händel')");
		$database->exec('INSERT INTO ComposerSongs (ComposerId, SongId) VALUES (1, 1)');

		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		// The source file does NOT exist on disk, even if target naming rule path exists
		$targetFolder->method('nodeExists')->willReturnCallback(
			static fn (string $path): bool => $path === 'Händel/Georg Friedrich Händel - Joshua.pdf'
		);
		$targetFolder->method('getDirectoryListing')->willReturn([]);
		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager($databasePath, $targetFolder);

		try {
			$service = $this->createIntegrityService($libraryService, $fileManager, $rootFolder, $pathResolver, databasePath: $databasePath);
			$issues = $service->checkIntegrity(1, 'user1');

			$types = array_map(static fn (IntegrityIssue $i): string => $i->type, $issues);
			self::assertContains(IntegrityIssue::TYPE_MISSING_FILE, $types);
			self::assertNotContains(IntegrityIssue::TYPE_INVALID_NAMING_RULE, $types);

			$missingIssues = array_values(array_filter($issues, static fn (IntegrityIssue $i): bool => $i->type === IntegrityIssue::TYPE_MISSING_FILE));
			self::assertCount(1, $missingIssues);
			self::assertSame(IntegrityIssue::SEVERITY_ERROR, $missingIssues[0]->severity);
			self::assertFalse($missingIssues[0]->fixable);
			self::assertStringContainsString('OldNonStandardName.pdf', $missingIssues[0]->message);
		} finally {
			unlink($databasePath);
		}
	}

	public function testCheckIntegrityDoesNotReportInvalidNamingRuleIfSongHasAnyMissingFile(): void {
		$libraryService = $this->createLibraryService();
		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		$databasePath = $fixture['path'];
		$database = $fixture['connection'];
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (1, 'Largetto')");
		// File 1 exists but does not follow naming rules
		$database->exec("INSERT INTO Files (Id, SongId, Path) VALUES (13, 1, '/remote.php/dav/files/user1/Noten/Largetto.pdf')");
		// File 2 is missing
		$database->exec("INSERT INTO Files (Id, SongId, Path) VALUES (14, 1, '/remote.php/dav/files/user1/Noten/file_3438368.pdf')");
		$database->exec("INSERT INTO Composer (Id, Name) VALUES (1, 'Georg Friedrich Händel')");
		$database->exec('INSERT INTO ComposerSongs (ComposerId, SongId) VALUES (1, 1)');

		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		// Only Largetto.pdf exists; file_3438368.pdf does NOT exist
		$targetFolder->method('nodeExists')->willReturnCallback(
			static fn (string $path): bool => $path === 'Largetto.pdf'
		);
		$targetFolder->method('getDirectoryListing')->willReturn([]);
		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager($databasePath, $targetFolder);

		try {
			$service = $this->createIntegrityService($libraryService, $fileManager, $rootFolder, $pathResolver, databasePath: $databasePath);
			$issues = $service->checkIntegrity(1, 'user1');

			$types = array_map(static fn (IntegrityIssue $i): string => $i->type, $issues);
			self::assertContains(IntegrityIssue::TYPE_MISSING_FILE, $types);
			self::assertNotContains(IntegrityIssue::TYPE_INVALID_NAMING_RULE, $types);

			$missingIssues = array_values(array_filter($issues, static fn (IntegrityIssue $i): bool => $i->type === IntegrityIssue::TYPE_MISSING_FILE));
			self::assertCount(1, $missingIssues);
			self::assertSame(14, $missingIssues[0]->fileId);
			self::assertSame('Largetto', $missingIssues[0]->songTitle);
		} finally {
			unlink($databasePath);
		}
	}

	public function testCheckIntegrityDoesNotReportInvalidNamingRuleIfFileIsFolder(): void {
		$libraryService = $this->createLibraryService();
		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		$databasePath = $fixture['path'];
		$database = $fixture['connection'];
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (1, 'Joshua')");
		$database->exec("INSERT INTO Files (Id, SongId, Path) VALUES (10, 1, '/remote.php/dav/files/user1/Noten/SomeFolder.pdf')");
		$database->exec("INSERT INTO Composer (Id, Name) VALUES (1, 'Georg Friedrich Händel')");
		$database->exec('INSERT INTO ComposerSongs (ComposerId, SongId) VALUES (1, 1)');

		$subFolderNode = $this->createMock(Folder::class);
		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturnCallback(
			static fn (string $path): bool => $path === 'SomeFolder.pdf'
		);
		$targetFolder->method('get')->willReturnCallback(
			static function (string $path) use ($subFolderNode) {
				if ($path === 'SomeFolder.pdf') {
					return $subFolderNode;
				}
				throw new \OCP\Files\NotFoundException($path);
			}
		);
		$targetFolder->method('getDirectoryListing')->willReturn([]);
		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager($databasePath, $targetFolder);

		try {
			$service = $this->createIntegrityService($libraryService, $fileManager, $rootFolder, $pathResolver, databasePath: $databasePath);
			$issues = $service->checkIntegrity(1, 'user1');

			$types = array_map(static fn (IntegrityIssue $i): string => $i->type, $issues);
			self::assertContains(IntegrityIssue::TYPE_MISSING_FILE, $types);
			self::assertNotContains(IntegrityIssue::TYPE_INVALID_NAMING_RULE, $types);
		} finally {
			unlink($databasePath);
		}
	}

	public function testFixIssueFailsGracefullyWhenSongFileIsMissing(): void {
		$libraryService = $this->createLibraryService();
		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		$databasePath = $fixture['path'];
		$database = $fixture['connection'];
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (1, 'Largetto')");
		$database->exec("INSERT INTO Files (Id, SongId, Path) VALUES (14, 1, '/remote.php/dav/files/user1/Noten/file_3438368.pdf')");

		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturn(false);
		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager($databasePath, $targetFolder);

		try {
			$service = $this->createIntegrityService($libraryService, $fileManager, $rootFolder, $pathResolver, databasePath: $databasePath);
			$result = $service->fixIssue(1, 'user1', IntegrityIssue::TYPE_INVALID_NAMING_RULE, songId: 1, fileId: 14);

			self::assertFalse($result['success']);
			self::assertSame(0, $result['fixedCount']);
			self::assertStringContainsString('file_3438368.pdf', $result['message']);
		} finally {
			unlink($databasePath);
		}
	}

	public function testScanOrphansIgnoresHashcodeFiles(): void {
		$libraryService = $this->createLibraryService();
		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/tmp');
		$hashcodeNode = $this->createMock(\OCP\Files\Node::class);
		$hashcodeNode->method('getName')->willReturn('mobilesheets_hashcodes.txt');
		$hashcodeNode->method('getPath')->willReturn('/tmp/mobilesheets_hashcodes.txt');
		$targetFolder->method('getDirectoryListing')->willReturn([$hashcodeNode]);
		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager($fixture['path'], $targetFolder);

		$service = $this->createIntegrityService($libraryService, $fileManager, $rootFolder, $pathResolver, databasePath: $fixture['path']);
		$issues = $service->checkIntegrity(1, 'user1');

		self::assertCount(0, $issues);
		unlink($fixture['path']);
	}

	public function testCheckIntegrityAllowsComposerTitleFlatPath(): void {
		$libraryService = $this->createLibraryService();
		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		$fixture['connection']->exec("INSERT INTO Songs (Id, Title) VALUES (1, 'Joshua')");
		$fixture['connection']->exec("INSERT INTO Files (Id, SongId, Path) VALUES (10, 1, '/remote.php/dav/files/user1/Noten/Songs/Georg Friedrich Händel - Joshua.pdf')");
		$fixture['connection']->exec("INSERT INTO Composer (Id, Name) VALUES (1, 'Georg Friedrich Händel')");
		$fixture['connection']->exec('INSERT INTO ComposerSongs (ComposerId, SongId) VALUES (1, 1)');
		$songMapper = $this->createSongMapper();
		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturnCallback(static fn (string $path): bool => !in_array($path, ['mobilesheets_hashcodes.txt', 'mobilesheets.db'], true));
		$targetFolder->method('getDirectoryListing')->willReturn([]);

		$song = $songMapper->findSongs($fixture['path'])[0];
		$pdf = $this->createMock(\OCP\Files\File::class);
		$pdf->method('getContent')->willReturn(MobileSheetsPdfMetadata::withInfo(
			self::minimalPdf(),
			MobileSheetsPdfMetadata::fieldsFor($song),
		));
		$targetFolder->method('get')->with('Songs/Georg Friedrich Händel - Joshua.pdf')->willReturn($pdf);
		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager($fixture['path'], $targetFolder);

		$service = $this->createIntegrityService($libraryService, $fileManager, $rootFolder, $pathResolver, databasePath: $fixture['path']);
		$issues = $service->checkIntegrity(1, 'user1');

		self::assertCount(0, $issues);
		unlink($fixture['path']);
	}

	public function testCheckIntegrityDetectsPdfMetadataMismatch(): void {
		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		$fixture['connection']->exec("INSERT INTO Songs (Id, Title) VALUES (1, 'Joshua')");
		$fixture['connection']->exec("INSERT INTO Files (Id, SongId, Path) VALUES (10, 1, '/remote.php/dav/files/user1/Noten/Bach - Joshua.pdf')");
		$fixture['connection']->exec("INSERT INTO Composer (Id, Name) VALUES (1, 'Bach')");
		$fixture['connection']->exec('INSERT INTO ComposerSongs (ComposerId, SongId) VALUES (1, 1)');
		$songMapper = $this->createSongMapper();
		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturnCallback(static fn (string $path): bool => !in_array($path, ['mobilesheets_hashcodes.txt', 'mobilesheets.db'], true));
		$targetFolder->method('getDirectoryListing')->willReturn([]);

		$song = $songMapper->findSongs($fixture['path'])[0];
		$pdf = $this->createMock(\OCP\Files\File::class);
		$pdfContent = MobileSheetsPdfMetadata::withInfo(
			self::minimalPdf(),
			['Title' => 'Wrong title', 'Author' => 'Bach', 'Composer' => 'Bach'],
		);
		$pdf->method('getContent')->willReturnCallback(static fn (): string => $pdfContent);
		$pdf->method('putContent')->willReturnCallback(static function (string $content) use (&$pdfContent): int {
			$pdfContent = $content;
			return strlen($content);
		});
		$pdf->method('getMTime')->willReturn(1);
		$targetFolder->method('get')->with('Bach - Joshua.pdf')->willReturn($pdf);
		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager(
			$fixture['path'],
			$targetFolder,
			['Noten/Bach - Joshua.pdf' => $pdf],
		);

		$service = $this->createIntegrityService(
			$this->createLibraryService(),
			$fileManager,
			$rootFolder,
			$pathResolver,
			databasePath: $fixture['path'],
		);
		$issues = $service->checkIntegrity(1, 'user1');
		$metadataIssues = array_values(array_filter(
			$issues,
			static fn (IntegrityIssue $issue): bool => $issue->type === IntegrityIssue::TYPE_PDF_METADATA_MISMATCH,
		));

		self::assertCount(1, $metadataIssues);
		self::assertSame(['Title'], $metadataIssues[0]->details['mismatchedFields']);
		self::assertSame(10, $metadataIssues[0]->fileId);
		self::assertTrue($metadataIssues[0]->fixable);

		$result = $service->fixIssue(1, 'user1', IntegrityIssue::TYPE_PDF_METADATA_MISMATCH, 1, 10);
		self::assertTrue($result['success']);
		self::assertSame(1, $result['fixedCount']);
		self::assertSame([], MobileSheetsPdfMetadata::mismatchedFields($pdfContent, $song));
		unlink($fixture['path']);
	}

	public function testCheckIntegritySkipsPdfMetadataWhenDisabled(): void {
		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		$fixture['connection']->exec("INSERT INTO Songs (Id, Title) VALUES (1, 'Joshua')");
		$fixture['connection']->exec("INSERT INTO Files (Id, SongId, Path) VALUES (10, 1, '/remote.php/dav/files/user1/Noten/Bach - Joshua.pdf')");
		$fixture['connection']->exec("INSERT INTO Composer (Id, Name) VALUES (1, 'Bach')");
		$fixture['connection']->exec('INSERT INTO ComposerSongs (ComposerId, SongId) VALUES (1, 1)');
		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturnCallback(static fn (string $path): bool => !in_array($path, ['mobilesheets_hashcodes.txt', 'mobilesheets.db'], true));
		$targetFolder->method('getDirectoryListing')->willReturn([]);

		$pdf = $this->createMock(\OCP\Files\File::class);
		$pdfContent = MobileSheetsPdfMetadata::withInfo(
			self::minimalPdf(),
			['Title' => 'Wrong title', 'Author' => 'Bach', 'Composer' => 'Bach'],
		);
		$pdf->method('getContent')->willReturnCallback(static fn (): string => $pdfContent);
		$pdf->method('getMTime')->willReturn(1);
		$targetFolder->method('get')->with('Bach - Joshua.pdf')->willReturn($pdf);
		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager(
			$fixture['path'],
			$targetFolder,
			['Noten/Bach - Joshua.pdf' => $pdf],
		);

		$this->libraryMapper->setSettingsForUser('user1', 1, autoPaths: true, autoPdfMetadata: false);
		$libraryService = new LibraryService(
			$this->libraryMapper,
			$this->rootFolder,
			new NullLogger(),
		);

		$service = $this->createIntegrityService(
			$libraryService,
			$fileManager,
			$rootFolder,
			$pathResolver,
			databasePath: $fixture['path'],
		);
		$issues = $service->checkIntegrity(1, 'user1');
		$metadataIssues = array_values(array_filter(
			$issues,
			static fn (IntegrityIssue $issue): bool => $issue->type === IntegrityIssue::TYPE_PDF_METADATA_MISMATCH,
		));

		self::assertCount(0, $metadataIssues);
		unlink($fixture['path']);
	}

	public function testCheckIntegrityDetectsIdenticalSongs(): void {
		$libraryService = $this->createLibraryService();
		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		$databasePath = $fixture['path'];
		$database = $fixture['connection'];
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (1, 'Identical Song'), (2, 'Identical Song')");
		$database->exec("INSERT INTO Composer (Id, Name) VALUES (1, 'Bach')");
		$database->exec('INSERT INTO ComposerSongs (ComposerId, SongId) VALUES (1, 1), (1, 2)');
		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturnCallback(static fn (string $path): bool => !in_array($path, ['mobilesheets_hashcodes.txt', 'mobilesheets.db'], true));
		$targetFolder->method('getDirectoryListing')->willReturn([]);
		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager($databasePath, $targetFolder);

		try {
			$service = $this->createIntegrityService($libraryService, $fileManager, $rootFolder, $pathResolver, databasePath: $databasePath);
			$issues = $service->checkIntegrity(1, 'user1');

			self::assertCount(1, $issues);
			self::assertSame(IntegrityIssue::TYPE_IDENTICAL_SONG, $issues[0]->type);
			self::assertSame(IntegrityIssue::SEVERITY_INFO, $issues[0]->severity);
			self::assertTrue($issues[0]->fixable);
			self::assertEquals([1, 2], $issues[0]->details['songIds']);
		} finally {
			unlink($databasePath);
		}
	}

	/**
	 * @return array<string, array{0: array<string, mixed>, 1: array<string, mixed>}>
	 */
	public static function distinctSongMetadataProvider(): array {
		return [
			'opus' => [['opus' => 'Op. 27 No. 1'], ['opus' => 'Op. 27 No. 2']],
			'catalogNumber' => [['catalogNumber' => 'BWV 1001'], ['catalogNumber' => 'BWV 1002']],
			'songNumber' => [['songNumber' => '101'], ['songNumber' => '102']],
			'sortTitle' => [['sortTitle' => 'Sonata 01'], ['sortTitle' => 'Sonata 02']],
			'stars' => [['stars' => 4], ['stars' => 5]],
			'difficulty' => [['difficulty' => 2], ['difficulty' => 4]],
			'duration' => [['duration' => 180], ['duration' => 240]],
			'keywords' => [['keywords' => 'classical, piano'], ['keywords' => 'romantic, piano']],
			'custom' => [['custom' => 'Edition A'], ['custom' => 'Edition B']],
			'custom2' => [['custom2' => 'Folder 1'], ['custom2' => 'Folder 2']],
			'voices' => [
				['voices' => [new MobileSheetsCustomGroup(1, 'Piano')]],
				['voices' => [new MobileSheetsCustomGroup(2, 'Violin')]],
			],
			'arrangers' => [
				['arrangers' => [new MobileSheetsCustomGroup(1, 'Liszt')]],
				['arrangers' => [new MobileSheetsCustomGroup(2, 'Busoni')]],
			],
		];
	}

	/**
	 * @param array<string, mixed> $overridesA
	 * @param array<string, mixed> $overridesB
	 */
	#[DataProvider('distinctSongMetadataProvider')]
	public function testCheckIntegrityDoesNotFlagIdenticalSongsWhenAnyFieldDiffers(array $overridesA, array $overridesB): void {
		$libraryService = $this->createLibraryService();
		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturn(false);
		$targetFolder->method('getDirectoryListing')->willReturn([]);
		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager('/tmp/unused.db', $targetFolder);

		$baseArgs = [
			'title' => 'Sonata',
			'composers' => [new MobileSheetsComposer(1, 'Beethoven')],
			'opus' => 'Op. 27',
			'catalogNumber' => 'WoO 1',
			'songNumber' => '12',
			'sortTitle' => 'Sonata',
			'stars' => 3,
			'difficulty' => 3,
			'duration' => 200,
			'keywords' => 'piano',
			'custom' => 'notes',
			'custom2' => 'extra',
			'voices' => [new MobileSheetsCustomGroup(1, 'Piano')],
			'arrangers' => [new MobileSheetsCustomGroup(1, 'Original')],
		];

		$songA = new MobileSheetsSong(...array_merge(['id' => 1], $baseArgs, $overridesA));
		$songB = new MobileSheetsSong(...array_merge(['id' => 2], $baseArgs, $overridesB));

		$mockSongMapper = $this->createMock(InternalSongMapper::class);
		$mockSongMapper->method('findLibraryData')->willReturn(new LibraryData(songs: [$songA, $songB]));

		$service = $this->createIntegrityService(
			$libraryService,
			$fileManager,
			$rootFolder,
			$pathResolver,
			internalSongMapper: $mockSongMapper,
		);

		$issues = array_values(array_filter(
			$service->checkIntegrity(1, 'user1'),
			static fn (IntegrityIssue $issue): bool => $issue->type === IntegrityIssue::TYPE_IDENTICAL_SONG,
		));

		self::assertCount(0, $issues);
	}

	public function testCheckIntegrityFlagsIdenticalSongsWhenAllFieldsMatch(): void {
		$libraryService = $this->createLibraryService();
		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturn(false);
		$targetFolder->method('getDirectoryListing')->willReturn([]);
		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager('/tmp/unused.db', $targetFolder);

		$songA = new MobileSheetsSong(
			id: 1,
			title: 'Sonata',
			composers: [new MobileSheetsComposer(1, 'Beethoven')],
			stars: 5,
			difficulty: 4,
			duration: 300,
			keywords: 'Classical',
			custom: 'Henle',
			custom2: 'Shelf A',
			sortTitle: 'Sonata',
			opus: 'Op. 27 No. 2',
			catalogNumber: 'LIB-42',
			songNumber: '12',
			voices: [new MobileSheetsCustomGroup(1, 'Piano')],
			arrangers: [new MobileSheetsCustomGroup(1, 'Urtext')],
		);
		$songB = new MobileSheetsSong(
			id: 2,
			title: ' sonata ',
			composers: [new MobileSheetsComposer(2, 'beethoven')],
			stars: 5,
			difficulty: 4,
			duration: 300,
			keywords: ' classical ',
			custom: 'henle',
			custom2: 'shelf a',
			sortTitle: 'sonata',
			opus: 'op. 27 no. 2',
			catalogNumber: 'lib-42',
			songNumber: ' 12 ',
			voices: [new MobileSheetsCustomGroup(2, 'piano')],
			arrangers: [new MobileSheetsCustomGroup(2, 'urtext')],
		);

		$mockSongMapper = $this->createMock(InternalSongMapper::class);
		$mockSongMapper->method('findLibraryData')->willReturn(new LibraryData(songs: [$songA, $songB]));

		$service = $this->createIntegrityService(
			$libraryService,
			$fileManager,
			$rootFolder,
			$pathResolver,
			internalSongMapper: $mockSongMapper,
		);

		$issues = array_values(array_filter(
			$service->checkIntegrity(1, 'user1'),
			static fn (IntegrityIssue $issue): bool => $issue->type === IntegrityIssue::TYPE_IDENTICAL_SONG,
		));

		self::assertCount(1, $issues);
		self::assertEquals([1, 2], $issues[0]->details['songIds']);
	}

	public function testCheckIntegrityReportsAndFixesDuplicateEntityAssignments(): void {
		$library = $this->createTestLibrary('Noten', 'admin');
		$libId = (int)$library->id;
		$userFolder = $this->rootFolder->getUserFolder('admin');
		if (!$userFolder->nodeExists('Noten')) {
			$userFolder->newFolder('Noten');
		}

		$song7 = $this->songMapper->insert(new InternalSong(id: null, uuid: 's7', libraryId: $libId, title: 'Take Five'));
		$song8 = $this->songMapper->insert(new InternalSong(id: null, uuid: 's8', libraryId: $libId, title: 'Blue Rondo'));

		$coll1 = $this->entityMapper->insert(new InternalEntity(id: null, uuid: 'c1', libraryId: $libId, type: 'collection', name: 'Jazz'));
		$key2 = $this->entityMapper->insert(new InternalEntity(id: null, uuid: 'k2', libraryId: $libId, type: 'key', name: 'Eb'));
		$key3 = $this->entityMapper->insert(new InternalEntity(id: null, uuid: 'k3', libraryId: $libId, type: 'key', name: 'F'));

		// Create duplicate assignments directly in database
		$now = time();
		$this->dbConn->executeStatement('INSERT INTO *PREFIX*sheetmusic_song_entities (song_id, entity_id, created_at) VALUES (?, ?, ?)', [$song7->id, $coll1->id, $now]);
		$this->dbConn->executeStatement('INSERT INTO *PREFIX*sheetmusic_song_entities (song_id, entity_id, created_at) VALUES (?, ?, ?)', [$song7->id, $coll1->id, $now]);
		$this->dbConn->executeStatement('INSERT INTO *PREFIX*sheetmusic_song_entities (song_id, entity_id, created_at) VALUES (?, ?, ?)', [$song7->id, $key2->id, $now]);
		$this->dbConn->executeStatement('INSERT INTO *PREFIX*sheetmusic_song_entities (song_id, entity_id, created_at) VALUES (?, ?, ?)', [$song7->id, $key2->id, $now]);
		$this->dbConn->executeStatement('INSERT INTO *PREFIX*sheetmusic_song_entities (song_id, entity_id, created_at) VALUES (?, ?, ?)', [$song8->id, $key3->id, $now]);
		$this->dbConn->executeStatement('INSERT INTO *PREFIX*sheetmusic_song_entities (song_id, entity_id, created_at) VALUES (?, ?, ?)', [$song8->id, $key3->id, $now]);

		$service = $this->createLibraryIntegrityService();
		$issues = $service->checkIntegrity($libId, 'admin');
		$dupIssues = array_values(array_filter($issues, fn ($i) => $i->type === IntegrityIssue::TYPE_DUPLICATE_ENTITY_ASSIGNMENT));
		self::assertCount(2, $dupIssues);

		$result = $service->fixIssue($libId, 'admin', IntegrityIssue::TYPE_DUPLICATE_ENTITY_ASSIGNMENT, (int)$song7->id);
		self::assertTrue($result['success']);
		self::assertSame(1, $result['fixedCount']);

		$remainingIssues = array_values(array_filter($service->checkIntegrity($libId, 'admin'), fn ($i) => $i->type === IntegrityIssue::TYPE_DUPLICATE_ENTITY_ASSIGNMENT));
		self::assertCount(1, $remainingIssues);
		self::assertSame((int)$song8->id, $remainingIssues[0]->songId);

		$batchResult = $service->fixAllIssues($libId, 'admin', IntegrityIssue::TYPE_DUPLICATE_ENTITY_ASSIGNMENT);
		self::assertTrue($batchResult['success']);
		self::assertSame(1, $batchResult['fixedCount']);
		self::assertSame([], array_values(array_filter($service->checkIntegrity($libId, 'admin'), fn ($i) => $i->type === IntegrityIssue::TYPE_DUPLICATE_ENTITY_ASSIGNMENT)));
	}

	public function testCheckIntegrityReportsAndFixesDuplicateEntities(): void {
		$library = $this->createTestLibrary('Noten', 'admin');
		$libId = (int)$library->id;
		$userFolder = $this->rootFolder->getUserFolder('admin');
		if (!$userFolder->nodeExists('Noten')) {
			$userFolder->newFolder('Noten');
		}

		// Insert duplicates for composer 'Bach'
		$bach1 = $this->entityMapper->insert(new InternalEntity(id: null, uuid: 'e1', libraryId: $libId, type: 'composer', name: 'Bach'));
		$bach2 = $this->entityMapper->insert(new InternalEntity(id: null, uuid: 'e2', libraryId: $libId, type: 'composer', name: 'Bach'));

		// Insert duplicates for key 'C'
		$key1 = $this->entityMapper->insert(new InternalEntity(id: null, uuid: 'e3', libraryId: $libId, type: 'key', name: 'C'));
		$key2 = $this->entityMapper->insert(new InternalEntity(id: null, uuid: 'e4', libraryId: $libId, type: 'key', name: 'C'));

		$service = $this->createLibraryIntegrityService();
		$issues = array_values(array_filter($service->checkIntegrity($libId, 'admin'), fn ($i) => $i->type === IntegrityIssue::TYPE_DUPLICATE_ENTITY));
		self::assertCount(2, $issues);
		self::assertSame(IntegrityIssue::TYPE_DUPLICATE_ENTITY, $issues[0]->type);
		self::assertTrue($issues[0]->fixable);

		$result = $service->fixIssue($libId, 'admin', IntegrityIssue::TYPE_DUPLICATE_ENTITY, entityType: 'key', entityId: (int)$key1->id);
		self::assertTrue($result['success']);
		self::assertSame(1, $result['fixedCount']);

		$remaining = array_values(array_filter($service->checkIntegrity($libId, 'admin'), fn ($i) => $i->type === IntegrityIssue::TYPE_DUPLICATE_ENTITY));
		self::assertCount(1, $remaining);

		$batchResult = $service->fixAllIssues($libId, 'admin', IntegrityIssue::TYPE_DUPLICATE_ENTITY);
		self::assertTrue($batchResult['success']);
		self::assertSame(1, $batchResult['fixedCount']);
		self::assertSame([], array_values(array_filter($service->checkIntegrity($libId, 'admin'), fn ($i) => $i->type === IntegrityIssue::TYPE_DUPLICATE_ENTITY)));
	}

	public function testCheckIntegrityFindsDuplicateKeysFromSingularKeyTable(): void {
		$library = $this->createTestLibrary('Noten', 'admin');
		$libId = (int)$library->id;
		$userFolder = $this->rootFolder->getUserFolder('admin');
		if (!$userFolder->nodeExists('Noten')) {
			$userFolder->newFolder('Noten');
		}

		$k1 = $this->entityMapper->insert(new InternalEntity(id: null, uuid: 'k1', libraryId: $libId, type: 'key', name: 'C'));
		$k2 = $this->entityMapper->insert(new InternalEntity(id: null, uuid: 'k2', libraryId: $libId, type: 'key', name: 'C'));
		$k3 = $this->entityMapper->insert(new InternalEntity(id: null, uuid: 'k3', libraryId: $libId, type: 'key', name: 'F'));
		$k4 = $this->entityMapper->insert(new InternalEntity(id: null, uuid: 'k4', libraryId: $libId, type: 'key', name: 'F'));

		$service = $this->createLibraryIntegrityService();
		$issues = $service->checkIntegrity($libId, 'admin');

		$duplicateKeyIssues = array_values(array_filter(
			$issues,
			static fn (IntegrityIssue $issue): bool => $issue->type === IntegrityIssue::TYPE_DUPLICATE_ENTITY,
		));
		self::assertCount(2, $duplicateKeyIssues);
		self::assertSame('C', $duplicateKeyIssues[0]->details['name']);
		self::assertSame((int)$k1->id, $duplicateKeyIssues[0]->details['keepId']);
		self::assertSame([(int)$k2->id], $duplicateKeyIssues[0]->details['duplicateIds']);
		self::assertSame('F', $duplicateKeyIssues[1]->details['name']);
		self::assertSame((int)$k3->id, $duplicateKeyIssues[1]->details['keepId']);
		self::assertSame([(int)$k4->id], $duplicateKeyIssues[1]->details['duplicateIds']);
	}

	public function testFixAllIssuesBatchFixesInvalidNamingRules(): void {
		$libraryService = $this->createLibraryService();
		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		$databasePath = $fixture['path'];
		$database = $fixture['connection'];
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (10, 'Song 1')");
		$database->exec("INSERT INTO Files (Id, SongId, Path) VALUES (100, 10, '/remote.php/dav/files/user1/Noten/OldPath.pdf')");
		$database->exec("INSERT INTO Composer (Id, Name) VALUES (1, 'Bach')");
		$database->exec('INSERT INTO ComposerSongs (ComposerId, SongId) VALUES (1, 10)');
		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturnCallback(static fn (string $path): bool => $path === 'OldPath.pdf');
		$targetFolder->method('getDirectoryListing')->willReturn([]);
		$sourceFile = $this->createMock(File::class);
		$sourceFile->method('getContent')->willReturn('PDF');
		$sourceFile->method('getMTime')->willReturn(1);
		$sourceFile->expects($this->once())->method('move')->with('/user1/files/Noten/Songs/Bach/Bach - Song 1.pdf')->willReturn($sourceFile);
		[$fileManager, $rootFolder, $pathResolver, $internalSongMapper] = $this->createIntegrityFileManager(
			$databasePath,
			$targetFolder,
			['Noten/OldPath.pdf' => $sourceFile],
		);
		$userFolder = $rootFolder->getUserFolder('user1');
		$userFolder->method('nodeExists')->willReturnCallback(
			static fn (string $path): bool => in_array($path, ['Noten', 'Noten/OldPath.pdf'], true),
		);
		$userFolder->method('newFolder')->willReturn($this->createMock(Folder::class));

		try {
			$service = $this->createIntegrityService(
				$libraryService,
				$fileManager,
				$rootFolder,
				$pathResolver,
				internalSongMapper: $internalSongMapper,
				databasePath: $databasePath,
			);

			$issues = $service->checkIntegrity(1, 'user1');
			self::assertContains(
				IntegrityIssue::TYPE_INVALID_NAMING_RULE,
				array_map(static fn (IntegrityIssue $issue): string => $issue->type, $issues),
			);
			$result = $service->fixAllIssues(1, 'user1', IntegrityIssue::TYPE_INVALID_NAMING_RULE);

			self::assertTrue($result['success']);
			self::assertSame(1, $result['fixedCount']);
		} finally {
			unlink($databasePath);
		}
	}

	public function testFixIssueFixesSingleInvalidNamingRule(): void {
		$libraryService = $this->createLibraryService();
		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		$databasePath = $fixture['path'];
		$database = $fixture['connection'];
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (10, 'Song 1')");
		$database->exec("INSERT INTO Files (Id, SongId, Path) VALUES (100, 10, '/remote.php/dav/files/user1/Noten/OldPath.pdf')");
		$database->exec("INSERT INTO Composer (Id, Name) VALUES (1, 'Bach')");
		$database->exec('INSERT INTO ComposerSongs (ComposerId, SongId) VALUES (1, 10)');
		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturnCallback(static fn (string $path): bool => $path === 'OldPath.pdf');
		$targetFolder->method('getDirectoryListing')->willReturn([]);
		$sourceFile = $this->createMock(File::class);
		$sourceFile->method('getContent')->willReturn('PDF');
		$sourceFile->method('getMTime')->willReturn(1);
		$sourceFile->expects($this->once())->method('move')->with('/user1/files/Noten/Songs/Bach/Bach - Song 1.pdf')->willReturn($sourceFile);
		[$fileManager, $rootFolder, $pathResolver, $internalSongMapper] = $this->createIntegrityFileManager(
			$databasePath,
			$targetFolder,
			['Noten/OldPath.pdf' => $sourceFile],
		);
		$userFolder = $rootFolder->getUserFolder('user1');
		$userFolder->method('nodeExists')->willReturnCallback(
			static fn (string $path): bool => in_array($path, ['Noten', 'Noten/OldPath.pdf'], true),
		);
		$userFolder->method('newFolder')->willReturn($this->createMock(Folder::class));

		try {
			$service = $this->createIntegrityService(
				$libraryService,
				$fileManager,
				$rootFolder,
				$pathResolver,
				internalSongMapper: $internalSongMapper,
				databasePath: $databasePath,
			);

			$result = $service->fixIssue(1, 'user1', IntegrityIssue::TYPE_INVALID_NAMING_RULE, songId: 10, fileId: 100);

			self::assertTrue($result['success']);
			self::assertSame(1, $result['fixedCount']);
		} finally {
			unlink($databasePath);
		}
	}

	public function testCheckIntegrityPopulatesOrphanFileDetails(): void {
		$libraryService = $this->createLibraryService();
		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturnCallback(static fn (string $path): bool => !in_array($path, ['mobilesheets_hashcodes.txt', 'mobilesheets.db'], true));

		$orphanNode = $this->createMock(\OCP\Files\Node::class);
		$orphanNode->method('getName')->willReturn('OrphanScore.pdf');
		$orphanNode->method('getPath')->willReturn('/user1/files/Noten/OrphanScore.pdf');
		$targetFolder->method('getDirectoryListing')->willReturn([$orphanNode]);

		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager(
			$fixture['path'],
			$targetFolder,
		);
		$service = $this->createIntegrityService($libraryService, $fileManager, $rootFolder, $pathResolver, databasePath: $fixture['path']);

		$issues = $service->checkIntegrity(1, 'user1');

		self::assertCount(1, $issues);
		self::assertSame(IntegrityIssue::TYPE_ORPHAN_FILE, $issues[0]->type);
		self::assertSame('OrphanScore.pdf', $issues[0]->details['filename']);
		self::assertSame('/remote.php/dav/files/user1/Noten/OrphanScore.pdf', $issues[0]->details['webdavPath']);
		self::assertSame('Noten/OrphanScore.pdf', $issues[0]->details['userRelativePath']);
		unlink($fixture['path']);
	}

	public function testCheckIntegrityWhenAutoPathsDisabledReportsNoNamingOrOrphanIssues(): void {
		$this->libraryMapper->setSettingsForUser('user1', 1, autoPaths: false);
		$libraryService = new LibraryService(
			$this->libraryMapper,
			$this->rootFolder,
			new NullLogger(),
		);

		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		// Non-standard filename inside a subfolder (not at library root)
		$fixture['connection']->exec("INSERT INTO Songs (Id, Title) VALUES (1, 'Custom Song')");
		$fixture['connection']->exec("INSERT INTO Files (Id, SongId, Path) VALUES (10, 1, '/remote.php/dav/files/user1/Noten/CustomFolder/non_standard_name.pdf')");

		$songMapper = $this->createSongMapper();
		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturnCallback(static fn (string $path): bool => !in_array($path, ['mobilesheets_hashcodes.txt', 'mobilesheets.db'], true));

		// An unreferenced file in target folder (would normally be orphan)
		$orphanNode = $this->createMock(\OCP\Files\Node::class);
		$orphanNode->method('getName')->willReturn('other_unrelated_file.pdf');
		$orphanNode->method('getPath')->willReturn('/user1/files/Noten/other_unrelated_file.pdf');
		$targetFolder->method('getDirectoryListing')->willReturn([$orphanNode]);

		$song = $songMapper->findSongs($fixture['path'])[0];
		$pdf = $this->createMock(\OCP\Files\File::class);
		$pdf->method('getContent')->willReturn(MobileSheetsPdfMetadata::withInfo(
			self::minimalPdf(),
			MobileSheetsPdfMetadata::fieldsFor($song),
		));
		$pdf->method('getMTime')->willReturn(1);
		$targetFolder->method('get')->with('CustomFolder/non_standard_name.pdf')->willReturn($pdf);

		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager(
			$fixture['path'],
			$targetFolder,
			['Noten/CustomFolder/non_standard_name.pdf' => $pdf],
		);

		$service = $this->createIntegrityService($libraryService, $fileManager, $rootFolder, $pathResolver, databasePath: $fixture['path']);

		$issues = $service->checkIntegrity(1, 'user1');

		// Should not report TYPE_INVALID_NAMING_RULE nor TYPE_ORPHAN_FILE for a subfolder file when autoPaths is disabled
		self::assertCount(0, $issues);
		unlink($fixture['path']);
	}

	public function testCheckIntegrityFlagsSongFileAtLibraryRootWhenAutoPathsEnabled(): void {
		$this->libraryMapper->setSettingsForUser('user1', 1, autoPaths: true);
		$libraryService = new LibraryService(
			$this->libraryMapper,
			$this->rootFolder,
			new NullLogger(),
		);

		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		$fixture['connection']->exec("INSERT INTO Songs (Id, Title) VALUES (1, 'Custom Song')");
		$fixture['connection']->exec("INSERT INTO Files (Id, SongId, Path) VALUES (10, 1, '/remote.php/dav/files/user1/Noten/root_file.pdf')");

		$songMapper = $this->createSongMapper();
		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturnCallback(static fn (string $path): bool => !in_array($path, ['mobilesheets_hashcodes.txt', 'mobilesheets.db'], true));
		$targetFolder->method('getDirectoryListing')->willReturn([]);

		$song = $songMapper->findSongs($fixture['path'])[0];
		$pdf = $this->createMock(\OCP\Files\File::class);
		$pdf->method('getContent')->willReturn(MobileSheetsPdfMetadata::withInfo(
			self::minimalPdf(),
			MobileSheetsPdfMetadata::fieldsFor($song),
		));
		$pdf->method('getMTime')->willReturn(1);
		$targetFolder->method('get')->with('root_file.pdf')->willReturn($pdf);

		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager(
			$fixture['path'],
			$targetFolder,
			['Noten/root_file.pdf' => $pdf],
		);

		$service = $this->createIntegrityService($libraryService, $fileManager, $rootFolder, $pathResolver, databasePath: $fixture['path']);

		$issues = $service->checkIntegrity(1, 'user1');

		self::assertCount(1, $issues);
		self::assertSame(IntegrityIssue::TYPE_INVALID_NAMING_RULE, $issues[0]->type);
		self::assertTrue($issues[0]->fixable);
		self::assertSame('Songs/Custom Song/root_file.pdf', $issues[0]->suggestedPath);
		unlink($fixture['path']);
	}

	/**
	 * @param array<string, File> $files paths relative to the user's files folder
	 * @return array{FileManager, IRootFolder, MobileSheetsPathResolver, InternalSongMapper}
	 */
	private function createIntegrityFileManager(
		string $databasePath,
		Folder $targetFolder,
		array $files = [],
		?InternalSongMapper $internalSongMapper = null,
	): array {
		$user = $this->userManager->get('user1');

		$storage = $this->createMock(IStorage::class);
		$storage->method('getLocalFile')->willReturn($databasePath);

		$databaseNode = $this->createMock(Node::class);
		$databaseNode->method('getStorage')->willReturn($storage);
		$databaseNode->method('getInternalPath')->willReturn('files/Noten/library.db');
		$databaseNode->method('getParent')->willReturn($targetFolder);

		$userFolder = $this->createMock(IUserFolder::class);
		$userFolder->method('getOwner')->willReturn($user);
		$userFolder->method('getPath')->willReturn('/user1/files');
		$userFolder->method('get')->willReturnCallback(
			static function (string $path) use ($databaseNode, $targetFolder, $files): Node {
				if ($path === 'Noten/library.db' || str_ends_with($path, '.db')) {
					return $databaseNode;
				}
				if ($path === 'Noten' || !str_contains($path, '.')) {
					return $targetFolder;
				}
				if (isset($files[$path])) {
					return $files[$path];
				}
				throw new NotFoundException($path);
			},
		);

		$rootFolder = $this->createMock(IRootFolder::class);
		$rootFolder->method('getUserFolder')->willReturn($userFolder);

		if ($this->libraryMapper->findById(1) === null) {
			$this->dbConn->executeStatement(
				'INSERT INTO *PREFIX*sheetmusic_libraries (id, user_id, path, created_at, updated_at) VALUES (1, ?, ?, ?, ?)',
				['user1', '/Noten/library.db', time(), time()]
			);
		}
		$libraryMapper = $this->libraryMapper;

		if ($internalSongMapper === null) {
			$songMapper = $this->createSongMapper();
			$internalSongMapper = $this->createMock(InternalSongMapper::class);
			$internalSongMapper->method('findLibraryData')->willReturnCallback(function () use ($songMapper, $databasePath) {
				return new LibraryData(songs: $songMapper->findSongs($databasePath));
			});
			$internalSongMapper->method('findSong')->willReturnCallback(function (int $songId) use ($songMapper, $databasePath) {
				return $songMapper->findSong($databasePath, $songId);
			});
		}

		$pathResolver = new MobileSheetsPathResolver($rootFolder);
		$fileManager = new FileManager(
			$libraryMapper,
			$rootFolder,
			$pathResolver,
			new NullLogger(),
			null,
			null,
			$internalSongMapper,
		);

		return [$fileManager, $rootFolder, $pathResolver, $internalSongMapper];
	}

	public function testCheckIntegritySongWithoutNamingRuleKeepsExistingName(): void {
		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		$databasePath = $fixture['path'];
		$database = $fixture['connection'];
		// Song with no composer, artist, or collection inside its own Songs/ subfolder
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (5, 'Song Without Rule')");
		$database->exec("INSERT INTO Files (Id, SongId, Path) VALUES (50, 5, '/remote.php/dav/files/user1/Noten/Songs/Song Without Rule/Song Without Rule.pdf')");

		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturnCallback(static fn (string $path): bool => $path === 'Songs/Song Without Rule/Song Without Rule.pdf');
		$targetFolder->method('getDirectoryListing')->willReturn([]);

		$pdf = $this->createMock(\OCP\Files\File::class);
		$pdf->method('getContent')->willReturn(self::minimalPdf());
		$pdf->method('getMTime')->willReturn(1);
		$targetFolder->method('get')->with('Songs/Song Without Rule/Song Without Rule.pdf')->willReturn($pdf);

		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager(
			$databasePath,
			$targetFolder,
			['Noten/Songs/Song Without Rule/Song Without Rule.pdf' => $pdf],
		);

		$libraryService = $this->createLibraryService();
		$service = $this->createIntegrityService($libraryService, $fileManager, $rootFolder, $pathResolver, databasePath: $databasePath);

		try {
			$issues = $service->checkIntegrity(1, 'user1');
			// Should not report invalid_naming_rule
			$namingIssues = array_filter($issues, static fn (IntegrityIssue $issue): bool => $issue->type === IntegrityIssue::TYPE_INVALID_NAMING_RULE);
			self::assertCount(0, $namingIssues);
		} finally {
			unlink($databasePath);
		}
	}

	public function testCheckIntegrityDetectsOrphanEntityAssignments(): void {
		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager('dummy.db', $targetFolder);

		$libId = 1;
		$this->cleanupLibraryData($libId, deleteLibraryRow: false);

		$entity = $this->entityMapper->insert(new InternalEntity(
			uuid: 'ent-orph-assign',
			libraryId: $libId,
			type: 'composer',
			name: 'Test Composer',
		));
		$this->entityMapper->linkSongEntity(999999, (int)$entity->id);

		$service = $this->createIntegrityService(
			$this->createLibraryService(),
			$fileManager,
			$rootFolder,
			$pathResolver,
		);

		$issues = $service->checkIntegrity($libId, 'user1');
		$orphanIssues = array_values(array_filter($issues, static fn ($i) => $i->type === IntegrityIssue::TYPE_ORPHAN_ENTITY_ASSIGNMENT));
		self::assertCount(1, $orphanIssues);
		self::assertTrue($orphanIssues[0]->fixable);
		self::assertSame(IntegrityIssue::SEVERITY_WARNING, $orphanIssues[0]->severity);
	}

	public function testFixIssueRemovesOrphanEntityAssignments(): void {
		$targetFolder = $this->createMock(Folder::class);
		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager('dummy.db', $targetFolder);

		$libId = 1;
		$this->cleanupLibraryData($libId, deleteLibraryRow: false);

		$entity = $this->entityMapper->insert(new InternalEntity(
			uuid: 'ent-fix-assign',
			libraryId: $libId,
			type: 'composer',
			name: 'Fix Composer',
		));
		$this->entityMapper->linkSongEntity(999999, (int)$entity->id);
		$this->entityMapper->linkSongEntity(888888, (int)$entity->id);

		$service = $this->createIntegrityService(
			$this->createLibraryService(),
			$fileManager,
			$rootFolder,
			$pathResolver,
		);

		$result = $service->fixIssue($libId, 'user1', IntegrityIssue::TYPE_ORPHAN_ENTITY_ASSIGNMENT);
		self::assertTrue($result['success']);
		self::assertSame(1, $result['fixedCount']);
		self::assertStringContainsString('Removed 2 orphan entity assignment(s)', $result['message']);

		$remaining = $this->entityMapper->findOrphanSongEntityAssignments($libId);
		self::assertEmpty($remaining);
	}

	public function testCheckIntegrityDetectsDuplicateClientIds(): void {
		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager('dummy.db', $targetFolder);

		$libId = 1;
		$this->cleanupLibraryData($libId, deleteLibraryRow: false);

		$this->songMapper->insert(new InternalSong(uuid: 'dup-s1', libraryId: $libId, title: 'S1', clientId: 123));
		$this->songMapper->insert(new InternalSong(uuid: 'dup-s2', libraryId: $libId, title: 'S2', clientId: 123));

		$this->entityMapper->insert(new InternalEntity(uuid: 'dup-e1', libraryId: $libId, type: 'composer', name: 'C1', clientId: 456));
		$this->entityMapper->insert(new InternalEntity(uuid: 'dup-e2', libraryId: $libId, type: 'composer', name: 'C2', clientId: 456));

		$service = $this->createIntegrityService(
			$this->createLibraryService(),
			$fileManager,
			$rootFolder,
			$pathResolver,
		);

		$issues = $service->checkIntegrity($libId, 'user1');
		$dupIssues = array_values(array_filter($issues, static fn ($i) => $i->type === IntegrityIssue::TYPE_DUPLICATE_CLIENT_ID));
		self::assertCount(2, $dupIssues);
		self::assertTrue($dupIssues[0]->fixable);
		self::assertTrue($dupIssues[1]->fixable);
	}

	public function testFixIssueFixesDuplicateClientIds(): void {
		$targetFolder = $this->createMock(Folder::class);
		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager('dummy.db', $targetFolder);

		$libId = 1;
		$this->cleanupLibraryData($libId, deleteLibraryRow: false);

		$this->songMapper->insert(new InternalSong(uuid: 'fix-dup-s1', libraryId: $libId, title: 'S1', clientId: 123));
		$this->songMapper->insert(new InternalSong(uuid: 'fix-dup-s2', libraryId: $libId, title: 'S2', clientId: 123));

		$this->entityMapper->insert(new InternalEntity(uuid: 'fix-dup-e1', libraryId: $libId, type: 'composer', name: 'C1', clientId: 456));
		$this->entityMapper->insert(new InternalEntity(uuid: 'fix-dup-e2', libraryId: $libId, type: 'composer', name: 'C2', clientId: 456));
		$this->entityMapper->insert(new InternalEntity(uuid: 'fix-dup-e3', libraryId: $libId, type: 'composer', name: 'C3', clientId: 456));

		$service = $this->createIntegrityService(
			$this->createLibraryService(),
			$fileManager,
			$rootFolder,
			$pathResolver,
		);

		$result = $service->fixIssue($libId, 'user1', IntegrityIssue::TYPE_DUPLICATE_CLIENT_ID);
		self::assertTrue($result['success']);
		self::assertSame(1, $result['fixedCount']);
		self::assertStringContainsString('Reset 3 duplicate client_id record(s)', $result['message']);

		self::assertEmpty($this->songMapper->findDuplicateClientIds($libId));
		self::assertEmpty($this->entityMapper->findDuplicateClientIds($libId));
	}

	public function testCheckIntegrityDetectsSongsWithoutFiles(): void {
		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager('dummy.db', $targetFolder);

		$libId = 1;
		$this->cleanupLibraryData($libId, deleteLibraryRow: false);

		$song = $this->songMapper->insert(new InternalSong(
			uuid: 'empty-song-uuid',
			libraryId: $libId,
			title: 'Empty Song',
		));

		$service = $this->createIntegrityService(
			$this->createLibraryService(),
			$fileManager,
			$rootFolder,
			$pathResolver,
		);

		$issues = $service->checkIntegrity($libId, 'user1');
		$emptyIssues = array_values(array_filter($issues, static fn ($i) => $i->type === IntegrityIssue::TYPE_SONG_WITHOUT_FILES));
		self::assertCount(1, $emptyIssues);
		self::assertSame($song->id, $emptyIssues[0]->songId);
		self::assertSame('Empty Song', $emptyIssues[0]->songTitle);
		self::assertFalse($emptyIssues[0]->fixable);
	}

	public function testSongWithMissingPhysicalFileShowsAsMissingFileAndNotSongWithoutFilesUntilManuallyRemoved(): void {
		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturn(false);
		$targetFolder->method('getDirectoryListing')->willReturn([]);

		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager('dummy.db', $targetFolder);

		$libId = 1;
		$this->cleanupLibraryData($libId, deleteLibraryRow: false);

		$song = $this->songMapper->insert(new InternalSong(
			uuid: 'missing-file-song-uuid',
			libraryId: $libId,
			title: 'Song With Missing File',
		));

		$songFile = $this->songFileMapper->insert(new \OCA\SheetMusic\Db\InternalSongFile(
			uuid: 'song-file-uuid',
			songId: (int)$song->id,
			fileId: 123456,
		));

		$service = $this->createIntegrityService(
			$this->createLibraryService(),
			$fileManager,
			$rootFolder,
			$pathResolver,
		);

		// 1. With attached file (even though physical file is missing), song must show as missing_file, NOT song_without_files
		$issues = $service->checkIntegrity($libId, 'user1');
		$missingFileIssues = array_values(array_filter($issues, static fn ($i) => $i->type === IntegrityIssue::TYPE_MISSING_FILE));
		$songWithoutFilesIssues = array_values(array_filter($issues, static fn ($i) => $i->type === IntegrityIssue::TYPE_SONG_WITHOUT_FILES));

		self::assertCount(1, $missingFileIssues);
		self::assertSame($song->id, $missingFileIssues[0]->songId);
		self::assertCount(0, $songWithoutFilesIssues);

		// 2. Only once the file attachment is manually removed does the song show as song_without_files
		$this->songFileMapper->delete((int)$songFile->id, hardDelete: false);

		$issuesAfterRemoval = $service->checkIntegrity($libId, 'user1');
		$missingAfter = array_values(array_filter($issuesAfterRemoval, static fn ($i) => $i->type === IntegrityIssue::TYPE_MISSING_FILE));
		$songWithoutFilesAfter = array_values(array_filter($issuesAfterRemoval, static fn ($i) => $i->type === IntegrityIssue::TYPE_SONG_WITHOUT_FILES));

		self::assertCount(0, $missingAfter);
		self::assertCount(1, $songWithoutFilesAfter);
		self::assertSame($song->id, $songWithoutFilesAfter[0]->songId);
	}

	public function testFixIssueDeletesMissingFileRecord(): void {
		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturn(false);
		$targetFolder->method('getDirectoryListing')->willReturn([]);

		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager('dummy.db', $targetFolder);

		$libId = 1;
		$this->cleanupLibraryData($libId, deleteLibraryRow: false);

		$song = $this->songMapper->insert(new InternalSong(
			uuid: 'missing-file-fix-uuid',
			libraryId: $libId,
			title: 'Fix Missing File Song',
		));

		$songFile = $this->songFileMapper->insert(new \OCA\SheetMusic\Db\InternalSongFile(
			uuid: 'song-file-fix-uuid',
			songId: (int)$song->id,
			fileId: 777888,
		));

		$service = $this->createIntegrityService(
			$this->createLibraryService(),
			$fileManager,
			$rootFolder,
			$pathResolver,
		);

		// Before fix: missing_file is reported
		$issues = $service->checkIntegrity($libId, 'user1');
		$missingFileIssues = array_values(array_filter($issues, static fn ($i) => $i->type === IntegrityIssue::TYPE_MISSING_FILE));
		self::assertCount(1, $missingFileIssues);

		// Execute fixIssue for TYPE_MISSING_FILE
		$result = $service->fixIssue(
			libraryId: $libId,
			userId: 'user1',
			issueType: IntegrityIssue::TYPE_MISSING_FILE,
			songId: (int)$song->id,
			fileId: (int)$songFile->id,
		);

		self::assertTrue($result['success']);
		self::assertSame(1, $result['fixedCount']);

		// The file record is now soft-deleted
		$reloaded = $this->songFileMapper->findById((int)$songFile->id);
		self::assertNotNull($reloaded);
		self::assertNotNull($reloaded->deletedAt);

		// After fix: 0 missing_file issues, and song now reports as song_without_files
		$issuesAfter = $service->checkIntegrity($libId, 'user1');
		$missingAfter = array_values(array_filter($issuesAfter, static fn ($i) => $i->type === IntegrityIssue::TYPE_MISSING_FILE));
		$emptyAfter = array_values(array_filter($issuesAfter, static fn ($i) => $i->type === IntegrityIssue::TYPE_SONG_WITHOUT_FILES));

		self::assertCount(0, $missingAfter);
		self::assertCount(1, $emptyAfter);
		self::assertSame($song->id, $emptyAfter[0]->songId);
	}

	public function testCheckIntegrityAndFixOrphanSongFiles(): void {
		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager('dummy.db', $targetFolder);

		$libId = 1;
		$this->cleanupLibraryData($libId, deleteLibraryRow: false);

		$song = $this->songMapper->insert(new InternalSong(
			uuid: 'orphan-file-song-uuid',
			libraryId: $libId,
			title: 'Orphan File Song',
		));

		$this->songFileMapper->insert(new InternalSongFile(
			uuid: 'orph-file-uuid-' . bin2hex(random_bytes(4)),
			songId: (int)$song->id,
			fileId: 123,
			type: SongFileMapper::FILE_TYPE_PDF,
		));

		$this->songMapper->delete((int)$song->id);

		$service = $this->createIntegrityService(
			$this->createLibraryService(),
			$fileManager,
			$rootFolder,
			$pathResolver,
		);

		$issues = $service->checkIntegrity($libId, 'user1');
		$orphanFiles = array_values(array_filter($issues, static fn ($i) => $i->type === IntegrityIssue::TYPE_ORPHAN_SONG_FILE));
		self::assertCount(1, $orphanFiles);
		self::assertTrue($orphanFiles[0]->fixable);

		$result = $service->fixIssue($libId, 'user1', IntegrityIssue::TYPE_ORPHAN_SONG_FILE);
		self::assertTrue($result['success']);
		self::assertSame(1, $result['fixedCount']);

		self::assertEmpty($this->songFileMapper->findOrphanSongFiles($libId));
	}

	public function testCheckIntegrityAndFixOrphanSongAttributes(): void {
		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager('dummy.db', $targetFolder);

		$libId = 1;
		$this->cleanupLibraryData($libId, deleteLibraryRow: false);

		$song = $this->songMapper->insert(new InternalSong(
			uuid: 'orphan-attr-song-uuid',
			libraryId: $libId,
			title: 'Orphan Attr Song',
		));

		$this->attributeMapper->setAttribute((int)$song->id, 'custom', 'Some Val');
		$this->songMapper->delete((int)$song->id);

		$service = $this->createIntegrityService(
			$this->createLibraryService(),
			$fileManager,
			$rootFolder,
			$pathResolver,
		);

		$issues = $service->checkIntegrity($libId, 'user1');
		$orphanAttrs = array_values(array_filter($issues, static fn ($i) => $i->type === IntegrityIssue::TYPE_ORPHAN_SONG_ATTRIBUTE));
		self::assertCount(1, $orphanAttrs);
		self::assertTrue($orphanAttrs[0]->fixable);

		$result = $service->fixIssue($libId, 'user1', IntegrityIssue::TYPE_ORPHAN_SONG_ATTRIBUTE);
		self::assertTrue($result['success']);
		self::assertSame(1, $result['fixedCount']);

		self::assertEmpty($this->attributeMapper->findOrphanSongAttributes($libId));
	}

	public function testCheckIntegrityAndFixOrphanMiscData(): void {
		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager('dummy.db', $targetFolder);

		$libId = 1;
		$this->cleanupLibraryData($libId, deleteLibraryRow: false);

		$song = $this->songMapper->insert(new InternalSong(
			uuid: 'orphan-misc-song-uuid',
			libraryId: $libId,
			title: 'Orphan Misc Song',
		));

		$this->miscMapper->saveMiscData($libId, 'mobilesheets', 'Bookmarks', 'b1', [
			'Name' => 'Page 1',
		], songUuid: 'orphan-misc-song-uuid');

		$this->songMapper->delete((int)$song->id);

		$service = $this->createIntegrityService(
			$this->createLibraryService(),
			$fileManager,
			$rootFolder,
			$pathResolver,
		);

		$issues = $service->checkIntegrity($libId, 'user1');
		$orphanMisc = array_values(array_filter($issues, static fn ($i) => $i->type === IntegrityIssue::TYPE_ORPHAN_MISC_DATA));
		self::assertCount(1, $orphanMisc);
		self::assertTrue($orphanMisc[0]->fixable);

		$result = $service->fixIssue($libId, 'user1', IntegrityIssue::TYPE_ORPHAN_MISC_DATA);
		self::assertTrue($result['success']);
		self::assertSame(1, $result['fixedCount']);

		self::assertEmpty($this->miscMapper->findOrphanMiscData($libId));
	}

	public function testFixAllIssuesHandlesRelationalIntegrityIssues(): void {
		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager('dummy.db', $targetFolder);

		$libId = 1;
		$this->cleanupLibraryData($libId, deleteLibraryRow: false);

		// 1. Orphan entity assignment
		$entity = $this->entityMapper->insert(new InternalEntity(
			uuid: 'rel-ent-orph',
			libraryId: $libId,
			type: 'composer',
			name: 'Rel Composer',
		));
		$this->entityMapper->linkSongEntity(999999, (int)$entity->id);

		// 2. Duplicate client id in entity
		$this->entityMapper->insert(new InternalEntity(uuid: 'rel-dup-e1', libraryId: $libId, type: 'composer', name: 'RC1', clientId: 789));
		$this->entityMapper->insert(new InternalEntity(uuid: 'rel-dup-e2', libraryId: $libId, type: 'composer', name: 'RC2', clientId: 789));

		// 3. Orphan song file
		$song = $this->songMapper->insert(new InternalSong(
			uuid: 'rel-song-for-orph-file',
			libraryId: $libId,
			title: 'Rel Song File',
		));
		$this->songFileMapper->insert(new InternalSongFile(
			uuid: 'rel-file-orph-' . bin2hex(random_bytes(4)),
			songId: (int)$song->id,
			fileId: 456,
			type: SongFileMapper::FILE_TYPE_PDF,
		));
		$this->songMapper->delete((int)$song->id);

		$service = $this->createIntegrityService(
			$this->createLibraryService(),
			$fileManager,
			$rootFolder,
			$pathResolver,
		);

		$result = $service->fixAllIssues($libId, 'user1');
		self::assertTrue($result['success']);
		self::assertSame(3, $result['fixedCount']);

		self::assertEmpty($this->entityMapper->findOrphanSongEntityAssignments($libId));
		self::assertEmpty($this->entityMapper->findDuplicateClientIds($libId));
		self::assertEmpty($this->songFileMapper->findOrphanSongFiles($libId));
	}

	public function testOrphanFileAutofixUniqueTitle(): void {
		$library = $this->createTestLibrary('Noten/library.db', 'user1');
		$libId = (int)$library->id;

		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		$database = $fixture['connection'];
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (1, 'Moonlight Sonata')");

		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturnCallback(static fn (string $path): bool => !in_array($path, ['mobilesheets_hashcodes.txt', 'mobilesheets.db'], true));

		$orphanNode = $this->createMock(\OCP\Files\Node::class);
		$orphanNode->method('getName')->willReturn('Moonlight Sonata.pdf');
		$orphanNode->method('getPath')->willReturn('/user1/files/Noten/Moonlight Sonata.pdf');
		$orphanNode->method('getId')->willReturn(101);
		$orphanNode->method('getSize')->willReturn(12345);
		$targetFolder->method('getDirectoryListing')->willReturn([$orphanNode]);
		$targetFolder->method('get')->with('Moonlight Sonata.pdf')->willReturn($orphanNode);

		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager($fixture['path'], $targetFolder);
		$service = $this->createIntegrityService(
			$this->createLibraryService(),
			$fileManager,
			$rootFolder,
			$pathResolver,
			databasePath: $fixture['path'],
		);

		$issues = $service->checkIntegrity($libId, 'user1');
		$orphanIssues = array_values(array_filter($issues, fn ($i) => $i->type === IntegrityIssue::TYPE_ORPHAN_FILE));
		self::assertCount(1, $orphanIssues);
		self::assertTrue($orphanIssues[0]->fixable);
		self::assertSame(1, $orphanIssues[0]->songId);
		self::assertSame('Moonlight Sonata', $orphanIssues[0]->songTitle);
		self::assertSame(1, $orphanIssues[0]->details['matchedSongId']);
		self::assertSame('Moonlight Sonata', $orphanIssues[0]->details['matchedSongTitle']);

		$result = $service->fixIssue($libId, 'user1', IntegrityIssue::TYPE_ORPHAN_FILE, path: 'Moonlight Sonata.pdf');
		self::assertTrue($result['success']);
		self::assertSame(1, $result['fixedCount']);

		$filesInDb = $database->query('SELECT * FROM Files WHERE SongId = 1')->fetchAll();
		self::assertCount(1, $filesInDb);
		self::assertSame('Moonlight Sonata.pdf', $filesInDb[0]['Path']);

		$filesInNc = $this->songFileMapper->findAllForSong(1);
		self::assertCount(1, $filesInNc);
		self::assertSame(101, $filesInNc[0]->fileId);

		unlink($fixture['path']);
	}

	public function testOrphanFileAutofixDeepenToComposer(): void {
		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		$database = $fixture['connection'];
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (1, 'Sonata')");
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (2, 'Sonata')");
		$database->exec("INSERT INTO Composer (Id, Name) VALUES (10, 'Beethoven')");
		$database->exec("INSERT INTO Composer (Id, Name) VALUES (20, 'Mozart')");
		$database->exec('INSERT INTO ComposerSongs (ComposerId, SongId) VALUES (10, 1)');
		$database->exec('INSERT INTO ComposerSongs (ComposerId, SongId) VALUES (20, 2)');

		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturnCallback(static fn (string $path): bool => !in_array($path, ['mobilesheets_hashcodes.txt', 'mobilesheets.db'], true));

		$orphanNode = $this->createMock(\OCP\Files\Node::class);
		$orphanNode->method('getName')->willReturn('Sonata.pdf');
		$orphanNode->method('getPath')->willReturn('/user1/files/Noten/Beethoven/Sonata.pdf');
		$orphanNode->method('getId')->willReturn(101);
		$targetFolder->method('getDirectoryListing')->willReturn([$orphanNode]);

		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager($fixture['path'], $targetFolder);
		$service = $this->createIntegrityService(
			$this->createLibraryService(),
			$fileManager,
			$rootFolder,
			$pathResolver,
			databasePath: $fixture['path'],
		);

		$issues = $service->checkIntegrity(1, 'user1');
		$orphanIssues = array_values(array_filter($issues, fn ($i) => $i->type === IntegrityIssue::TYPE_ORPHAN_FILE));
		self::assertCount(1, $orphanIssues);
		self::assertTrue($orphanIssues[0]->fixable);
		self::assertSame(1, $orphanIssues[0]->songId);
		self::assertSame('Sonata', $orphanIssues[0]->songTitle);

		unlink($fixture['path']);
	}

	public function testOrphanFileAutofixDeepenToArtist(): void {
		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		$database = $fixture['connection'];
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (1, 'Sonata')");
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (2, 'Sonata')");
		$database->exec("INSERT INTO Composer (Id, Name) VALUES (10, 'Beethoven')");
		$database->exec('INSERT INTO ComposerSongs (ComposerId, SongId) VALUES (10, 1)');
		$database->exec('INSERT INTO ComposerSongs (ComposerId, SongId) VALUES (10, 2)');
		$database->exec("INSERT INTO Artists (Id, Name) VALUES (100, 'Kempff')");
		$database->exec("INSERT INTO Artists (Id, Name) VALUES (200, 'Barenboim')");
		$database->exec('INSERT INTO ArtistsSongs (ArtistId, SongId) VALUES (100, 1)');
		$database->exec('INSERT INTO ArtistsSongs (ArtistId, SongId) VALUES (200, 2)');

		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturnCallback(static fn (string $path): bool => !in_array($path, ['mobilesheets_hashcodes.txt', 'mobilesheets.db'], true));

		$orphanNode = $this->createMock(\OCP\Files\Node::class);
		$orphanNode->method('getName')->willReturn('Beethoven - Barenboim - Sonata.pdf');
		$orphanNode->method('getPath')->willReturn('/user1/files/Noten/Beethoven - Barenboim - Sonata.pdf');
		$orphanNode->method('getId')->willReturn(101);
		$targetFolder->method('getDirectoryListing')->willReturn([$orphanNode]);

		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager($fixture['path'], $targetFolder);
		$service = $this->createIntegrityService(
			$this->createLibraryService(),
			$fileManager,
			$rootFolder,
			$pathResolver,
			databasePath: $fixture['path'],
		);

		$issues = $service->checkIntegrity(1, 'user1');
		$orphanIssues = array_values(array_filter($issues, fn ($i) => $i->type === IntegrityIssue::TYPE_ORPHAN_FILE));
		self::assertCount(1, $orphanIssues);
		self::assertTrue($orphanIssues[0]->fixable);
		self::assertSame(2, $orphanIssues[0]->songId);

		unlink($fixture['path']);
	}

	public function testOrphanFileAutofixDeepenToCollection(): void {
		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		$database = $fixture['connection'];
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (1, 'Sonata')");
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (2, 'Sonata')");
		$database->exec("INSERT INTO Collections (Id, Name) VALUES (10, 'Classics')");
		$database->exec("INSERT INTO Collections (Id, Name) VALUES (20, 'Romantic')");
		$database->exec('INSERT INTO CollectionSong (CollectionId, SongId) VALUES (10, 1)');
		$database->exec('INSERT INTO CollectionSong (CollectionId, SongId) VALUES (20, 2)');

		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturnCallback(static fn (string $path): bool => !in_array($path, ['mobilesheets_hashcodes.txt', 'mobilesheets.db'], true));

		$orphanNode = $this->createMock(\OCP\Files\Node::class);
		$orphanNode->method('getName')->willReturn('Sonata.pdf');
		$orphanNode->method('getPath')->willReturn('/user1/files/Noten/Classics/Sonata.pdf');
		$orphanNode->method('getId')->willReturn(101);
		$targetFolder->method('getDirectoryListing')->willReturn([$orphanNode]);

		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager($fixture['path'], $targetFolder);
		$service = $this->createIntegrityService(
			$this->createLibraryService(),
			$fileManager,
			$rootFolder,
			$pathResolver,
			databasePath: $fixture['path'],
		);

		$issues = $service->checkIntegrity(1, 'user1');
		$orphanIssues = array_values(array_filter($issues, fn ($i) => $i->type === IntegrityIssue::TYPE_ORPHAN_FILE));
		self::assertCount(1, $orphanIssues);
		self::assertTrue($orphanIssues[0]->fixable);
		self::assertSame(1, $orphanIssues[0]->songId);

		unlink($fixture['path']);
	}

	public function testOrphanFileAutofixDeepenToBook(): void {
		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		$database = $fixture['connection'];
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (1, 'Sonata')");
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (2, 'Sonata')");
		$database->exec("INSERT INTO Books (Id, Title) VALUES (10, 'Book A')");
		$database->exec("INSERT INTO Books (Id, Title) VALUES (20, 'Book B')");
		$database->exec('INSERT INTO BookSongs (BookId, SongId) VALUES (10, 1)');
		$database->exec('INSERT INTO BookSongs (BookId, SongId) VALUES (20, 2)');

		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturnCallback(static fn (string $path): bool => !in_array($path, ['mobilesheets_hashcodes.txt', 'mobilesheets.db'], true));

		$orphanNode = $this->createMock(\OCP\Files\Node::class);
		$orphanNode->method('getName')->willReturn('Sonata.pdf');
		$orphanNode->method('getPath')->willReturn('/user1/files/Noten/Book B/Sonata.pdf');
		$orphanNode->method('getId')->willReturn(101);
		$targetFolder->method('getDirectoryListing')->willReturn([$orphanNode]);

		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager($fixture['path'], $targetFolder);
		$service = $this->createIntegrityService(
			$this->createLibraryService(),
			$fileManager,
			$rootFolder,
			$pathResolver,
			databasePath: $fixture['path'],
		);

		$issues = $service->checkIntegrity(1, 'user1');
		$orphanIssues = array_values(array_filter($issues, fn ($i) => $i->type === IntegrityIssue::TYPE_ORPHAN_FILE));
		self::assertCount(1, $orphanIssues);
		self::assertTrue($orphanIssues[0]->fixable);
		self::assertSame(2, $orphanIssues[0]->songId);

		unlink($fixture['path']);
	}

	public function testOrphanFileCannotDisambiguateMultipleCandidates(): void {
		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		$database = $fixture['connection'];
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (1, 'Sonata')");
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (2, 'Sonata')");
		$database->exec("INSERT INTO Composer (Id, Name) VALUES (10, 'Beethoven')");
		$database->exec('INSERT INTO ComposerSongs (ComposerId, SongId) VALUES (1, 10)');
		$database->exec('INSERT INTO ComposerSongs (ComposerId, SongId) VALUES (2, 10)');

		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturnCallback(static fn (string $path): bool => !in_array($path, ['mobilesheets_hashcodes.txt', 'mobilesheets.db'], true));

		$orphanNode = $this->createMock(\OCP\Files\Node::class);
		$orphanNode->method('getName')->willReturn('Sonata.pdf');
		$orphanNode->method('getPath')->willReturn('/user1/files/Noten/Beethoven/Sonata.pdf');
		$orphanNode->method('getId')->willReturn(101);
		$targetFolder->method('getDirectoryListing')->willReturn([$orphanNode]);

		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager($fixture['path'], $targetFolder);
		$service = $this->createIntegrityService(
			$this->createLibraryService(),
			$fileManager,
			$rootFolder,
			$pathResolver,
			databasePath: $fixture['path'],
		);

		$issues = $service->checkIntegrity(1, 'user1');
		$orphanIssues = array_values(array_filter($issues, fn ($i) => $i->type === IntegrityIssue::TYPE_ORPHAN_FILE));
		self::assertCount(1, $orphanIssues);
		self::assertFalse($orphanIssues[0]->fixable);
		self::assertNull($orphanIssues[0]->songId);

		unlink($fixture['path']);
	}

	public function testOrphanFileExcludedWhenSongAlreadyHasFiles(): void {
		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		$database = $fixture['connection'];
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (1, 'Moonlight Sonata')");
		$database->exec("INSERT INTO Files (Id, SongId, Path) VALUES (10, 1, '/remote.php/dav/files/user1/Noten/existing.pdf')");

		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturnCallback(static fn (string $path): bool => !in_array($path, ['mobilesheets_hashcodes.txt', 'mobilesheets.db'], true));

		$orphanNode = $this->createMock(\OCP\Files\Node::class);
		$orphanNode->method('getName')->willReturn('Moonlight Sonata.pdf');
		$orphanNode->method('getPath')->willReturn('/user1/files/Noten/Moonlight Sonata.pdf');
		$orphanNode->method('getId')->willReturn(101);
		$targetFolder->method('getDirectoryListing')->willReturn([$orphanNode]);

		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager($fixture['path'], $targetFolder);
		$service = $this->createIntegrityService(
			$this->createLibraryService(),
			$fileManager,
			$rootFolder,
			$pathResolver,
			databasePath: $fixture['path'],
		);

		$issues = $service->checkIntegrity(1, 'user1');
		$orphanIssues = array_values(array_filter($issues, fn ($i) => $i->type === IntegrityIssue::TYPE_ORPHAN_FILE));
		self::assertCount(1, $orphanIssues);
		self::assertFalse($orphanIssues[0]->fixable);
		self::assertNull($orphanIssues[0]->songId);

		unlink($fixture['path']);
	}

	public function testFixAllIssuesResolvesOrphanFiles(): void {
		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		$database = $fixture['connection'];
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (1, 'Moonlight Sonata')");

		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturnCallback(static fn (string $path): bool => !in_array($path, ['mobilesheets_hashcodes.txt', 'mobilesheets.db'], true));

		$orphanNode = $this->createMock(\OCP\Files\Node::class);
		$orphanNode->method('getName')->willReturn('Moonlight Sonata.pdf');
		$orphanNode->method('getPath')->willReturn('/user1/files/Noten/Moonlight Sonata.pdf');
		$orphanNode->method('getId')->willReturn(101);
		$orphanNode->method('getSize')->willReturn(12345);
		$targetFolder->method('getDirectoryListing')->willReturn([$orphanNode]);
		$targetFolder->method('get')->with('Moonlight Sonata.pdf')->willReturn($orphanNode);

		$library = $this->createTestLibrary('Noten/library.db', 'user1');
		$libId = (int)$library->id;

		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager($fixture['path'], $targetFolder);
		$service = $this->createIntegrityService(
			$this->createLibraryService(),
			$fileManager,
			$rootFolder,
			$pathResolver,
			databasePath: $fixture['path'],
		);

		$result = $service->fixAllIssues($libId, 'user1', IntegrityIssue::TYPE_ORPHAN_FILE);
		self::assertTrue($result['success']);
		self::assertSame(1, $result['fixedCount']);

		$filesInNc = $this->songFileMapper->findAllForSong(1);
		self::assertCount(1, $filesInNc);
		self::assertSame(101, $filesInNc[0]->fileId);

		unlink($fixture['path']);
	}

	public function testFixAllIssuesReportsProgressThroughCallback(): void {
		$library = $this->createTestLibrary('Noten/library.db', 'user1');
		$libId = (int)$library->id;

		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		$database = $fixture['connection'];
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (1, 'Moonlight Sonata')");

		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturnCallback(static fn (string $path): bool => !in_array($path, ['mobilesheets_hashcodes.txt', 'mobilesheets.db'], true));

		$orphanNode = $this->createMock(\OCP\Files\Node::class);
		$orphanNode->method('getName')->willReturn('Moonlight Sonata.pdf');
		$orphanNode->method('getPath')->willReturn('/user1/files/Noten/Moonlight Sonata.pdf');
		$orphanNode->method('getId')->willReturn(101);
		$orphanNode->method('getSize')->willReturn(12345);
		$targetFolder->method('getDirectoryListing')->willReturn([$orphanNode]);
		$targetFolder->method('get')->with('Moonlight Sonata.pdf')->willReturn($orphanNode);

		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager($fixture['path'], $targetFolder);
		$service = $this->createIntegrityService(
			$this->createLibraryService(),
			$fileManager,
			$rootFolder,
			$pathResolver,
			databasePath: $fixture['path'],
		);

		$progressCalls = [];
		$callback = function (string $stage, int $current, int $total, ?string $detail = null) use (&$progressCalls): void {
			$progressCalls[] = [$stage, $current, $total, $detail];
		};

		$result = $service->fixAllIssues($libId, 'user1', IntegrityIssue::TYPE_ORPHAN_FILE, $callback);
		self::assertTrue($result['success']);
		self::assertSame(1, $result['fixedCount']);
		self::assertNotEmpty($progressCalls);
		self::assertSame('fixing', $progressCalls[0][0]);
		self::assertSame(1, $progressCalls[0][1]);
		self::assertSame(1, $progressCalls[0][2]);

		unlink($fixture['path']);
	}

	public function testOrphanFileMatchesSongWithMissingFile(): void {
		$library = $this->createTestLibrary('Noten/library.db', 'user1');
		$libId = (int)$library->id;

		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		$database = $fixture['connection'];
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (1, 'Moonlight Sonata')");
		$database->exec("INSERT INTO Files (Id, SongId, Path) VALUES (10, 1, '/remote.php/dav/files/user1/Noten/missing.pdf')");

		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		// missing.pdf does not exist
		$targetFolder->method('nodeExists')->willReturnCallback(fn ($path) => $path !== 'missing.pdf');

		$orphanNode = $this->createMock(\OCP\Files\Node::class);
		$orphanNode->method('getName')->willReturn('Moonlight Sonata.pdf');
		$orphanNode->method('getPath')->willReturn('/user1/files/Noten/Moonlight Sonata.pdf');
		$orphanNode->method('getId')->willReturn(101);
		$orphanNode->method('getSize')->willReturn(12345);
		$targetFolder->method('getDirectoryListing')->willReturn([$orphanNode]);
		$targetFolder->method('get')->with('Moonlight Sonata.pdf')->willReturn($orphanNode);

		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager($fixture['path'], $targetFolder);
		$service = $this->createIntegrityService(
			$this->createLibraryService(),
			$fileManager,
			$rootFolder,
			$pathResolver,
			databasePath: $fixture['path'],
		);

		$issues = $service->checkIntegrity($libId, 'user1');
		$orphanIssues = array_values(array_filter($issues, fn ($i) => $i->type === IntegrityIssue::TYPE_ORPHAN_FILE));
		self::assertCount(1, $orphanIssues);
		self::assertTrue($orphanIssues[0]->fixable);
		self::assertSame(1, $orphanIssues[0]->songId);
		self::assertSame('Moonlight Sonata', $orphanIssues[0]->songTitle);

		$fixResult = $service->fixIssue($libId, 'user1', IntegrityIssue::TYPE_ORPHAN_FILE, path: 'Moonlight Sonata.pdf');
		self::assertTrue($fixResult['success']);
		self::assertSame(1, $fixResult['fixedCount']);

		// Verify Files row in SQLite database was updated to the orphan file path
		$filesInDb = $database->query('SELECT * FROM Files WHERE SongId = 1')->fetchAll();
		self::assertCount(1, $filesInDb);
		self::assertSame('Moonlight Sonata.pdf', $filesInDb[0]['Path']);

		unlink($fixture['path']);
	}

	public function testOrphanFilePrefersSongWithMissingFileOverSongWithoutFiles(): void {
		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		$database = $fixture['connection'];
		// Song 1 has an attached file that is missing
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (1, 'Sonata')");
		$database->exec("INSERT INTO Files (Id, SongId, Path) VALUES (10, 1, '/remote.php/dav/files/user1/Noten/old_sonata.pdf')");
		// Song 2 has no files
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (2, 'Sonata')");

		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturn(false);

		$orphanNode = $this->createMock(\OCP\Files\Node::class);
		$orphanNode->method('getName')->willReturn('Sonata.pdf');
		$orphanNode->method('getPath')->willReturn('/user1/files/Noten/Sonata.pdf');
		$orphanNode->method('getId')->willReturn(101);
		$targetFolder->method('getDirectoryListing')->willReturn([$orphanNode]);

		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager($fixture['path'], $targetFolder);
		$service = $this->createIntegrityService(
			$this->createLibraryService(),
			$fileManager,
			$rootFolder,
			$pathResolver,
			databasePath: $fixture['path'],
		);

		$issues = $service->checkIntegrity(1, 'user1');
		$orphanIssues = array_values(array_filter($issues, fn ($i) => $i->type === IntegrityIssue::TYPE_ORPHAN_FILE));
		self::assertCount(1, $orphanIssues);
		self::assertTrue($orphanIssues[0]->fixable);
		// Prioritizes Song 1 (with missing file) over Song 2 (without files)
		self::assertSame(1, $orphanIssues[0]->songId);

		unlink($fixture['path']);
	}

	public function testOrphanFileMatchesSongNameInFileNameNotFolderPath(): void {
		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		$database = $fixture['connection'];
		// Song 1 is titled "Classics" (which is a folder name)
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (1, 'Classics')");
		// Song 2 is titled "Sonata" (which is the file name)
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (2, 'Sonata')");

		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturnCallback(static fn (string $path): bool => !in_array($path, ['mobilesheets_hashcodes.txt', 'mobilesheets.db'], true));

		$orphanNode = $this->createMock(\OCP\Files\Node::class);
		$orphanNode->method('getName')->willReturn('Sonata.pdf');
		$orphanNode->method('getPath')->willReturn('/user1/files/Noten/Classics/Sonata.pdf');
		$orphanNode->method('getId')->willReturn(101);
		$targetFolder->method('getDirectoryListing')->willReturn([$orphanNode]);

		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager($fixture['path'], $targetFolder);
		$service = $this->createIntegrityService(
			$this->createLibraryService(),
			$fileManager,
			$rootFolder,
			$pathResolver,
			databasePath: $fixture['path'],
		);

		$issues = $service->checkIntegrity(1, 'user1');
		$orphanIssues = array_values(array_filter($issues, fn ($i) => $i->type === IntegrityIssue::TYPE_ORPHAN_FILE));
		self::assertCount(1, $orphanIssues);
		self::assertTrue($orphanIssues[0]->fixable);
		// Song name matches in file name (Sonata), not folder name (Classics)
		self::assertSame(2, $orphanIssues[0]->songId);

		unlink($fixture['path']);
	}

	public function testOrphanFileEliminatesByComposerThenCollection(): void {
		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		$database = $fixture['connection'];
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (1, 'Sonata')");
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (2, 'Sonata')");
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (3, 'Sonata')");

		$database->exec("INSERT INTO Composer (Id, Name) VALUES (10, 'Beethoven')");
		$database->exec("INSERT INTO Composer (Id, Name) VALUES (20, 'Mozart')");
		$database->exec('INSERT INTO ComposerSongs (ComposerId, SongId) VALUES (10, 1)');
		$database->exec('INSERT INTO ComposerSongs (ComposerId, SongId) VALUES (10, 2)');
		$database->exec('INSERT INTO ComposerSongs (ComposerId, SongId) VALUES (20, 3)');

		$database->exec("INSERT INTO Collections (Id, Name) VALUES (100, 'Classics')");
		$database->exec("INSERT INTO Collections (Id, Name) VALUES (200, 'Romantic')");
		$database->exec('INSERT INTO CollectionSong (CollectionId, SongId) VALUES (100, 1)');
		$database->exec('INSERT INTO CollectionSong (CollectionId, SongId) VALUES (200, 2)');
		$database->exec('INSERT INTO CollectionSong (CollectionId, SongId) VALUES (100, 3)');

		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturnCallback(static fn (string $path): bool => !in_array($path, ['mobilesheets_hashcodes.txt', 'mobilesheets.db'], true));

		$orphanNode = $this->createMock(\OCP\Files\Node::class);
		$orphanNode->method('getName')->willReturn('Sonata.pdf');
		$orphanNode->method('getPath')->willReturn('/user1/files/Noten/Classics/Beethoven/Sonata.pdf');
		$orphanNode->method('getId')->willReturn(101);
		$targetFolder->method('getDirectoryListing')->willReturn([$orphanNode]);

		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager($fixture['path'], $targetFolder);
		$service = $this->createIntegrityService(
			$this->createLibraryService(),
			$fileManager,
			$rootFolder,
			$pathResolver,
			databasePath: $fixture['path'],
		);

		$issues = $service->checkIntegrity(1, 'user1');
		$orphanIssues = array_values(array_filter($issues, fn ($i) => $i->type === IntegrityIssue::TYPE_ORPHAN_FILE));
		self::assertCount(1, $orphanIssues);
		self::assertTrue($orphanIssues[0]->fixable);
		// Beethoven eliminates Mozart (Song 3); Classics eliminates Romantic (Song 2); leaves Song 1!
		self::assertSame(1, $orphanIssues[0]->songId);

		unlink($fixture['path']);
	}

	public function testOrphanFileAutoMatchOptionCanBeDisabled(): void {
		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		$database = $fixture['connection'];
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (1, 'Moonlight Sonata')");

		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturnCallback(static fn (string $path): bool => !in_array($path, ['mobilesheets_hashcodes.txt', 'mobilesheets.db'], true));

		$orphanNode = $this->createMock(\OCP\Files\Node::class);
		$orphanNode->method('getName')->willReturn('Moonlight Sonata.pdf');
		$orphanNode->method('getPath')->willReturn('/user1/files/Noten/Moonlight Sonata.pdf');
		$orphanNode->method('getId')->willReturn(101);
		$targetFolder->method('getDirectoryListing')->willReturn([$orphanNode]);

		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager($fixture['path'], $targetFolder);
		$service = $this->createIntegrityService(
			$this->createLibraryService(),
			$fileManager,
			$rootFolder,
			$pathResolver,
			databasePath: $fixture['path'],
		);

		// With autoMatchOrphans: false
		$issues = $service->checkIntegrity(1, 'user1', autoMatchOrphans: false);
		$orphanIssues = array_values(array_filter($issues, fn ($i) => $i->type === IntegrityIssue::TYPE_ORPHAN_FILE));
		self::assertCount(1, $orphanIssues);
		self::assertFalse($orphanIssues[0]->fixable);
		self::assertNull($orphanIssues[0]->songId);
		self::assertArrayNotHasKey('matchedSongId', $orphanIssues[0]->details);

		unlink($fixture['path']);
	}

	public function testOrphanSongFileWithoutConnectedSongAndMissingOnFilesystemDetected(): void {
		$library = $this->createTestLibrary('Noten/library.db', 'user1');
		$libId = (int)$library->id;

		$insertedOrphan = $this->songFileMapper->insert(new InternalSongFile(
			id: null,
			uuid: 'orphan-1',
			songId: 99999,
			fileId: 999,
			pageOrder: '1',
			fileSize: 1024,
			fileHash: 1234,
			type: 1,
		));

		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturn(false);

		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager($fixture['path'], $targetFolder);
		$userFolder = $rootFolder->getUserFolder('user1');
		$userFolder->method('getById')->with(999)->willReturn([]);

		$service = $this->createIntegrityService(
			$this->createLibraryService(),
			$fileManager,
			$rootFolder,
			$pathResolver,
			databasePath: $fixture['path'],
		);

		$issues = $service->checkIntegrity($libId, 'user1');
		$missingFileIssues = array_values(array_filter(
			$issues,
			fn ($i) => $i->type === IntegrityIssue::TYPE_MISSING_FILE && ($i->details['source'] ?? '') === 'orphan_song_file',
		));

		self::assertCount(1, $missingFileIssues);
		self::assertSame((int)$insertedOrphan->id, $missingFileIssues[0]->fileId);
		self::assertSame(IntegrityIssue::SEVERITY_ERROR, $missingFileIssues[0]->severity);
		self::assertTrue($missingFileIssues[0]->fixable);

		unlink($fixture['path']);
	}

	public function testDistinguishesPhysicalOrphansAndVirtualLayerOrphans(): void {
		$library = $this->createTestLibrary('Noten/library.db', 'user1');
		$libId = (int)$library->id;

		$this->songFileMapper->insert(new InternalSongFile(
			id: null,
			uuid: 'orphan-1',
			songId: 99999,
			fileId: 999,
			pageOrder: '1',
			fileSize: 1024,
			fileHash: 1234,
			type: 1,
		));

		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		$database = $fixture['connection'];
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (1, 'Song 1')");
		// File 1 has a song, but file does not exist on disk
		$database->exec("INSERT INTO Files (Id, SongId, Path) VALUES (1, 1, '/remote.php/dav/files/user1/Noten/missing_connected.pdf')");

		$physicalOrphanFile = $this->createMock(\OCP\Files\File::class);
		$physicalOrphanFile->method('getName')->willReturn('physical_orphan.pdf');
		$physicalOrphanFile->method('getPath')->willReturn('/user1/files/Noten/physical_orphan.pdf');
		$physicalOrphanFile->method('getMimeType')->willReturn('application/pdf');
		$physicalOrphanFile->method('getId')->willReturn(500);

		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturn(false);
		$targetFolder->method('getDirectoryListing')->willReturn([$physicalOrphanFile]);

		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager($fixture['path'], $targetFolder);
		$userFolder = $rootFolder->getUserFolder('user1');
		$userFolder->method('getById')->with(999)->willReturn([]);

		$service = $this->createIntegrityService(
			$this->createLibraryService(),
			$fileManager,
			$rootFolder,
			$pathResolver,
			databasePath: $fixture['path'],
		);

		$issues = $service->checkIntegrity($libId, 'user1', autoMatchOrphans: false);

		// Type a) Physical orphan file: warning severity
		$physicalOrphans = array_values(array_filter(
			$issues,
			fn ($i) => $i->type === IntegrityIssue::TYPE_ORPHAN_FILE,
		));
		self::assertCount(1, $physicalOrphans);
		self::assertSame(IntegrityIssue::SEVERITY_WARNING, $physicalOrphans[0]->severity);
		self::assertStringContainsString('exists in library storage but is not linked to any song', $physicalOrphans[0]->message);

		// Type b) Virtual / layer orphans (missing from filesystem): error severity
		$virtualOrphans = array_values(array_filter(
			$issues,
			fn ($i) => $i->type === IntegrityIssue::TYPE_MISSING_FILE,
		));
		self::assertCount(2, $virtualOrphans);

		foreach ($virtualOrphans as $vOrphan) {
			self::assertSame(IntegrityIssue::SEVERITY_ERROR, $vOrphan->severity);
		}

		$messages = array_map(fn ($i) => $i->message, $virtualOrphans);
		// Check that connected song and orphan song file have appropriate error messages
		self::assertTrue(
			array_any($messages, fn ($m) => str_contains($m, 'referenced by song "Song 1"') || str_contains($m, 'referenced by song')),
			'Expected message for file linked to a song',
		);
		self::assertTrue(
			array_any($messages, fn ($m) => str_contains($m, 'has no connected song and referenced file does not exist')),
			'Expected message for song file record with no connected song',
		);

		unlink($fixture['path']);
	}

	public function testCheckIntegrityDetectsPageCountMismatchAndStuckPageOrder(): void {
		$libraryService = $this->createLibraryService();
		$fixture = \TestSupport\MobileSheetsTestDatabase::create();
		$databasePath = $fixture['path'];
		$database = $fixture['connection'];
		$database->exec("INSERT INTO Songs (Id, Title) VALUES (1, 'Multi Page Score')");
		$database->exec("INSERT INTO Files (Id, SongId, Path, SourceFilePageCount, PageOrder) VALUES (10, 1, '/remote.php/dav/files/user1/Noten/multipage.pdf', 1, '1-1')");

		$pdfNode = $this->createMock(File::class);
		$pdfNode->method('getContent')->willReturn("<< /Type /Pages /Count 3 /Kids [] >>\n");
		$pdfNode->method('getName')->willReturn('multipage.pdf');
		$pdfNode->method('getPath')->willReturn('/user1/files/Noten/multipage.pdf');

		$targetFolder = $this->createMock(Folder::class);
		$targetFolder->method('getPath')->willReturn('/user1/files/Noten');
		$targetFolder->method('nodeExists')->willReturn(true);
		$targetFolder->method('get')->willReturn($pdfNode);
		$targetFolder->method('getDirectoryListing')->willReturn([$pdfNode]);

		[$fileManager, $rootFolder, $pathResolver] = $this->createIntegrityFileManager($databasePath, $targetFolder);

		try {
			$service = $this->createIntegrityService($libraryService, $fileManager, $rootFolder, $pathResolver, databasePath: $databasePath);
			$issues = $service->checkIntegrity(1, 'user1', autoMatchOrphans: false);

			$mismatchIssues = array_values(array_filter($issues, fn ($i) => $i->type === IntegrityIssue::TYPE_PAGE_COUNT_MISMATCH));
			self::assertCount(1, $mismatchIssues);
			self::assertSame(IntegrityIssue::SEVERITY_WARNING, $mismatchIssues[0]->severity);
			self::assertSame(3, $mismatchIssues[0]->details['pageCount']);
			self::assertSame(1, $mismatchIssues[0]->details['recordedPageCount']);
			self::assertTrue($mismatchIssues[0]->fixable);

			// Page order (e.g. 1-1) is not reported as an integrity issue by default (handled in tools)
			$stuckIssues = array_values(array_filter($issues, fn ($i) => $i->type === IntegrityIssue::TYPE_STUCK_PAGE_ORDER));
			self::assertCount(0, $stuckIssues);
		} finally {
			unlink($databasePath);
		}
	}

	private static function minimalPdf(): string {
		return "%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R >>\nendobj\nxref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \ntrailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n164\n%%EOF";
	}
}
