<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Service\PublicDomain;

/**
 * Canonical parser, formatter, and musical comparator for time signatures.
 *
 * Structured representation:
 *   - numerator: 1..32 (null for freeform / unmeasured time like "Free")
 *   - denominator: 1 | 2 | 4 | 8 | 16 | 32 (null for freeform)
 *   - symbol: '' | 'common' (C = 4/4) | 'cut' (¢ = 2/2) | 'free'
 *   - customLabel: optional additive/freeform display label (e.g. "3+2+2/8", "Free time")
 *   - canonicalName: normalized string (e.g. "4/4", "6/8", "C", "¢", "3+2+2/8", "Free")
 */
class TimeSignatureNormalizer {
	public const VALID_DENOMINATORS = [1, 2, 4, 8, 16, 32];
	public const VALID_SYMBOLS = ['', 'common', 'cut', 'free'];

	public static function sanitizeSymbol(string $symbol): string {
		$lower = strtolower(trim($symbol));
		return in_array($lower, self::VALID_SYMBOLS, true) ? $lower : '';
	}

	public static function sanitizeDenominator(?int $denominator): ?int {
		if ($denominator === null) {
			return null;
		}
		return in_array($denominator, self::VALID_DENOMINATORS, true) ? $denominator : null;
	}

	public static function formatCanonical(
		?int $numerator,
		?int $denominator,
		string $symbol = '',
		string $customLabel = '',
	): string {
		$cleanCustom = trim($customLabel);
		$cleanSymbol = self::sanitizeSymbol($symbol);

		if ($cleanSymbol === 'common') {
			return 'C';
		}
		if ($cleanSymbol === 'cut') {
			return '¢';
		}
		if ($cleanCustom !== '') {
			return $cleanCustom;
		}
		if ($cleanSymbol === 'free') {
			return 'Free';
		}
		if ($numerator !== null && $denominator !== null && $numerator >= 1 && $numerator <= 32 && in_array($denominator, self::VALID_DENOMINATORS, true)) {
			return $numerator . '/' . $denominator;
		}
		return '';
	}

	/**
	 * Parses a raw time signature string into structured fields.
	 *
	 * @return array{numerator: ?int, denominator: ?int, symbol: string, customLabel: string, canonicalName: string}
	 */
	public static function parse(string $raw): array {
		$trimmed = trim(preg_replace('/\s+/', ' ', $raw) ?? $raw);
		if ($trimmed === '') {
			return [
				'numerator' => null,
				'denominator' => null,
				'symbol' => '',
				'customLabel' => '',
				'canonicalName' => '',
			];
		}

		$lower = strtolower($trimmed);

		// Common time (C / 𝄴)
		if (in_array($lower, ['c', '𝄴', 'common', 'common time'], true)) {
			return [
				'numerator' => 4,
				'denominator' => 4,
				'symbol' => 'common',
				'customLabel' => '',
				'canonicalName' => 'C',
			];
		}

		// Cut time / Alla breve (¢ / C| / 𝄵)
		if (in_array($lower, ['c|', 'c/', '¢', '𝄵', 'cut', 'cut time', 'alla breve', 'allabreve'], true)) {
			return [
				'numerator' => 2,
				'denominator' => 2,
				'symbol' => 'cut',
				'customLabel' => '',
				'canonicalName' => '¢',
			];
		}

		// Free / unmeasured time
		if (in_array($lower, ['free', 'free time', 'senza misura', 'ad lib', 'ad lib.', 'rubato', 'unmeasured', 'frei'], true)) {
			$label = $lower === 'free' || $lower === 'free time' ? 'Free' : mb_substr($trimmed, 0, 128);
			return [
				'numerator' => null,
				'denominator' => null,
				'symbol' => 'free',
				'customLabel' => $label === 'Free' ? '' : $label,
				'canonicalName' => $label,
			];
		}

		// Additive meters like "3+2+2/8" or "2+3/8"
		if (preg_match('/^(\d{1,2}(?:\s*\+\s*\d{1,2})+)\s*\/\s*(\d{1,2})$/', $trimmed, $m)) {
			$parts = array_map('intval', preg_split('/\s*\+\s*/', $m[1]) ?: []);
			$sum = array_sum($parts);
			$den = self::sanitizeDenominator((int)$m[2]);
			if ($sum >= 1 && $sum <= 32 && $den !== null) {
				$canonical = implode('+', $parts) . '/' . $den;
				return [
					'numerator' => $sum,
					'denominator' => $den,
					'symbol' => '',
					'customLabel' => $canonical,
					'canonicalName' => $canonical,
				];
			}
		}

		// Standard fraction like "4/4", "6/8", "12/8", "3/2"
		if (preg_match('/^(\d{1,2})\s*\/\s*(\d{1,2})$/', $trimmed, $m)) {
			$num = (int)$m[1];
			$den = self::sanitizeDenominator((int)$m[2]);
			if ($num >= 1 && $num <= 32 && $den !== null) {
				return [
					'numerator' => $num,
					'denominator' => $den,
					'symbol' => '',
					'customLabel' => '',
					'canonicalName' => $num . '/' . $den,
				];
			}
		}

		// Freeform fallback
		$label = mb_substr($trimmed, 0, 128);
		return [
			'numerator' => null,
			'denominator' => null,
			'symbol' => '',
			'customLabel' => $label,
			'canonicalName' => $label,
		];
	}

	public static function normalize(string $raw): string {
		return self::parse($raw)['canonicalName'];
	}

	/**
	 * Musically orders two structured time signatures:
	 *   4-beat family (2/4, 3/4, 4/4, C, 5/4) -> 2-beat family (2/2, ¢, 3/2) ->
	 *   8-beat family (3/8, 6/8, 7/8, 9/8, 12/8) -> 16/32/1 -> Free/custom.
	 *
	 * @param array{numerator: ?int, denominator: ?int, symbol: string, customLabel: string, name: string} $a
	 * @param array{numerator: ?int, denominator: ?int, symbol: string, customLabel: string, name: string} $b
	 */
	public static function compareStructured(array $a, array $b): int {
		$denRankA = self::denominatorSortRank($a['denominator']);
		$denRankB = self::denominatorSortRank($b['denominator']);
		if ($denRankA !== $denRankB) {
			return $denRankA <=> $denRankB;
		}
		$numA = $a['numerator'] ?? 999;
		$numB = $b['numerator'] ?? 999;
		if ($numA !== $numB) {
			return $numA <=> $numB;
		}
		$symRankA = $a['symbol'] === '' ? 0 : 1;
		$symRankB = $b['symbol'] === '' ? 0 : 1;
		if ($symRankA !== $symRankB) {
			return $symRankA <=> $symRankB;
		}
		return strnatcasecmp($a['name'], $b['name']);
	}

	private static function denominatorSortRank(?int $den): int {
		return match ($den) {
			4 => 0,
			2 => 1,
			8 => 2,
			16 => 3,
			32 => 4,
			1 => 5,
			default => 100,
		};
	}
}
