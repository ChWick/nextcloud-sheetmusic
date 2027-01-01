import { computed, ref, shallowRef } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { usePdfStageRenderer } from '../../../src/composables/usePdfStageRenderer'
import * as pdfjs from '../../../src/utils/pdfjs'
import * as pdfStagePreload from '../../../src/utils/pdf-stage-preload'

vi.mock('../../../src/utils/pdfjs', () => ({
	cleanupPdfJsPage: vi.fn(),
	getEffectivePageRotation: vi.fn(() => 0),
	loadPdfJsDocument: vi.fn(),
	releaseCanvas: vi.fn(),
	releaseChildCanvases: vi.fn(),
	renderPdfPageToCanvas: vi.fn().mockResolvedValue(undefined),
}))

describe('usePdfStageRenderer', () => {
	afterEach(() => {
		vi.useRealTimers()
		vi.clearAllMocks()
	})

	function createMockPdf(numPages = 4) {
		return {
			numPages,
			getPage: vi.fn(async (pageNum: number) => ({
				pageNum,
				rotate: 0,
				getViewport: ({ scale }: { scale: number }) => ({
					width: 600 * scale,
					height: 800 * scale,
				}),
			})),
		}
	}

	function createRendererHarness(opts: {
		numPages?: number
		layout?: 'single' | 'double' | 'continuous'
		doublePageTurnMode?: 'spread' | 'step' | 'half'
		onIdleAfterPreload?: ReturnType<typeof vi.fn>
	} = {}) {
		const container = document.createElement('div')
		const stage = document.createElement('div')
		container.appendChild(stage)

		const pdf = createMockPdf(opts.numPages ?? 4)
		const currentPage = ref(1)
		const pageLayout = ref<'continuous' | 'single' | 'double'>(opts.layout ?? 'single')
		const doubleSpread = ref<[number, number | null]>([1, 2])
		const zoomMode = ref<'fit-width' | 'fit-page' | 'custom'>('fit-page')
		const customScale = ref(1)
		const effectiveScale = ref(1)
		const mountAnnotationOverlay = vi.fn()
		const unmountAnnotationOverlays = vi.fn()

		const renderer = usePdfStageRenderer({
			pdfContainer: ref(container),
			pdfStage: ref(stage),
			loadedPdf: shallowRef(pdf),
			currentPage,
			rotation: ref(0),
			autoLayout: ref(false),
			pageLayout,
			doublePageTurnMode: ref(opts.doublePageTurnMode ?? 'step'),
			doubleSpread,
			effectiveDoubleTotalPages: computed(() => pdf.numPages),
			canInterleaveWithNext: computed(() => false),
			zoomMode,
			customScale,
			effectiveScale,
			getFilePath: () => '/Music/score.pdf?v=1',
			getNextFilePath: () => undefined,
			getPageOrder: () => null,
			getNextPageOrder: () => null,
			getNextTargetPage: () => undefined,
			getNoPadding: () => false,
			getTightCrop: () => false,
			getStartAtEnd: () => false,
			getFileId: () => 1,
			getNextFileId: () => undefined,
			resolveAutoLayoutForPage: vi.fn().mockResolvedValue(opts.layout ?? 'single'),
			getCachedPdfDoc: () => null,
			cachePdfDoc: vi.fn(),
			fetchBinaryForNextFile: vi.fn().mockResolvedValue(null),
			mountAnnotationOverlay,
			unmountAnnotationOverlay: vi.fn(),
			unmountAnnotationOverlays,
			onIdleAfterPreload: opts.onIdleAfterPreload,
		})

		return {
			container,
			stage,
			pdf,
			currentPage,
			pageLayout,
			doubleSpread,
			zoomMode,
			customScale,
			effectiveScale,
			mountAnnotationOverlay,
			unmountAnnotationOverlays,
			renderer,
		}
	}

	it('renders single-page layout into pdfStage and mounts annotation overlay', async () => {
		const { stage, mountAnnotationOverlay, unmountAnnotationOverlays, renderer } = createRendererHarness({ numPages: 2 })

		await renderer.renderCurrentView()

		expect(renderer.getRenderedFilePath()).toBe('/Music/score.pdf?v=1')
		expect(stage.childElementCount).toBe(1)
		expect(stage.querySelector('canvas.sheetmusic-pdf-page')).not.toBeNull()
		expect(mountAnnotationOverlay).toHaveBeenCalledTimes(1)

		renderer.clearRenderedStages()
		expect(renderer.getRenderedFilePath()).toBe('')
		expect(stage.childElementCount).toBe(0)
		expect(unmountAnnotationOverlays).toHaveBeenCalled()
	})

	it('preloads next 2 pages during idle time and serves forward/backward turns with zero re-renders', async () => {
		vi.useFakeTimers()
		const onIdleAfterPreload = vi.fn()
		const { pdf, currentPage, stage, renderer } = createRendererHarness({
			numPages: 5,
			layout: 'single',
			onIdleAfterPreload,
		})

		await renderer.renderCurrentView()
		expect(pdfjs.renderPdfPageToCanvas).toHaveBeenCalledTimes(1)
		const page1Canvas = stage.querySelector('canvas.sheetmusic-pdf-page')

		// Let idle preloader warm pages 2 and 3
		await vi.advanceTimersByTimeAsync(500)
		expect(pdfjs.renderPdfPageToCanvas).toHaveBeenCalledTimes(3)
		expect(onIdleAfterPreload).toHaveBeenCalledTimes(1)

		// Turning to page 2 should hit the preload cache with 0 pdf.getPage and 0 renderPdfPageToCanvas calls
		const getPageCallsBeforeTurn = pdf.getPage.mock.calls.length
		const renderCallsBeforeTurn = vi.mocked(pdfjs.renderPdfPageToCanvas).mock.calls.length

		currentPage.value = 2
		await renderer.renderCurrentView()
		expect(pdf.getPage.mock.calls.length).toBe(getPageCallsBeforeTurn)
		expect(vi.mocked(pdfjs.renderPdfPageToCanvas).mock.calls.length).toBe(renderCallsBeforeTurn)

		// Turning back to page 1 should also hit the cache and reuse the exact canvas instance
		currentPage.value = 1
		await renderer.renderCurrentView()
		expect(pdf.getPage.mock.calls.length).toBe(getPageCallsBeforeTurn)
		expect(vi.mocked(pdfjs.renderPdfPageToCanvas).mock.calls.length).toBe(renderCallsBeforeTurn)
		expect(stage.querySelector('canvas.sheetmusic-pdf-page')).toBe(page1Canvas)

		renderer.clearRenderedStages()
	})

	it('reuses the overlapping page canvas in double-page step mode without re-rendering it', async () => {
		vi.useFakeTimers()
		const { doubleSpread, currentPage, stage, renderer } = createRendererHarness({
			numPages: 4,
			layout: 'double',
			doublePageTurnMode: 'step',
		})

		// Render initial spread [1, 2]
		doubleSpread.value = [1, 2]
		currentPage.value = 1
		await renderer.renderCurrentView()
		expect(pdfjs.renderPdfPageToCanvas).toHaveBeenCalledTimes(2)
		const canvasesBefore = Array.from(stage.querySelectorAll('canvas.sheetmusic-pdf-page'))
		const page2Canvas = canvasesBefore[1]

		// Turn immediately (before idle preload) to [2, 3] -> page 2 MUST be reused, only page 3 rendered!
		doubleSpread.value = [2, 3]
		currentPage.value = 2
		await renderer.renderCurrentView()
		expect(pdfjs.renderPdfPageToCanvas).toHaveBeenCalledTimes(3)
		const canvasesAfter = Array.from(stage.querySelectorAll('canvas.sheetmusic-pdf-page'))
		expect(canvasesAfter[0]).toBe(page2Canvas)

		renderer.clearRenderedStages()
	})

	it('keeps both currently visible double-page canvases mounted while a slow uncached page is rendering', async () => {
		const { doubleSpread, currentPage, stage, renderer } = createRendererHarness({
			numPages: 4,
			layout: 'double',
			doublePageTurnMode: 'step',
		})

		// Render initial spread [1, 2]
		doubleSpread.value = [1, 2]
		currentPage.value = 1
		await renderer.renderCurrentView()
		const initialCanvases = Array.from(stage.querySelectorAll('canvas.sheetmusic-pdf-page'))
		expect(initialCanvases).toHaveLength(2)

		// Gate page 3's render so we can inspect the live DOM mid-turn
		let resolvePage3!: () => void
		vi.mocked(pdfjs.renderPdfPageToCanvas).mockImplementationOnce(
			() => new Promise<void>((resolve) => {
				resolvePage3 = resolve
			}) as any,
		)

		doubleSpread.value = [2, 3]
		currentPage.value = 2
		const turnPromise = renderer.renderCurrentView()

		// Flush microtasks so page 2's cache hit has already resolved while page 3 is still pending
		await Promise.resolve()
		await Promise.resolve()
		await Promise.resolve()

		// Both page 1 and page 2 MUST still be mounted in the live stage (no black/empty side!)
		const midTurnCanvases = Array.from(stage.querySelectorAll('canvas.sheetmusic-pdf-page'))
		expect(midTurnCanvases).toHaveLength(2)
		expect(midTurnCanvases[0]).toBe(initialCanvases[0])
		expect(midTurnCanvases[1]).toBe(initialCanvases[1])

		// Once page 3 finishes, stage swaps atomically to [2, 3] reusing page 2's canvas
		resolvePage3()
		await turnPromise
		const finalCanvases = Array.from(stage.querySelectorAll('canvas.sheetmusic-pdf-page'))
		expect(finalCanvases).toHaveLength(2)
		expect(finalCanvases[0]).toBe(initialCanvases[1])

		renderer.clearRenderedStages()
	})

	it('does not replace already-displayed canvases with a low-res jump preview while zooming in', async () => {
		vi.useFakeTimers()
		const previewSpy = vi.spyOn(pdfStagePreload, 'scheduleLowResJumpPreview')
		const { stage, zoomMode, customScale, effectiveScale, renderer } = createRendererHarness({
			numPages: 4,
			layout: 'double',
		})

		await renderer.renderCurrentView()
		const initialScale = effectiveScale.value
		const initialCanvases = Array.from(stage.querySelectorAll('canvas.sheetmusic-pdf-page'))
		expect(initialCanvases).toHaveLength(2)
		previewSpy.mockClear()

		// Gate slow high-res zoomed render (> 140ms) for both spread pages
		const resolvers: Array<() => void> = []
		const gateRender = () => new Promise<void>((resolve) => {
			resolvers.push(resolve)
		}) as any
		vi.mocked(pdfjs.renderPdfPageToCanvas)
			.mockImplementationOnce(gateRender)
			.mockImplementationOnce(gateRender)

		zoomMode.value = 'custom'
		customScale.value = 2.0
		const zoomPromise = renderer.renderCurrentView()

		await vi.advanceTimersByTimeAsync(300)

		// Jump preview must NOT be scheduled for the same already-visible pages,
		// and effectiveScale must remain at the currently mounted canvas scale until swap
		expect(previewSpy).not.toHaveBeenCalled()
		expect(effectiveScale.value).toBe(initialScale)
		expect(Array.from(stage.querySelectorAll('canvas.sheetmusic-pdf-page'))).toEqual(initialCanvases)

		for (const resolve of resolvers) resolve()
		const swapped = await zoomPromise
		expect(swapped).toBe(true)
		expect(effectiveScale.value).toBe(2.0)

		previewSpy.mockRestore()
		renderer.clearRenderedStages()
	})

	it('returns false when a render is superseded before swapping', async () => {
		const { zoomMode, customScale, renderer } = createRendererHarness({ numPages: 2, layout: 'single' })
		await renderer.renderCurrentView()

		let resolveFirst!: () => void
		vi.mocked(pdfjs.renderPdfPageToCanvas).mockImplementationOnce(
			() => new Promise<void>((resolve) => {
				resolveFirst = resolve
			}) as any,
		)

		zoomMode.value = 'custom'
		customScale.value = 1.5
		const firstRender = renderer.renderCurrentView()
		await Promise.resolve()
		await Promise.resolve()

		customScale.value = 2.0
		const secondRender = renderer.renderCurrentView()
		resolveFirst()

		const [firstSwapped, secondSwapped] = await Promise.all([firstRender, secondRender])
		expect(firstSwapped).toBe(false)
		expect(secondSwapped).toBe(true)

		renderer.clearRenderedStages()
	})

	it('scales the double-page spine gap proportionally with zoom ratio relative to fit-page', async () => {
		const { stage, zoomMode, customScale, effectiveScale, renderer } = createRendererHarness({
			numPages: 4,
			layout: 'double',
		})

		// Initial fit-page render (noPadding=false => base doubleGap = 24px)
		await renderer.renderCurrentView()
		const fitScale = effectiveScale.value
		expect(stage.style.gap).toBe('24px')

		// Zooming in 2x scales the spine gap 2x to 48px so CSS pinch preview matches committed layout
		zoomMode.value = 'custom'
		customScale.value = fitScale * 2
		await renderer.renderCurrentView()
		expect(stage.style.gap).toBe('48px')

		renderer.clearRenderedStages()
	})
})
