<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Tests\Unit\Service\PublicDomain;

use OCA\SheetMusic\Service\PublicDomain\MusicalKeyNormalizer;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class MusicalKeyNormalizerTest extends TestCase {
	/**
	 * @return array<string, array{0: string, 1: string}>
	 */
	public static function keyCases(): array {
		return [
			'imslp minor' => ['{{Key|f}}', 'Fm'],
			'imslp sharp minor' => ['{{Key|c#}}', 'C#m'],
			'imslp major' => ['{{Key|C}}', 'C'],
			'imslp flat major' => ['{{Key|Eb}}', 'Eb'],
			'imslp short K template' => ['{{K|bb}}', 'Bbm'],
			'verbose minor' => ['F minor', 'Fm'],
			'verbose major' => ['Eb major', 'Eb'],
			'hyphenated sharp minor' => ['C-sharp minor', 'C#m'],
			'hyphenated flat major' => ['E-flat major', 'Eb'],
			'unicode flat minor' => ['B♭ minor', 'Bbm'],
			'unicode sharp major' => ['F♯ major', 'F#'],
			'german moll' => ['f-moll', 'Fm'],
			'german dur' => ['C-Dur', 'C'],
			'already canonical' => ['G#m', 'G#m'],
			'empty' => ['', ''],
		];
	}

	#[DataProvider('keyCases')]
	public function testNormalize(string $input, string $expected): void {
		$this->assertSame($expected, MusicalKeyNormalizer::normalize($input));
	}
}
