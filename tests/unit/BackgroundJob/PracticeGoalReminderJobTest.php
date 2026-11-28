<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Tests\Unit\BackgroundJob;

use OCA\SheetMusic\AppInfo\Application;
use OCA\SheetMusic\BackgroundJob\PracticeGoalReminderJob;
use OCA\SheetMusic\Db\PracticeSessionMapper;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\DB\IResult;
use OCP\DB\QueryBuilder\IExpressionBuilder;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IConfig;
use OCP\IDBConnection;
use OCP\Notification\IManager;
use OCP\Notification\INotification;
use PHPUnit\Framework\TestCase;

final class PracticeGoalReminderJobTest extends TestCase {
	public function testNotifiesUsersWhoEnabledRemindersAndHaveRemainingMinutes(): void {
		$nowTs = strtotime('2026-11-28 18:00:00 UTC');
		$time = $this->createMock(ITimeFactory::class);
		$time->method('getTime')->willReturn($nowTs);

		$rows = [
			// Should notify: reminder enabled, 10m practiced of 30m goal
			['userid' => 'alice', 'configkey' => 'practice_goals_1', 'configvalue' => '{"dailyGoalMinutes":30,"weeklyGoalMinutes":180,"reminderEnabled":true}'],
			// Skip: reminder disabled
			['userid' => 'bob', 'configkey' => 'practice_goals_1', 'configvalue' => '{"dailyGoalMinutes":30,"weeklyGoalMinutes":180,"reminderEnabled":false}'],
			// Skip: already reached goal
			['userid' => 'carol', 'configkey' => 'practice_goals_2', 'configvalue' => '{"dailyGoalMinutes":20,"weeklyGoalMinutes":140,"reminderEnabled":true}'],
			// Skip: already notified today
			['userid' => 'dave', 'configkey' => 'practice_goals_3', 'configvalue' => '{"dailyGoalMinutes":30,"weeklyGoalMinutes":180,"reminderEnabled":true}'],
		];

		$result = $this->createMock(IResult::class);
		$idx = 0;
		$result->method('fetchAssociative')->willReturnCallback(static function () use ($rows, &$idx) {
			return $rows[$idx++] ?? false;
		});

		$expr = $this->createMock(IExpressionBuilder::class);
		$qb = $this->createMock(IQueryBuilder::class);
		$qb->method('expr')->willReturn($expr);
		$qb->method('select')->willReturnSelf();
		$qb->method('from')->willReturnSelf();
		$qb->method('where')->willReturnSelf();
		$qb->method('andWhere')->willReturnSelf();
		$qb->method('createNamedParameter')->willReturn(':p');
		$qb->method('executeQuery')->willReturn($result);

		$db = $this->createMock(IDBConnection::class);
		$db->method('getQueryBuilder')->willReturn($qb);

		$config = $this->createMock(IConfig::class);
		$config->method('getUserValue')->willReturnCallback(
			static fn (string $uid, string $app, string $key): string => $uid === 'dave' ? '2026-11-28' : '',
		);
		$config->expects(self::once())
			->method('setUserValue')
			->with('alice', Application::APP_ID, 'practice_reminder_sent_1', '2026-11-28');

		$mapper = $this->createMock(PracticeSessionMapper::class);
		$mapper->method('getTodayDurationSeconds')->willReturnCallback(
			static fn (string $uid): int => $uid === 'carol' ? 1200 : 600,
		);

		$notification = $this->createMock(INotification::class);
		$notification->method('setApp')->willReturnSelf();
		$notification->expects(self::once())->method('setUser')->with('alice')->willReturnSelf();
		$notification->method('setDateTime')->willReturnSelf();
		$notification->method('setObject')->willReturnSelf();
		$notification->expects(self::once())->method('setSubject')->with('practice_goal_reminder', [
			'remaining' => '20',
			'goal' => '30',
			'libraryId' => '1',
		])->willReturnSelf();

		$notificationManager = $this->createMock(IManager::class);
		$notificationManager->expects(self::once())->method('createNotification')->willReturn($notification);
		$notificationManager->expects(self::once())->method('notify')->with($notification);

		$job = new PracticeGoalReminderJob($time, $db, $config, $mapper, $notificationManager);
		$ref = new \ReflectionMethod($job, 'run');
		$ref->invoke($job, null);
	}
}
