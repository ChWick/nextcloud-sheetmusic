<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Util;

/**
 * Sanitizes and classifies external reference audio links (YouTube, Spotify,
 * Apple Music, Deezer, Amazon Music, or generic HTTP(S) URLs).
 */
final class SongReferenceLinks {
	public const ATTR_REFERENCE_AUDIO_LINKS = 'reference_audio_links';
	public const ATTR_PUBLISHER = 'publisher';
	public const ATTR_PRO_ID = 'pro_id';
	public const ATTR_MEDLEY_CONTENTS = 'medley_contents';

	private const MAX_LINKS = 30;
	private const MAX_URL_LENGTH = 2048;
	private const MAX_COMMENT_LENGTH = 250;

	public static function detectProvider(string $url): string {
		$host = strtolower((string)(parse_url($url, PHP_URL_HOST) ?? ''));
		$host = preg_replace('/^www\./', '', $host) ?? $host;
		$path = strtolower((string)(parse_url($url, PHP_URL_PATH) ?? ''));

		if (str_contains($host, 'youtube.com') || $host === 'youtu.be' || str_contains($host, 'music.youtube.com')) {
			return 'youtube';
		}
		if (str_contains($host, 'spotify.com') || $host === 'spoti.fi') {
			return 'spotify';
		}
		if (str_contains($host, 'music.apple.com') || str_contains($host, 'itunes.apple.com')) {
			return 'apple-music';
		}
		if (str_contains($host, 'deezer.com') || str_contains($host, 'deezer.page.link')) {
			return 'deezer';
		}
		if (str_contains($host, 'music.amazon.')) {
			return 'amazon-music';
		}
		if (str_contains($host, 'imslp.org')) {
			return 'imslp';
		}
		if (str_contains($host, 'musescore.com') || str_contains($host, 'musescore.org')) {
			return 'musescore';
		}
		if (str_contains($host, 'cpdl.org')) {
			return 'cpdl';
		}
		if (str_contains($host, 'wikipedia.org')) {
			return 'wikipedia';
		}
		if (preg_match('/\.(mid|midi|kar)$/', $path) === 1) {
			return 'midi';
		}
		return 'url';
	}

	/**
	 * Sanitize an incoming list of reference audio links.
	 *
	 * @param array<mixed> $links
	 * @return list<array{id: string, url: string, provider: string, comment: string}>
	 */
	public static function sanitizeList(array $links): array {
		$clean = [];
		$seenUrls = [];

		foreach ($links as $idx => $item) {
			if (count($clean) >= self::MAX_LINKS) {
				break;
			}
			if (!is_array($item)) {
				continue;
			}
			$url = trim((string)($item['url'] ?? ''));
			if ($url === '' || strlen($url) > self::MAX_URL_LENGTH) {
				continue;
			}
			$scheme = strtolower((string)(parse_url($url, PHP_URL_SCHEME) ?? ''));
			if ($scheme !== 'http' && $scheme !== 'https') {
				continue;
			}
			if (isset($seenUrls[$url])) {
				continue;
			}
			$seenUrls[$url] = true;

			$id = trim((string)($item['id'] ?? ''));
			if ($id === '') {
				$id = 'ref-' . ($idx + 1) . '-' . substr(hash('sha256', $url), 0, 8);
			}
			$comment = trim((string)($item['comment'] ?? ''));
			if (mb_strlen($comment) > self::MAX_COMMENT_LENGTH) {
				$comment = mb_substr($comment, 0, self::MAX_COMMENT_LENGTH);
			}

			$clean[] = [
				'id' => $id,
				'url' => $url,
				'provider' => self::detectProvider($url),
				'comment' => $comment,
			];
		}

		return $clean;
	}

	/**
	 * Decode a stored JSON attribute string into a sanitized link list.
	 *
	 * @return list<array{id: string, url: string, provider: string, comment: string}>
	 */
	public static function decodeJson(?string $json): array {
		if ($json === null || trim($json) === '') {
			return [];
		}
		$decoded = json_decode($json, true);
		if (!is_array($decoded)) {
			return [];
		}
		return self::sanitizeList($decoded);
	}
}
