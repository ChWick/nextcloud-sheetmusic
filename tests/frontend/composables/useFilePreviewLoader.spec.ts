import { computed, ref, shallowRef } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { useFilePreviewLoader } from '../../../src/composables/useFilePreviewLoader'

vi.mock('../../../src/utils/file-binary', () => ({
	fetchCachedBinaryFile: vi.fn(async (path: string) => {
		if (path.endsWith('.cho')) {
			return new TextEncoder().encode('{title: Grace}')
		}
		return null
	}),
	preloadCachedBinaryFile: vi.fn().mockResolvedValue(null),
}))

vi.mock('../../../src/utils/pdfjs', () => ({
	loadPdfJsDocument: vi.fn(),
}))

describe('useFilePreviewLoader', () => {
	function createLoader(filePath: string, kind: 'pdf' | 'text' | 'image') {
		return useFilePreviewLoader({
			getFilePath: () => filePath,
			getNextFilePath: () => undefined,
			getBinaryCache: () => undefined,
			getPageOrder: () => null,
			getInitialPageLayout: () => 'single',
			getStartAtEnd: () => false,
			getTargetPage: () => undefined,
			getInterleavedStart: () => false,
			previewFileKind: computed(() => kind),
			pdfStage: ref(document.createElement('div')),
			loadedPdf: shallowRef(null),
			totalPages: ref(1),
			currentPage: ref(1),
			rotation: ref(0),
			autoLayout: ref(false),
			pageLayout: ref('single'),
			doublePageTurnMode: ref('half'),
			doubleSpread: ref<[number, number | null]>([1, null]),
			effectiveDoubleTotalPages: computed(() => 1),
			resolveAutoLayoutForPage: vi.fn().mockResolvedValue('single'),
			clearRenderedStages: vi.fn(),
			renderCurrentView: vi.fn().mockResolvedValue(undefined),
			resetPan: vi.fn(),
			syncObservedSize: vi.fn(),
		})
	}

	it('sets missing-file error when filePath is empty', async () => {
		const loader = createLoader('', 'pdf')
		await loader.loadAndRenderFile()
		expect(loader.errorMessage.value).toContain('Missing file')
		expect(loader.isLoading.value).toBe(false)
	})

	it('decodes text/ChordPro files into textContent and records byte size', async () => {
		const loader = createLoader('/Music/grace.cho', 'text')
		await loader.loadAndRenderFile()
		expect(loader.textContent.value).toBe('{title: Grace}')
		expect(loader.fileSizeBytes.value).toBe(14)
		expect(loader.errorMessage.value).toBe('')
	})

	it('skips binary preload for images', async () => {
		const loader = createLoader('/Music/page.png', 'image')
		await loader.loadAndRenderFile()
		expect(loader.isLoading.value).toBe(false)
		expect(loader.errorMessage.value).toBe('')
	})
})
