<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Controller;

use OCA\SheetMusic\Service\PublicDomain\PublicDomainImportService;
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
class PublicDomainAssetController extends Controller {
	public function __construct(
		string $appName,
		IRequest $request,
		private PublicDomainImportService $importService,
		private IUserSession $userSession,
	) {
		parent::__construct($appName, $request);
	}

	#[NoAdminRequired]
	#[NoCSRFRequired]
	#[FrontpageRoute(verb: 'GET', url: '/public-domain/asset')]
	public function getAsset(string $url = ''): DataDisplayResponse {
		if ($this->userSession->getUser() === null) {
			return new DataDisplayResponse('', Http::STATUS_UNAUTHORIZED);
		}
		if (trim($url) === '') {
			return new DataDisplayResponse('', Http::STATUS_BAD_REQUEST);
		}

		try {
			$asset = $this->importService->fetchAsset($url);
			return new DataDisplayResponse(
				$asset['bytes'],
				Http::STATUS_OK,
				[
					'Content-Type' => $asset['mimeType'],
					'Cache-Control' => 'private, max-age=86400',
				],
			);
		} catch (\InvalidArgumentException) {
			return new DataDisplayResponse('', Http::STATUS_BAD_REQUEST);
		} catch (\Throwable) {
			return new DataDisplayResponse('', Http::STATUS_BAD_GATEWAY);
		}
	}
}
