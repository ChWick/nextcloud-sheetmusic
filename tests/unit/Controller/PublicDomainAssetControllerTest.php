<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Tests\Unit\Controller;

use OCA\SheetMusic\Controller\PublicDomainAssetController;
use OCA\SheetMusic\Service\PublicDomain\PublicDomainImportService;
use OCP\AppFramework\Http;
use OCP\IRequest;
use OCP\IUser;
use OCP\IUserSession;
use PHPUnit\Framework\TestCase;

class PublicDomainAssetControllerTest extends TestCase {
	public function testGetAssetRequiresAuthentication(): void {
		$userSession = $this->createMock(IUserSession::class);
		$userSession->method('getUser')->willReturn(null);

		$controller = new PublicDomainAssetController(
			'sheetmusic',
			$this->createMock(IRequest::class),
			$this->createMock(PublicDomainImportService::class),
			$userSession,
		);

		$response = $controller->getAsset('https://www.mutopiaproject.org/ftp/test-preview.png');
		$this->assertSame(Http::STATUS_UNAUTHORIZED, $response->getStatus());
	}

	public function testGetAssetStreamsValidatedPreviewImage(): void {
		$userSession = $this->createMock(IUserSession::class);
		$userSession->method('getUser')->willReturn($this->createMock(IUser::class));

		$importService = $this->createMock(PublicDomainImportService::class);
		$importService->expects($this->once())
			->method('fetchAsset')
			->with('https://www.mutopiaproject.org/ftp/test-preview.png')
			->willReturn([
				'bytes' => "\x89PNG\r\n\x1a\nfake",
				'fileName' => 'test-preview.png',
				'mimeType' => 'image/png',
			]);

		$controller = new PublicDomainAssetController(
			'sheetmusic',
			$this->createMock(IRequest::class),
			$importService,
			$userSession,
		);

		$response = $controller->getAsset('https://www.mutopiaproject.org/ftp/test-preview.png');
		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame('image/png', $response->getHeaders()['Content-Type']);
	}
}
