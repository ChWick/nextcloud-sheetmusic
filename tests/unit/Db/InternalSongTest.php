<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace Db;

use OCA\SheetMusic\Db\InternalSong;
use PHPUnit\Framework\TestCase;

final class InternalSongTest extends TestCase {
	public function testSanitizeMidiCommandsSupportsOnLoadOnPageAndManual(): void {
		$raw = [
			[
				'id' => 'cmd-load',
				'label' => ' Rhodes Patch ',
				'type' => 'pc',
				'channel' => 2,
				'data1' => 14,
				'bankMsb' => 1,
				'bankLsb' => 3,
				'trigger' => 'on_load',
				'voiceId' => 5,
				'fileId' => 10,
			],
			[
				'id' => 'cmd-page-2',
				'label' => 'Solo Boost',
				'type' => 'cc',
				'channel' => 1,
				'data1' => 7,
				'data2' => 120,
				'trigger' => 'on_page',
				'pageNum' => 2,
			],
			[
				'id' => 'cmd-page-any',
				'label' => 'Every Turn',
				'type' => 'note',
				'channel' => 16,
				'data1' => 60,
				'data2' => 100,
				'trigger' => 'on_page',
				'pageNum' => null,
			],
			[
				'id' => 'cmd-manual',
				'label' => 'SysEx / Raw',
				'type' => 'raw',
				'channel' => 1,
				'data1' => 0,
				'rawHex' => ' C0 09 ',
				'trigger' => 'manual',
				'pageNum' => 3, // Ignored when trigger !== 'on_page'
			],
		];

		$clean = InternalSong::sanitizeMidiCommands($raw);

		self::assertCount(4, $clean);
		self::assertSame('on_load', $clean[0]['trigger']);
		self::assertSame('Rhodes Patch', $clean[0]['label']);
		self::assertSame(1, $clean[0]['bankMsb']);
		self::assertSame(3, $clean[0]['bankLsb']);
		self::assertSame(5, $clean[0]['voiceId']);
		self::assertSame(10, $clean[0]['fileId']);

		self::assertSame('on_page', $clean[1]['trigger']);
		self::assertSame(2, $clean[1]['pageNum']);
		self::assertSame(120, $clean[1]['data2']);

		self::assertSame('on_page', $clean[2]['trigger']);
		self::assertArrayNotHasKey('pageNum', $clean[2]);

		self::assertSame('manual', $clean[3]['trigger']);
		self::assertSame('C0 09', $clean[3]['rawHex']);
		self::assertArrayNotHasKey('pageNum', $clean[3]);
	}

	public function testSanitizeMidiCommandsClampsValuesAndDropsInvalidEntries(): void {
		$clean = InternalSong::sanitizeMidiCommands([
			'not-an-array',
			[
				'type' => 'unknown',
				'trigger' => 'bogus',
				'channel' => 99,
				'data1' => 255,
				'data2' => -5,
				'pageNum' => 0,
				'voiceId' => -1,
				'fileId' => 0,
			],
		]);

		self::assertCount(1, $clean);
		self::assertSame('midi_2', $clean[0]['id']);
		self::assertSame('pc', $clean[0]['type']);
		self::assertSame('on_load', $clean[0]['trigger']);
		self::assertSame(16, $clean[0]['channel']);
		self::assertSame(127, $clean[0]['data1']);
		self::assertSame(0, $clean[0]['data2']);
		self::assertArrayNotHasKey('pageNum', $clean[0]);
		self::assertArrayNotHasKey('voiceId', $clean[0]);
		self::assertArrayNotHasKey('fileId', $clean[0]);
	}
}
