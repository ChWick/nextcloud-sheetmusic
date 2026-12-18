<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Util;

/**
 * Sanitizes and serializes song-level canonical external IDs (IMSLP, Mutopia,
 * Wikidata, MusicBrainz, RISM) and per-file edition/license provenance stored
 * in `sheetmusic_song_attributes`.
 */
final class SongProvenance {
	public const ATTR_EXTERNAL_IDS = 'external_ids';
	public const ATTR_FILE_PROVENANCE = 'file_provenance';

	private const ALLOWED_EXTERNAL_ID_KEYS = [
		'imslp',
		'mutopia',
		'wikidata',
		'musicbrainz',
		'rism',
		'cpdl',
	];

	private const MAX_ID_VALUE_LENGTH = 256;
	private const MAX_TEXT_LENGTH = 200;
	private const MAX_URL_LENGTH = 2048;
	private const MAX_FILES = 200;

	/**
	 * Sanitize a song-level external IDs map (`{ imslp?: string, mutopia?: string, ... }`).
	 *
	 * @param array<mixed> $raw
	 * @return array<string, string>
	 */
	public static function sanitizeExternalIds(array $raw): array {
		$clean = [];
		foreach ($raw as $rawKey => $rawValue) {
			$key = strtolower(trim((string)$rawKey));
			if (!in_array($key, self::ALLOWED_EXTERNAL_ID_KEYS, true)) {
				continue;
			}
			if (!is_string($rawValue) && !is_int($rawValue)) {
				continue;
			}
			$val = trim((string)$rawValue);
			if ($val === '') {
				continue;
			}
			if (mb_strlen($val) > self::MAX_ID_VALUE_LENGTH) {
				$val = mb_substr($val, 0, self::MAX_ID_VALUE_LENGTH);
			}
			$clean[$key] = $val;
		}
		ksort($clean);
		return $clean;
	}

	/**
	 * @return array<string, string>
	 */
	public static function decodeExternalIdsJson(?string $json): array {
		if ($json === null || trim($json) === '') {
			return [];
		}
		$decoded = json_decode($json, true);
		return is_array($decoded) ? self::sanitizeExternalIds($decoded) : [];
	}

	/**
	 * Sanitize a single per-file provenance object.
	 *
	 * @param array<mixed> $raw
	 * @return array{edition?: string, publisher?: string, editor?: string, license?: string, sourceUrl?: string, externalId?: string}
	 */
	public static function sanitizeFileProvenanceEntry(array $raw): array {
		$entry = [];
		$textFields = ['edition', 'publisher', 'editor', 'license', 'externalId'];
		foreach ($textFields as $field) {
			if (!isset($raw[$field]) || (!is_string($raw[$field]) && !is_int($raw[$field]))) {
				continue;
			}
			$val = trim((string)$raw[$field]);
			if ($val === '') {
				continue;
			}
			if (mb_strlen($val) > self::MAX_TEXT_LENGTH) {
				$val = mb_substr($val, 0, self::MAX_TEXT_LENGTH);
			}
			$entry[$field] = $val;
		}

		if (isset($raw['sourceUrl']) && is_string($raw['sourceUrl'])) {
			$url = trim($raw['sourceUrl']);
			if ($url !== '' && strlen($url) <= self::MAX_URL_LENGTH) {
				$scheme = strtolower((string)(parse_url($url, PHP_URL_SCHEME) ?? ''));
				if ($scheme === 'http' || $scheme === 'https') {
					$entry['sourceUrl'] = $url;
				}
			}
		}

		return $entry;
	}

	/**
	 * Sanitize a map of `{ [songFileId: string]: FileProvenance }`.
	 *
	 * @param array<mixed> $rawMap
	 * @return array<string, array{edition?: string, publisher?: string, editor?: string, license?: string, sourceUrl?: string, externalId?: string}>
	 */
	public static function sanitizeFileProvenanceMap(array $rawMap): array {
		$clean = [];
		foreach ($rawMap as $rawKey => $rawEntry) {
			if (count($clean) >= self::MAX_FILES) {
				break;
			}
			$key = trim((string)$rawKey);
			if ($key === '' || !ctype_digit($key) || (int)$key <= 0 || !is_array($rawEntry)) {
				continue;
			}
			$entry = self::sanitizeFileProvenanceEntry($rawEntry);
			if ($entry !== []) {
				$clean[$key] = $entry;
			}
		}
		return $clean;
	}

	/**
	 * @return array<string, array{edition?: string, publisher?: string, editor?: string, license?: string, sourceUrl?: string, externalId?: string}>
	 */
	public static function decodeFileProvenanceMapJson(?string $json): array {
		if ($json === null || trim($json) === '') {
			return [];
		}
		$decoded = json_decode($json, true);
		return is_array($decoded) ? self::sanitizeFileProvenanceMap($decoded) : [];
	}

	/**
	 * Return a sanitized copy of a file-provenance map with `$songFileId` updated or removed.
	 *
	 * @param array<string, array{edition?: string, publisher?: string, editor?: string, license?: string, sourceUrl?: string, externalId?: string}> $map
	 * @param array<mixed>|null $provenance
	 * @return array<string, array{edition?: string, publisher?: string, editor?: string, license?: string, sourceUrl?: string, externalId?: string}>
	 */
	public static function withFileProvenance(array $map, int $songFileId, ?array $provenance): array {
		if ($songFileId <= 0) {
			return $map;
		}
		$key = (string)$songFileId;
		if ($provenance === null) {
			unset($map[$key]);
			return $map;
		}
		$entry = self::sanitizeFileProvenanceEntry($provenance);
		if ($entry === []) {
			unset($map[$key]);
		} else {
			$map[$key] = $entry;
		}
		return $map;
	}
}
