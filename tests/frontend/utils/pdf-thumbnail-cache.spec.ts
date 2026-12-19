import { afterEach, describe, expect, it, vi } from 'vitest'
import {
	buildOutwardPageOrder,
	buildThumbnailCacheKey,
	createPdfThumbnailCache,
	precomputeSongThumbnailsInIdle,
} from '../../../src/utils/pdf-thumbnail-cache'
import * as pdfjs from '../../../src/utils/pdfjs'

vi.mock('../../../src/utils/pdfjs', async (importOriginal) => {
	const actual = await importOriginal<typeof import('../../../src/utils/pdfjs')>()
	return {
		...actual,
		cleanupPdfJsPage: vi.fn(),
		releaseCanvas: vi.fn(),
		renderPdfPageToCanvas: vi.fn().mockResolvedValue({
			cssWidth: 88,
			cssHeight: 124,
			pixelWidth: 132,
			pixelHeight: 186,
			outputScale: 1.5,
		}),
	}
})

describe('utils/pdf-thumbnail-cache', () => {
	afterEach(() => {
		vi.useRealTimers()
		vi.clearAllMocks()
	})

	it('builds outward page order radiating from the current page without duplicates', () => {
		expect(buildOutwardPageOrder([1, 2, 3, 4, 5], 3)).toEqual([3, 4, 2, 5, 1])
		expect(buildOutwardPageOrder([10, 20, 10, 30], 1)).toEqual([10, 20, 30])
		expect(buildOutwardPageOrder([], 1)).toEqual([])
	})

	it('deduplicates concurrent getOrRender calls and caches in L1 memory', async () => {
		const fakeBlob = new Blob(['thumb'], { type: 'image/webp' })
		const origToBlob = HTMLCanvasElement.prototype.toBlob
		HTMLCanvasElement.prototype.toBlob = function (cb) {
			cb(fakeBlob)
		}
		try {
			const cache = createPdfThumbnailCache({ useIndexedDb: false })
			const pdf = {
				getPage: vi.fn(async () => ({
					getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale }),
				})),
			}

			const [a, b] = await Promise.all([
				cache.getOrRender({ pdf, fileKey: '/song.pdf?v=1', physicalPage: 2 }),
				cache.getOrRender({ pdf, fileKey: '/song.pdf?v=1', physicalPage: 2 }),
			])

			expect(a).not.toBeNull()
			expect(b).toBe(a)
			expect(pdf.getPage).toHaveBeenCalledTimes(1)
			expect(pdfjs.renderPdfPageToCanvas).toHaveBeenCalledTimes(1)

			// Subsequent lookup hits L1 without calling pdf.js again
			const c = await cache.getOrRender({ pdf, fileKey: '/song.pdf?v=1', physicalPage: 2 })
			expect(c).toBe(a)
			expect(pdf.getPage).toHaveBeenCalledTimes(1)
		} finally {
			HTMLCanvasElement.prototype.toBlob = origToBlob
		}
	})

	it('trickle-precomputes thumbnails during idle time in outward order and stops immediately when stale', async () => {
		vi.useFakeTimers()
		const fakeBlob = new Blob(['thumb'], { type: 'image/webp' })
		const origToBlob = HTMLCanvasElement.prototype.toBlob
		HTMLCanvasElement.prototype.toBlob = function (cb) {
			cb(fakeBlob)
		}
		try {
			const cache = createPdfThumbnailCache({ useIndexedDb: false })
			// Pre-populate page 3 so idle precompute skips it
			await cache.set(buildThumbnailCacheKey('/song.pdf?v=2', 3, 88), {
				blob: fakeBlob,
				width: 132,
				height: 186,
				sizeBytes: fakeBlob.size,
			})

			const renderedPages: number[] = []
			const pdf = {
				getPage: vi.fn(async (pageNum: number) => {
					renderedPages.push(pageNum)
					return {
						getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale }),
					}
				}),
			}

			let stale = false
			const cancel = precomputeSongThumbnailsInIdle({
				pdf,
				fileKey: '/song.pdf?v=2',
				orderedPages: [1, 2, 3, 4, 5],
				currentLogicalPage: 3,
				cache,
				isStale: () => stale,
			})

			// Advance enough for page 3 (skip) + page 4 + page 2
			await vi.advanceTimersByTimeAsync(1200)
			expect(renderedPages.slice(0, 2)).toEqual([4, 2])
			expect(renderedPages).not.toContain(3)

			// Mark stale and verify no further pages render
			stale = true
			const countAtStale = renderedPages.length
			await vi.advanceTimersByTimeAsync(2000)
			expect(renderedPages.length).toBe(countAtStale)
			cancel()
		} finally {
			HTMLCanvasElement.prototype.toBlob = origToBlob
		}
	})

	it('uses precomputed server thumbnail when available and remembers 404 misses per fileId', async () => {
		const serverBlob = new Blob(['server-webp'], { type: 'image/webp' })
		const localBlob = new Blob(['local-webp'], { type: 'image/webp' })
		const origFetch = globalThis.fetch
		const origToBlob = HTMLCanvasElement.prototype.toBlob
		HTMLCanvasElement.prototype.toBlob = function (cb) {
			cb(localBlob)
		}
		const fetchMock = vi.fn(async (url: string) => {
			if (url.includes('fileId=10')) {
				return { ok: true, status: 200, blob: async () => serverBlob } as Response
			}
			return { ok: false, status: 404 } as Response
		})
		globalThis.fetch = fetchMock as any

		try {
			const cache = createPdfThumbnailCache({ useIndexedDb: false })
			const pdf = {
				getPage: vi.fn(async () => ({
					getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale }),
				})),
			}

			// File 10 hits server thumbnail -> ZERO pdf.js work
			const fromServer = await cache.getOrRender({ pdf, fileKey: '/a.pdf?v=1', fileId: 10, physicalPage: 1 })
			expect(fromServer?.blob).toBe(serverBlob)
			expect(pdf.getPage).not.toHaveBeenCalled()

			// File 20 returns 404 on page 1 -> falls back to PDF.js and remembers miss for page 2
			await cache.getOrRender({ pdf, fileKey: '/b.pdf?v=1', fileId: 20, physicalPage: 1 })
			await cache.getOrRender({ pdf, fileKey: '/b.pdf?v=1', fileId: 20, physicalPage: 2 })
			expect(pdf.getPage).toHaveBeenCalledTimes(2)
			// Only 1 fetch for fileId=10 and 1 fetch for fileId=20 (page 2 skipped server fetch!)
			expect(fetchMock).toHaveBeenCalledTimes(2)
		} finally {
			globalThis.fetch = origFetch
			HTMLCanvasElement.prototype.toBlob = origToBlob
		}
	})
})
