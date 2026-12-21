<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace Service;

use OCA\SheetMusic\Service\EntityMetadataStore;
use OCP\IConfig;
use PHPUnit\Framework\TestCase;

final class EntityMetadataStoreTest extends TestCase {
	private function createInMemoryConfig(): IConfig {
		$store = [];
		$config = $this->createMock(IConfig::class);
		$config->method('getAppValue')->willReturnCallback(
			static function (string $app, string $key, string $default = '') use (&$store): string {
				return $store[$app . ':' . $key] ?? $default;
			},
		);
		$config->method('setAppValue')->willReturnCallback(
			static function (string $app, string $key, string $value) use (&$store): void {
				$store[$app . ':' . $key] = $value;
			},
		);
		$config->method('deleteAppValue')->willReturnCallback(
			static function (string $app, string $key) use (&$store): void {
				unset($store[$app . ':' . $key]);
			},
		);
		return $config;
	}

	public function testSetlistMetaPersistsDraftAndReferenceBookAndCleansDefaults(): void {
		$meta = new EntityMetadataStore($this->createInMemoryConfig());

		self::assertSame(['isDraft' => false, 'referenceBookId' => null], $meta->getSetlistMeta(1, 10));

		$updated = $meta->updateSetlistMeta(1, 10, isDraft: true, referenceBookId: 42);
		self::assertSame(['isDraft' => true, 'referenceBookId' => 42], $updated);
		self::assertSame($updated, $meta->getSetlistMeta(1, 10));

		$cleared = $meta->updateSetlistMeta(1, 10, isDraft: false, clearReferenceBook: true);
		self::assertSame(['isDraft' => false, 'referenceBookId' => null], $cleared);
		self::assertSame([], $meta->getSetlistMetaMap(1));
	}

	public function testVoiceVariantsSanitizeInvalidValuesAndPersist(): void {
		$meta = new EntityMetadataStore($this->createInMemoryConfig());

		$saved = $meta->setVoiceVariant(1, 7, [
			'clef' => 'F',
			'transposition' => '  Bb  ',
			'role' => 'full_score',
		]);
		self::assertSame(['clef' => 'F', 'transposition' => 'Bb', 'role' => 'full_score'], $saved);
		self::assertSame($saved, $meta->getVoiceVariantsMap(1)[7]);

		$sanitized = $meta->setVoiceVariant(1, 7, [
			'clef' => 'INVALID',
			'transposition' => '',
			'role' => 'bogus',
		]);
		self::assertSame(['clef' => '', 'transposition' => '', 'role' => ''], $sanitized);
		self::assertSame([], $meta->getVoiceVariantsMap(1));
	}

	public function testVoiceVariantsSupportVocalScoreAndLeadSheet(): void {
		$meta = new EntityMetadataStore($this->createInMemoryConfig());

		$vocalScore = $meta->setVoiceVariant(1, 8, ['clef' => 'G', 'transposition' => 'C', 'role' => 'vocal_score']);
		self::assertSame('vocal_score', $vocalScore['role']);
		$leadSheet = $meta->setVoiceVariant(1, 9, ['clef' => 'G', 'transposition' => 'Bb', 'role' => 'lead_sheet']);
		self::assertSame('lead_sheet', $leadSheet['role']);
	}

	public function testDatabaseBackedPersistenceAvoidsAppConfigAndCleansDefaults(): void {
		$db = \OC::$server->get(\OCP\IDBConnection::class);
		$config = $this->createMock(IConfig::class);
		$config->expects(self::never())->method('setAppValue');

		$libId = 998877;
		$meta = new EntityMetadataStore($config, $db);
		$meta->updateSetlistMeta($libId, 11, isDraft: false, clearReferenceBook: true);
		$meta->setVoiceVariant($libId, 22, ['clef' => '', 'transposition' => '', 'role' => '']);

		self::assertSame(['isDraft' => true, 'referenceBookId' => 5], $meta->updateSetlistMeta($libId, 11, isDraft: true, referenceBookId: 5));
		self::assertSame(['isDraft' => true, 'referenceBookId' => 5], $meta->getSetlistMeta($libId, 11));

		self::assertSame(['clef' => 'C', 'transposition' => 'F', 'role' => 'part'], $meta->setVoiceVariant($libId, 22, [
			'clef' => 'C',
			'transposition' => 'F',
			'role' => 'part',
		]));
		self::assertSame('C', $meta->getVoiceVariantsMap($libId)[22]['clef']);

		// Cleaning back to defaults deletes rows cleanly
		$meta->updateSetlistMeta($libId, 11, isDraft: false, clearReferenceBook: true);
		$meta->setVoiceVariant($libId, 22, ['clef' => '', 'transposition' => '', 'role' => '']);
		self::assertSame([], $meta->getSetlistMetaMap($libId));
		self::assertSame([], $meta->getVoiceVariantsMap($libId));
	}
}
