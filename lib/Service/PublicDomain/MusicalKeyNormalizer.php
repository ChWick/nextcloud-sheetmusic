<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Service\PublicDomain;

/**
 * Structured musical key parser, normalizer, and Circle-of-Fifths formatter.
 *
 * Every diatonic key is represented canonically by:
 *   - accidentals: int in [-7, +7] (negative = flats, positive = sharps, 0 = none)
 *   - mode: 'major' | 'minor' | 'dorian' | 'phrygian' | 'lydian' | 'mixolydian' | 'locrian'
 *
 * Non-diatonic / freeform keys (e.g. "Atonal", "Modal") use accidentals = null, mode = '', customLabel = '...'.
 */
final class MusicalKeyNormalizer {
	public const ALLOWED_MODES = ['major', 'minor', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'locrian'];

	/** @var array<string, int> */
	private const MODE_FIFTHS_OFFSET = [
		'lydian' => -1,
		'major' => 0,
		'mixolydian' => 1,
		'dorian' => 2,
		'minor' => 3,
		'phrygian' => 4,
		'locrian' => 5,
	];

	/** @var array<int, string> Line of fifths from Fb (-8) to B# (+12) */
	private const FIFTHS_TO_TONIC = [
		-8 => 'Fb',
		-7 => 'Cb',
		-6 => 'Gb',
		-5 => 'Db',
		-4 => 'Ab',
		-3 => 'Eb',
		-2 => 'Bb',
		-1 => 'F',
		0 => 'C',
		1 => 'G',
		2 => 'D',
		3 => 'A',
		4 => 'E',
		5 => 'B',
		6 => 'F#',
		7 => 'C#',
		8 => 'G#',
		9 => 'D#',
		10 => 'A#',
		11 => 'E#',
		12 => 'B#',
	];

	/** @var array<string, int> Canonical tonic -> line-of-fifths index */
	private const TONIC_TO_FIFTHS = [
		'Fb' => -8,
		'Cb' => -7,
		'Gb' => -6,
		'Db' => -5,
		'Ab' => -4,
		'Eb' => -3,
		'Bb' => -2,
		'F' => -1,
		'C' => 0,
		'G' => 1,
		'D' => 2,
		'A' => 3,
		'E' => 4,
		'B' => 5,
		'F#' => 6,
		'C#' => 7,
		'G#' => 8,
		'D#' => 9,
		'A#' => 10,
		'E#' => 11,
		'B#' => 12,
	];

	/** @var array<string, string> German note names (lowercase) -> English tonic */
	private const GERMAN_TONICS = [
		'ces' => 'Cb',
		'ges' => 'Gb',
		'des' => 'Db',
		'as' => 'Ab',
		'aes' => 'Ab',
		'es' => 'Eb',
		'ees' => 'Eb',
		'b' => 'Bb',
		'f' => 'F',
		'c' => 'C',
		'g' => 'G',
		'd' => 'D',
		'a' => 'A',
		'e' => 'E',
		'h' => 'B',
		'fis' => 'F#',
		'cis' => 'C#',
		'gis' => 'G#',
		'dis' => 'D#',
		'ais' => 'A#',
		'eis' => 'E#',
		'his' => 'B#',
		'fes' => 'Fb',
	];

	/** @var array<string, string> */
	private const MODE_DISPLAY_NAMES = [
		'dorian' => 'Dorian',
		'phrygian' => 'Phrygian',
		'lydian' => 'Lydian',
		'mixolydian' => 'Mixolydian',
		'locrian' => 'Locrian',
	];

	public static function sanitizeMode(string $mode): string {
		$lower = strtolower(trim($mode));
		return in_array($lower, self::ALLOWED_MODES, true) ? $lower : '';
	}

	/**
	 * Formats a structured key into its canonical storage/display string
	 * (e.g. "C", "Am", "Bb", "F#m", "D Dorian", "E Phrygian", or customLabel).
	 */
	public static function formatCanonical(?int $accidentals, string $mode, string $customLabel = ''): string {
		if ($accidentals === null) {
			return trim($customLabel);
		}
		$clamped = max(-7, min(7, $accidentals));
		$normMode = self::sanitizeMode($mode);
		if ($normMode === '') {
			$normMode = 'major';
		}
		$fifthIndex = $clamped + (self::MODE_FIFTHS_OFFSET[$normMode] ?? 0);
		$tonic = self::FIFTHS_TO_TONIC[$fifthIndex] ?? 'C';
		if ($normMode === 'major') {
			return $tonic;
		}
		if ($normMode === 'minor') {
			return $tonic . 'm';
		}
		return $tonic . ' ' . (self::MODE_DISPLAY_NAMES[$normMode] ?? ucfirst($normMode));
	}

	/**
	 * Parses any musical key string (English, German, IMSLP template, accidental shorthand, or freeform)
	 * into its canonical structured representation.
	 *
	 * @return array{accidentals: ?int, mode: string, customLabel: string, canonicalName: string}
	 */
	public static function parse(string $raw): array {
		$trimmed = trim($raw);
		if ($trimmed === '') {
			return ['accidentals' => null, 'mode' => '', 'customLabel' => '', 'canonicalName' => ''];
		}

		// IMSLP wiki template: {{Key|c#}} (lowercase = minor, uppercase = major), {{K|Eb}}
		if (preg_match('/\{\{(?:Key|K)\|([^}|]+)\}\}/i', $trimmed, $m) === 1) {
			$token = trim($m[1]);
			if ($token !== '' && preg_match('/^([a-gA-G])([#b♯♭]?)$/', $token, $tm) === 1) {
				$isMinor = ctype_lower($tm[1]);
				$tonic = strtoupper($tm[1]) . self::normalizeAccidental($tm[2]);
				return self::fromTonicAndMode($tonic, $isMinor ? 'minor' : 'major', $trimmed);
			}
		}

		// Strip surrounding wiki markup if any
		$clean = (string)preg_replace('/\[\[[^|\]]+\|([^\]]+)\]\]/', '$1', $trimmed);
		$clean = (string)preg_replace('/\[\[([^\]]+)\]\]/', '$1', $clean);
		$clean = trim(strip_tags($clean));
		if ($clean === '') {
			return ['accidentals' => null, 'mode' => '', 'customLabel' => '', 'canonicalName' => ''];
		}

		// Accidental shorthand: "3b", "2#", "3♭ minor", "0 dorian", "1# lydian"
		if (preg_match('/^([0-7])\s*([#b♯♭♮]?)(?:\s+(major|maj\.?|dur|minor|min\.?|moll|m|dorian|dorisch|phrygian|phrygisch|lydian|lydisch|mixolydian|mixolydisch|locrian|lokrisch))?$/iu', $clean, $am) === 1) {
			$count = (int)$am[1];
			$sym = $am[2];
			if ($count === 0 || $sym !== '') {
				$acc = match ($sym) {
					'b', '♭' => -$count,
					'#', '♯' => $count,
					default => 0,
				};
				$mode = isset($am[3]) && $am[3] !== '' ? self::parseModeToken($am[3]) : 'major';
				if ($mode !== '') {
					return self::fromAccidentalsAndMode($acc, $mode);
				}
			}
		}

		// Compact English form: "C", "Cm", "C#m", "Eb", "F#m", "Bb"
		if (preg_match('/^([A-G])([#b♯♭]?)(m?)$/', $clean, $m) === 1) {
			$tonic = $m[1] . self::normalizeAccidental($m[2]);
			$mode = $m[3] === 'm' ? 'minor' : 'major';
			return self::fromTonicAndMode($tonic, $mode, $clean);
		}

		// German forms with explicit Dur / Moll / church mode: "B-Dur", "H-Dur", "fis-Moll", "g-moll", "d-Dorisch", "es-Dur", "H minor"
		if (preg_match('/^(ces|ges|des|aes|ees|fis|cis|gis|dis|ais|eis|his|fes|as|es|[a-h])\s*(?:-|–|\s)?\s*(dur|moll|dorisch|phrygisch|lydisch|mixolydisch|lokrisch)$/iu', $clean, $gm) === 1) {
			$tonic = self::GERMAN_TONICS[strtolower($gm[1])] ?? null;
			$mode = self::parseModeToken($gm[2]);
			if ($tonic !== null && $mode !== '') {
				return self::fromTonicAndMode($tonic, $mode, $clean);
			}
		}

		// Verbose English / mixed forms: "F minor", "C-sharp minor", "E-flat major", "D Dorian", "F# Phrygian", "Bb Lydian"
		$pattern = '/^([a-gA-G])\s*(?:(?:-|–)?\s*(sharp|flat|#|b|♯|♭))?\s*(?:-|–|\s)\s*(minor|min\.?|moll|major|maj\.?|dur|dorian|dorisch|phrygian|phrygisch|lydian|lydisch|mixolydian|mixolydisch|locrian|lokrisch|m)$/iu';
		if (preg_match($pattern, $clean, $vm) === 1) {
			$tonic = strtoupper($vm[1]) . self::normalizeAccidental($vm[2] ?? '');
			$mode = self::parseModeToken($vm[3]);
			if ($mode !== '') {
				return self::fromTonicAndMode($tonic, $mode, $clean);
			}
		}

		// Freeform / non-diatonic fallback (e.g. "Atonal", "Modal", "Chromatic")
		return [
			'accidentals' => null,
			'mode' => '',
			'customLabel' => $clean,
			'canonicalName' => $clean,
		];
	}

	public static function normalize(string $raw): string {
		return self::parse($raw)['canonicalName'];
	}

	/**
	 * Circle-of-fifths comparator: 0 -> sharps (1..7) -> flats (1..7) -> custom, then mode order.
	 *
	 * @param array{accidentals: ?int, mode: string, customLabel?: string, name?: string} $a
	 * @param array{accidentals: ?int, mode: string, customLabel?: string, name?: string} $b
	 */
	public static function compareStructured(array $a, array $b): int {
		$rankA = self::signatureSortRank($a['accidentals']);
		$rankB = self::signatureSortRank($b['accidentals']);
		if ($rankA !== $rankB) {
			return $rankA <=> $rankB;
		}
		$modeOrder = array_flip(self::ALLOWED_MODES);
		$mA = $modeOrder[$a['mode']] ?? 99;
		$mB = $modeOrder[$b['mode']] ?? 99;
		if ($mA !== $mB) {
			return $mA <=> $mB;
		}
		$labelA = (string)($a['customLabel'] ?? $a['name'] ?? '');
		$labelB = (string)($b['customLabel'] ?? $b['name'] ?? '');
		return strnatcasecmp($labelA, $labelB);
	}

	private static function signatureSortRank(?int $acc): int {
		if ($acc === null) {
			return 100;
		}
		if ($acc === 0) {
			return 0;
		}
		return $acc > 0 ? $acc : (10 + abs($acc));
	}

	/**
	 * @return array{accidentals: int, mode: string, customLabel: string, canonicalName: string}
	 */
	private static function fromAccidentalsAndMode(int $accidentals, string $mode): array {
		$clamped = max(-7, min(7, $accidentals));
		$normMode = self::sanitizeMode($mode) ?: 'major';
		return [
			'accidentals' => $clamped,
			'mode' => $normMode,
			'customLabel' => '',
			'canonicalName' => self::formatCanonical($clamped, $normMode),
		];
	}

	/**
	 * @return array{accidentals: ?int, mode: string, customLabel: string, canonicalName: string}
	 */
	private static function fromTonicAndMode(string $tonic, string $mode, string $fallback): array {
		$fifths = self::TONIC_TO_FIFTHS[$tonic] ?? null;
		$offset = self::MODE_FIFTHS_OFFSET[$mode] ?? null;
		if ($fifths === null || $offset === null) {
			return [
				'accidentals' => null,
				'mode' => '',
				'customLabel' => $fallback,
				'canonicalName' => $fallback,
			];
		}
		$acc = $fifths - $offset;
		// Enharmonically respell out-of-range keys (e.g. Gb minor -> F# minor)
		if ($acc < -7) {
			$acc += 12;
		} elseif ($acc > 7) {
			$acc -= 12;
		}
		return self::fromAccidentalsAndMode($acc, $mode);
	}

	private static function parseModeToken(string $raw): string {
		return match (strtolower(rtrim(trim($raw), '.'))) {
			'major', 'maj', 'dur' => 'major',
			'minor', 'min', 'moll', 'm' => 'minor',
			'dorian', 'dorisch' => 'dorian',
			'phrygian', 'phrygisch' => 'phrygian',
			'lydian', 'lydisch' => 'lydian',
			'mixolydian', 'mixolydisch' => 'mixolydian',
			'locrian', 'lokrisch' => 'locrian',
			default => '',
		};
	}

	private static function normalizeAccidental(string $raw): string {
		return match (strtolower(trim($raw))) {
			'#', '♯', 'sharp' => '#',
			'b', '♭', 'flat' => 'b',
			default => '',
		};
	}
}
