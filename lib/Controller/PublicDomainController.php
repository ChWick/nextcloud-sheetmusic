<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Controller;

use OCA\SheetMusic\Service\PublicDomain\PublicDomainImportService;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\ApiRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\OpenAPI;
use OCP\AppFramework\Http\DataResponse;
use OCP\AppFramework\OCSController;
use OCP\IRequest;
use OCP\IUserSession;

#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
class PublicDomainController extends OCSController {
	public function __construct(
		string $appName,
		IRequest $request,
		private PublicDomainImportService $importService,
		private IUserSession $userSession,
	) {
		parent::__construct($appName, $request);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'GET', url: '/api/public-domain/search')]
	public function search(
		string $query = '',
		string $source = 'all',
		int $limit = 15,
		int $startAt = 0,
	): DataResponse {
		if ($this->userSession->getUser() === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}

		$result = $this->importService->search($source, $query, $limit, $startAt);
		return new DataResponse($result);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'GET', url: '/api/public-domain/imslp-work')]
	public function getImslpWork(string $title = ''): DataResponse {
		if ($this->userSession->getUser() === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}
		if (trim($title) === '') {
			return new DataResponse(['error' => 'Work title is required.'], Http::STATUS_BAD_REQUEST);
		}

		$details = $this->importService->getImslpWork($title);
		if ($details === null) {
			return new DataResponse(['error' => 'IMSLP work not found.'], Http::STATUS_NOT_FOUND);
		}
		return new DataResponse($details);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/libraries/{libraryId}/public-domain/import')]
	public function importScore(int $libraryId): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}

		$payload = [
			'source' => $this->request->getParam('source', 'mutopia'),
			'title' => $this->request->getParam('title', ''),
			'composer' => $this->request->getParam('composer', ''),
			'opus' => $this->request->getParam('opus', ''),
			'key' => $this->request->getParam('key', ''),
			'year' => $this->request->getParam('year', ''),
			'genre' => $this->request->getParam('genre', ''),
			'publisher' => $this->request->getParam('publisher', ''),
			'license' => $this->request->getParam('license', ''),
			'sourceUrl' => $this->request->getParam('sourceUrl', ''),
			'fileUrls' => $this->request->getParam('fileUrls', []),
			'bookmarks' => $this->request->getParam('bookmarks', []),
		];

		try {
			$result = $this->importService->importScore($user, $libraryId, $payload);
			if ($result === null) {
				return new DataResponse(['error' => 'Library not found or not writable.'], Http::STATUS_FORBIDDEN);
			}
			return new DataResponse([
				'libraryData' => $result['libraryData'],
				'createdSongId' => $result['createdSongId'],
				'downloadedFiles' => $result['downloadedFiles'],
				'warnings' => $result['warnings'],
			]);
		} catch (\InvalidArgumentException $e) {
			return new DataResponse(['error' => $e->getMessage()], Http::STATUS_BAD_REQUEST);
		} catch (\Throwable $e) {
			return new DataResponse(['error' => $e->getMessage()], Http::STATUS_INTERNAL_SERVER_ERROR);
		}
	}
}
