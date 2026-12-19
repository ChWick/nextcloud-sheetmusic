import { computed, ref, shallowRef } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useFilePreviewLoader } from '../../../src/composables/useFilePreviewLoader'
import { MemoryFileBinaryCache } from '../../../src/utils/file-cache'
import * as fileBinary from '../../../src/utils/file-binary'
import * as pdfjs from '../../../src/utils/pdfjs'
import * as enhanceEngine from '../../../src/components/song-pdf/pdf-enhance-engine'

vi.mock('../../../src/utils/file-binary', () => ({
	fetchCachedBinaryFile: vi.fn(async (path: string) => {
		if (path.endsWith('.cho')) {
			return new TextEncoder().encode('{title: Grace}')
		}
		if (path.endsWith('.pdf')) {
			return new Uint8Array([0x25, 0x50, 0x44, 0x46])
		}
		return null
	}),
	preloadCachedBinaryFile: vi.fn().mockResolvedValue(null),
}))

vi.mock('../../../src/utils/pdfjs', () => ({
	loadPdfJsDocument: vi.fn(async () => ({ numPages: 3 })),
	destroyPdfJsDocument: vi.fn(),
}))

vi.mock('../../../src/components/song-pdf/pdf-enhance-engine', () => ({
	inspectPdfDocumentResolutions: vi.fn().mockResolvedValue([{ page: 1, minDpi: 300, maxDpi: 300, imageCount: 1 }]),
}))

describe('useFilePreviewLoader', () => {
	afterEach(() => {
		vi.clearAllMocks()
	})

	function createLoader(
		filePath: string,
		kind: 'pdf' | 'text' | 'image',
		extra: Partial<Parameters<typeof useFilePreviewLoader>[0]> = {},
	) {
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
			...extra,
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

	it('skips eager resolution inspection on PDF load and inspects lazily via ensurePageResolutions', async () => {
		const loader = createLoader('/Music/score.pdf', 'pdf')
		await loader.loadAndRenderFile()
		expect(enhanceEngine.inspectPdfDocumentResolutions).not.toHaveBeenCalled()
		expect(loader.pageResolutions.value).toEqual([])

		const summaries = await loader.ensurePageResolutions()
		expect(enhanceEngine.inspectPdfDocumentResolutions).toHaveBeenCalledTimes(1)
		expect(summaries).toHaveLength(1)
		expect(loader.pageResolutions.value).toHaveLength(1)
	})

	it('transfers huge PDFs (>= 24 MiB) without duplicating the buffer in binary cache', async () => {
		const cache = new MemoryFileBinaryCache(5, 64 * 1024 * 1024)
		const hugeBytes = new Uint8Array(25 * 1024 * 1024)
		cache.set('/Music/huge.pdf', hugeBytes)
		vi.mocked(fileBinary.fetchCachedBinaryFile).mockResolvedValueOnce(hugeBytes)

		const loader = createLoader('/Music/huge.pdf', 'pdf', {
			getBinaryCache: () => cache,
		})
		await loader.loadAndRenderFile()

		// Buffer was transferred directly (same reference, no .slice() copy) and removed from binary cache
		expect(vi.mocked(pdfjs.loadPdfJsDocument).mock.calls[0]?.[0]).toBe(hugeBytes)
		expect(cache.has('/Music/huge.pdf')).toBe(false)
	})
})
