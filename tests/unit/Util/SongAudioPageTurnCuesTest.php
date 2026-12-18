<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Tests\Unit\Util;

use OCA\SheetMusic\Util\SongAudioPageTurnCues;
use PHPUnit\Framework\TestCase;

class SongAudioPageTurnCuesTest extends TestCase {
	public function testSanitizeMapSortsDeduplicatesAndDropsInvalidEntries(): void {
		$sanitized = SongAudioPageTurnCues::sanitizeMap([
			'42' => [
				['time' => 30.5, 'page' => 3],
				['time' => 12.0, 'page' => 2],
				['time' => 12.004, 'page' => 4],
				['time' => -3, 'page' => 1],
				['time' => 50, 'page' => 0],
				['time' => 'bad', 'page' => 2],
			],
			'empty' => [
				['time' => 10, 'page' => 0],
			],
			'' => [
				['time' => 5, 'page' => 2],
			],
		]);

		$this->assertSame([
			'42' => [
				['time' => 0.0, 'page' => 1],
				['time' => 12.0, 'page' => 4],
				['time' => 30.5, 'page' => 3],
			],
		], $sanitized);
	}

	public function testDecodeJsonHandlesEmptyAndInvalidPayload(): void {
		$this->assertSame([], SongAudioPageTurnCues::decodeJson(null));
		$this->assertSame([], SongAudioPageTurnCues::decodeJson(''));
		$this->assertSame([], SongAudioPageTurnCues::decodeJson('{invalid'));
		$this->assertSame([
			'stems' => [
				['time' => 18.25, 'page' => 2],
			],
		], SongAudioPageTurnCues::decodeJson('{"stems":[{"time":18.25,"page":2}]}'));
	}
}
