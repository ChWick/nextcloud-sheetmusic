<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Tests\Unit\Util;

use OCA\SheetMusic\Util\SongProvenance;
use PHPUnit\Framework\TestCase;

class SongProvenanceTest extends TestCase {
	public function testSanitizeExternalIdsFiltersUnknownKeysAndTrimsValues(): void {
		$sanitized = SongProvenance::sanitizeExternalIds([
			'IMSLP' => '  Piano_Sonata_No.14_(Beethoven) ',
			'mutopia' => 1234,
			'unknown_source' => 'ignored',
			'wikidata' => '   ',
			'musicbrainz' => 'abc-123',
		]);

		$this->assertSame([
			'imslp' => 'Piano_Sonata_No.14_(Beethoven)',
			'musicbrainz' => 'abc-123',
			'mutopia' => '1234',
		], $sanitized);
	}

	public function testDecodeExternalIdsJsonHandlesEmptyAndInvalidJson(): void {
		$this->assertSame([], SongProvenance::decodeExternalIdsJson(null));
		$this->assertSame([], SongProvenance::decodeExternalIdsJson(''));
		$this->assertSame([], SongProvenance::decodeExternalIdsJson('{bad'));
		$this->assertSame(
			['imslp' => 'Work_A'],
			SongProvenance::decodeExternalIdsJson('{"imslp":"Work_A","bad":"x"}'),
		);
	}

	public function testSanitizeFileProvenanceMapValidatesKeysAndUrlSchemes(): void {
		$sanitized = SongProvenance::sanitizeFileProvenanceMap([
			'42' => [
				'edition' => '  Henle Urtext  ',
				'publisher' => 'G. Henle Verlag',
				'editor' => 'Otto von Irmer',
				'license' => 'Public Domain',
				'sourceUrl' => 'https://imslp.org/wiki/Special:ImagefromIndex/12345',
				'externalId' => '12345',
			],
			'99' => [
				'edition' => 'Bad URL Test',
				'sourceUrl' => 'javascript:alert(1)',
			],
			'not-an-id' => [
				'edition' => 'Ignored',
			],
			'0' => [
				'edition' => 'Ignored',
			],
		]);

		$this->assertSame([
			'42' => [
				'edition' => 'Henle Urtext',
				'publisher' => 'G. Henle Verlag',
				'editor' => 'Otto von Irmer',
				'license' => 'Public Domain',
				'externalId' => '12345',
				'sourceUrl' => 'https://imslp.org/wiki/Special:ImagefromIndex/12345',
			],
			'99' => [
				'edition' => 'Bad URL Test',
			],
		], $sanitized);
	}

	public function testDecodeFileProvenanceMapJsonRoundTrips(): void {
		$json = '{"7":{"edition":"Mutopia Typeset","license":"CC0 1.0"}}';
		$this->assertSame([
			'7' => [
				'edition' => 'Mutopia Typeset',
				'license' => 'CC0 1.0',
			],
		], SongProvenance::decodeFileProvenanceMapJson($json));
	}

	public function testWithFileProvenanceUpsertsAndRemovesEntries(): void {
		$map = SongProvenance::withFileProvenance([], 12, ['edition' => 'Urtext', 'license' => 'Public Domain']);
		$this->assertSame(['12' => ['edition' => 'Urtext', 'license' => 'Public Domain']], $map);

		$cleared = SongProvenance::withFileProvenance($map, 12, null);
		$this->assertSame([], $cleared);
	}
}
