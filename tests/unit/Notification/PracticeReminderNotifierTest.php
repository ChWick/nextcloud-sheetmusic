<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Tests\Unit\Notification;

use OCA\SheetMusic\AppInfo\Application;
use OCA\SheetMusic\Notification\PracticeReminderNotifier;
use OCP\IL10N;
use OCP\IURLGenerator;
use OCP\L10N\IFactory;
use OCP\Notification\INotification;
use PHPUnit\Framework\TestCase;

final class PracticeReminderNotifierTest extends TestCase {
	public function testPrepareFormatsPracticeGoalNotification(): void {
		$l10n = $this->createMock(IL10N::class);
		$l10n->method('t')->willReturnCallback(
			static fn (string $text, array $params = []): string => empty($params) ? $text : vsprintf($text, $params),
		);

		$l10nFactory = $this->createMock(IFactory::class);
		$l10nFactory->method('get')->willReturn($l10n);

		$urlGenerator = $this->createMock(IURLGenerator::class);
		$urlGenerator->method('imagePath')->willReturn('/apps/sheetmusic/img/app-dark.svg');
		$urlGenerator->method('getAbsoluteURL')->willReturn('https://cloud.example/apps/sheetmusic/img/app-dark.svg');
		$urlGenerator->method('linkToRouteAbsolute')->willReturn('https://cloud.example/apps/sheetmusic/');

		$notification = $this->createMock(INotification::class);
		$notification->method('getApp')->willReturn(Application::APP_ID);
		$notification->method('getObjectType')->willReturn(PracticeReminderNotifier::OBJECT_TYPE);
		$notification->method('getSubjectParameters')->willReturn([
			'remaining' => '15',
			'goal' => '30',
			'libraryId' => '4',
		]);
		$notification->expects(self::once())->method('setParsedSubject')->with('Daily practice reminder');
		$notification->expects(self::once())->method('setParsedMessage')->with('15 min left to reach today’s 30 min practice goal.');
		$notification->expects(self::once())->method('setLink')->with('https://cloud.example/apps/sheetmusic/#/library/4/tools?tool=practice-tracker');

		$notifier = new PracticeReminderNotifier($l10nFactory, $urlGenerator);
		self::assertSame(Application::APP_ID, $notifier->getID());
		self::assertSame($notification, $notifier->prepare($notification, 'en'));
	}
}
