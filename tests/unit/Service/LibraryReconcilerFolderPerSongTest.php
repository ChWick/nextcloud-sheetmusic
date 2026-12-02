<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace Service;

use OCA\SheetMusic\Db\InternalSongFile;
use OCA\SheetMusic\Service\LibraryReconciler;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use TestSupport\RealMobileSheetsTestTrait;

final class LibraryReconcilerFolderPerSongTest extends TestCase {
	use RealMobileSheetsTestTrait;

	private LibraryReconciler $reconciler;

	protected function setUp(): void {
		parent::setUp();
		$this->setUpRealMobileSheetsEnvironment();
		$this->reconciler = new LibraryReconciler(
			$this->songMapper,
			$this->songFileMapper,
			$this->libraryMapper,
			$this->rootFolder,
			$this->userManager,
			new NullLogger(),
			$this->entityMapper,
			$this->bookmarkMapper,
		);
	}

	protected function tearDown(): void {
		$this->tearDownRealMobileSheetsEnvironment();
		parent::tearDown();
	}

	public function testReconcileGroupsSibeliusMultiVoiceAndPlaybackFilesInOneSongFolder(): void {
		$userFolder = $this->rootFolder->getUserFolder('admin');
		$folderName = 'ReconcileSib_' . bin2hex(random_bytes(4));
		$libFolder = $userFolder->newFolder($folderName);
		$this->createdUserNodes[] = $libFolder;

		$library = $this->createTestLibrary('/' . $folderName . '/lib.db', 'admin');
		$libId = (int)$library->id;

		// Pre-create known library voices
		$soprano = $this->insertTestEntity($libId, 'voice', 'Soprano');
		$alto = $this->insertTestEntity($libId, 'voice', 'Alto');

		// Simulate Nextcloud desktop sync dropping a dedicated song folder with mixed files
		$songFolder = $libFolder->newFolder('Ave Verum Corpus');
		$songFolder->newFile('Ave Verum.sib', 'SIBELIUS_BINARY');
		$songFolder->newFile('Full Score.pdf', "%PDF-1.4 full\n");
		$songFolder->newFile('Soprano.pdf', "%PDF-1.4 sop\n");
		$songFolder->newFile('Soprano + Alto.pdf', "%PDF-1.4 sa\n");
		$songFolder->newFile('Rehearsal Karaoke.mp3', 'MP3_BYTES');
		$songFolder->newFile('Voices.mid', 'MThd_MIDI');
		$songFolder->newFile('Program Notes.docx', 'DOCX_BYTES');

		$result = $this->reconciler->reconcile($library);
		self::assertSame(7, $result['indexed']);

		$songs = $this->songMapper->findAllForLibrary($libId);
		self::assertCount(1, $songs);
		$song = $songs[0];
		self::assertSame('Ave Verum Corpus', $song->title);
		self::assertSame((int)$songFolder->getId(), $song->folderId);

		$files = $this->songFileMapper->findAllForSong((int)$song->id);
		self::assertCount(7, $files);

		$byCategory = [];
		foreach ($files as $f) {
			$byCategory[$f->category][] = $f;
		}
		self::assertCount(1, $byCategory[InternalSongFile::CATEGORY_SOURCE]);
		self::assertCount(3, $byCategory[InternalSongFile::CATEGORY_SCORE]);
		self::assertCount(2, $byCategory[InternalSongFile::CATEGORY_AUDIO]);
		self::assertCount(1, $byCategory[InternalSongFile::CATEGORY_SUPPLEMENTAL]);

		// Verify conservative voice matching: Soprano.pdf -> [soprano], Soprano + Alto.pdf -> [soprano, alto], Full Score.pdf -> [] (Global)
		$voiceCounts = array_map(static fn (InternalSongFile $f): int => count($f->voiceIds), $byCategory[InternalSongFile::CATEGORY_SCORE]);
		sort($voiceCounts);
		self::assertSame([0, 1, 2], $voiceCounts);

		// No extra bogus voices were auto-created (ordered alphabetically by name: Alto, Soprano)
		$allVoices = $this->entityMapper->findAllForLibrary($libId, 'voice');
		self::assertCount(2, $allVoices);
		self::assertSame([$alto->id, $soprano->id], [$allVoices[0]->id, $allVoices[1]->id]);
	}

	public function testReconcileDoesNotCollapseParentComposerFolderContainingChildSongFolders(): void {
		$userFolder = $this->rootFolder->getUserFolder('admin');
		$folderName = 'ReconcileHier_' . bin2hex(random_bytes(4));
		$libFolder = $userFolder->newFolder($folderName);
		$this->createdUserNodes[] = $libFolder;

		$library = $this->createTestLibrary('/' . $folderName . '/lib.db', 'admin');
		$libId = (int)$library->id;

		$mozartFolder = $libFolder->newFolder('Mozart');
		$song1Folder = $mozartFolder->newFolder('Mozart - Requiem');
		$song1Folder->newFile('Soprano.pdf', "%PDF-1.4 req\n");
		$song2Folder = $mozartFolder->newFolder('Mozart - Ave Verum');
		$song2Folder->newFile('Alto.pdf', "%PDF-1.4 ave\n");

		$result = $this->reconciler->reconcile($library);
		self::assertSame(2, $result['indexed']);

		$songs = $this->songMapper->findAllForLibrary($libId);
		self::assertCount(2, $songs);
		$titles = array_map(static fn ($s): string => $s->title, $songs);
		sort($titles);
		self::assertSame(['Ave Verum', 'Requiem'], $titles);
	}
}
