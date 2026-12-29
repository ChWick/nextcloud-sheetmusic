<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace Controller;

use OCA\SheetMusic\Controller\CustomStampController;
use OCA\SheetMusic\Db\CustomStampMapper;
use OCP\AppFramework\Http;
use OCP\IRequest;
use OCP\IUser;
use OCP\IUserSession;
use PHPUnit\Framework\TestCase;

final class CustomStampControllerTest extends TestCase {
	public function testGetReturnsUnauthorizedWhenNotLoggedIn(): void {
		$request = $this->createStub(IRequest::class);
		$mapper = $this->createStub(CustomStampMapper::class);
		$userSession = $this->createStub(IUserSession::class);
		$userSession->method('getUser')->willReturn(null);

		$controller = new CustomStampController('sheetmusic', $request, $mapper, $userSession);
		$res = $controller->getCustomStamps();

		self::assertSame(Http::STATUS_UNAUTHORIZED, $res->getStatus());
	}

	public function testSaveReturnsBadRequestWhenPayloadIsNotArray(): void {
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('admin');
		$userSession = $this->createStub(IUserSession::class);
		$userSession->method('getUser')->willReturn($user);
		$mapper = $this->createStub(CustomStampMapper::class);
		$request = $this->createStub(IRequest::class);
		$request->method('getParam')->willReturn('not-an-array');

		$controller = new CustomStampController('sheetmusic', $request, $mapper, $userSession);
		$res = $controller->saveCustomStamps('not-an-array');

		self::assertSame(Http::STATUS_BAD_REQUEST, $res->getStatus());
	}

	public function testSaveAndGetDelegateToCustomStampMapper(): void {
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('admin');
		$userSession = $this->createStub(IUserSession::class);
		$userSession->method('getUser')->willReturn($user);

		$expected = [[
			'id' => 'stamp-1',
			'name' => 'Breath Mark',
			'category' => 'Articulation',
			'kind' => 'svg',
			'content' => '<svg viewBox="0 0 100 100"><path d="M10 10 L90 90"/></svg>',
			'aspectRatio' => 1.0,
			'tintable' => true,
		]];

		$mapper = $this->createMock(CustomStampMapper::class);
		$mapper->expects(self::once())
			->method('replaceForUser')
			->with('admin', $expected)
			->willReturn($expected);
		$mapper->expects(self::once())
			->method('findForUser')
			->with('admin')
			->willReturn($expected);

		$request = $this->createStub(IRequest::class);
		$request->method('getParam')->willReturn($expected);

		$controller = new CustomStampController('sheetmusic', $request, $mapper, $userSession);
		$saveRes = $controller->saveCustomStamps($expected);
		self::assertSame(Http::STATUS_OK, $saveRes->getStatus());
		self::assertSame(['stamps' => $expected], $saveRes->getData());

		$getRes = $controller->getCustomStamps();
		self::assertSame(Http::STATUS_OK, $getRes->getStatus());
		self::assertSame(['stamps' => $expected], $getRes->getData());
	}

	public function testSanitizeStampsValidatesAndStripsDangerousSvgAndInvalidImages(): void {
		$sanitized = CustomStampMapper::sanitizeStamps([
			[
				'id' => 'dup',
				'name' => '  Star  ',
				'category' => '  Bowings ',
				'kind' => 'svg',
				'content' => '<svg viewBox="0 0 24 24" onclick="alert(1)"><script>alert(2)</script><path d="M1 1 L23 23"/></svg>',
				'aspectRatio' => 1.5,
				'tintable' => true,
			],
			[
				'id' => 'dup',
				'name' => '',
				'category' => '',
				'kind' => 'image',
				'content' => 'data:image/png;base64,iVBORw0KGgo=',
				'aspectRatio' => 50,
				'tintable' => true,
			],
			[
				'id' => 'bad-img',
				'name' => 'Bad',
				'kind' => 'image',
				'content' => 'javascript:alert(1)',
			],
			[
				'id' => 'bad-kind',
				'name' => 'Bad Kind',
				'kind' => 'html',
				'content' => '<div>hi</div>',
			],
		]);

		self::assertCount(2, $sanitized);
		self::assertSame('dup', $sanitized[0]['id']);
		self::assertSame('Star', $sanitized[0]['name']);
		self::assertSame('Bowings', $sanitized[0]['category']);
		self::assertSame('svg', $sanitized[0]['kind']);
		self::assertStringNotContainsString('<script', $sanitized[0]['content']);
		self::assertStringNotContainsString('onclick', $sanitized[0]['content']);
		self::assertStringContainsString('<path d="M1 1 L23 23"/>', $sanitized[0]['content']);
		self::assertSame(1.5, $sanitized[0]['aspectRatio']);
		self::assertTrue($sanitized[0]['tintable']);

		self::assertSame('stamp_2', $sanitized[1]['id']);
		self::assertSame('Custom Stamp 2', $sanitized[1]['name']);
		self::assertSame('General', $sanitized[1]['category']);
		self::assertSame('image', $sanitized[1]['kind']);
		self::assertSame(10.0, $sanitized[1]['aspectRatio']);
		self::assertFalse($sanitized[1]['tintable']);
	}
}
