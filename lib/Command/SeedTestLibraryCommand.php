<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Command;

use OCA\SheetMusic\Db\InternalEntity;
use OCA\SheetMusic\Db\InternalEntityMapper;
use OCA\SheetMusic\Db\InternalSong;
use OCA\SheetMusic\Db\InternalSongAttributeMapper;
use OCA\SheetMusic\Db\InternalSongBookmark;
use OCA\SheetMusic\Db\InternalSongBookmarkMapper;
use OCA\SheetMusic\Db\InternalSongFile;
use OCA\SheetMusic\Db\InternalSongFileMapper;
use OCA\SheetMusic\Db\InternalSongMapper;
use OCA\SheetMusic\Db\LibraryMapper;
use OCA\SheetMusic\Service\BookMetadataStore;
use OCA\SheetMusic\Service\EntityMetadataStore;
use OCA\SheetMusic\Service\SetlistService;
use OCA\SheetMusic\Service\WorkMetadataStore;
use OCA\SheetMusic\Util\SongAudioPageTurnCues;
use OCA\SheetMusic\Util\SongProvenance;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\IDBConnection;
use OCP\IUserManager;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;

class SeedTestLibraryCommand extends Command {
	public function __construct(
		private IUserManager $userManager,
		private IRootFolder $rootFolder,
		private LibraryMapper $libraryMapper,
		private InternalSongMapper $songMapper,
		private InternalSongFileMapper $songFileMapper,
		private InternalSongBookmarkMapper $bookmarkMapper,
		private SetlistService $setlistService,
		private InternalEntityMapper $entityMapper,
		private InternalSongAttributeMapper $attributeMapper,
		private EntityMetadataStore $entityMetadataStore,
		private WorkMetadataStore $workMetadataStore,
		private BookMetadataStore $bookMetadataStore,
		private IDBConnection $db,
	) {
		parent::__construct();
	}

	protected function configure(): void {
		$this
			->setName('sheetmusic:seed-test-library')
			->setAliases(['sheetmusic:testdata'])
			->setDescription('Ensure a valid test sheet music library with real public-domain scores and a setlist exists')
			->addOption('user', 'u', InputOption::VALUE_OPTIONAL, 'Target Nextcloud user ID', 'admin')
			->addOption('path', 'p', InputOption::VALUE_OPTIONAL, 'Library folder path in user files', '/SheetMusicTest')
			->addOption('force', 'f', InputOption::VALUE_NONE, 'Overwrite existing PDF files in the test library');
	}

	protected function execute(InputInterface $input, OutputInterface $output): int {
		$userId = (string)$input->getOption('user');
		$rawPath = (string)$input->getOption('path');
		$force = (bool)$input->getOption('force');
		$libraryPath = '/' . ltrim($rawPath, '/');
		if ($libraryPath !== '/') {
			$libraryPath = rtrim($libraryPath, '/');
		}

		$user = $this->userManager->get($userId);
		if ($user === null) {
			$output->writeln("<error>User '{$userId}' not found.</error>");
			return Command::FAILURE;
		}

		$userFolder = $this->rootFolder->getUserFolder($userId);
		$folderName = ltrim($libraryPath, '/');
		if ($folderName === '') {
			$libraryFolder = $userFolder;
		} elseif ($userFolder->nodeExists($folderName)) {
			$node = $userFolder->get($folderName);
			if (!$node instanceof Folder) {
				$output->writeln("<error>Path '{$libraryPath}' exists and is not a folder.</error>");
				return Command::FAILURE;
			}
			$libraryFolder = $node;
		} else {
			$libraryFolder = $userFolder->newFolder($folderName);
		}

		$library = $this->libraryMapper->findByPathForUser($userId, $libraryPath);
		if ($library === null) {
			$this->libraryMapper->addForUser($userId, $libraryPath, $libraryFolder->getId());
			$library = $this->libraryMapper->findByPathForUser($userId, $libraryPath);
		} elseif ($library->folderId !== $libraryFolder->getId()) {
			$this->libraryMapper->updateFolderId((int)$library->id, $libraryFolder->getId());
		}

		if ($library === null || $library->id === null) {
			$output->writeln('<error>Failed to resolve or create test library.</error>');
			return Command::FAILURE;
		}

		$libraryId = (int)$library->id;
		$now = time();

		$fixturesDir = dirname(__DIR__, 2) . '/tests/fixtures/scores';
		$seedSongs = [
			[
				'title' => 'Prelude in C Major, BWV 846',
				'filename' => 'bach-prelude-c-major-bwv846.pdf',
				'pages' => 2,
				'duration' => 135,
				'bookmark' => null,
				'externalIds' => ['imslp' => 'Das_wohltemperierte_Klavier_I,_BWV_846-869_(Bach,_Johann_Sebastian)'],
				'provenance' => [
					'edition' => 'Bach-Gesellschaft Ausgabe (1866)',
					'publisher' => 'Breitkopf & Härtel',
					'editor' => 'Franz Kroll',
					'license' => 'Public Domain',
					'sourceUrl' => 'https://imslp.org/wiki/Das_wohltemperierte_Klavier_I,_BWV_846-869_(Bach,_Johann_Sebastian)',
				],
			],
			[
				'title' => 'Für Elise, WoO 59',
				'filename' => 'beethoven-fur-elise-woo59.pdf',
				'pages' => 3,
				'duration' => 175,
				'bookmark' => ['name' => 'Episode in F Major', 'page' => 2],
				'externalIds' => ['imslp' => 'Für_Elise,_WoO_59_(Beethoven,_Ludwig_van)'],
				'provenance' => [
					'edition' => 'Ludwig Nohl First Edition (1867)',
					'publisher' => 'Breitkopf & Härtel',
					'editor' => 'Ludwig Nohl',
					'license' => 'Public Domain',
					'sourceUrl' => 'https://imslp.org/wiki/F%C3%BCr_Elise,_WoO_59_(Beethoven,_Ludwig_van)',
				],
			],
			[
				'title' => 'The Entertainer',
				'filename' => 'joplin-the-entertainer.pdf',
				'pages' => 4,
				'duration' => 210,
				'bookmark' => ['name' => 'Trio', 'page' => 3],
				'externalIds' => ['imslp' => 'The_Entertainer_(Joplin,_Scott)'],
				'provenance' => [
					'edition' => 'First Edition (1902)',
					'publisher' => 'John Stark & Son',
					'license' => 'Public Domain',
					'sourceUrl' => 'https://imslp.org/wiki/The_Entertainer_(Joplin,_Scott)',
				],
			],
			[
				'title' => 'Rondo Alla Turca, K. 331',
				'filename' => 'mozart-rondo-alla-turca-kv331.pdf',
				'pages' => 5,
				'duration' => 215,
				'bookmark' => ['name' => 'Coda', 'page' => 4],
				'externalIds' => ['imslp' => 'Piano_Sonata_No.11_in_A_major,_K.331/300i_(Mozart,_Wolfgang_Amadeus)'],
				'provenance' => [
					'edition' => 'Alte Mozart-Ausgabe (1878)',
					'publisher' => 'Breitkopf & Härtel',
					'license' => 'Public Domain',
					'sourceUrl' => 'https://imslp.org/wiki/Piano_Sonata_No.11_in_A_major,_K.331/300i_(Mozart,_Wolfgang_Amadeus)',
				],
			],
			[
				'title' => 'Gymnopédie No. 1',
				'filename' => 'satie-gymnopedie-no1.pdf',
				'pages' => 2,
				'duration' => 195,
				'bookmark' => null,
				'externalIds' => ['imslp' => '3_Gymnopédies_(Satie,_Erik)'],
				'provenance' => [
					'edition' => 'Rouart, Lerolle & Cie (1898)',
					'publisher' => 'Rouart, Lerolle & Cie',
					'license' => 'Public Domain',
					'sourceUrl' => 'https://imslp.org/wiki/3_Gymnop%C3%A9dies_(Satie,_Erik)',
				],
			],
		];

		$songIds = [];
		$bookmarkIdsBySong = [];

		foreach ($seedSongs as $spec) {
			$filename = $spec['filename'];
			$fixturePath = $fixturesDir . '/' . $filename;
			$pdfBytes = is_file($fixturePath)
				? (string)file_get_contents($fixturePath)
				: $this->buildMultiPagePdf($spec['title'], $spec['pages']);

			if ($libraryFolder->nodeExists($filename)) {
				$fileNode = $libraryFolder->get($filename);
				if ($fileNode instanceof \OCP\Files\File && ($force || $fileNode->getSize() === 0)) {
					$fileNode->putContent($pdfBytes);
				}
			} else {
				$fileNode = $libraryFolder->newFile($filename, $pdfBytes);
			}

			$song = $this->songMapper->findByTitle($libraryId, $spec['title']);
			if ($song === null) {
				// SheetMusicFileEventListener may have auto-imported the file under its filename stem
				$autoLinked = $this->songFileMapper->findByFileId($fileNode->getId());
				if (count($autoLinked) > 0) {
					$song = $this->songMapper->findById($autoLinked[0]->songId);
					if ($song !== null) {
						$song->title = $spec['title'];
						$song->sortTitle = $spec['title'];
						$song->duration = $spec['duration'];
						$song->updatedAt = $now;
						$song = $this->songMapper->update($song);
					}
				}
			}
			if ($song === null) {
				$song = $this->songMapper->insert(new InternalSong(
					uuid: InternalEntity::generateUuid(),
					libraryId: $libraryId,
					title: $spec['title'],
					sortTitle: $spec['title'],
					duration: $spec['duration'],
					createdAt: $now,
					updatedAt: $now,
				));
			} elseif (($song->duration ?? 0) <= 0 || $force) {
				$song->duration = $spec['duration'];
				$song->updatedAt = $now;
				$song = $this->songMapper->update($song);
			}

			$songId = (int)$song->id;
			$songIds[] = $songId;

			$existingFiles = $this->songFileMapper->findAllForSong($songId);
			if (count($existingFiles) === 0) {
				$insertedFile = $this->songFileMapper->insert(new InternalSongFile(
					uuid: InternalEntity::generateUuid(),
					songId: $songId,
					fileId: $fileNode->getId(),
					pageOrder: '1-' . $spec['pages'],
					pageCount: $spec['pages'],
					fileSize: strlen($pdfBytes),
					type: InternalSongFile::FILE_TYPE_PDF,
					createdAt: $now,
					updatedAt: $now,
				));
				$primarySongFileId = (int)$insertedFile->id;
			} else {
				$primarySongFileId = (int)$existingFiles[0]->id;
			}

			$this->persistSongProvenance(
				$songId,
				$spec['externalIds'] ?? [],
				$primarySongFileId > 0 && !empty($spec['provenance'])
					? [(string)$primarySongFileId => $spec['provenance']]
					: [],
			);

			if ($spec['bookmark'] !== null) {
				$existingBookmarks = $this->bookmarkMapper->findForSong($songId);
				if (count($existingBookmarks) === 0) {
					$bm = $this->bookmarkMapper->insert(new InternalSongBookmark(
						id: null,
						songId: $songId,
						name: $spec['bookmark']['name'],
						pageNum: $spec['bookmark']['page'],
						showInLibrary: 1,
						createdAt: $now,
						updatedAt: $now,
					));
					$bookmarkIdsBySong[$songId] = $bm->id;
				} else {
					$bookmarkIdsBySong[$songId] = $existingBookmarks[0]->id;
				}
			}
		}

		$setlistName = 'Classical & Ragtime Test Setlist';
		$existingSetlists = $this->setlistService->getSetlists($user, $libraryId) ?? [];
		$testSetlist = null;
		foreach ($existingSetlists as $sl) {
			if (($sl['name'] ?? '') === $setlistName) {
				$testSetlist = $sl;
				break;
			}
		}

		if ($testSetlist === null) {
			$created = $this->setlistService->createSetlist($user, $libraryId, $setlistName);
			$setlistId = (int)$created->id;
		} else {
			$setlistId = (int)$testSetlist['id'];
		}

		$fullSetlist = $this->setlistService->getSetlist($user, $libraryId, $setlistId);
		$existingItems = $fullSetlist['items'] ?? [];
		$existingSongIds = array_map(static fn (mixed $item): int => (int)(is_array($item) ? $item['songId'] : $item->songId), $existingItems);
		foreach ($songIds as $songId) {
			if (!in_array($songId, $existingSongIds, true)) {
				$bookmarkId = $bookmarkIdsBySong[$songId] ?? null;
				$this->setlistService->addItem($user, $libraryId, $setlistId, $songId, $bookmarkId);
			}
		}

		[$quartetSongCount, $quartetSetlistId, $quartetSetlistName] = $this->seedMultiVoiceQuartetSongs(
			$user,
			$libraryFolder,
			$libraryId,
			$fixturesDir,
			$now,
			$force,
		);

		[$choralSongCount, $massSetlistId, $massSetlistName] = $this->seedChurchMusicChorals(
			$user,
			$libraryFolder,
			$libraryId,
			$fixturesDir,
			$now,
			$force,
		);

		[$notationSongCount, $notationSetlistId, $notationSetlistName] = $this->seedNotationFormatSongs(
			$user,
			$libraryFolder,
			$libraryId,
			$fixturesDir,
			$now,
			$force,
		);

		$auditExampleSongCount = $this->seedWorkIntegrityAuditExamples(
			$libraryFolder,
			$libraryId,
			$now,
			$force,
		);

		$totalSongs = count($songIds) + $quartetSongCount + $choralSongCount + $notationSongCount + $auditExampleSongCount;
		$output->writeln("<info>Test library '{$libraryPath}' (ID: {$libraryId}) for user '{$userId}' is ready with {$totalSongs} songs (including {$auditExampleSongCount} labeled work integrity audit examples) and setlists '{$setlistName}' (ID: {$setlistId}), '{$quartetSetlistName}' (ID: {$quartetSetlistId}), '{$massSetlistName}' (ID: {$massSetlistId}), and '{$notationSetlistName}' (ID: {$notationSetlistId}).</info>");
		return Command::SUCCESS;
	}

	/**
	 * Seeds public-domain church music chorals & organ chorale preludes (Mutopia Project)
	 * demonstrating per-book hymn numbers (multiple Gotteslob / Gesangbuch editions),
	 * related song clusters, per-setting collections (Choralvorspiele), and a Sunday Mass setlist.
	 *
	 * @return array{0: int, 1: int, 2: string}
	 */
	private function seedChurchMusicChorals(
		\OCP\IUser $user,
		Folder $libraryFolder,
		int $libraryId,
		string $fixturesDir,
		int $now,
		bool $force,
	): array {
		$choralGenreId = $this->findOrCreateEntity($libraryId, 'genre', 'Choral', $now);
		$vorspieleCollectionId = $this->findOrCreateEntity($libraryId, 'collection', 'Choralvorspiele', $now);

		$bookIds = [
			'GL_CH' => $this->findOrCreateEntity($libraryId, 'book', 'Schweizerisches Gotteslob', $now),
			'GL_DE' => $this->findOrCreateEntity($libraryId, 'book', 'Deutsches Gotteslob', $now),
			'EG' => $this->findOrCreateEntity($libraryId, 'book', 'Evangelisches Gesangbuch', $now),
			'RG_CH' => $this->findOrCreateEntity($libraryId, 'book', 'Schweizerisches Gesangbuch', $now),
			'SCHUEBLER' => $this->findOrCreateEntity($libraryId, 'book', 'Schübler-Choräle', $now),
		];
		$this->bookMetadataStore->setBookMeta($libraryId, $bookIds['GL_CH'], [
			'publisher' => 'Katholisches Bibelwerk',
			'edition' => 'Stammteil & Eigenteil Schweiz (2013)',
		]);
		$this->bookMetadataStore->setBookMeta($libraryId, $bookIds['GL_DE'], [
			'publisher' => 'Katholisches Bibelwerk',
			'edition' => 'Stammausgabe (2013)',
			'isbn' => '978-3-460-42000-7',
		]);
		$this->bookMetadataStore->setBookMeta($libraryId, $bookIds['EG'], [
			'publisher' => 'Evangelische Verlagsanstalt',
			'edition' => 'Stammausgabe',
		]);

		$choralSpecs = [
			[
				'key' => 'lobe_parent',
				'title' => 'Lobe den Herren',
				'folderName' => 'Lobe den Herren',
				'filename' => 'lobe-den-herren-hymntune.pdf',
				'pages' => 1,
				'duration' => 180,
				'composer' => null,
				'catalogNumber' => '',
				'musicalKey' => 'G Major',
				'books' => ['GL_CH' => '201', 'GL_DE' => '392', 'EG' => '316'],
				'collections' => [],
				'sourceType' => 'Melodie',
				'clusterWith' => null,
			],
			[
				'key' => 'lobe_bach',
				'title' => 'Lobe den Herren – Choralvorspiel (Bach)',
				'folderName' => 'Bach - BWV 650 - Lobe den Herren',
				'filename' => 'bach-bwv650-lobe-den-herren.pdf',
				'pages' => 5,
				'duration' => 210,
				'composer' => 'Johann Sebastian Bach',
				'catalogNumber' => 'BWV 650',
				'musicalKey' => 'G Major',
				'books' => ['SCHUEBLER' => '6'],
				'collections' => [$vorspieleCollectionId],
				'sourceType' => 'Choralvorspiel',
				'clusterWith' => 'lobe_parent',
			],
			[
				'key' => 'burg_parent',
				'title' => "Ein' feste Burg ist unser Gott",
				'folderName' => 'Ein feste Burg ist unser Gott',
				'filename' => 'luther-ein-feste-burg.pdf',
				'pages' => 1,
				'duration' => 190,
				'composer' => 'Martin Luther',
				'catalogNumber' => '',
				'musicalKey' => 'D Major',
				'books' => ['EG' => '362', 'GL_DE' => '251', 'RG_CH' => '538'],
				'collections' => [],
				'sourceType' => 'Melodie',
				'clusterWith' => null,
			],
			[
				'key' => 'burg_bach',
				'title' => "Ein' feste Burg ist unser Gott – Choralvorspiel (Bach)",
				'folderName' => 'Bach - BWV 720 - Ein feste Burg',
				'filename' => 'bach-bwv720-ein-feste-burg.pdf',
				'pages' => 4,
				'duration' => 225,
				'composer' => 'Johann Sebastian Bach',
				'catalogNumber' => 'BWV 720',
				'musicalKey' => 'D Major',
				'books' => [],
				'collections' => [$vorspieleCollectionId],
				'sourceType' => 'Choralvorspiel',
				'clusterWith' => 'burg_parent',
			],
			[
				'key' => 'burg_pachelbel',
				'title' => "Ein' feste Burg ist unser Gott – Orgelchoral (Pachelbel)",
				'folderName' => 'Pachelbel - Ein feste Burg',
				'filename' => 'pachelbel-ein-feste-burg.pdf',
				'pages' => 4,
				'duration' => 165,
				'composer' => 'Johann Pachelbel',
				'catalogNumber' => '',
				'musicalKey' => 'D Major',
				'books' => [],
				'collections' => [$vorspieleCollectionId],
				'sourceType' => 'Orgelchoral',
				'clusterWith' => 'burg_parent',
			],
			[
				'key' => 'wachet_auf',
				'title' => 'Wachet auf, ruft uns die Stimme',
				'folderName' => 'Bach - BWV 645 - Wachet auf',
				'filename' => 'bach-bwv645-wachet-auf.pdf',
				'pages' => 4,
				'duration' => 240,
				'composer' => 'Johann Sebastian Bach',
				'catalogNumber' => 'BWV 645',
				'musicalKey' => 'Eb Major',
				'books' => ['SCHUEBLER' => '1', 'GL_DE' => '554', 'EG' => '147'],
				'collections' => [$vorspieleCollectionId],
				'clusterWith' => null,
			],
			[
				'key' => 'nun_danket',
				'title' => 'Nun danket alle Gott',
				'folderName' => 'Bach - BWV 657 - Nun danket alle Gott',
				'filename' => 'bach-bwv657-nun-danket.pdf',
				'pages' => 4,
				'duration' => 260,
				'composer' => 'Johann Sebastian Bach',
				'catalogNumber' => 'BWV 657',
				'musicalKey' => 'G Major',
				'books' => ['GL_DE' => '405', 'EG' => '321'],
				'collections' => [$vorspieleCollectionId],
				'clusterWith' => null,
			],
		];

		$choralsRoot = $libraryFolder->nodeExists('Chorals')
			? $libraryFolder->get('Chorals')
			: $libraryFolder->newFolder('Chorals');
		if (!$choralsRoot instanceof Folder) {
			$choralsRoot = $libraryFolder;
		}

		$songIdsByKey = [];
		foreach ($choralSpecs as $spec) {
			$songFolder = $choralsRoot->nodeExists($spec['folderName'])
				? $choralsRoot->get($spec['folderName'])
				: $choralsRoot->newFolder($spec['folderName']);
			if (!$songFolder instanceof Folder) {
				continue;
			}

			$fixturePath = $fixturesDir . '/chorals/' . $spec['filename'];
			$pdfBytes = is_file($fixturePath)
				? (string)file_get_contents($fixturePath)
				: $this->buildMultiPagePdf($spec['title'], $spec['pages']);

			if ($songFolder->nodeExists($spec['filename'])) {
				$fileNode = $songFolder->get($spec['filename']);
				if ($fileNode instanceof \OCP\Files\File && ($force || $fileNode->getSize() === 0)) {
					$fileNode->putContent($pdfBytes);
				}
			} else {
				$fileNode = $songFolder->newFile($spec['filename'], $pdfBytes);
			}
			if (!$fileNode instanceof \OCP\Files\File) {
				continue;
			}

			$clusterAnchorKey = $spec['clusterWith'] ?? null;
			$primaryNumber = '';
			foreach ($spec['books'] as $num) {
				$primaryNumber = $num;
				break;
			}

			$song = $this->songMapper->findByTitle($libraryId, $spec['title']);
			if ($song === null) {
				$autoLinked = $this->songFileMapper->findByFileId($fileNode->getId());
				if (count($autoLinked) > 0) {
					$song = $this->songMapper->findById($autoLinked[0]->songId);
				}
			}
			if ($song === null) {
				$song = $this->songMapper->insert(new InternalSong(
					uuid: InternalEntity::generateUuid(),
					libraryId: $libraryId,
					title: $spec['title'],
					sortTitle: $spec['title'],
					duration: $spec['duration'],
					catalogNumber: $spec['catalogNumber'] !== '' ? $spec['catalogNumber'] : null,
					songNumber: $primaryNumber !== '' ? $primaryNumber : null,
					createdAt: $now,
					updatedAt: $now,
					folderId: $songFolder->getId(),
				));
			} else {
				$song->title = $spec['title'];
				$song->sortTitle = $spec['title'];
				$song->duration = $spec['duration'];
				$song->catalogNumber = $spec['catalogNumber'] !== '' ? $spec['catalogNumber'] : null;
				$song->songNumber = $primaryNumber !== '' ? $primaryNumber : null;
				$song->folderId = $songFolder->getId();
				$song->updatedAt = $now;
				$song = $this->songMapper->update($song);
			}

			$songId = (int)$song->id;
			$songIdsByKey[$spec['key']] = $songId;

			if ($clusterAnchorKey !== null && isset($songIdsByKey[$clusterAnchorKey])) {
				$this->songMapper->linkSongsInCluster($libraryId, $songIdsByKey[$clusterAnchorKey], $songId);
			}

			$existingFiles = $this->songFileMapper->findAllForSong($songId);
			if (count($existingFiles) === 0) {
				$insertedFile = $this->songFileMapper->insert(new InternalSongFile(
					uuid: InternalEntity::generateUuid(),
					songId: $songId,
					fileId: $fileNode->getId(),
					pageOrder: '1-' . $spec['pages'],
					pageCount: $spec['pages'],
					fileSize: strlen($pdfBytes),
					type: InternalSongFile::FILE_TYPE_PDF,
					createdAt: $now,
					updatedAt: $now,
				));
				$primarySongFileId = (int)$insertedFile->id;
			} else {
				$primarySongFileId = (int)$existingFiles[0]->id;
			}

			$this->persistSongProvenance(
				$songId,
				$spec['externalIds'] ?? [],
				$primarySongFileId > 0 && !empty($spec['provenance'])
					? [(string)$primarySongFileId => $spec['provenance']]
					: [],
			);

			$this->entityMapper->setSongEntitiesForType($songId, 'genre', [$choralGenreId]);
			if ($spec['composer'] !== null) {
				$composerId = $this->findOrCreateEntity($libraryId, 'composer', $spec['composer'], $now);
				$this->entityMapper->setSongEntitiesForType($songId, 'composer', [$composerId]);
			}
			if ($spec['musicalKey'] !== '') {
				$keyId = $this->findOrCreateEntity($libraryId, 'key', $spec['musicalKey'], $now);
				$this->entityMapper->setSongEntitiesForType($songId, 'key', [$keyId]);
			}
			if ($spec['collections'] !== []) {
				$this->entityMapper->setSongEntitiesForType($songId, 'collection', $spec['collections']);
			}
			if (!empty($spec['sourceType'])) {
				$stId = $this->findOrCreateEntity($libraryId, 'sourcetype', (string)$spec['sourceType'], $now);
				$this->entityMapper->setSongEntitiesForType($songId, 'sourcetype', [$stId]);
			}
			if ($spec['books'] !== []) {
				$linkedBookIds = [];
				$entryNumbers = [];
				foreach ($spec['books'] as $bookKey => $num) {
					$bid = $bookIds[$bookKey];
					$linkedBookIds[] = $bid;
					$entryNumbers[$bid] = $num;
				}
				$this->entityMapper->setSongEntitiesForType($songId, 'book', $linkedBookIds, $entryNumbers);
			}
		}

		$massSetlistName = 'Sunday Mass Test Setlist';
		$existingSetlists = $this->setlistService->getSetlists($user, $libraryId) ?? [];
		$massSetlistId = 0;
		foreach ($existingSetlists as $sl) {
			if (($sl['name'] ?? '') === $massSetlistName) {
				$massSetlistId = (int)$sl['id'];
				break;
			}
		}
		if ($massSetlistId === 0) {
			$created = $this->setlistService->createSetlist($user, $libraryId, $massSetlistName);
			$massSetlistId = (int)$created->id;
		}

		$fullMassSetlist = $this->setlistService->getSetlist($user, $libraryId, $massSetlistId);
		$existingItems = $fullMassSetlist['items'] ?? [];
		$existingSongIds = array_map(static fn (mixed $item): int => (int)(is_array($item) ? $item['songId'] : $item->songId), $existingItems);
		foreach (['burg_bach', 'burg_parent', 'lobe_bach', 'lobe_parent', 'nun_danket'] as $orderKey) {
			$sid = $songIdsByKey[$orderKey] ?? 0;
			if ($sid > 0 && !in_array($sid, $existingSongIds, true)) {
				$this->setlistService->addItem($user, $libraryId, $massSetlistId, $sid);
			}
		}

		return [count($songIdsByKey), $massSetlistId, $massSetlistName];
	}

	private function findOrCreateEntity(int $libraryId, string $type, string $name, int $now): int {
		$existing = $this->entityMapper->findByName($libraryId, $type, $name);
		if ($existing !== null && $existing->id !== null) {
			return (int)$existing->id;
		}
		$created = $this->entityMapper->insert(new InternalEntity(
			id: null,
			uuid: InternalEntity::generateUuid(),
			libraryId: $libraryId,
			type: $type,
			name: $name,
			createdAt: $now,
			updatedAt: $now,
		));
		return (int)$created->id;
	}

	/**
	 * Seeds two multi-voice String Quartet songs (each in its own folder with Full Score + 4 part PDFs),
	 * two-layer global bookmarks with per-file page mappings, and a dedicated Quartet Setlist.
	 *
	 * @return array{0: int, 1: int, 2: string}
	 */
	private function seedMultiVoiceQuartetSongs(
		\OCP\IUser $user,
		Folder $libraryFolder,
		int $libraryId,
		string $fixturesDir,
		int $now,
		bool $force,
	): array {
		$voiceNames = ['Violin 1', 'Violin 2', 'Viola', 'Cello'];
		$voiceIds = [];
		foreach ($voiceNames as $vn) {
			$voiceIds[$vn] = $this->findOrCreateEntity($libraryId, 'voice', $vn, $now);
		}
		$voiceMetaDefaults = [
			'Violin 1' => ['clef' => 'G', 'transposition' => 'C', 'role' => 'part'],
			'Violin 2' => ['clef' => 'G', 'transposition' => 'C', 'role' => 'part'],
			'Viola' => ['clef' => 'C', 'transposition' => 'C', 'role' => 'part'],
			'Cello' => ['clef' => 'F', 'transposition' => 'C', 'role' => 'part'],
		];
		foreach ($voiceMetaDefaults as $vName => $vMeta) {
			if (isset($voiceIds[$vName])) {
				$this->entityMetadataStore->setVoiceVariant($libraryId, $voiceIds[$vName], $vMeta);
			}
		}
		// Seed additional structured voice roles so vocal_score and lead_sheet are available in the test library
		$extraVoiceRoles = [
			'Conductor Full Score' => ['clef' => '', 'transposition' => 'C', 'role' => 'full_score'],
			'Vocal / Piano Score' => ['clef' => 'G', 'transposition' => 'C', 'role' => 'vocal_score'],
			'Lead Sheet (Bb)' => ['clef' => 'G', 'transposition' => 'Bb', 'role' => 'lead_sheet'],
		];
		foreach ($extraVoiceRoles as $vName => $vMeta) {
			$extraId = $this->findOrCreateEntity($libraryId, 'voice', $vName, $now);
			$this->entityMetadataStore->setVoiceVariant($libraryId, $extraId, $vMeta);
		}

		$quartetSpecs = [
			[
				'title' => 'Eine kleine Nachtmusik, K. 525 (String Quartet)',
				'composer' => 'Wolfgang Amadeus Mozart',
				'folder' => 'Mozart - Eine kleine Nachtmusik K. 525',
				'fixtureDir' => 'mozart-kv525',
				'duration' => 360,
				'midi' => 'Movement 1 (Allegro).mid',
				'parts' => [
					['filename' => 'Full Score.pdf', 'voice' => null, 'pages' => 20, 'subtitle' => 'Full Score (All Voices)'],
					['filename' => 'Violin 1.pdf', 'voice' => 'Violin 1', 'pages' => 9, 'subtitle' => 'Violin 1 Part'],
					['filename' => 'Violin 2.pdf', 'voice' => 'Violin 2', 'pages' => 8, 'subtitle' => 'Violin 2 Part'],
					['filename' => 'Viola.pdf', 'voice' => 'Viola', 'pages' => 7, 'subtitle' => 'Viola Part'],
					['filename' => 'Cello.pdf', 'voice' => 'Cello', 'pages' => 6, 'subtitle' => 'Cello Part'],
				],
				'bookmarks' => [
					[
						'name' => 'I. Allegro',
						'pageNum' => 1,
						'endPage' => 7,
						'filePages' => [
							'Full Score.pdf' => ['pageNum' => 1, 'endPage' => 7],
							'Violin 1.pdf' => ['pageNum' => 1, 'endPage' => 3],
							'Violin 2.pdf' => ['pageNum' => 1, 'endPage' => 3],
							'Viola.pdf' => ['pageNum' => 1, 'endPage' => 2],
							'Cello.pdf' => ['pageNum' => 1, 'endPage' => 2],
						],
					],
					[
						'name' => 'II. Romanze (Andante)',
						'pageNum' => 8,
						'endPage' => 12,
						'filePages' => [
							'Full Score.pdf' => ['pageNum' => 8, 'endPage' => 12],
							'Violin 1.pdf' => ['pageNum' => 4, 'endPage' => 5],
							'Violin 2.pdf' => ['pageNum' => 4, 'endPage' => 5],
							'Viola.pdf' => ['pageNum' => 3, 'endPage' => 4],
							// Intentionally unmapped for Cello.pdf to demonstrate unmapped setlist bookmark fallback
						],
					],
					[
						'name' => 'III. Menuetto',
						'pageNum' => 13,
						'endPage' => 14,
						'filePages' => [
							'Full Score.pdf' => ['pageNum' => 13, 'endPage' => 14],
							'Violin 1.pdf' => ['pageNum' => 6, 'endPage' => 6],
							'Violin 2.pdf' => ['pageNum' => 6, 'endPage' => 6],
							'Viola.pdf' => ['pageNum' => 5, 'endPage' => 5],
							'Cello.pdf' => ['pageNum' => 4, 'endPage' => 4],
						],
					],
				],
			],
			[
				'title' => 'String Quartet in C Major, Op. 76 No. 3 "Emperor"',
				'composer' => 'Joseph Haydn',
				'folder' => 'Haydn - String Quartet Op. 76 No. 3 Emperor',
				'fixtureDir' => 'haydn-op76-n3',
				'duration' => 420,
				'midi' => 'Full Quartet.mid',
				'parts' => [
					['filename' => 'Full Score.pdf', 'voice' => null, 'pages' => 14, 'subtitle' => 'Full Score (All Voices)'],
					['filename' => 'Violin 1.pdf', 'voice' => 'Violin 1', 'pages' => 6, 'subtitle' => 'Violin 1 Part'],
					['filename' => 'Violin 2.pdf', 'voice' => 'Violin 2', 'pages' => 6, 'subtitle' => 'Violin 2 Part'],
					['filename' => 'Viola.pdf', 'voice' => 'Viola', 'pages' => 5, 'subtitle' => 'Viola Part'],
					['filename' => 'Cello.pdf', 'voice' => 'Cello', 'pages' => 5, 'subtitle' => 'Cello Part'],
				],
				'bookmarks' => [
					[
						'name' => 'I. Allegro',
						'pageNum' => 1,
						'endPage' => 5,
						'filePages' => [
							'Full Score.pdf' => ['pageNum' => 1, 'endPage' => 5],
							'Violin 1.pdf' => ['pageNum' => 1, 'endPage' => 2],
							'Violin 2.pdf' => ['pageNum' => 1, 'endPage' => 2],
							'Viola.pdf' => ['pageNum' => 1, 'endPage' => 2],
							'Cello.pdf' => ['pageNum' => 1, 'endPage' => 2],
						],
					],
					[
						'name' => 'II. Poco adagio (Theme & Variations)',
						'pageNum' => 6,
						'endPage' => 10,
						'filePages' => [
							'Full Score.pdf' => ['pageNum' => 6, 'endPage' => 10],
							'Violin 1.pdf' => ['pageNum' => 3, 'endPage' => 4],
							'Violin 2.pdf' => ['pageNum' => 3, 'endPage' => 4],
							'Viola.pdf' => ['pageNum' => 3, 'endPage' => 3],
							'Cello.pdf' => ['pageNum' => 3, 'endPage' => 3],
						],
					],
				],
			],
		];

		$quartetSongsByTitle = [];
		$bookmarkIdsBySongAndName = [];

		foreach ($quartetSpecs as $spec) {
			$songFolderName = $spec['folder'];
			if ($libraryFolder->nodeExists($songFolderName)) {
				$songFolder = $libraryFolder->get($songFolderName);
				if (!$songFolder instanceof Folder) {
					$songFolder = $libraryFolder->newFolder($songFolderName . '-dir');
				}
			} else {
				$songFolder = $libraryFolder->newFolder($songFolderName);
			}

			$song = $this->songMapper->findByTitle($libraryId, $spec['title']);
			if ($song === null) {
				$song = $this->songMapper->insert(new InternalSong(
					uuid: InternalEntity::generateUuid(),
					libraryId: $libraryId,
					title: $spec['title'],
					sortTitle: $spec['title'],
					duration: $spec['duration'],
					folderId: $songFolder->getId(),
					createdAt: $now,
					updatedAt: $now,
				));
			} else {
				$song->duration = $spec['duration'];
				$song->folderId = $songFolder->getId();
				$song->updatedAt = $now;
				$song = $this->songMapper->update($song);
			}

			$songId = (int)$song->id;
			$quartetSongsByTitle[$spec['title']] = $songId;

			$composerId = $this->findOrCreateEntity($libraryId, 'composer', $spec['composer'], $now);
			$this->entityMapper->setSongEntitiesForType($songId, 'composer', [$composerId]);

			$songFileIdByName = [];
			foreach ($spec['parts'] as $part) {
				$partFilename = $part['filename'];
				$fixtureFilePath = $fixturesDir . '/' . $spec['fixtureDir'] . '/' . $partFilename;
				$pdfBytes = is_file($fixtureFilePath)
					? (string)file_get_contents($fixtureFilePath)
					: $this->buildMultiPagePdf($spec['title'], $part['pages'], false, $part['subtitle']);
				if ($songFolder->nodeExists($partFilename)) {
					$node = $songFolder->get($partFilename);
					if ($node instanceof \OCP\Files\File && ($force || $node->getSize() === 0)) {
						$node->putContent($pdfBytes);
					}
				} else {
					$node = $songFolder->newFile($partFilename, $pdfBytes);
				}

				if (!$node instanceof \OCP\Files\File) {
					continue;
				}
				$ncFileId = $node->getId();
				// Query after newFile() because SheetMusicFileEventListener may have auto-indexed the node
				$linkedFiles = array_values(array_filter(
					$this->songFileMapper->findByFileId($ncFileId),
					static fn (InternalSongFile $f): bool => $f->songId === $songId,
				));
				$sf = $linkedFiles[0] ?? null;
				for ($d = 1, $len = count($linkedFiles); $d < $len; $d++) {
					$dupId = (int)$linkedFiles[$d]->id;
					if ($dupId > 0) {
						$this->bookmarkMapper->deletePagesForFile($dupId);
						$this->songFileMapper->delete($dupId, true);
					}
				}
				if ($sf === null) {
					$sf = $this->songFileMapper->insert(new InternalSongFile(
						uuid: InternalEntity::generateUuid(),
						songId: $songId,
						fileId: $ncFileId,
						pageOrder: '1-' . $part['pages'],
						pageCount: $part['pages'],
						fileSize: strlen($pdfBytes),
						type: InternalSongFile::FILE_TYPE_PDF,
						category: InternalSongFile::CATEGORY_SCORE,
						createdAt: $now,
						updatedAt: $now,
					));
				} else {
					$sf->pageOrder = '1-' . $part['pages'];
					$sf->pageCount = $part['pages'];
					$sf->fileSize = strlen($pdfBytes);
					$sf->type = InternalSongFile::FILE_TYPE_PDF;
					$sf->category = InternalSongFile::CATEGORY_SCORE;
					$sf->updatedAt = $now;
					$sf = $this->songFileMapper->update($sf);
				}

				$sfId = (int)$sf->id;
				$songFileIdByName[$partFilename] = $sfId;
				$partVoiceIds = ($part['voice'] !== null && isset($voiceIds[$part['voice']]))
					? [$voiceIds[$part['voice']]]
					: [];
				$this->songFileMapper->setFileVoices($sfId, $partVoiceIds);
			}

			$midiFilename = $spec['midi'] ?? null;
			if ($midiFilename !== null) {
				$midiFixturePath = $fixturesDir . '/' . $spec['fixtureDir'] . '/' . $midiFilename;
				if (is_file($midiFixturePath)) {
					$midiBytes = (string)file_get_contents($midiFixturePath);
					if ($songFolder->nodeExists($midiFilename)) {
						$midiNode = $songFolder->get($midiFilename);
						if ($midiNode instanceof \OCP\Files\File && ($force || $midiNode->getSize() === 0)) {
							$midiNode->putContent($midiBytes);
						}
					} else {
						$midiNode = $songFolder->newFile($midiFilename, $midiBytes);
					}
					if ($midiNode instanceof \OCP\Files\File) {
						$midiFileId = $midiNode->getId();
						$linkedMidi = array_values(array_filter(
							$this->songFileMapper->findByFileId($midiFileId),
							static fn (InternalSongFile $f): bool => $f->songId === $songId,
						));
						$midiSf = $linkedMidi[0] ?? null;
						for ($d = 1, $len = count($linkedMidi); $d < $len; $d++) {
							$dupId = (int)$linkedMidi[$d]->id;
							if ($dupId > 0) {
								$this->songFileMapper->delete($dupId, true);
							}
						}
						if ($midiSf === null) {
							$midiSf = $this->songFileMapper->insert(new InternalSongFile(
								uuid: InternalEntity::generateUuid(),
								songId: $songId,
								fileId: $midiFileId,
								pageOrder: '',
								pageCount: 0,
								fileSize: strlen($midiBytes),
								type: InternalSongFile::FILE_TYPE_OTHER,
								category: InternalSongFile::CATEGORY_AUDIO,
								audioRole: InternalSongFile::AUDIO_ROLE_MIDI,
								createdAt: $now,
								updatedAt: $now,
							));
						}
						if ($midiSf !== null && $midiSf->id !== null && str_contains($spec['title'], 'Nachtmusik')) {
							$cuesMap = SongAudioPageTurnCues::sanitizeMap([
								(string)$midiSf->id => [
									['time' => 0.0, 'page' => 1],
									['time' => 14.0, 'page' => 2],
									['time' => 28.0, 'page' => 3],
									['time' => 44.0, 'page' => 4],
								],
							]);
							$this->attributeMapper->setAttribute(
								$songId,
								SongAudioPageTurnCues::ATTR_AUDIO_PAGE_TURN_CUES,
								json_encode($cuesMap, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
							);
							$partProvMap = [];
							foreach ($songFileIdByName as $pFileId) {
								$partProvMap[(string)$pFileId] = [
									'edition' => 'Neue Mozart-Ausgabe (Bärenreiter)',
									'license' => 'Public Domain',
									'sourceUrl' => 'https://imslp.org/wiki/Eine_kleine_Nachtmusik,_K.525_(Mozart,_Wolfgang_Amadeus)',
								];
							}
							$this->persistSongProvenance(
								$songId,
								['imslp' => 'Eine_kleine_Nachtmusik,_K.525_(Mozart,_Wolfgang_Amadeus)'],
								$partProvMap,
							);
						} else {
							$midiSf->fileSize = strlen($midiBytes);
							$midiSf->type = InternalSongFile::FILE_TYPE_OTHER;
							$midiSf->category = InternalSongFile::CATEGORY_AUDIO;
							$midiSf->audioRole = InternalSongFile::AUDIO_ROLE_MIDI;
							$midiSf->updatedAt = $now;
							$this->songFileMapper->update($midiSf);
						}
					}
				}
			}

			$bookmarkPayload = [];
			foreach ($spec['bookmarks'] as $pos => $bmSpec) {
				$resolvedFilePages = [];
				foreach ($bmSpec['filePages'] as $partName => $range) {
					if (isset($songFileIdByName[$partName])) {
						$resolvedFilePages[$songFileIdByName[$partName]] = $range;
					}
				}
				$bookmarkPayload[] = [
					'name' => $bmSpec['name'],
					'pageNum' => $bmSpec['pageNum'],
					'endPage' => $bmSpec['endPage'],
					'position' => $pos,
					'showInLibrary' => 1,
					'filePages' => $resolvedFilePages,
				];
			}
			$this->bookmarkMapper->setBookmarksForSong($songId, $bookmarkPayload);
			foreach ($this->bookmarkMapper->findForSong($songId) as $savedBm) {
				$bookmarkIdsBySongAndName[$songId][$savedBm->name] = (int)$savedBm->id;
			}
		}

		$quartetSetlistName = 'String Quartet Concert Setlist';
		$existingSetlists = $this->setlistService->getSetlists($user, $libraryId) ?? [];
		$quartetSetlist = null;
		foreach ($existingSetlists as $sl) {
			if (($sl['name'] ?? '') === $quartetSetlistName) {
				$quartetSetlist = $sl;
				break;
			}
		}
		if ($quartetSetlist === null) {
			$created = $this->setlistService->createSetlist($user, $libraryId, $quartetSetlistName);
			$quartetSetlistId = (int)$created->id;
		} else {
			$quartetSetlistId = (int)$quartetSetlist['id'];
		}

		$fullQuartetSetlist = $this->setlistService->getSetlist($user, $libraryId, $quartetSetlistId);
		if (empty($fullQuartetSetlist['items'])) {
			$mozartId = $quartetSongsByTitle['Eine kleine Nachtmusik, K. 525 (String Quartet)'];
			$haydnId = $quartetSongsByTitle['String Quartet in C Major, Op. 76 No. 3 "Emperor"'];

			$this->setlistService->addItem(
				$user,
				$libraryId,
				$quartetSetlistId,
				$mozartId,
				$bookmarkIdsBySongAndName[$mozartId]['I. Allegro'] ?? null,
			);
			$this->setlistService->addItem(
				$user,
				$libraryId,
				$quartetSetlistId,
				$mozartId,
				$bookmarkIdsBySongAndName[$mozartId]['II. Romanze (Andante)'] ?? null,
			);
			$this->setlistService->addItem(
				$user,
				$libraryId,
				$quartetSetlistId,
				$haydnId,
				$bookmarkIdsBySongAndName[$haydnId]['II. Poco adagio (Theme & Variations)'] ?? null,
			);
		}

		return [count($quartetSpecs), $quartetSetlistId, $quartetSetlistName];
	}

	/**
	 * Seeds notation-format test scores (.musicxml, .mxl, .mscz, .mscx, .gp5, .abc)
	 * to exercise OpenSheetMusicDisplay rendering, lazy self-hosted webmscore conversion,
	 * and ABC preview in both the viewer/sidebar and setlist performance mode.
	 *
	 * @return array{0: int, 1: int, 2: string}
	 */
	private function seedNotationFormatSongs(
		\OCP\IUser $user,
		Folder $libraryFolder,
		int $libraryId,
		string $fixturesDir,
		int $now,
		bool $force,
	): array {
		$notationFixturesDir = $fixturesDir . '/notation';
		$collectionId = $this->findOrCreateEntity($libraryId, 'collection', 'Notation Formats', $now);

		$notationFolder = $libraryFolder->nodeExists('Notation')
			? $libraryFolder->get('Notation')
			: $libraryFolder->newFolder('Notation');
		if (!$notationFolder instanceof Folder) {
			return [0, 0, 'Notation Formats Test Setlist'];
		}

		$specs = [
			[
				'title' => 'Ode to Joy (MusicXML)',
				'folderName' => 'Ode to Joy (MusicXML)',
				'filename' => 'ode-to-joy.musicxml',
				'composer' => 'Ludwig van Beethoven',
				'musicalKey' => 'C Major',
				'duration' => 60,
			],
			[
				'title' => 'Ode to Joy (Compressed MXL)',
				'folderName' => 'Ode to Joy (Compressed MXL)',
				'filename' => 'ode-to-joy.mxl',
				'composer' => 'Ludwig van Beethoven',
				'musicalKey' => 'C Major',
				'duration' => 60,
			],
			[
				'title' => 'Twinkle Twinkle Little Star (MuseScore MSCZ)',
				'folderName' => 'Twinkle Twinkle Little Star (MuseScore MSCZ)',
				'filename' => 'twinkle-twinkle.mscz',
				'composer' => 'Traditional',
				'musicalKey' => 'C Major',
				'duration' => 45,
			],
			[
				'title' => 'Twinkle Twinkle Little Star (MuseScore MSCX)',
				'folderName' => 'Twinkle Twinkle Little Star (MuseScore MSCX)',
				'filename' => 'twinkle-twinkle.mscx',
				'composer' => 'Traditional',
				'musicalKey' => 'C Major',
				'duration' => 45,
			],
			[
				'title' => 'Guitar Bend Study (Guitar Pro GP5)',
				'folderName' => 'Guitar Bend Study (Guitar Pro GP5)',
				'filename' => 'guitar-study.gp5',
				'composer' => 'Traditional',
				'musicalKey' => '',
				'duration' => 30,
			],
			[
				'title' => 'Greensleeves (ABC Notation)',
				'folderName' => 'Greensleeves (ABC Notation)',
				'filename' => 'greensleeves.abc',
				'composer' => 'Traditional',
				'musicalKey' => 'A Minor',
				'duration' => 40,
			],
		];

		$seededSongIds = [];

		foreach ($specs as $spec) {
			$filename = $spec['filename'];
			$fixturePath = $notationFixturesDir . '/' . $filename;
			if (!is_file($fixturePath)) {
				continue;
			}
			$bytes = (string)file_get_contents($fixturePath);

			$songFolder = $notationFolder->nodeExists($spec['folderName'])
				? $notationFolder->get($spec['folderName'])
				: $notationFolder->newFolder($spec['folderName']);
			if (!$songFolder instanceof Folder) {
				continue;
			}

			if ($songFolder->nodeExists($filename)) {
				$fileNode = $songFolder->get($filename);
				if ($fileNode instanceof \OCP\Files\File && ($force || $fileNode->getSize() === 0)) {
					$fileNode->putContent($bytes);
				}
			} else {
				$fileNode = $songFolder->newFile($filename, $bytes);
			}

			if (!$fileNode instanceof \OCP\Files\File) {
				continue;
			}

			$song = $this->songMapper->findByTitle($libraryId, $spec['title']);
			if ($song === null) {
				$autoLinked = $this->songFileMapper->findByFileId($fileNode->getId());
				if (count($autoLinked) > 0) {
					$song = $this->songMapper->findById($autoLinked[0]->songId);
					if ($song !== null) {
						$song->title = $spec['title'];
						$song->sortTitle = $spec['title'];
						$song->duration = $spec['duration'];
						$song->updatedAt = $now;
						$song = $this->songMapper->update($song);
					}
				}
			}

			if ($song === null) {
				$song = $this->songMapper->insert(new InternalSong(
					uuid: InternalEntity::generateUuid(),
					libraryId: $libraryId,
					title: $spec['title'],
					sortTitle: $spec['title'],
					duration: $spec['duration'],
					createdAt: $now,
					updatedAt: $now,
				));
			} elseif (($song->duration ?? 0) <= 0 || $force) {
				$song->duration = $spec['duration'];
				$song->updatedAt = $now;
				$song = $this->songMapper->update($song);
			}

			$songId = (int)$song->id;
			$seededSongIds[] = $songId;

			$existingFiles = $this->songFileMapper->findAllForSong($songId);
			$hasFile = false;
			foreach ($existingFiles as $sf) {
				if ($sf->fileId === $fileNode->getId()) {
					$hasFile = true;
					break;
				}
			}
			if (!$hasFile) {
				$this->songFileMapper->insert(new InternalSongFile(
					uuid: InternalEntity::generateUuid(),
					songId: $songId,
					fileId: $fileNode->getId(),
					pageOrder: '1',
					pageCount: 1,
					fileSize: strlen($bytes),
					type: InternalSongFile::FILE_TYPE_ABC,
					category: InternalSongFile::CATEGORY_SCORE,
					createdAt: $now,
					updatedAt: $now,
				));
			}

			$this->entityMapper->linkSongEntity($songId, $collectionId);
			if ($spec['composer'] !== '') {
				$composerId = $this->findOrCreateEntity($libraryId, 'composer', $spec['composer'], $now);
				$this->entityMapper->linkSongEntity($songId, $composerId);
			}
			if ($spec['musicalKey'] !== '') {
				$keyId = $this->findOrCreateEntity($libraryId, 'key', $spec['musicalKey'], $now);
				$this->entityMapper->linkSongEntity($songId, $keyId);
			}
		}

		$setlistName = 'Notation Formats Test Setlist';
		$existingSetlists = $this->setlistService->getSetlists($user, $libraryId) ?? [];
		$notationSetlist = null;
		foreach ($existingSetlists as $sl) {
			if (($sl['name'] ?? '') === $setlistName) {
				$notationSetlist = $sl;
				break;
			}
		}

		if ($notationSetlist === null) {
			$created = $this->setlistService->createSetlist($user, $libraryId, $setlistName);
			$notationSetlistId = (int)$created->id;
		} else {
			$notationSetlistId = (int)$notationSetlist['id'];
		}

		$fullSetlist = $this->setlistService->getSetlist($user, $libraryId, $notationSetlistId);
		$existingItems = $fullSetlist['items'] ?? [];
		$existingSongIds = array_map(
			static fn (mixed $item): int => (int)(is_array($item) ? $item['songId'] : $item->songId),
			$existingItems,
		);
		foreach ($seededSongIds as $songId) {
			if (!in_array($songId, $existingSongIds, true)) {
				$this->setlistService->addItem($user, $libraryId, $notationSetlistId, $songId, null);
			}
		}

		return [count($seededSongIds), $notationSetlistId, $setlistName];
	}

	/**
	 * Seeds clearly labeled Work integrity audit example cases covering every work-level
	 * integrity check (plus one valid control work) so they can be inspected and auto-fixed
	 * directly in the Integrity Audit view.
	 */
	private function seedWorkIntegrityAuditExamples(
		Folder $libraryFolder,
		int $libraryId,
		int $now,
		bool $force,
	): int {
		$examplesFolderName = 'IntegrityAuditExamples';
		if ($libraryFolder->nodeExists($examplesFolderName)) {
			$existing = $libraryFolder->get($examplesFolderName);
			$examplesFolder = $existing instanceof Folder ? $existing : $libraryFolder;
		} else {
			$examplesFolder = $libraryFolder->newFolder($examplesFolderName);
		}

		$mozartId = $this->findOrCreateEntity($libraryId, 'composer', 'Wolfgang Amadeus Mozart', $now);
		$salieriId = $this->findOrCreateEntity($libraryId, 'composer', 'Antonio Salieri', $now);
		$schumannId = $this->findOrCreateEntity($libraryId, 'composer', 'Robert Schumann', $now);
		$brahmsId = $this->findOrCreateEntity($libraryId, 'composer', 'Johannes Brahms', $now);
		$schubertId = $this->findOrCreateEntity($libraryId, 'composer', 'Franz Schubert', $now);
		$handelId = $this->findOrCreateEntity($libraryId, 'composer', 'George Frideric Handel', $now);

		// 1. work_composer_mismatch (auto-fixable: missing composer on song)
		$work1Id = $this->findOrCreateEntity($libraryId, 'work', '[Audit 1 - Auto-fix missing composer] Die Zauberflöte', $now);
		$this->workMetadataStore->setWorkMeta($libraryId, $work1Id, [
			'workType' => 'opera',
			'catalogNumber' => 'K. 620',
			'altTitles' => 'The Magic Flute',
			'composerIds' => [$mozartId],
		]);

		// 2. work_composer_mismatch (review-only: intentional guest/insertion composer)
		$work2Id = $this->findOrCreateEntity($libraryId, 'work', '[Audit 2 - Review guest composer] Le nozze di Figaro', $now);
		$this->workMetadataStore->setWorkMeta($libraryId, $work2Id, [
			'workType' => 'opera',
			'catalogNumber' => 'K. 492',
			'altTitles' => 'The Marriage of Figaro',
			'composerIds' => [$mozartId],
		]);

		// 3. work_mixed_composers (auto-fixable: multi-composer work mistakenly listing all composers)
		$work3Id = $this->findOrCreateEntity($libraryId, 'work', '[Audit 3 - Auto-fix mixed composers] F-A-E Sonata', $now);
		$this->workMetadataStore->setWorkMeta($libraryId, $work3Id, [
			'workType' => 'collection',
			'composerIds' => [$schumannId, $brahmsId],
		]);

		// 4. work_catalog_duplication (clear_song_duplicate: song repeats opus/catalog stored on work)
		$work4Id = $this->findOrCreateEntity($libraryId, 'work', '[Audit 4 - Auto-fix clear duplicate catalog] Winterreise', $now);
		$this->workMetadataStore->setWorkMeta($libraryId, $work4Id, [
			'workType' => 'song_cycle',
			'opus' => 'Op. 89',
			'catalogNumber' => 'D. 911',
			'composerIds' => [$schubertId],
		]);

		// 5. work_catalog_duplication (promote_to_work: uniform opus/catalog repeated across >= 2 songs, missing on work)
		$work5Id = $this->findOrCreateEntity($libraryId, 'work', '[Audit 5 - Auto-fix promote catalog to work] Die schöne Müllerin', $now);
		$this->workMetadataStore->setWorkMeta($libraryId, $work5Id, [
			'workType' => 'song_cycle',
			'opus' => '',
			'catalogNumber' => '',
			'composerIds' => [$schubertId],
		]);

		// 6. orphan_work_meta (auto-fixable: work_meta row pointing to nonexistent work ID)
		$orphanWorkId = 999999;
		$existingOrphan = $this->db->executeQuery(
			'SELECT id FROM *PREFIX*sheetmusic_work_meta WHERE library_id = ? AND work_id = ? LIMIT 1',
			[$libraryId, $orphanWorkId],
		)->fetchOne();
		if ($existingOrphan === false) {
			$this->db->executeStatement(
				'INSERT INTO *PREFIX*sheetmusic_work_meta (library_id, work_id, work_type, opus, catalog_number, alt_titles, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
				[$libraryId, $orphanWorkId, 'opera', 'Op. 99', '', '[Audit 6 - Orphan work metadata -> Auto-fix deletes]', $now],
			);
		}

		// 7. Clean valid control work (expected: 0 work integrity issues)
		$work7Id = $this->findOrCreateEntity($libraryId, 'work', '[Audit 7 - Valid clean work (0 issues expected)] Messiah', $now);
		$this->workMetadataStore->setWorkMeta($libraryId, $work7Id, [
			'workType' => 'oratorio',
			'catalogNumber' => 'HWV 56',
			'composerIds' => [$handelId],
		]);

		$songSpecs = [
			[
				'folderName' => 'Audit 1 - Missing Composer',
				'filename' => 'audit-1-missing-composer-vogelfaenger.pdf',
				'title' => '[Audit 1 - Expect auto-fix assigns Mozart] Der Vogelfänger bin ich ja',
				'subtitle' => 'Expected: Fixable work_composer_mismatch -> assigns Mozart',
				'composerIds' => [],
				'workId' => $work1Id,
				'partNumber' => 'Act I, No. 2',
				'opus' => '',
				'catalogNumber' => '',
			],
			[
				'folderName' => 'Audit 2 - Guest Composer',
				'filename' => 'audit-2-review-guest-composer-insertion-aria.pdf',
				'title' => '[Audit 2 - Expect review only, NOT auto-fixed] Insertion Aria',
				'subtitle' => 'Expected: Review-only work_composer_mismatch (Salieri in Mozart work)',
				'composerIds' => [$salieriId],
				'workId' => $work2Id,
				'partNumber' => 'Act II',
				'opus' => '',
				'catalogNumber' => '',
			],
			[
				'folderName' => 'Audit 3a - Mixed Composers Schumann',
				'filename' => 'audit-3-mixed-composers-intermezzo.pdf',
				'title' => '[Audit 3 - Expect keeps Schumann after work cleared] Intermezzo',
				'subtitle' => 'Expected: Fixable work_mixed_composers -> clears work default composers',
				'composerIds' => [$schumannId],
				'workId' => $work3Id,
				'partNumber' => 'II.',
				'opus' => '',
				'catalogNumber' => '',
			],
			[
				'folderName' => 'Audit 3b - Mixed Composers Brahms',
				'filename' => 'audit-3-mixed-composers-scherzo.pdf',
				'title' => '[Audit 3 - Expect keeps Brahms after work cleared] Scherzo in C minor',
				'subtitle' => 'Expected: Fixable work_mixed_composers -> keeps Brahms on song',
				'composerIds' => [$brahmsId],
				'workId' => $work3Id,
				'partNumber' => 'III.',
				'opus' => '',
				'catalogNumber' => '',
			],
			[
				'folderName' => 'Audit 4 - Clear Duplicate Catalog',
				'filename' => 'audit-4-clear-duplicate-catalog-gute-nacht.pdf',
				'title' => '[Audit 4 - Expect auto-fix clears Op. 89 & D. 911 from song] Gute Nacht',
				'subtitle' => 'Expected: Fixable work_catalog_duplication -> clears duplicate from song',
				'composerIds' => [$schubertId],
				'workId' => $work4Id,
				'partNumber' => 'No. 1',
				'opus' => 'Op. 89',
				'catalogNumber' => 'D. 911',
			],
			[
				'folderName' => 'Audit 5a - Promote Catalog 1',
				'filename' => 'audit-5-promote-catalog-das-wandern.pdf',
				'title' => '[Audit 5 - Expect auto-fix moves Op. 25 & D. 795 to work (1 of 2)] Das Wandern',
				'subtitle' => 'Expected: Fixable work_catalog_duplication -> promotes Op. 25 & D. 795 to work',
				'composerIds' => [$schubertId],
				'workId' => $work5Id,
				'partNumber' => 'No. 1',
				'opus' => 'Op. 25',
				'catalogNumber' => 'D. 795',
			],
			[
				'folderName' => 'Audit 5b - Promote Catalog 2',
				'filename' => 'audit-5-promote-catalog-wohin.pdf',
				'title' => '[Audit 5 - Expect auto-fix moves Op. 25 & D. 795 to work (2 of 2)] Wohin',
				'subtitle' => 'Expected: Fixable work_catalog_duplication -> promotes Op. 25 & D. 795 to work',
				'composerIds' => [$schubertId],
				'workId' => $work5Id,
				'partNumber' => 'No. 2',
				'opus' => 'Op. 25',
				'catalogNumber' => 'D. 795',
			],
			[
				'folderName' => 'Audit 7 - Valid Clean Work',
				'filename' => 'audit-7-clean-valid-hallelujah.pdf',
				'title' => '[Audit 7 - Expect clean, 0 audit issues] Hallelujah',
				'subtitle' => 'Expected: Valid control work -> 0 work integrity issues',
				'composerIds' => [$handelId],
				'workId' => $work7Id,
				'partNumber' => 'No. 44',
				'opus' => '',
				'catalogNumber' => '',
			],
		];

		$seededCount = 0;
		foreach ($songSpecs as $spec) {
			$songFolderName = $spec['folderName'];
			if ($examplesFolder->nodeExists($songFolderName)) {
				$existingSub = $examplesFolder->get($songFolderName);
				$songFolder = $existingSub instanceof Folder ? $existingSub : $examplesFolder;
			} else {
				$songFolder = $examplesFolder->newFolder($songFolderName);
			}

			$pdfBytes = $this->buildMultiPagePdf($spec['title'], 1, false, $spec['subtitle']);
			$filename = $spec['filename'];
			if ($songFolder->nodeExists($filename)) {
				$fileNode = $songFolder->get($filename);
				if ($fileNode instanceof \OCP\Files\File && ($force || $fileNode->getSize() === 0)) {
					$fileNode->putContent($pdfBytes);
				}
			} else {
				$fileNode = $songFolder->newFile($filename, $pdfBytes);
			}

			$song = $this->songMapper->findByTitle($libraryId, $spec['title']);
			if ($song === null) {
				$autoLinked = $this->songFileMapper->findByFileId($fileNode->getId());
				if (count($autoLinked) > 0) {
					$song = $this->songMapper->findById($autoLinked[0]->songId);
				}
			}
			if ($song === null) {
				$song = $this->songMapper->insert(new InternalSong(
					uuid: InternalEntity::generateUuid(),
					libraryId: $libraryId,
					title: $spec['title'],
					sortTitle: $spec['title'],
					opus: $spec['opus'] !== '' ? $spec['opus'] : null,
					catalogNumber: $spec['catalogNumber'] !== '' ? $spec['catalogNumber'] : null,
					createdAt: $now,
					updatedAt: $now,
					folderId: $songFolder->getId(),
				));
			} else {
				$song->title = $spec['title'];
				$song->sortTitle = $spec['title'];
				$song->opus = $spec['opus'] !== '' ? $spec['opus'] : null;
				$song->catalogNumber = $spec['catalogNumber'] !== '' ? $spec['catalogNumber'] : null;
				$song->folderId = $songFolder->getId();
				$song->updatedAt = $now;
				$song = $this->songMapper->update($song);
			}

			$songId = (int)$song->id;
			$existingFiles = $this->songFileMapper->findAllForSong($songId);
			if (count($existingFiles) === 0) {
				$this->songFileMapper->insert(new InternalSongFile(
					uuid: InternalEntity::generateUuid(),
					songId: $songId,
					fileId: $fileNode->getId(),
					pageOrder: '1-1',
					pageCount: 1,
					fileSize: strlen($pdfBytes),
					type: InternalSongFile::FILE_TYPE_PDF,
					createdAt: $now,
					updatedAt: $now,
				));
			}

			$this->entityMapper->setSongEntitiesForType($songId, 'composer', $spec['composerIds']);
			$this->entityMapper->setSongEntitiesForType(
				$songId,
				'work',
				[$spec['workId']],
				$spec['partNumber'] !== '' ? [$spec['workId'] => $spec['partNumber']] : [],
			);
			$seededCount++;
		}

		return $seededCount;
	}

	/**
	 * Build a minimal, valid multi-page PDF 1.4 document with visible page labels.
	 */
	private function buildMultiPagePdf(string $title, int $pageCount, bool $landscape = false, string $subtitle = ''): string {
		$objects = [];
		$pageIds = [];

		// 1: Catalog, 2: Pages, 3: Font (Helvetica)
		$objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
		$objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';

		$nextId = 4;
		$escapePdf = static fn (string $s): string => str_replace(['\\', '(', ')'], ['\\\\', '\\(', '\\)'], $s);
		$escapedTitle = $escapePdf($title);
		$escapedSubtitle = $escapePdf($subtitle);
		$mediaBox = $landscape ? '[0 0 792 612]' : '[0 0 612 792]';
		$startY = $landscape ? 540 : 720;

		for ($p = 1; $p <= $pageCount; $p++) {
			$pageObjId = $nextId++;
			$contentObjId = $nextId++;
			$pageIds[] = "{$pageObjId} 0 R";

			$subtitleOp = $escapedSubtitle !== ''
				? "\n0 -32 Td\n/F1 22 Tf\n({$escapedSubtitle}) Tj\n0 -32 Td"
				: "\n0 -42 Td";
			$stream = "BT\n/F1 24 Tf\n72 {$startY} Td\n({$escapedTitle}) Tj{$subtitleOp}\n/F1 18 Tf\n(Page {$p} of {$pageCount}) Tj\nET";
			$len = strlen($stream);

			$objects[$pageObjId] = "<< /Type /Page /Parent 2 0 R /MediaBox {$mediaBox} /Resources << /Font << /F1 3 0 R >> >> /Contents {$contentObjId} 0 R >>";
			$objects[$contentObjId] = "<< /Length {$len} >>\nstream\n{$stream}\nendstream";
		}

		$kidsStr = implode(' ', $pageIds);
		$objects[2] = "<< /Type /Pages /Kids [ {$kidsStr} ] /Count {$pageCount} >>";
		ksort($objects);

		$pdf = "%PDF-1.4\n";
		$offsets = [0];
		foreach ($objects as $id => $body) {
			$offsets[$id] = strlen($pdf);
			$pdf .= "{$id} 0 obj\n{$body}\nendobj\n";
		}

		$xrefOffset = strlen($pdf);
		$count = count($objects) + 1;
		$pdf .= "xref\n0 {$count}\n0000000000 65535 f \n";
		for ($i = 1; $i < $count; $i++) {
			$pdf .= sprintf("%010d 00000 n \n", $offsets[$i]);
		}
		$pdf .= "trailer\n<< /Size {$count} /Root 1 0 R >>\nstartxref\n{$xrefOffset}\n%%EOF\n";

		return $pdf;
	}

	/**
	 * @param array<string, mixed> $externalIds
	 * @param array<string, array<string, mixed>> $fileProvenanceMap
	 */
	private function persistSongProvenance(int $songId, array $externalIds, array $fileProvenanceMap): void {
		$sanitizedIds = SongProvenance::sanitizeExternalIds($externalIds);
		if ($sanitizedIds !== []) {
			$this->attributeMapper->setAttribute(
				$songId,
				SongProvenance::ATTR_EXTERNAL_IDS,
				json_encode($sanitizedIds, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
			);
		}
		$provMap = SongProvenance::sanitizeFileProvenanceMap($fileProvenanceMap);
		if ($provMap !== []) {
			$this->attributeMapper->setAttribute(
				$songId,
				SongProvenance::ATTR_FILE_PROVENANCE,
				json_encode($provMap, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
			);
		}
	}
}
