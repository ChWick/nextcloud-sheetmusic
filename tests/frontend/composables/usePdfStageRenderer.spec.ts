import { computed, ref, shallowRef } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { usePdfStageRenderer } from '../../../src/composables/usePdfStageRenderer'

vi.mock('../../../src/utils/pdfjs', () => ({
	cleanupPdfJsPage: vi.fn(),
	getEffectivePageRotation: vi.fn(() => 0),
	loadPdfJsDocument: vi.fn(),
	releaseCanvas: vi.fn(),
	releaseChildCanvases: vi.fn(),
	renderPdfPageToCanvas: vi.fn().mockResolvedValue(undefined),
}))

describe('usePdfStageRenderer', () => {
	function createMockPdf(numPages = 2) {
		return {
			numPages,
			getPage: vi.fn(async () => ({
				rotate: 0,
				getViewport: ({ scale }: { scale: number }) => ({
					width: 600 * scale,
					height: 800 * scale,
				}),
			})),
		}
	}

	it('renders single-page layout into pdfStage and mounts annotation overlay', async () => {
		const container = document.createElement('div')
		const stage = document.createElement('div')
		container.appendChild(stage)

		const pdf = createMockPdf(2)
		const mountAnnotationOverlay = vi.fn()
		const unmountAnnotationOverlays = vi.fn()

		const renderer = usePdfStageRenderer({
			pdfContainer: ref(container),
			pdfStage: ref(stage),
			loadedPdf: shallowRef(pdf),
			currentPage: ref(1),
			rotation: ref(0),
			autoLayout: ref(false),
			pageLayout: ref('single'),
			doublePageTurnMode: ref('half'),
			doubleSpread: ref<[number, number | null]>([1, 2]),
			effectiveDoubleTotalPages: computed(() => 2),
			canInterleaveWithNext: computed(() => false),
			zoomMode: ref('fit-page'),
			customScale: ref(1),
			effectiveScale: ref(1),
			getFilePath: () => '/Music/score.pdf',
			getNextFilePath: () => undefined,
			getPageOrder: () => null,
			getNextPageOrder: () => null,
			getNextTargetPage: () => undefined,
			getNoPadding: () => false,
			getTightCrop: () => false,
			getStartAtEnd: () => false,
			getFileId: () => 1,
			getNextFileId: () => undefined,
			resolveAutoLayoutForPage: vi.fn().mockResolvedValue('single'),
			getCachedPdfDoc: () => null,
			cachePdfDoc: vi.fn(),
			fetchBinaryForNextFile: vi.fn().mockResolvedValue(null),
			mountAnnotationOverlay,
			unmountAnnotationOverlay: vi.fn(),
			unmountAnnotationOverlays,
		})

		await renderer.renderCurrentView()

		expect(renderer.getRenderedFilePath()).toBe('/Music/score.pdf')
		expect(stage.childElementCount).toBe(1)
		expect(stage.querySelector('canvas.sheetmusic-pdf-page')).not.toBeNull()
		expect(mountAnnotationOverlay).toHaveBeenCalledTimes(1)

		renderer.clearRenderedStages()
		expect(renderer.getRenderedFilePath()).toBe('')
		expect(stage.childElementCount).toBe(0)
		expect(unmountAnnotationOverlays).toHaveBeenCalled()
	})
})
