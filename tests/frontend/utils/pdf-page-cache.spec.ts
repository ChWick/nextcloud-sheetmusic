import { afterEach, describe, expect, it } from 'vitest'
import {
	buildRenderedPageCacheKey,
	type CachedRenderedPdfPage,
	computeAdjacentPagesToPreload,
	createRenderedPdfPageCache,
	DEFAULT_PAGE_CACHE_MAX_BYTES,
	getAdaptivePdfRenderBudget,
	LOW_MEMORY_MAX_CANVAS_PIXELS,
	LOW_MEMORY_PAGE_CACHE_MAX_BYTES,
} from '../../../src/utils/pdf-page-cache'
import { FULL_PAGE_CROP } from '../../../src/utils/pdfCrop'

function makeEntry(key: string, pixelBytes = 1024): CachedRenderedPdfPage {
	const canvas = document.createElement('canvas')
	canvas.width = 16
	canvas.height = 16
	return {
		key,
		filePath: '/score.pdf',
		physicalPage: 1,
		canvas,
		viewportWidth: 600,
		viewportHeight: 800,
		displayWidth: 600,
		displayHeight: 800,
		cropBox: FULL_PAGE_CROP,
		cropped: false,
		pixelBytes,
	}
}

describe('utils/pdf-page-cache', () => {
	const originalDeviceMemory = Object.getOwnPropertyDescriptor(navigator, 'deviceMemory')

	afterEach(() => {
		if (originalDeviceMemory) {
			Object.defineProperty(navigator, 'deviceMemory', originalDeviceMemory)
		} else {
			delete (navigator as any).deviceMemory
		}
	})

	it('returns conservative budget on low-memory devices (<= 4 GiB)', () => {
		Object.defineProperty(navigator, 'deviceMemory', { value: 2, configurable: true })
		const lowBudget = getAdaptivePdfRenderBudget()
		expect(lowBudget.maxDpr).toBe(2)
		expect(lowBudget.maxCanvasPixels).toBe(LOW_MEMORY_MAX_CANVAS_PIXELS)
		expect(lowBudget.maxCacheBytes).toBe(LOW_MEMORY_PAGE_CACHE_MAX_BYTES)

		Object.defineProperty(navigator, 'deviceMemory', { value: 8, configurable: true })
		const normalBudget = getAdaptivePdfRenderBudget()
		expect(normalBudget.maxDpr).toBe(2)
		expect(normalBudget.maxCacheBytes).toBe(DEFAULT_PAGE_CACHE_MAX_BYTES)
	})

	it('builds deterministic cache keys that round minor scale/dpr jitter and normalize rotation', () => {
		const k1 = buildRenderedPageCacheKey({
			filePath: '/a.pdf?v=1',
			physicalPage: 3,
			rotation: 360,
			tightCrop: true,
			scale: 1.2501,
			dpr: 2.001,
		})
		const k2 = buildRenderedPageCacheKey({
			filePath: '/a.pdf?v=1',
			physicalPage: 3,
			rotation: 0,
			tightCrop: true,
			scale: 1.2504,
			dpr: 2.004,
		})
		const k3 = buildRenderedPageCacheKey({
			filePath: '/a.pdf?v=1',
			physicalPage: 3,
			rotation: 90,
			tightCrop: true,
			scale: 1.25,
			dpr: 2,
		})
		expect(k1).toBe(k2)
		expect(k1).not.toBe(k3)
	})

	it('evicts oldest unprotected entries by count and byte budget and releases evicted canvases', () => {
		const cache = createRenderedPdfPageCache({ maxEntries: 3, maxBytes: 2500 })
		const e1 = makeEntry('p1', 1000)
		const e2 = makeEntry('p2', 1000)
		const e3 = makeEntry('p3', 1000)

		cache.set(e1)
		cache.set(e2)
		expect(cache.size()).toBe(2)
		expect(cache.byteSize()).toBe(2000)
		expect(cache.ownsCanvas(e1.canvas)).toBe(true)

		// Adding e3 exceeds 2500 byte budget -> evicts p1 unless protected
		cache.set(e3, ['p1'])
		expect(cache.has('p1')).toBe(true)
		expect(cache.has('p2')).toBe(false)
		expect(cache.has('p3')).toBe(true)
		expect(e2.canvas.width).toBe(0)
		expect(e2.canvas.height).toBe(0)
		expect(cache.ownsCanvas(e2.canvas)).toBe(false)

		cache.clear()
		expect(cache.size()).toBe(0)
		expect(cache.byteSize()).toBe(0)
		expect(e1.canvas.width).toBe(0)
		expect(e3.canvas.width).toBe(0)
	})

	it('computes prioritized preload targets for single-page mode (+1, +2, -1, and next file near end)', () => {
		const ordered = [1, 2, 3, 4, 5]
		const mid = computeAdjacentPagesToPreload({
			layout: 'single',
			currentPage: 2,
			doubleSpread: [1, 2],
			doublePageTurnMode: 'spread',
			effectiveDoubleTotalPages: 5,
			orderedPages: ordered,
			activePages: [{ pageNum: 2, index: 2 }],
			canInterleaveWithNext: false,
			hasNextFile: true,
		})
		expect(mid).toEqual([
			{ pageNum: 3, isNextFile: false },
			{ pageNum: 4, isNextFile: false },
			{ pageNum: 1, isNextFile: false },
		])

		const nearEnd = computeAdjacentPagesToPreload({
			layout: 'single',
			currentPage: 4,
			doubleSpread: [3, 4],
			doublePageTurnMode: 'spread',
			effectiveDoubleTotalPages: 5,
			orderedPages: ordered,
			activePages: [{ pageNum: 4, index: 4 }],
			canInterleaveWithNext: false,
			hasNextFile: true,
			nextTargetPage: 2,
		})
		expect(nearEnd).toEqual([
			{ pageNum: 5, isNextFile: false },
			{ pageNum: 3, isNextFile: false },
			{ pageNum: 2, isNextFile: true },
		])
	})

	it('computes prioritized preload targets for double-page spread and step modes without duplicating active pages', () => {
		const ordered = [1, 2, 3, 4, 5, 6]
		const targets = computeAdjacentPagesToPreload({
			layout: 'double',
			currentPage: 2,
			doubleSpread: [2, 3],
			doublePageTurnMode: 'step',
			effectiveDoubleTotalPages: 6,
			orderedPages: ordered,
			activePages: [{ pageNum: 2, index: 2 }, { pageNum: 3, index: 3 }],
			canInterleaveWithNext: false,
			hasNextFile: false,
		})
		// Next step is [3, 4] (4 is new), next+1 is [4, 5] (5 is new), prev is [1, 2] (1 is new)
		expect(targets).toEqual([
			{ pageNum: 4, isNextFile: false },
			{ pageNum: 5, isNextFile: false },
			{ pageNum: 1, isNextFile: false },
		])
	})

	it('returns empty preload list for continuous layout', () => {
		expect(computeAdjacentPagesToPreload({
			layout: 'continuous',
			currentPage: 1,
			doubleSpread: [1, 2],
			doublePageTurnMode: 'spread',
			effectiveDoubleTotalPages: 3,
			orderedPages: [1, 2, 3],
			activePages: [{ pageNum: 1, index: 1 }],
			canInterleaveWithNext: false,
			hasNextFile: false,
		})).toEqual([])
	})
})
