<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Service\PublicDomain;

/**
 * Normalizes musical key strings from IMSLP / Mutopia / user input into the
 * canonical SheetMusic / MobileSheets notation (e.g. "F minor" -> "Fm",
 * "C# minor" -> "C#m", "Eb major" -> "Eb", "{{Key|c#}}" -> "C#m", "{{Key|Bb}}" -> "Bb").
 */
final class MusicalKeyNormalizer {
	public static function normalize(string $raw): string {
		$trimmed = trim($raw);
		if ($trimmed === '') {
			return '';
		}

		// IMSLP wiki template: {{Key|c#}} (lowercase = minor, uppercase = major), {{K|Eb}}
		if (preg_match('/\{\{(?:Key|K)\|([^}|]+)\}\}/i', $trimmed, $m) === 1) {
			$token = trim($m[1]);
			if ($token !== '' && preg_match('/^([a-gA-G])([#b♯♭]?)$/', $token, $tm) === 1) {
				$isMinor = ctype_lower($tm[1]);
				$note = strtoupper($tm[1]);
				$acc = self::normalizeAccidental($tm[2]);
				return $note . $acc . ($isMinor ? 'm' : '');
			}
		}

		// Strip surrounding wiki markup if any
		$clean = (string)preg_replace('/\[\[[^|\]]+\|([^\]]+)\]\]/', '$1', $trimmed);
		$clean = (string)preg_replace('/\[\[([^\]]+)\]\]/', '$1', $clean);
		$clean = trim(strip_tags($clean));

		// Already canonical: "C", "Cm", "C#m", "Eb", "F#m", "Bb"
		if (preg_match('/^([A-G])([#b♯♭]?)(m?)$/', $clean, $m) === 1) {
			return $m[1] . self::normalizeAccidental($m[2]) . $m[3];
		}

		// Verbose forms: "F minor", "C-sharp minor", "E-flat major", "B♭ minor", "F♯ major", "C-Dur", "f-moll"
		$pattern = '/^([a-gA-G])\s*(?:(?:-|–)?\s*(sharp|flat|#|b|♯|♭))?\s*(?:(?:-|–)?\s*(minor|min\.?|moll|major|maj\.?|dur|m))$/i';
		if (preg_match($pattern, $clean, $m) === 1) {
			$note = strtoupper($m[1]);
			$acc = self::normalizeAccidental($m[2] ?? '');
			$mode = strtolower($m[3]);
			$isMinor = in_array($mode, ['minor', 'min', 'min.', 'moll', 'm'], true);
			return $note . $acc . ($isMinor ? 'm' : '');
		}

		return $clean;
	}

	private static function normalizeAccidental(string $raw): string {
		return match (strtolower(trim($raw))) {
			'#', '♯', 'sharp' => '#',
			'b', '♭', 'flat' => 'b',
			default => '',
		};
	}
}
