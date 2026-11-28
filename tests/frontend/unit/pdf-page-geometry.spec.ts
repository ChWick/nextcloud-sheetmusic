/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import {
	applyCropToPdfPage,
	computePdfJsRenderViewport,
	cropImageBuffer,
	getVisiblePageBox,
	getVisiblePageSize,
} from '../../../src/components/song-pdf/pdf-page-geometry'
import { createImageBuffer } from '../../../src/components/song-pdf/scan-enhance-engine'

describe('pdf-page-geometry', () => {
	it('returns MediaBox when no explicit CropBox is set', async () => {
		const doc = await PDFDocument.create()
		const page = doc.addPage([595, 842])

		expect(getVisiblePageBox(page)).toEqual({ x: 0, y: 0, width: 595, height: 842 })
		expect(getVisiblePageSize(page)).toEqual({ width: 595, height: 842 })
	})

	it('returns CropBox when inset inside MediaBox (e.g. vertical page cropped to horizontal)', async () => {
		const doc = await PDFDocument.create()
		const page = doc.addPage([595, 842])
		page.setCropBox(0, 240, 595, 360)

		expect(getVisiblePageBox(page)).toEqual({ x: 0, y: 240, width: 595, height: 360 })
		expect(getVisiblePageSize(page)).toEqual({ width: 595, height: 360 })
	})

	it('intersects CropBox with MediaBox when CropBox extends beyond MediaBox bounds', async () => {
		const doc = await PDFDocument.create()
		const page = doc.addPage([500, 700])
		page.setMediaBox(20, 30, 480, 670)
		page.setCropBox(0, 100, 600, 400)

		// Intersection: x in [20, 500] -> width 480; y in [100, 500] -> height 400
		expect(getVisiblePageBox(page)).toEqual({ x: 20, y: 100, width: 480, height: 400 })
	})

	it('falls back to MediaBox if CropBox does not overlap MediaBox', async () => {
		const doc = await PDFDocument.create()
		const page = doc.addPage([500, 700])
		page.setCropBox(600, 800, 100, 100)

		expect(getVisiblePageBox(page)).toEqual({ x: 0, y: 0, width: 500, height: 700 })
	})

	it('applies nested crops relative to the current visible box', async () => {
		const doc = await PDFDocument.create()
		const page = doc.addPage([600, 800])

		// First crop: vertical 600x800 -> horizontal 600x400 (middle band)
		applyCropToPdfPage(page, { left: 0, top: 0.25, width: 1, height: 0.5 }, 0)
		expect(getVisiblePageBox(page)).toEqual({ x: 0, y: 200, width: 600, height: 400 })
		expect(page.getMediaBox()).toEqual({ x: 0, y: 200, width: 600, height: 400 })

		// Second crop: trim 10% from left/right of the already-cropped horizontal page
		applyCropToPdfPage(page, { left: 0.1, top: 0, width: 0.8, height: 1 }, 0)
		expect(getVisiblePageBox(page)).toEqual({ x: 60, y: 200, width: 480, height: 400 })
		expect(page.getMediaBox()).toEqual({ x: 60, y: 200, width: 480, height: 400 })
	})

	it('physically crops an ImageBuffer to the exact sub-rectangle', () => {
		const img = createImageBuffer(10, 8, 1, 0)
		// Mark each pixel with y * 10 + x
		for (let y = 0; y < 8; y++) {
			for (let x = 0; x < 10; x++) {
				img.data[y * 10 + x] = y * 10 + x
			}
		}

		// Crop x=[2..7) (width 5), y=[2..6) (height 4)
		const cropped = cropImageBuffer(img, { left: 0.2, top: 0.25, width: 0.5, height: 0.5 })
		expect(cropped.width).toBe(5)
		expect(cropped.height).toBe(4)
		expect(cropped.channels).toBe(1)
		expect(cropped.data[0]).toBe(2 * 10 + 2) // top-left pixel (2, 2)
		expect(cropped.data[3 * 5 + 4]).toBe(5 * 10 + 6) // bottom-right pixel (6, 5)
	})

	it('computes render viewport dimensions with fallback when mock viewport ignores scale', () => {
		const realLikePage = {
			getViewport: ({ scale = 1 }: { scale?: number }) => ({
				width: 600 * scale,
				height: 360 * scale,
			}),
		}
		const res1 = computePdfJsRenderViewport(realLikePage, 2, 0)
		expect(res1.width).toBe(1200)
		expect(res1.height).toBe(720)

		const nonScalingMockPage = {
			getViewport: () => ({ width: 600, height: 360 }),
		}
		const res2 = computePdfJsRenderViewport(nonScalingMockPage, 2, 0)
		expect(res2.width).toBe(1200)
		expect(res2.height).toBe(720)
	})
})
