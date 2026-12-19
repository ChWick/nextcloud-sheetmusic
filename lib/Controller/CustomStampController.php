<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Controller;

use OCA\SheetMusic\Db\CustomStampMapper;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\ApiRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\OpenAPI;
use OCP\AppFramework\Http\DataResponse;
use OCP\AppFramework\OCSController;
use OCP\IRequest;
use OCP\IUserSession;

#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
class CustomStampController extends OCSController {
	public function __construct(
		string $appName,
		IRequest $request,
		private CustomStampMapper $customStampMapper,
		private IUserSession $userSession,
	) {
		parent::__construct($appName, $request);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'GET', url: '/api/custom-stamps')]
	public function getCustomStamps(): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse(['error' => 'Unauthorized'], Http::STATUS_UNAUTHORIZED);
		}
		return new DataResponse([
			'stamps' => $this->customStampMapper->findForUser($user->getUID()),
		]);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'PUT', url: '/api/custom-stamps')]
	public function saveCustomStamps(): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse(['error' => 'Unauthorized'], Http::STATUS_UNAUTHORIZED);
		}
		$rawStamps = $this->request->getParam('stamps');
		if (!is_array($rawStamps)) {
			return new DataResponse(['error' => 'Invalid stamps payload'], Http::STATUS_BAD_REQUEST);
		}
		return new DataResponse([
			'stamps' => $this->customStampMapper->replaceForUser($user->getUID(), $rawStamps),
		]);
	}
}
