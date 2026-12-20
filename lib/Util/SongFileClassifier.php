<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Util;

use OCA\SheetMusic\Db\InternalEntity;
use OCA\SheetMusic\Db\InternalSongFile;

final class SongFileClassifier {
	/**
	 * Classify a file path or filename into its file type constant, category, and optional audio role.
	 *
	 * @return array{type: int, category: string, audioRole: ?string}
	 */
	public static function classifyPath(string $path): array {
		$extension = strtolower(pathinfo($path, PATHINFO_EXTENSION));

		return match ($extension) {
			'pdf' => [
				'type' => InternalSongFile::FILE_TYPE_PDF,
				'category' => InternalSongFile::CATEGORY_SCORE,
				'audioRole' => null,
			],
			'jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'svg', 'tif', 'tiff' => [
				'type' => InternalSongFile::FILE_TYPE_IMAGE,
				'category' => InternalSongFile::CATEGORY_SCORE,
				'audioRole' => null,
			],
			'txt', 'text', 'md', 'markdown', 'cho', 'chopro', 'chordpro', 'crd', 'pro' => [
				'type' => InternalSongFile::FILE_TYPE_TEXT,
				'category' => InternalSongFile::CATEGORY_SCORE,
				'audioRole' => null,
			],
			'abc', 'musicxml', 'mxl', 'mxml', 'xml', 'mscz', 'mscx', 'gp', 'gp3', 'gp4', 'gp5', 'gpx', 'gtp', 'ptb' => [
				'type' => InternalSongFile::FILE_TYPE_ABC,
				'category' => InternalSongFile::CATEGORY_SCORE,
				'audioRole' => null,
			],
			'mid', 'midi', 'kar' => [
				'type' => InternalSongFile::FILE_TYPE_MIDI,
				'category' => InternalSongFile::CATEGORY_AUDIO,
				'audioRole' => InternalSongFile::AUDIO_ROLE_MIDI,
			],
			'mp3', 'm4a', 'aac', 'ogg', 'oga', 'opus', 'flac', 'wav', 'weba', 'webm' => [
				'type' => InternalSongFile::FILE_TYPE_AUDIO,
				'category' => InternalSongFile::CATEGORY_AUDIO,
				'audioRole' => self::inferAudioRoleFromFilename($path),
			],
			'sib', 'musx', 'mus', 'dorico', 'tg', 'ly' => [
				'type' => InternalSongFile::FILE_TYPE_SOURCE,
				'category' => InternalSongFile::CATEGORY_SOURCE,
				'audioRole' => null,
			],
			default => [
				'type' => InternalSongFile::FILE_TYPE_OTHER,
				'category' => InternalSongFile::CATEGORY_SUPPLEMENTAL,
				'audioRole' => null,
			],
		};
	}

	/**
	 * Infer a default audio role from common backing/stem/practice keywords in a filename.
	 */
	public static function inferAudioRoleFromFilename(string $path): string {
		$stem = mb_strtolower((string)pathinfo($path, PATHINFO_FILENAME));
		$normalized = self::normalizeTokens($stem);

		$backingKeywords = [
			'karaoke',
			'backing',
			'minus one',
			'minus',
			'playback',
			'accompaniment',
			'instrumental',
			'playalong',
			'play along',
		];
		foreach ($backingKeywords as $kw) {
			if (self::containsPhrase($normalized, $kw)) {
				return InternalSongFile::AUDIO_ROLE_BACKING;
			}
		}

		if (self::containsPhrase($normalized, 'stem')) {
			return InternalSongFile::AUDIO_ROLE_STEM;
		}

		$practiceKeywords = ['click', 'practice', 'slow', 'guide', 'rehearsal'];
		foreach ($practiceKeywords as $kw) {
			if (self::containsPhrase($normalized, $kw)) {
				return InternalSongFile::AUDIO_ROLE_PRACTICE;
			}
		}

		return InternalSongFile::AUDIO_ROLE_FULL_MIX;
	}

	/**
	 * Conservatively match filename tokens ONLY against already-existing library Voice entities.
	 * Never creates new voices. Longest voice names are matched first so "Trumpet 1" does not
	 * falsely match a shorter "Trumpet" entity at the same token position.
	 *
	 * @param list<InternalEntity> $existingVoices
	 * @return list<int>
	 */
	public static function matchExistingVoices(string $filename, array $existingVoices): array {
		if ($existingVoices === []) {
			return [];
		}

		$stem = (string)pathinfo($filename, PATHINFO_FILENAME);
		$haystack = ' ' . self::normalizeTokens(mb_strtolower($stem)) . ' ';
		if (trim($haystack) === '') {
			return [];
		}

		$candidates = [];
		foreach ($existingVoices as $voice) {
			if ($voice->id === null || $voice->deletedAt !== null) {
				continue;
			}
			$normName = self::normalizeTokens(mb_strtolower($voice->name));
			if ($normName === '') {
				continue;
			}
			$candidates[] = [
				'id' => (int)$voice->id,
				'needle' => $normName,
				'length' => mb_strlen($normName),
			];
		}

		if ($candidates === []) {
			return [];
		}

		// Longest voice names first (e.g. "Trumpet 1" before "Trumpet")
		usort(
			$candidates,
			static fn (array $a, array $b): int => $b['length'] <=> $a['length'] ?: $a['id'] <=> $b['id'],
		);

		$matchedIds = [];
		foreach ($candidates as $candidate) {
			$pattern = '/(?<= )' . preg_quote($candidate['needle'], '/') . '(?= )/u';
			if (preg_match($pattern, $haystack) === 1) {
				$matchedIds[] = $candidate['id'];
				// Mask matched span so shorter prefix names don't double-match the same tokens
				$haystack = (string)preg_replace($pattern, ' ', $haystack);
			}
		}

		return array_values(array_unique($matchedIds));
	}

	private static function normalizeTokens(string $value): string {
		$replaced = preg_replace('/[\-\_\.\(\)\[\]\{\}\,\+\&\/\\\\;:]+/u', ' ', $value);
		$collapsed = preg_replace('/\s+/u', ' ', (string)$replaced);
		return trim((string)$collapsed);
	}

	private static function containsPhrase(string $normalizedHaystack, string $phrase): bool {
		if ($normalizedHaystack === '') {
			return false;
		}
		$padded = ' ' . $normalizedHaystack . ' ';
		return str_contains($padded, ' ' . $phrase . ' ');
	}
}
