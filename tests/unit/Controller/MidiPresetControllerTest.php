<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace Controller;

use OCA\SheetMusic\Controller\MidiPresetController;
use OCA\SheetMusic\Db\MidiPresetMapper;
use OCP\AppFramework\Http;
use OCP\IRequest;
use OCP\IUser;
use OCP\IUserSession;
use PHPUnit\Framework\TestCase;

final class MidiPresetControllerTest extends TestCase {
	public function testGetReturnsUnauthorizedWhenNotLoggedIn(): void {
		$request = $this->createStub(IRequest::class);
		$mapper = $this->createStub(MidiPresetMapper::class);
		$userSession = $this->createStub(IUserSession::class);
		$userSession->method('getUser')->willReturn(null);

		$controller = new MidiPresetController('sheetmusic', $request, $mapper, $userSession);
		$res = $controller->getMidiPresets();

		self::assertSame(Http::STATUS_UNAUTHORIZED, $res->getStatus());
	}

	public function testSaveAndGetDelegateToMidiPresetMapper(): void {
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('admin');

		$userSession = $this->createStub(IUserSession::class);
		$userSession->method('getUser')->willReturn($user);

		$expected = [[
			'id' => 'preset-1',
			'label' => 'Nord Rhodes',
			'type' => 'pc',
			'channel' => 2,
			'data1' => 12,
			'bankMsb' => 1,
			'bankLsb' => 3,
		]];

		$mapper = $this->createMock(MidiPresetMapper::class);
		$mapper->expects(self::once())
			->method('replaceForUser')
			->with('admin', self::isArray())
			->willReturn($expected);
		$mapper->expects(self::once())
			->method('findForUser')
			->with('admin')
			->willReturn($expected);

		$request = $this->createStub(IRequest::class);
		$request->method('getParam')->willReturn($expected);

		$controller = new MidiPresetController('sheetmusic', $request, $mapper, $userSession);
		$saveRes = $controller->saveMidiPresets();
		self::assertSame(Http::STATUS_OK, $saveRes->getStatus());
		self::assertSame(['presets' => $expected], $saveRes->getData());

		$getRes = $controller->getMidiPresets();
		self::assertSame(Http::STATUS_OK, $getRes->getStatus());
		self::assertSame(['presets' => $expected], $getRes->getData());
	}

	public function testSanitizePresetsDeduplicatesIdsAndStripsSongScopedFields(): void {
		$sanitized = MidiPresetMapper::sanitizePresets([
			[
				'id' => 'dup',
				'label' => ' Nord Rhodes ',
				'type' => 'pc',
				'channel' => 2,
				'data1' => 12,
				'bankMsb' => 1,
				'bankLsb' => 3,
				'voiceId' => 9,
				'fileId' => 42,
			],
			[
				'id' => 'dup',
				'label' => '',
				'type' => 'cc',
				'channel' => 1,
				'data1' => 7,
				'data2' => 120,
			],
		]);

		self::assertCount(2, $sanitized);
		self::assertSame('dup', $sanitized[0]['id']);
		self::assertSame('Nord Rhodes', $sanitized[0]['label']);
		self::assertSame(1, $sanitized[0]['bankMsb']);
		self::assertSame(3, $sanitized[0]['bankLsb']);
		self::assertArrayNotHasKey('voiceId', $sanitized[0]);
		self::assertArrayNotHasKey('fileId', $sanitized[0]);

		self::assertSame('preset_2', $sanitized[1]['id']);
		self::assertSame('CC', $sanitized[1]['label']);
		self::assertSame(120, $sanitized[1]['data2']);
	}
}
