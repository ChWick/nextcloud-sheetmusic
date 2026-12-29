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
use OCP\AppFramework\Http\DataResponse;
use OCP\AppFramework\OCSController;
use OCP\IRequest;
use OCP\IUser;
use OCP\IUserSession;

/**
 * Manage user-scoped custom annotation stamps.
 *
 * Keep this controller non-ignored for nextcloud/openapi-extractor (at least
 * one exposed OCS controller is required for `generate-spec` to succeed):
 * use typed method parameters (never $this->request->getParam()) and omit
 * trailing periods in docblock summaries.
 */
class CustomStampController extends OCSController {
	use SheetMusicControllerTrait;

	public function __construct(
		string $appName,
		IRequest $request,
		private CustomStampMapper $customStampMapper,
		private IUserSession $userSession,
	) {
		parent::__construct($appName, $request);
	}

	/**
	 * List the current user's custom annotation stamps
	 *
	 * @return DataResponse<Http::STATUS_OK, array{stamps: list<array<string, mixed>>}, array{}>
	 *
	 * 200: Custom stamps returned
	 */
	#[NoAdminRequired]
	#[ApiRoute(verb: 'GET', url: '/api/custom-stamps')]
	public function getCustomStamps(): DataResponse {
		return $this->runAuthenticated(
			fn (IUser $user): DataResponse => new DataResponse([
				'stamps' => $this->customStampMapper->findForUser($user->getUID()),
			]),
		);
	}

	/**
	 * Replace the current user's custom annotation stamps
	 *
	 * @param mixed $stamps List of custom stamp definitions
	 * @return DataResponse<Http::STATUS_OK, array{stamps: list<array<string, mixed>>}, array{}>|DataResponse<Http::STATUS_BAD_REQUEST, array{error: string}, array{}>
	 *
	 * 200: Custom stamps saved
	 * 400: Invalid stamps payload
	 */
	#[NoAdminRequired]
	#[ApiRoute(verb: 'PUT', url: '/api/custom-stamps')]
	public function saveCustomStamps(mixed $stamps = null): DataResponse {
		return $this->runAuthenticated(function (IUser $user) use ($stamps): DataResponse {
			if (!is_array($stamps)) {
				return new DataResponse(['error' => 'Invalid stamps payload'], Http::STATUS_BAD_REQUEST);
			}
			return new DataResponse([
				'stamps' => $this->customStampMapper->replaceForUser($user->getUID(), $stamps),
			]);
		});
	}
}
