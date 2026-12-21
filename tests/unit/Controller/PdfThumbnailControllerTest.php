<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace Controller;

use OCA\SheetMusic\Controller\PdfThumbnailController;
use OCA\SheetMusic\Service\PdfThumbnailService;
use OCP\AppFramework\Http;
use OCP\IUser;
use PHPUnit\Framework\TestCase;
use TestSupport\FakeRequest;
use TestSupport\FakeUserSession;

final class PdfThumbnailControllerTest extends TestCase {
	public function testEnforcesAuthValidatesParamsAndReturnsImmutableCachedThumbnail(): void {
		$user = $this->createMock(IUser::class);
		$user->method('getUID')->willReturn('alice');
		$session = new FakeUserSession(null);

		$thumbService = $this->createMock(PdfThumbnailService::class);
		$thumbService->method('getThumbnailForUserFile')
			->willReturnCallback(static fn (IUser $u, int $fileId, int $page) => ($fileId === 42 && $page === 1)
				? ['bytes' => 'WEBP-BYTES', 'mimeType' => 'image/webp', 'etag' => 'abc123etag']
				: null);

		$ctrl = new PdfThumbnailController('sheetmusic', new FakeRequest(), $thumbService, $session);

		// 1. Unauthenticated -> 401
		self::assertSame(Http::STATUS_UNAUTHORIZED, $ctrl->getThumbnail(42, 1)->getStatus());

		// 2. Invalid fileId or page -> 400
		$session->setUser($user);
		self::assertSame(Http::STATUS_BAD_REQUEST, $ctrl->getThumbnail(0, 1)->getStatus());
		self::assertSame(Http::STATUS_BAD_REQUEST, $ctrl->getThumbnail(42, 0)->getStatus());

		// 3. Missing thumbnail -> 404
		self::assertSame(Http::STATUS_NOT_FOUND, $ctrl->getThumbnail(42, 99)->getStatus());

		// 4. Hit -> 200 with ETag and immutable Cache-Control
		$ok = $ctrl->getThumbnail(42, 1);
		self::assertSame(Http::STATUS_OK, $ok->getStatus());
		self::assertSame('WEBP-BYTES', $ok->getData());
		$headers = $ok->getHeaders();
		self::assertSame('image/webp', $headers['Content-Type']);
		self::assertSame('"abc123etag"', $headers['ETag']);
		self::assertStringContainsString('immutable', $headers['Cache-Control']);
	}
}
