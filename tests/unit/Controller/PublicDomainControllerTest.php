<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Tests\Unit\Controller;

use OCA\SheetMusic\Controller\PublicDomainController;
use OCA\SheetMusic\Db\LibraryData;
use OCA\SheetMusic\Service\PublicDomain\PublicDomainImportService;
use OCP\AppFramework\Http;
use OCP\IRequest;
use OCP\IUser;
use OCP\IUserSession;
use PHPUnit\Framework\TestCase;

class PublicDomainControllerTest extends TestCase {
	public function testSearchRequiresAuthenticatedUser(): void {
		$userSession = $this->createMock(IUserSession::class);
		$userSession->method('getUser')->willReturn(null);

		$controller = new PublicDomainController(
			'sheetmusic',
			$this->createMock(IRequest::class),
			$this->createMock(PublicDomainImportService::class),
			$userSession,
		);

		$response = $controller->search('Beethoven', 'all', 10);
		$this->assertSame(Http::STATUS_UNAUTHORIZED, $response->getStatus());
	}

	public function testSearchDelegatesToImportService(): void {
		$userSession = $this->createMock(IUserSession::class);
		$userSession->method('getUser')->willReturn($this->createMock(IUser::class));

		$importService = $this->createMock(PublicDomainImportService::class);
		$importService->expects($this->once())
			->method('search')
			->with('mutopia', 'Mozart', 12, 0)
			->willReturn(['results' => [], 'source' => 'mutopia', 'query' => 'Mozart', 'hasMore' => false, 'nextStartAt' => 0]);

		$controller = new PublicDomainController(
			'sheetmusic',
			$this->createMock(IRequest::class),
			$importService,
			$userSession,
		);

		$response = $controller->search('Mozart', 'mutopia', 12);
		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame('Mozart', $response->getData()['query']);
	}

	public function testImportScoreReturnsCreatedSongPayload(): void {
		$user = $this->createMock(IUser::class);
		$userSession = $this->createMock(IUserSession::class);
		$userSession->method('getUser')->willReturn($user);

		$request = $this->createMock(IRequest::class);
		$request->method('getParam')->willReturnCallback(
			static fn (string $key, mixed $default = null): mixed => match ($key) {
				'title' => 'Nocturne Op.9 No.2',
				'source' => 'imslp',
				default => $default,
			}
		);

		$importService = $this->createMock(PublicDomainImportService::class);
		$importService->expects($this->once())
			->method('importScore')
			->willReturn([
				'libraryData' => new LibraryData(),
				'createdSongId' => 55,
				'downloadedFiles' => 0,
				'warnings' => [],
			]);

		$controller = new PublicDomainController(
			'sheetmusic',
			$request,
			$importService,
			$userSession,
		);

		$response = $controller->importScore(3);
		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame(55, $response->getData()['createdSongId']);
	}
}
