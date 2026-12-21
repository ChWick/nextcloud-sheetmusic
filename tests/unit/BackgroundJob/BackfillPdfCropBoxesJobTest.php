<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace BackgroundJob;

use OCA\SheetMusic\BackgroundJob\BackfillPdfCropBoxesJob;
use OCA\SheetMusic\Service\PdfCropService;
use OCP\AppFramework\Utility\ITimeFactory;
use PHPUnit\Framework\TestCase;

final class BackfillPdfCropBoxesJobTest extends TestCase {
	public function testRunEnqueuesUncroppedPdfBatchOfTwo(): void {
		$timeFactory = $this->createMock(ITimeFactory::class);
		$timeFactory->method('getTime')->willReturn(1700000000);

		$pdfCropService = $this->createMock(PdfCropService::class);
		$pdfCropService->expects(self::once())
			->method('enqueueUncroppedPdfBatch')
			->with(2)
			->willReturn(2);

		$job = new class($timeFactory, $pdfCropService) extends BackfillPdfCropBoxesJob {
			public function invokeRun(): void {
				$this->run(null);
			}
		};

		$job->invokeRun();
	}
}
