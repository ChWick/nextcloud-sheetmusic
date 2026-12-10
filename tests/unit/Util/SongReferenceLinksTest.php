<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace Util;

use OCA\SheetMusic\Util\SongReferenceLinks;
use PHPUnit\Framework\TestCase;

final class SongReferenceLinksTest extends TestCase {
	public function testDetectProviderIdentifiesStreamingPlatformsAndGenericUrls(): void {
		self::assertSame('youtube', SongReferenceLinks::detectProvider('https://www.youtube.com/watch?v=dQw4w9WgXcQ'));
		self::assertSame('youtube', SongReferenceLinks::detectProvider('https://youtu.be/dQw4w9WgXcQ'));
		self::assertSame('spotify', SongReferenceLinks::detectProvider('https://open.spotify.com/track/12345'));
		self::assertSame('apple-music', SongReferenceLinks::detectProvider('https://music.apple.com/us/album/example/123'));
		self::assertSame('deezer', SongReferenceLinks::detectProvider('https://www.deezer.com/track/999'));
		self::assertSame('amazon-music', SongReferenceLinks::detectProvider('https://music.amazon.de/albums/B0001'));
		self::assertSame('url', SongReferenceLinks::detectProvider('https://example.org/recording.mp3'));
	}

	public function testSanitizeListFiltersInvalidSchemesAndDeduplicatesUrls(): void {
		$clean = SongReferenceLinks::sanitizeList([
			['url' => 'javascript:alert(1)', 'comment' => 'bad'],
			['url' => 'https://youtu.be/abc123', 'comment' => '  Live version  '],
			['url' => 'https://youtu.be/abc123', 'comment' => 'duplicate'],
			['url' => 'https://open.spotify.com/track/xyz', 'comment' => 'Studio'],
		]);

		self::assertCount(2, $clean);
		self::assertSame('youtube', $clean[0]['provider']);
		self::assertSame('Live version', $clean[0]['comment']);
		self::assertSame('spotify', $clean[1]['provider']);
		self::assertSame('Studio', $clean[1]['comment']);
	}
}
