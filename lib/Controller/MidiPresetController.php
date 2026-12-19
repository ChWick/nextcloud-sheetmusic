<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Controller;

use OCA\SheetMusic\Db\MidiPresetMapper;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\ApiRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\OpenAPI;
use OCP\AppFramework\Http\DataResponse;
use OCP\AppFramework\OCSController;
use OCP\IRequest;
use OCP\IUserSession;

#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
class MidiPresetController extends OCSController {
	public function __construct(
		string $appName,
		IRequest $request,
		private MidiPresetMapper $midiPresetMapper,
		private IUserSession $userSession,
	) {
		parent::__construct($appName, $request);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'GET', url: '/api/midi-presets')]
	public function getMidiPresets(): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse(['error' => 'Unauthorized'], Http::STATUS_UNAUTHORIZED);
		}
		return new DataResponse([
			'presets' => $this->midiPresetMapper->findForUser($user->getUID()),
		]);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'PUT', url: '/api/midi-presets')]
	public function saveMidiPresets(): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse(['error' => 'Unauthorized'], Http::STATUS_UNAUTHORIZED);
		}
		$rawPresets = $this->request->getParam('presets');
		if (!is_array($rawPresets)) {
			return new DataResponse(['error' => 'Invalid presets payload'], Http::STATUS_BAD_REQUEST);
		}
		return new DataResponse([
			'presets' => $this->midiPresetMapper->replaceForUser($user->getUID(), $rawPresets),
		]);
	}
}
