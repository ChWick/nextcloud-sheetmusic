<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Tests\Unit\Controller;

use OCA\SheetMusic\Controller\PracticeAndSmartCollectionController;
use OCA\SheetMusic\Db\PracticeSessionMapper;
use OCA\SheetMusic\Db\SmartCollectionMapper;
use OCP\AppFramework\Http;
use OCP\IConfig;
use OCP\IRequest;
use OCP\IUser;
use OCP\IUserSession;
use PHPUnit\Framework\TestCase;

final class PracticeAndSmartCollectionControllerTest extends TestCase {
	private function createUserSession(?string $uid): IUserSession {
		$session = $this->createMock(IUserSession::class);
		if ($uid === null) {
			$session->method('getUser')->willReturn(null);
			return $session;
		}
		$user = $this->createMock(IUser::class);
		$user->method('getUID')->willReturn($uid);
		$session->method('getUser')->willReturn($user);
		return $session;
	}

	private function createRequestWithParams(array $params): IRequest {
		$request = $this->createMock(IRequest::class);
		$request->method('getParam')->willReturnCallback(
			static fn (string $key, mixed $default = null) => $params[$key] ?? $default,
		);
		return $request;
	}

	public function testUnauthenticatedRequestsReturn401(): void {
		$controller = new PracticeAndSmartCollectionController(
			'sheetmusic',
			$this->createRequestWithParams([]),
			$this->createMock(PracticeSessionMapper::class),
			$this->createMock(SmartCollectionMapper::class),
			$this->createMock(IConfig::class),
			$this->createUserSession(null),
		);

		self::assertSame(Http::STATUS_UNAUTHORIZED, $controller->getPracticeData(1)->getStatus());
		self::assertSame(Http::STATUS_UNAUTHORIZED, $controller->createPracticeSession(1)->getStatus());
		self::assertSame(Http::STATUS_UNAUTHORIZED, $controller->deletePracticeSession(1, 5)->getStatus());
		self::assertSame(Http::STATUS_UNAUTHORIZED, $controller->updatePracticeGoals(1)->getStatus());
		self::assertSame(Http::STATUS_UNAUTHORIZED, $controller->getSmartCollections(1)->getStatus());
		self::assertSame(Http::STATUS_UNAUTHORIZED, $controller->saveSmartCollection(1)->getStatus());
		self::assertSame(Http::STATUS_UNAUTHORIZED, $controller->deleteSmartCollection(1, 'c1')->getStatus());
	}

	public function testGetPracticeDataScopesToAuthenticatedUser(): void {
		$practiceMapper = $this->createMock(PracticeSessionMapper::class);
		$practiceMapper->expects(self::once())
			->method('findForUserLibrary')
			->with('alice', 7)
			->willReturn([['id' => '1', 'songId' => 5, 'durationSeconds' => 120]]);

		$config = $this->createMock(IConfig::class);
		$config->expects(self::once())
			->method('getUserValue')
			->with('alice', 'sheetmusic', 'practice_goals_7', '')
			->willReturn('{"dailyGoalMinutes":45,"weeklyGoalMinutes":240}');

		$controller = new PracticeAndSmartCollectionController(
			'sheetmusic',
			$this->createRequestWithParams([]),
			$practiceMapper,
			$this->createMock(SmartCollectionMapper::class),
			$config,
			$this->createUserSession('alice'),
		);

		$response = $controller->getPracticeData(7);
		self::assertSame(Http::STATUS_OK, $response->getStatus());
		$data = $response->getData();
		self::assertSame(
			['dailyGoalMinutes' => 45, 'weeklyGoalMinutes' => 240, 'reminderEnabled' => false],
			$data['goals'],
		);
		self::assertCount(1, $data['sessions']);
	}

	public function testCreatePracticeSessionValidatesDurationAndPersistsTempoAndNotes(): void {
		$practiceMapper = $this->createMock(PracticeSessionMapper::class);
		$practiceMapper->expects(self::once())
			->method('insert')
			->with(
				'bob',
				3,
				self::callback(static fn (array $in): bool
					=> $in['songId'] === 12
					&& $in['durationSeconds'] === 900
					&& $in['tempoBpm'] === 112
					&& $in['notes'] === 'Slow practice of bar 24'
				),
			)
			->willReturn(['id' => '99', 'songId' => 12, 'durationSeconds' => 900, 'tempoBpm' => 112, 'notes' => 'Slow practice of bar 24']);

		$controller = new PracticeAndSmartCollectionController(
			'sheetmusic',
			$this->createRequestWithParams([
				'songId' => 12,
				'songTitle' => 'Etude',
				'durationSeconds' => 900,
				'tempoBpm' => 112,
				'notes' => 'Slow practice of bar 24',
			]),
			$practiceMapper,
			$this->createMock(SmartCollectionMapper::class),
			$this->createMock(IConfig::class),
			$this->createUserSession('bob'),
		);

		$response = $controller->createPracticeSession(3);
		self::assertSame(Http::STATUS_CREATED, $response->getStatus());
		self::assertSame('99', $response->getData()['id']);

		$invalidController = new PracticeAndSmartCollectionController(
			'sheetmusic',
			$this->createRequestWithParams(['durationSeconds' => 0]),
			$this->createMock(PracticeSessionMapper::class),
			$this->createMock(SmartCollectionMapper::class),
			$this->createMock(IConfig::class),
			$this->createUserSession('bob'),
		);
		self::assertSame(Http::STATUS_BAD_REQUEST, $invalidController->createPracticeSession(3)->getStatus());
	}

	public function testDeletePracticeSessionAndUpdateGoalsScopeToUser(): void {
		$practiceMapper = $this->createMock(PracticeSessionMapper::class);
		$practiceMapper->expects(self::once())
			->method('deleteById')
			->with('alice', 2, 55);

		$config = $this->createMock(IConfig::class);
		$config->expects(self::once())
			->method('setUserValue')
			->with('alice', 'sheetmusic', 'practice_goals_2', '{"dailyGoalMinutes":5,"weeklyGoalMinutes":4200,"reminderEnabled":true}');

		$controller = new PracticeAndSmartCollectionController(
			'sheetmusic',
			$this->createRequestWithParams(['dailyGoalMinutes' => 1, 'weeklyGoalMinutes' => 99999, 'reminderEnabled' => true]),
			$practiceMapper,
			$this->createMock(SmartCollectionMapper::class),
			$config,
			$this->createUserSession('alice'),
		);

		self::assertSame(['deleted' => true], $controller->deletePracticeSession(2, 55)->getData());
		self::assertSame(
			['dailyGoalMinutes' => 5, 'weeklyGoalMinutes' => 4200, 'reminderEnabled' => true],
			$controller->updatePracticeGoals(2)->getData(),
		);
	}

	public function testSmartCollectionCrudValidatesAndScopesToUser(): void {
		$smartMapper = $this->createMock(SmartCollectionMapper::class);
		$smartMapper->expects(self::once())
			->method('upsert')
			->with('alice', 4, self::callback(static fn (array $in): bool => $in['name'] === 'Jazz Standards'))
			->willReturn(['id' => 'smart-1', 'name' => 'Jazz Standards', 'matchMode' => 'all', 'rules' => []]);
		$smartMapper->expects(self::once())
			->method('deleteByClientId')
			->with('alice', 4, 'smart-1');

		$controller = new PracticeAndSmartCollectionController(
			'sheetmusic',
			$this->createRequestWithParams(['id' => 'smart-1', 'name' => 'Jazz Standards', 'matchMode' => 'all', 'rules' => []]),
			$this->createMock(PracticeSessionMapper::class),
			$smartMapper,
			$this->createMock(IConfig::class),
			$this->createUserSession('alice'),
		);

		self::assertSame('smart-1', $controller->saveSmartCollection(4)->getData()['id']);
		self::assertSame(['deleted' => true], $controller->deleteSmartCollection(4, 'smart-1')->getData());

		$emptyNameController = new PracticeAndSmartCollectionController(
			'sheetmusic',
			$this->createRequestWithParams(['name' => '   ']),
			$this->createMock(PracticeSessionMapper::class),
			$this->createMock(SmartCollectionMapper::class),
			$this->createMock(IConfig::class),
			$this->createUserSession('alice'),
		);
		self::assertSame(Http::STATUS_BAD_REQUEST, $emptyNameController->saveSmartCollection(4)->getStatus());
	}

	public function testUserPreferencesGetAndUpdateFilterAllowedKeysAndScopeToUser(): void {
		$storedJson = '';
		$config = $this->createMock(IConfig::class);
		$config->method('getUserValue')
			->willReturnCallback(static function (string $uid, string $app, string $key, string $default = '') use (&$storedJson): string {
				return ($uid === 'alice' && $app === 'sheetmusic' && $key === 'ui_preferences' && $storedJson !== '')
					? $storedJson
					: $default;
			});
		$config->method('setUserValue')
			->willReturnCallback(static function (string $uid, string $app, string $key, string $val) use (&$storedJson): void {
				if ($uid === 'alice' && $app === 'sheetmusic' && $key === 'ui_preferences') {
					$storedJson = $val;
				}
			});

		$unauthController = new PracticeAndSmartCollectionController(
			'sheetmusic',
			$this->createRequestWithParams([]),
			$this->createMock(PracticeSessionMapper::class),
			$this->createMock(SmartCollectionMapper::class),
			$config,
			$this->createUserSession(null),
		);
		self::assertSame(Http::STATUS_UNAUTHORIZED, $unauthController->getUserPreferences()->getStatus());
		self::assertSame(Http::STATUS_UNAUTHORIZED, $unauthController->updateUserPreferences()->getStatus());

		$controller = new PracticeAndSmartCollectionController(
			'sheetmusic',
			$this->createRequestWithParams([
				'preferences' => [
					'song_view_mode' => 'cards',
					'songs_page_size' => 100,
					'song_group_related' => true,
					'disallowed_arbitrary_key' => 'ignored',
				],
			]),
			$this->createMock(PracticeSessionMapper::class),
			$this->createMock(SmartCollectionMapper::class),
			$config,
			$this->createUserSession('alice'),
		);

		$saveRes = $controller->updateUserPreferences();
		self::assertSame(Http::STATUS_OK, $saveRes->getStatus());
		self::assertSame([
			'song_view_mode' => 'cards',
			'songs_page_size' => 100,
			'song_group_related' => true,
		], $saveRes->getData());

		$getRes = $controller->getUserPreferences();
		self::assertSame(Http::STATUS_OK, $getRes->getStatus());
		self::assertSame([
			'song_view_mode' => 'cards',
			'songs_page_size' => 100,
			'song_group_related' => true,
		], $getRes->getData());
	}
}
