/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest'
import { PDFDocument, degrees, rgb } from 'pdf-lib'
import {
	PAPER_SIZES,
	computePlacementRect,
	executePlaceOnPage,
	getTargetPageDimensions,
} from '../../../src/components/song-pdf/pdf-place-on-page-engine'

describe('pdf-place-on-page-engine', () => {
	describe('getTargetPageDimensions', () => {
		it('returns portrait A4 dimensions by default', () => {
			expect(getTargetPageDimensions()).toEqual({
				width: PAPER_SIZES.a4.widthPt,
				height: PAPER_SIZES.a4.heightPt,
			})
		})

		it('swaps width and height for landscape orientation', () => {
			expect(getTargetPageDimensions('a4', 'landscape')).toEqual({
				width: PAPER_SIZES.a4.heightPt,
				height: PAPER_SIZES.a4.widthPt,
			})
			expect(getTargetPageDimensions('letter', 'landscape')).toEqual({
				width: 792,
				height: 612,
			})
		})
	})

	describe('computePlacementRect', () => {
		const a4W = PAPER_SIZES.a4.widthPt
		const a4H = PAPER_SIZES.a4.heightPt

		it('centers a cropped landscape A4 strip vertically on A4 portrait at full width', () => {
			const rect = computePlacementRect(595.28, 300, a4W, a4H, {
				verticalAlign: 'center',
				horizontalAlign: 'center',
				margin: 0,
				scaleMode: 'fit',
				scalePercent: 100,
			})

			expect(rect.scale).toBeCloseTo(1, 3)
			expect(rect.width).toBeCloseTo(a4W, 1)
			expect(rect.height).toBeCloseTo(300, 1)
			expect(rect.x).toBeCloseTo(0, 1)
			expect(rect.y).toBeCloseTo((a4H - 300) / 2, 1)
			expect(rect.pdfY).toBeCloseTo((a4H - 300) / 2, 1)
			expect(rect.exceedsPage).toBe(false)
		})

		it('aligns content to top-left and bottom-right respecting margins', () => {
			const topLeft = computePlacementRect(400, 200, a4W, a4H, {
				verticalAlign: 'top',
				horizontalAlign: 'left',
				margin: 24,
				scaleMode: 'original',
				scalePercent: 100,
			})
			expect(topLeft.x).toBe(24)
			expect(topLeft.y).toBe(24)
			expect(topLeft.pdfY).toBeCloseTo(a4H - 24 - 200, 2)

			const bottomRight = computePlacementRect(400, 200, a4W, a4H, {
				verticalAlign: 'bottom',
				horizontalAlign: 'right',
				margin: 24,
				scaleMode: 'original',
				scalePercent: 100,
			})
			expect(bottomRight.x).toBeCloseTo(a4W - 24 - 400, 2)
			expect(bottomRight.y).toBeCloseTo(a4H - 24 - 200, 2)
			expect(bottomRight.pdfY).toBeCloseTo(24, 2)
		})

		it('flags exceedsPage when original size or scalePercent overflows target page', () => {
			const rect = computePlacementRect(800, 300, a4W, a4H, {
				scaleMode: 'original',
				scalePercent: 100,
			})
			expect(rect.exceedsPage).toBe(true)

			const scaledUp = computePlacementRect(595.28, 300, a4W, a4H, {
				scaleMode: 'fit',
				scalePercent: 120,
			})
			expect(scaledUp.exceedsPage).toBe(true)
		})
	})

	describe('executePlaceOnPage', () => {
		async function createCroppedLandscapePdf(pageCount = 1): Promise<PDFDocument> {
			const doc = await PDFDocument.create()
			for (let i = 0; i < pageCount; i++) {
				// Wide landscape strip (cropped top & bottom of an A4 page)
				const page = doc.addPage([595.28, 320])
				page.drawRectangle({
					x: 20,
					y: 20,
					width: 555,
					height: 280,
					color: rgb(0.1, 0.1, 0.1),
				})
			}
			return doc
		}

		it('places a single cropped landscape page onto a blank A4 portrait page', async () => {
			const doc = await createCroppedLandscapePdf(1)

			const result = await executePlaceOnPage(doc, {
				pageIndices: [0],
				paperSize: 'a4',
				orientation: 'portrait',
				verticalAlign: 'top',
				horizontalAlign: 'center',
				margin: 20,
				scaleMode: 'fit',
				scalePercent: 100,
			})

			expect(result.placedCount).toBe(1)
			expect(doc.getPageCount()).toBe(1)

			const saved = await doc.save()
			const reloaded = await PDFDocument.load(saved)
			const page = reloaded.getPage(0)
			const size = page.getSize()
			expect(size.width).toBeCloseTo(PAPER_SIZES.a4.widthPt, 1)
			expect(size.height).toBeCloseTo(PAPER_SIZES.a4.heightPt, 1)
			expect(size.height).toBeGreaterThan(size.width)
		})

		it('places only the requested page in a multi-page PDF without altering other pages', async () => {
			const doc = await createCroppedLandscapePdf(3)

			const result = await executePlaceOnPage(doc, {
				pageIndices: [1],
				paperSize: 'a4',
				orientation: 'portrait',
			})

			expect(result.placedCount).toBe(1)
			expect(doc.getPageCount()).toBe(3)
			expect(doc.getPage(0).getSize().height).toBeCloseTo(320, 1)
			expect(doc.getPage(1).getSize().height).toBeCloseTo(PAPER_SIZES.a4.heightPt, 1)
			expect(doc.getPage(2).getSize().height).toBeCloseTo(320, 1)
		})

		it('places all pages onto blank A4 portrait pages', async () => {
			const doc = await createCroppedLandscapePdf(3)

			const result = await executePlaceOnPage(doc, {
				pageIndices: [0, 1, 2],
				paperSize: 'a4',
				orientation: 'portrait',
			})

			expect(result.placedCount).toBe(3)
			for (let i = 0; i < 3; i++) {
				const size = doc.getPage(i).getSize()
				expect(size.width).toBeCloseTo(PAPER_SIZES.a4.widthPt, 1)
				expect(size.height).toBeCloseTo(PAPER_SIZES.a4.heightPt, 1)
			}
		})

		it('bakes pending crop and rotation onto the target blank page', async () => {
			const doc = await createCroppedLandscapePdf(1)
			doc.getPage(0).setRotation(degrees(90))

			const result = await executePlaceOnPage(doc, {
				pageIndices: [0],
				paperSize: 'letter',
				orientation: 'portrait',
				crops: {
					1: { left: 0.1, top: 0.1, width: 0.8, height: 0.8 },
				},
				rotations: [90],
			})

			expect(result.placedCount).toBe(1)
			const page = doc.getPage(0)
			expect(page.getSize().width).toBeCloseTo(612, 1)
			expect(page.getSize().height).toBeCloseTo(792, 1)
			expect(page.getRotation().angle).toBe(0)
		})

		it('handles blank pages with no content stream without crashing', async () => {
			const doc = await PDFDocument.create()
			doc.addPage([400, 200])

			const result = await executePlaceOnPage(doc, {
				pageIndices: [0],
				paperSize: 'a4',
				orientation: 'portrait',
			})

			expect(result.placedCount).toBe(1)
			expect(doc.getPage(0).getSize().height).toBeCloseTo(PAPER_SIZES.a4.heightPt, 1)
		})

		it('throws when no valid page indices are provided', async () => {
			const doc = await createCroppedLandscapePdf(1)
			await expect(executePlaceOnPage(doc, { pageIndices: [5] })).rejects.toThrow()
		})
	})
})
