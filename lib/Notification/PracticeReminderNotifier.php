<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Notification;

use OCA\SheetMusic\AppInfo\Application;
use OCP\IURLGenerator;
use OCP\L10N\IFactory;
use OCP\Notification\INotification;
use OCP\Notification\INotifier;

class PracticeReminderNotifier implements INotifier {
	public const OBJECT_TYPE = 'practice_reminder';
	public const SUBJECT_KEY = 'practice_goal_reminder';

	public function __construct(
		private IFactory $l10nFactory,
		private IURLGenerator $urlGenerator,
	) {
	}

	public function getID(): string {
		return Application::APP_ID;
	}

	public function getName(): string {
		return $this->l10nFactory->get(Application::APP_ID)->t('Sheet Music');
	}

	public function prepare(INotification $notification, string $languageCode): INotification {
		if ($notification->getApp() !== Application::APP_ID || $notification->getObjectType() !== self::OBJECT_TYPE) {
			throw new \InvalidArgumentException('Unknown notification');
		}

		$l = $this->l10nFactory->get(Application::APP_ID, $languageCode);
		$params = $notification->getSubjectParameters();
		$remaining = (string)($params['remaining'] ?? '30');
		$goal = (string)($params['goal'] ?? '30');
		$libraryId = (int)($params['libraryId'] ?? 0);

		$notification->setIcon($this->urlGenerator->getAbsoluteURL($this->urlGenerator->imagePath(Application::APP_ID, 'app-dark.svg')));
		$notification->setParsedSubject($l->t('Daily practice reminder'));
		$notification->setParsedMessage(
			$l->t(
				'%s min left to reach today’s %s min practice goal.',
				[$remaining, $goal],
			),
		);

		$baseUrl = $this->urlGenerator->linkToRouteAbsolute('sheetmusic.page.index');
		if ($libraryId > 0) {
			$notification->setLink($baseUrl . '#/library/' . $libraryId . '/tools?tool=practice-tracker');
		} else {
			$notification->setLink($baseUrl);
		}

		return $notification;
	}
}
