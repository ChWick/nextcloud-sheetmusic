<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Controller;

use OCA\SheetMusic\Db\PracticeSessionMapper;
use OCA\SheetMusic\Db\SmartCollectionMapper;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\ApiRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\OpenAPI;
use OCP\AppFramework\Http\DataResponse;
use OCP\AppFramework\OCSController;
use OCP\IConfig;
use OCP\IRequest;
use OCP\IUserSession;

#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
class PracticeAndSmartCollectionController extends OCSController {
	private const DEFAULT_DAILY_GOAL = 30;
	private const DEFAULT_WEEKLY_GOAL = 180;

	public function __construct(
		string $appName,
		IRequest $request,
		private PracticeSessionMapper $practiceSessionMapper,
		private SmartCollectionMapper $smartCollectionMapper,
		private IConfig $config,
		private IUserSession $userSession,
	) {
		parent::__construct($appName, $request);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'GET', url: '/api/libraries/{libraryId}/practice')]
	public function getPracticeData(int $libraryId): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}
		$userId = $user->getUID();
		return new DataResponse([
			'goals' => $this->loadGoals($userId, $libraryId),
			'sessions' => $this->practiceSessionMapper->findForUserLibrary($userId, $libraryId),
		]);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/libraries/{libraryId}/practice/sessions')]
	public function createPracticeSession(int $libraryId): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}
		$durationSeconds = (int)$this->request->getParam('durationSeconds', 0);
		if ($durationSeconds <= 0) {
			return new DataResponse(['error' => 'Invalid duration'], Http::STATUS_BAD_REQUEST);
		}
		$saved = $this->practiceSessionMapper->insert($user->getUID(), $libraryId, [
			'songId' => $this->request->getParam('songId', 0),
			'songTitle' => $this->request->getParam('songTitle', ''),
			'setlistId' => $this->request->getParam('setlistId', null),
			'setlistName' => $this->request->getParam('setlistName', null),
			'startedAt' => $this->request->getParam('startedAt', time() * 1000),
			'endedAt' => $this->request->getParam('endedAt', time() * 1000),
			'durationSeconds' => $durationSeconds,
			'tempoBpm' => $this->request->getParam('tempoBpm', null),
			'notes' => $this->request->getParam('notes', null),
		]);
		return new DataResponse($saved, Http::STATUS_CREATED);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'DELETE', url: '/api/libraries/{libraryId}/practice/sessions/{sessionId}')]
	public function deletePracticeSession(int $libraryId, int $sessionId): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}
		$this->practiceSessionMapper->deleteById($user->getUID(), $libraryId, $sessionId);
		return new DataResponse(['deleted' => true]);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'PUT', url: '/api/libraries/{libraryId}/practice/goals')]
	public function updatePracticeGoals(int $libraryId): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}
		$daily = max(5, min(600, (int)$this->request->getParam('dailyGoalMinutes', self::DEFAULT_DAILY_GOAL)));
		$weekly = max(15, min(4200, (int)$this->request->getParam('weeklyGoalMinutes', self::DEFAULT_WEEKLY_GOAL)));
		$reminderEnabled = filter_var($this->request->getParam('reminderEnabled', false), FILTER_VALIDATE_BOOLEAN);
		$goals = [
			'dailyGoalMinutes' => $daily,
			'weeklyGoalMinutes' => $weekly,
			'reminderEnabled' => $reminderEnabled,
		];
		$this->config->setUserValue(
			$user->getUID(),
			$this->appName,
			"practice_goals_{$libraryId}",
			json_encode($goals, JSON_THROW_ON_ERROR),
		);
		return new DataResponse($goals);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'GET', url: '/api/libraries/{libraryId}/smart-collections')]
	public function getSmartCollections(int $libraryId): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}
		return new DataResponse(
			$this->smartCollectionMapper->findForUserLibrary($user->getUID(), $libraryId),
		);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/libraries/{libraryId}/smart-collections')]
	public function saveSmartCollection(int $libraryId): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}
		$name = trim((string)$this->request->getParam('name', ''));
		if ($name === '') {
			return new DataResponse(['error' => 'Name is required'], Http::STATUS_BAD_REQUEST);
		}
		$saved = $this->smartCollectionMapper->upsert($user->getUID(), $libraryId, [
			'id' => $this->request->getParam('id', ''),
			'name' => $name,
			'matchMode' => $this->request->getParam('matchMode', 'all'),
			'rules' => $this->request->getParam('rules', []),
			'filterQuery' => $this->request->getParam('filterQuery', null),
		]);
		return new DataResponse($saved);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'DELETE', url: '/api/libraries/{libraryId}/smart-collections/{clientId}')]
	public function deleteSmartCollection(int $libraryId, string $clientId): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}
		$this->smartCollectionMapper->deleteByClientId($user->getUID(), $libraryId, $clientId);
		return new DataResponse(['deleted' => true]);
	}

	/**
	 * @return array{dailyGoalMinutes: int, weeklyGoalMinutes: int, reminderEnabled: bool}
	 */
	private function loadGoals(string $userId, int $libraryId): array {
		$raw = $this->config->getUserValue($userId, $this->appName, "practice_goals_{$libraryId}", '');
		if ($raw !== '') {
			$decoded = json_decode($raw, true);
			if (is_array($decoded)) {
				return [
					'dailyGoalMinutes' => max(5, min(600, (int)($decoded['dailyGoalMinutes'] ?? self::DEFAULT_DAILY_GOAL))),
					'weeklyGoalMinutes' => max(15, min(4200, (int)($decoded['weeklyGoalMinutes'] ?? self::DEFAULT_WEEKLY_GOAL))),
					'reminderEnabled' => (bool)($decoded['reminderEnabled'] ?? false),
				];
			}
		}
		return [
			'dailyGoalMinutes' => self::DEFAULT_DAILY_GOAL,
			'weeklyGoalMinutes' => self::DEFAULT_WEEKLY_GOAL,
			'reminderEnabled' => false,
		];
	}
}
