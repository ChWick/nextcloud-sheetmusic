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

	#[NoAdminRequired]
	#[ApiRoute(verb: 'GET', url: '/api/libraries/{libraryId}/recently-opened')]
	public function getRecentlyOpened(int $libraryId): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}
		return new DataResponse($this->loadRecentlyOpened($user->getUID(), $libraryId));
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/libraries/{libraryId}/recently-opened')]
	public function recordRecentlyOpened(int $libraryId): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}
		$songId = (int)$this->request->getParam('songId', 0);
		if ($songId <= 0) {
			return new DataResponse(['error' => 'songId is required'], Http::STATUS_BAD_REQUEST);
		}
		$openedAt = (int)$this->request->getParam('openedAt', 0);
		if ($openedAt <= 0) {
			$openedAt = (int)round(microtime(true) * 1000);
		}

		$map = $this->loadRecentlyOpened($user->getUID(), $libraryId);
		$map[(string)$songId] = $openedAt;

		// Prune entries older than 90 days and keep at most 500 most recent entries
		$cutoffMs = (int)round(microtime(true) * 1000) - (90 * 24 * 60 * 60 * 1000);
		$map = array_filter($map, static fn (int $ts): bool => $ts >= $cutoffMs);
		arsort($map, SORT_NUMERIC);
		if (count($map) > 500) {
			$map = array_slice($map, 0, 500, true);
		}

		$this->config->setUserValue(
			$user->getUID(),
			$this->appName,
			"recently_opened_{$libraryId}",
			json_encode($map) ?: '{}',
		);
		return new DataResponse($map);
	}

	private const ALLOWED_USER_PREF_KEYS = [
		'song_view_mode',
		'song_sort_key',
		'song_sort_order',
		'song_visible_columns',
		'songs_page_size',
		'song_click_mode',
		'song_group_related',
		'stage_clock_mode',
		'stage_input_mapping',
		'active_voices',
		'stylus_settings',
		'setlist_breaks',
		'setlist_concert_plans',
	];

	private const MAX_USER_PREFS_BYTES = 32768;

	#[NoAdminRequired]
	#[ApiRoute(verb: 'GET', url: '/api/user/preferences')]
	public function getUserPreferences(): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}
		return new DataResponse($this->loadUserPreferencesMap($user->getUID()));
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'PUT', url: '/api/user/preferences')]
	public function updateUserPreferences(): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}
		$incoming = $this->request->getParam('preferences');
		if (!is_array($incoming)) {
			return new DataResponse(['error' => 'Invalid preferences payload'], Http::STATUS_BAD_REQUEST);
		}

		$current = $this->loadUserPreferencesMap($user->getUID());
		foreach ($incoming as $key => $value) {
			if (!is_string($key) || !in_array($key, self::ALLOWED_USER_PREF_KEYS, true)) {
				continue;
			}
			if ($value === null) {
				unset($current[$key]);
			} elseif (is_scalar($value) || is_array($value)) {
				$current[$key] = $value;
			}
		}

		$encoded = json_encode($current, JSON_UNESCAPED_UNICODE);
		if ($encoded === false || strlen($encoded) > self::MAX_USER_PREFS_BYTES) {
			return new DataResponse(['error' => 'Preferences payload too large'], Http::STATUS_BAD_REQUEST);
		}

		$this->config->setUserValue($user->getUID(), $this->appName, 'ui_preferences', $encoded);
		return new DataResponse($current);
	}

	/**
	 * @return array<string, mixed>
	 */
	private function loadUserPreferencesMap(string $userId): array {
		$raw = $this->config->getUserValue($userId, $this->appName, 'ui_preferences', '');
		if ($raw === '') {
			return [];
		}
		$decoded = json_decode($raw, true);
		if (!is_array($decoded)) {
			return [];
		}
		$out = [];
		foreach ($decoded as $k => $v) {
			if (is_string($k) && in_array($k, self::ALLOWED_USER_PREF_KEYS, true)) {
				$out[$k] = $v;
			}
		}
		return $out;
	}

	/**
	 * @return array<string, int>
	 */
	private function loadRecentlyOpened(string $userId, int $libraryId): array {
		$raw = $this->config->getUserValue($userId, $this->appName, "recently_opened_{$libraryId}", '');
		if ($raw === '') {
			return [];
		}
		$decoded = json_decode($raw, true);
		if (!is_array($decoded)) {
			return [];
		}
		$out = [];
		foreach ($decoded as $k => $v) {
			$id = (int)$k;
			$ts = (int)$v;
			if ($id > 0 && $ts > 0) {
				$out[(string)$id] = $ts;
			}
		}
		return $out;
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
