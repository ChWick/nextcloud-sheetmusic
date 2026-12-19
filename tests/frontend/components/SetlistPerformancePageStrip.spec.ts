import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import SetlistPerformancePageStrip from '../../../src/components/setlists/SetlistPerformancePageStrip.vue'
import { defaultPdfThumbnailCache } from '../../../src/utils/pdf-thumbnail-cache'
import * as pdfjs from '../../../src/utils/pdfjs'

vi.mock('@nextcloud/l10n', () => ({
	translate: (_app: string, text: string, vars?: Record<string, unknown>) => {
		if (!vars) return text
		return text.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''))
	},
}))

vi.mock('../../../src/utils/pdfjs', async (importOriginal) => {
	const actual = await importOriginal<typeof import('../../../src/utils/pdfjs')>()
	return {
		...actual,
		cleanupPdfJsPage: vi.fn(),
		destroyPdfJsDocument: vi.fn(),
		loadPdfJsDocument: vi.fn(),
		releaseCanvas: vi.fn(),
		releaseChildCanvases: vi.fn(),
		renderPdfPageToCanvas: vi.fn().mockResolvedValue({
			cssWidth: 88,
			cssHeight: 124,
			pixelWidth: 132,
			pixelHeight: 186,
			outputScale: 1.5,
		}),
	}
})

describe('SetlistPerformancePageStrip.vue', () => {
	const origIntersectionObserver = globalThis.IntersectionObserver
	const origToBlob = HTMLCanvasElement.prototype.toBlob
	const origGetContext = HTMLCanvasElement.prototype.getContext
	const origCreateImageBitmap = (globalThis as any).createImageBitmap

	afterEach(async () => {
		globalThis.IntersectionObserver = origIntersectionObserver
		HTMLCanvasElement.prototype.toBlob = origToBlob
		HTMLCanvasElement.prototype.getContext = origGetContext
		;(globalThis as any).createImageBitmap = origCreateImageBitmap
		await defaultPdfThumbnailCache.clearAll()
		vi.clearAllMocks()
	})

	it('reuses shared PDFDocumentProxy, caps concurrency, and paints from cache on reopen without calling pdf.js', async () => {
		// Force synchronous rendering of all canvases without IntersectionObserver
		;(globalThis as any).IntersectionObserver = undefined

		const drawImage = vi.fn()
		HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage })) as any
		const fakeBlob = new Blob(['webp-thumb'], { type: 'image/webp' })
		HTMLCanvasElement.prototype.toBlob = function (cb) {
			cb(fakeBlob)
		}
		;(globalThis as any).createImageBitmap = vi.fn(async () => ({
			width: 132,
			height: 186,
			close: vi.fn(),
		}))

		let activeGetPages = 0
		let peakGetPages = 0
		const sharedPdf = {
			numPages: 4,
			getPage: vi.fn(async () => {
				activeGetPages++
				peakGetPages = Math.max(peakGetPages, activeGetPages)
				await new Promise((r) => setTimeout(r, 10))
				activeGetPages--
				return {
					getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale }),
				}
			}),
		}
		const getSharedPdfDoc = vi.fn(() => sharedPdf)

		const wrapper = mount(SetlistPerformancePageStrip, {
			props: {
				open: true,
				songs: [
					{
						itemIndex: 0,
						title: 'High-Res Symphony',
						filePath: '/dav/files/admin/score.pdf?v=1',
						pageCount: 4,
					},
				],
				currentItemIndex: 0,
				currentPage: 1,
				getSharedPdfDoc,
			},
		})

		await vi.waitFor(() => {
			expect(drawImage).toHaveBeenCalledTimes(4)
		})

		// Never parsed a duplicate PDFDocumentProxy via loadPdfJsDocument
		expect(pdfjs.loadPdfJsDocument).not.toHaveBeenCalled()
		// Concurrency capped to MAX_CONCURRENT_THUMB_RENDERS (2)
		expect(peakGetPages).toBeLessThanOrEqual(2)

		// Close and reopen -> all 4 pages paint from cache with ZERO additional pdf.getPage() calls
		await wrapper.setProps({ open: false })
		await wrapper.setProps({ open: true })

		await vi.waitFor(() => {
			expect(drawImage).toHaveBeenCalledTimes(8)
		})
		expect(sharedPdf.getPage).toHaveBeenCalledTimes(4)

		// Unmount must NOT destroy the shared PDF owned by FilePreviewer
		wrapper.unmount()
		expect(pdfjs.destroyPdfJsDocument).not.toHaveBeenCalled()
	})
})
