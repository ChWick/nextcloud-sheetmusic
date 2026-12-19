<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Controller;

use OCA\SheetMusic\Service\PdfThumbnailService;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\Attribute\OpenAPI;
use OCP\AppFramework\Http\DataDisplayResponse;
use OCP\IRequest;
use OCP\IUserSession;

#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
class PdfThumbnailController extends Controller {
	public function __construct(
		string $appName,
		IRequest $request,
		private PdfThumbnailService $thumbnailService,
		private IUserSession $userSession,
	) {
		parent::__construct($appName, $request);
	}

	#[NoAdminRequired]
	#[NoCSRFRequired]
	#[FrontpageRoute(verb: 'GET', url: '/pdf-thumbnail')]
	public function getThumbnail(int $fileId = 0, int $page = 0): DataDisplayResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataDisplayResponse('', Http::STATUS_UNAUTHORIZED);
		}
		if ($fileId <= 0 || $page <= 0) {
			return new DataDisplayResponse('', Http::STATUS_BAD_REQUEST);
		}

		$thumb = $this->thumbnailService->getThumbnailForUserFile($user, $fileId, $page);
		if ($thumb === null) {
			return new DataDisplayResponse('', Http::STATUS_NOT_FOUND);
		}

		return new DataDisplayResponse(
			$thumb['bytes'],
			Http::STATUS_OK,
			[
				'Content-Type' => $thumb['mimeType'],
				'Cache-Control' => 'private, max-age=31536000, immutable',
				'ETag' => '"' . $thumb['etag'] . '"',
			],
		);
	}
}
