<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace Util;

use OCA\SheetMusic\Db\InternalEntity;
use OCA\SheetMusic\Db\InternalSongFile;
use OCA\SheetMusic\Util\SongFileClassifier;
use PHPUnit\Framework\TestCase;

final class SongFileClassifierTest extends TestCase {
	public function testClassifyPathMapsScoreAudioMidiSourceAndSupplementalExtensions(): void {
		$pdf = SongFileClassifier::classifyPath('Soprano.pdf');
		self::assertSame(InternalSongFile::FILE_TYPE_PDF, $pdf['type']);
		self::assertSame(InternalSongFile::CATEGORY_SCORE, $pdf['category']);
		self::assertNull($pdf['audioRole']);

		$chordPro = SongFileClassifier::classifyPath('Lead Sheet.cho');
		self::assertSame(InternalSongFile::FILE_TYPE_TEXT, $chordPro['type']);
		self::assertSame(InternalSongFile::CATEGORY_SCORE, $chordPro['category']);

		$musicXml = SongFileClassifier::classifyPath('Full Score.mxl');
		self::assertSame(InternalSongFile::FILE_TYPE_ABC, $musicXml['type']);
		self::assertSame(InternalSongFile::CATEGORY_SCORE, $musicXml['category']);

		foreach (['Score.mxml', 'Piece.mscz', 'Draft.mscx', 'Solo.gp5', 'Riff.gtp', 'Tab.ptb'] as $notationPath) {
			$classified = SongFileClassifier::classifyPath($notationPath);
			self::assertSame(InternalSongFile::FILE_TYPE_ABC, $classified['type'], $notationPath);
			self::assertSame(InternalSongFile::CATEGORY_SCORE, $classified['category'], $notationPath);
			self::assertNull($classified['audioRole'], $notationPath);
		}

		$midi = SongFileClassifier::classifyPath('Arrangement.mid');
		self::assertSame(InternalSongFile::FILE_TYPE_MIDI, $midi['type']);
		self::assertSame(InternalSongFile::CATEGORY_AUDIO, $midi['category']);
		self::assertSame(InternalSongFile::AUDIO_ROLE_MIDI, $midi['audioRole']);

		$karaoke = SongFileClassifier::classifyPath('Song - Karaoke Backing.mp3');
		self::assertSame(InternalSongFile::FILE_TYPE_AUDIO, $karaoke['type']);
		self::assertSame(InternalSongFile::CATEGORY_AUDIO, $karaoke['category']);
		self::assertSame(InternalSongFile::AUDIO_ROLE_BACKING, $karaoke['audioRole']);

		$stem = SongFileClassifier::classifyPath('Alto Stem.wav');
		self::assertSame(InternalSongFile::FILE_TYPE_AUDIO, $stem['type']);
		self::assertSame(InternalSongFile::AUDIO_ROLE_STEM, $stem['audioRole']);

		$fullMix = SongFileClassifier::classifyPath('Recording.flac');
		self::assertSame(InternalSongFile::FILE_TYPE_AUDIO, $fullMix['type']);
		self::assertSame(InternalSongFile::AUDIO_ROLE_FULL_MIX, $fullMix['audioRole']);

		$webmTake = SongFileClassifier::classifyPath('Symphony - Rehearsal Take 2026-12-20.webm');
		self::assertSame(InternalSongFile::FILE_TYPE_AUDIO, $webmTake['type']);
		self::assertSame(InternalSongFile::CATEGORY_AUDIO, $webmTake['category']);
		self::assertSame(InternalSongFile::AUDIO_ROLE_PRACTICE, $webmTake['audioRole']);

		$sib = SongFileClassifier::classifyPath('Master Score.sib');
		self::assertSame(InternalSongFile::FILE_TYPE_SOURCE, $sib['type']);
		self::assertSame(InternalSongFile::CATEGORY_SOURCE, $sib['category']);
		self::assertNull($sib['audioRole']);

		$musx = SongFileClassifier::classifyPath('Master Finale.musx');
		self::assertSame(InternalSongFile::FILE_TYPE_SOURCE, $musx['type']);
		self::assertSame(InternalSongFile::CATEGORY_SOURCE, $musx['category']);

		$docx = SongFileClassifier::classifyPath('Stage Plot.docx');
		self::assertSame(InternalSongFile::FILE_TYPE_OTHER, $docx['type']);
		self::assertSame(InternalSongFile::CATEGORY_SUPPLEMENTAL, $docx['category']);
	}

	public function testMatchExistingVoicesMatchesLongestFirstAndSupportsMultiVoiceFiles(): void {
		$voices = [
			new InternalEntity(id: 1, uuid: 'v1', libraryId: 1, type: 'voice', name: 'Trumpet'),
			new InternalEntity(id: 2, uuid: 'v2', libraryId: 1, type: 'voice', name: 'Trumpet 1'),
			new InternalEntity(id: 3, uuid: 'v3', libraryId: 1, type: 'voice', name: 'Soprano'),
			new InternalEntity(id: 4, uuid: 'v4', libraryId: 1, type: 'voice', name: 'Alto'),
			new InternalEntity(id: 5, uuid: 'v5', libraryId: 1, type: 'voice', name: 'Deleted', deletedAt: 12345),
		];

		// Longest match wins without double-matching shorter prefix
		self::assertSame([2], SongFileClassifier::matchExistingVoices('01 - Trumpet 1.pdf', $voices));

		// Multi-voice file matches both voices
		$multi = SongFileClassifier::matchExistingVoices('Choir - Soprano + Alto.pdf', $voices);
		self::assertSame([3, 4], $multi);

		// Unknown filenames never invent voices (Global = [])
		self::assertSame([], SongFileClassifier::matchExistingVoices('Full Score Final_v2.sib', $voices));
		self::assertSame([], SongFileClassifier::matchExistingVoices('Deleted.pdf', $voices));
	}
}
