<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Util;

/**
 * Sanitizes and serializes audio-synced page-turn cue maps stored on songs.
 *
 * Shape: `{ [sourceKey: string]: Array<{ time: number, page: number }> }`
 * where `sourceKey` is an audio/MIDI file ID string or `'stems'`,
 * `time` is seconds (>= 0, rounded to 0.1s), and `page` is 1-indexed (>= 1).
 */
final class SongAudioPageTurnCues {
	public const ATTR_AUDIO_PAGE_TURN_CUES = 'audio_page_turn_cues';

	private const MAX_SOURCES = 25;
	private const MAX_CUES_PER_SOURCE = 500;
	private const MAX_SOURCE_KEY_LENGTH = 64;

	/**
	 * Sanitize an incoming cue map.
	 *
	 * @param array<mixed> $rawMap
	 * @return array<string, list<array{time: float, page: int}>>
	 */
	public static function sanitizeMap(array $rawMap): array {
		$cleanMap = [];

		foreach ($rawMap as $rawKey => $rawList) {
			if (count($cleanMap) >= self::MAX_SOURCES) {
				break;
			}
			$key = trim((string)$rawKey);
			if ($key === '' || strlen($key) > self::MAX_SOURCE_KEY_LENGTH || !is_array($rawList)) {
				continue;
			}

			$cues = [];
			foreach ($rawList as $item) {
				if (count($cues) >= self::MAX_CUES_PER_SOURCE) {
					break;
				}
				if (!is_array($item)) {
					continue;
				}
				if (!isset($item['time'], $item['page'])) {
					continue;
				}
				if (!is_numeric($item['time']) || !is_numeric($item['page'])) {
					continue;
				}
				$time = round(max(0.0, (float)$item['time']), 2);
				$page = (int)$item['page'];
				if (!is_finite($time) || $page < 1) {
					continue;
				}
				$cues[] = [
					'time' => $time,
					'page' => $page,
				];
			}

			if ($cues === []) {
				continue;
			}

			usort($cues, static function (array $a, array $b): int {
				$cmp = $a['time'] <=> $b['time'];
				return $cmp !== 0 ? $cmp : ($a['page'] <=> $b['page']);
			});

			// Deduplicate consecutive cues with identical timestamps (keep last)
			$deduped = [];
			foreach ($cues as $cue) {
				$count = count($deduped);
				if ($count > 0 && abs($deduped[$count - 1]['time'] - $cue['time']) < 0.01) {
					$deduped[$count - 1] = $cue;
				} else {
					$deduped[] = $cue;
				}
			}

			$cleanMap[$key] = $deduped;
		}

		return $cleanMap;
	}

	/**
	 * Decode a stored JSON attribute string into a sanitized cue map.
	 *
	 * @return array<string, list<array{time: float, page: int}>>
	 */
	public static function decodeJson(?string $json): array {
		if ($json === null || trim($json) === '') {
			return [];
		}
		$decoded = json_decode($json, true);
		if (!is_array($decoded)) {
			return [];
		}
		return self::sanitizeMap($decoded);
	}
}
