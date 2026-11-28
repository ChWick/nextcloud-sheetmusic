<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\BackgroundJob;

use DateTimeImmutable;
use OCA\SheetMusic\AppInfo\Application;
use OCA\SheetMusic\Db\PracticeSessionMapper;
use OCA\SheetMusic\Notification\PracticeReminderNotifier;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\TimedJob;
use OCP\IConfig;
use OCP\IDBConnection;
use OCP\Notification\IManager as INotificationManager;

/**
 * Hourly background job that sends a once-daily Nextcloud notification to users
 * who enabled practice goal reminders and have not yet reached today's daily goal.
 */
class PracticeGoalReminderJob extends TimedJob {
	private const INTERVAL_SECONDS = 3600; // 1 hour
	private const GOALS_KEY_PREFIX = 'practice_goals_';
	private const SENT_KEY_PREFIX = 'practice_reminder_sent_';

	public function __construct(
		ITimeFactory $time,
		private IDBConnection $db,
		private IConfig $config,
		private PracticeSessionMapper $practiceSessionMapper,
		private INotificationManager $notificationManager,
	) {
		parent::__construct($time);
		$this->setInterval(self::INTERVAL_SECONDS);
	}

	/**
	 * @param mixed $argument
	 */
	protected function run(mixed $argument): void {
		$nowTs = $this->time->getTime();
		$todayDate = gmdate('Y-m-d', $nowTs);
		$dayStartMs = (int)(new DateTimeImmutable($todayDate . ' 00:00:00 UTC'))->getTimestamp() * 1000;

		$qb = $this->db->getQueryBuilder();
		$qb->select('userid', 'configkey', 'configvalue')
			->from('preferences')
			->where($qb->expr()->eq('appid', $qb->createNamedParameter(Application::APP_ID)))
			->andWhere($qb->expr()->like('configkey', $qb->createNamedParameter(self::GOALS_KEY_PREFIX . '%')));

		$result = $qb->executeQuery();
		while ($row = $result->fetchAssociative()) {
			$userId = (string)($row['userid'] ?? '');
			$configKey = (string)($row['configkey'] ?? '');
			$rawValue = (string)($row['configvalue'] ?? '');
			if ($userId === '' || !str_starts_with($configKey, self::GOALS_KEY_PREFIX)) {
				continue;
			}
			$libraryId = (int)substr($configKey, strlen(self::GOALS_KEY_PREFIX));
			if ($libraryId <= 0) {
				continue;
			}

			$decoded = json_decode($rawValue, true);
			if (!is_array($decoded) || empty($decoded['reminderEnabled'])) {
				continue;
			}

			$sentKey = self::SENT_KEY_PREFIX . $libraryId;
			if ($this->config->getUserValue($userId, Application::APP_ID, $sentKey, '') === $todayDate) {
				continue;
			}

			$dailyGoal = max(5, min(600, (int)($decoded['dailyGoalMinutes'] ?? 30)));
			$todaySeconds = $this->practiceSessionMapper->getTodayDurationSeconds($userId, $libraryId, $dayStartMs);
			$todayMinutes = (int)floor($todaySeconds / 60);
			$remaining = $dailyGoal - $todayMinutes;
			if ($remaining <= 0) {
				continue;
			}

			$notification = $this->notificationManager->createNotification();
			$notification->setApp(Application::APP_ID)
				->setUser($userId)
				->setDateTime(new \DateTime('@' . $nowTs))
				->setObject(PracticeReminderNotifier::OBJECT_TYPE, "{$libraryId}_{$todayDate}")
				->setSubject(PracticeReminderNotifier::SUBJECT_KEY, [
					'remaining' => (string)$remaining,
					'goal' => (string)$dailyGoal,
					'libraryId' => (string)$libraryId,
				]);
			$this->notificationManager->notify($notification);
			$this->config->setUserValue($userId, Application::APP_ID, $sentKey, $todayDate);
		}
		$result->closeCursor();
	}
}
