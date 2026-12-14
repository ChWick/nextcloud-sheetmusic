import { computed, ref, shallowRef } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import type { Song, SongFile } from '../../../../src/types/song'
import { usePdfDocumentActions } from '../../../../src/components/song-pdf/usePdfDocumentActions'

const {
	mockShowError,
	mockShowSuccess,
	mockFetchUncachedBinaryFile,
	mockLoadPdfJsDocument,
	mockDestroyPdfJsDocument,
	mockUpdateSongFile,
	mockInspectResolutions,
} = vi.hoisted(() => ({
	mockShowError: vi.fn(),
	mockShowSuccess: vi.fn(),
	mockFetchUncachedBinaryFile: vi.fn(),
	mockLoadPdfJsDocument: vi.fn(),
	mockDestroyPdfJsDocument: vi.fn(() => Promise.resolve()),
	mockUpdateSongFile: vi.fn(),
	mockInspectResolutions: vi.fn(() => Promise.resolve([])),
}))

vi.mock('@nextcloud/dialogs', () => ({
	showError: mockShowError,
	showSuccess: mockShowSuccess,
}))

vi.mock('../../../../src/utils/file-binary', () => ({
	fetchUncachedBinaryFile: mockFetchUncachedBinaryFile,
}))

vi.mock('../../../../src/utils/pdfjs', () => ({
	loadPdfJsDocument: mockLoadPdfJsDocument,
	destroyPdfJsDocument: mockDestroyPdfJsDocument,
}))

vi.mock('../../../../src/api/songFiles', () => ({
	updateSongFile: mockUpdateSongFile,
}))

vi.mock('../../../../src/components/song-pdf/pdf-enhance-engine', async (importOriginal) => {
	const actual = await importOriginal<typeof import('../../../../src/components/song-pdf/pdf-enhance-engine')>()
	return {
		...actual,
		inspectPdfDocumentResolutions: mockInspectResolutions,
	}
})

async function createSamplePdfBytes(pageCount = 2): Promise<Uint8Array> {
	const doc = await PDFDocument.create()
	for (let i = 0; i < pageCount; i++) {
		doc.addPage([200, 300])
	}
	return doc.save()
}

function createHarness(targetFileOverride?: SongFile) {
	const file: SongFile | undefined = targetFileOverride === undefined
		? { id: 42, path: '/Songs/Test/score.pdf', type: 1 } as SongFile
		: targetFileOverride
	const song = computed<Song>(() => ({
		id: 7,
		title: 'Test Song',
		lastModified: 1700000000,
		files: file ? [file] : [],
		bookmarks: [],
	} as unknown as Song))
	const libraryId = computed(() => 3)
	const targetFile = computed(() => file)
	const totalPages = ref(2)
	const originalPdfBytes = shallowRef<Uint8Array | null>(null)
	const activePdfDoc = shallowRef<any>(null)
	const pageRotations = ref<number[]>([0, 0])
	const pageRotateCropToOriginal = ref<Record<number, boolean>>({})
	const pageCrops = ref<Record<number, any>>({})
	const pageEnhancements = ref<Record<number, any>>({})
	const deletedPages = ref<Set<number>>(new Set())
	const hasAnyJoin = ref(false)
	const hasAnyPlace = ref(false)
	const hasAnyEnhance = computed(() => false)
	const thumbnailCanvases = ref<Record<number, HTMLCanvasElement>>({})
	const selectedPages = ref<number[]>([])
	const callbacks = {
		isPageEnhanced: vi.fn(() => false),
		cleanupThumbnailObserver: vi.fn(),
		initThumbnailObserver: vi.fn(),
		resetEditsForPageCount: vi.fn(),
		reindexEditsAfterJoin: vi.fn(),
		clearEditsForPlacedPages: vi.fn(),
		initSplitSegments: vi.fn(),
		initBookmarksFromSong: vi.fn(),
		onSaved: vi.fn(),
	}

	const actions = usePdfDocumentActions({
		song,
		libraryId,
		targetFile,
		totalPages,
		originalPdfBytes,
		activePdfDoc,
		pageRotations,
		pageRotateCropToOriginal,
		pageCrops,
		pageEnhancements,
		deletedPages,
		hasAnyJoin,
		hasAnyPlace,
		hasAnyEnhance,
		thumbnailCanvases,
		selectedPages,
		...callbacks,
	})

	return {
		actions,
		totalPages,
		originalPdfBytes,
		activePdfDoc,
		pageRotations,
		deletedPages,
		hasAnyJoin,
		hasAnyPlace,
		callbacks,
	}
}

describe('usePdfDocumentActions', () => {
	beforeEach(() => {
		vi.clearAllMocks()
	})

	it('reports an error when loadPdf is called without a target file path', async () => {
		const { actions } = createHarness({ id: 1, path: '', type: 1 } as SongFile)
		await actions.loadPdf()

		expect(actions.errorMessage.value).toContain('No PDF file found')
		expect(mockShowError).toHaveBeenCalledTimes(1)
		expect(mockFetchUncachedBinaryFile).not.toHaveBeenCalled()
	})

	it('loads PDF bytes, initializes edits/splits/bookmarks, and starts thumbnail observer', async () => {
		const bytes = await createSamplePdfBytes(3)
		const fakePdf = { numPages: 3 }
		mockFetchUncachedBinaryFile.mockResolvedValue(bytes)
		mockLoadPdfJsDocument.mockResolvedValue(fakePdf)

		const { actions, totalPages, originalPdfBytes, activePdfDoc, callbacks } = createHarness()
		await actions.loadPdf()

		expect(originalPdfBytes.value).toBe(bytes)
		expect(activePdfDoc.value).toBe(fakePdf)
		expect(totalPages.value).toBe(3)
		expect(callbacks.resetEditsForPageCount).toHaveBeenCalledWith(3)
		expect(callbacks.initSplitSegments).toHaveBeenCalledWith(3, 'Test Song')
		expect(callbacks.initBookmarksFromSong).toHaveBeenCalledWith([])
		expect(callbacks.initThumbnailObserver).toHaveBeenCalledWith(fakePdf)
		expect(actions.isLoading.value).toBe(false)
	})

	it('clamps and resets save progress state', async () => {
		const { actions } = createHarness()
		await actions.updateSaveProgress(140.4, 'Uploading…', 2, 4, false)
		expect(actions.saveProgressPercent.value).toBe(100)
		expect(actions.saveProgressText.value).toBe('Uploading…')
		expect(actions.saveProgressCurrent.value).toBe(2)
		expect(actions.saveProgressTotal.value).toBe(4)

		actions.resetSaveProgress()
		expect(actions.saveProgressPercent.value).toBe(0)
		expect(actions.saveProgressText.value).toBe('')
		expect(actions.saveProgressCurrent.value).toBe(0)
		expect(actions.saveProgressTotal.value).toBe(0)
	})

	it('skips upload and notifies when saveRotationsAndCrops finds no changes', async () => {
		const bytes = await createSamplePdfBytes(2)
		const { actions, originalPdfBytes } = createHarness()
		originalPdfBytes.value = bytes

		await actions.saveRotationsAndCrops()

		expect(mockUpdateSongFile).not.toHaveBeenCalled()
		expect(mockShowSuccess).toHaveBeenCalledWith('No changes to save.')
		expect(actions.isSaving.value).toBe(false)
	})

	it('uploads modified PDF and invokes onSaved when rotations exist', async () => {
		const bytes = await createSamplePdfBytes(2)
		const { actions, originalPdfBytes, pageRotations, callbacks } = createHarness()
		originalPdfBytes.value = bytes
		pageRotations.value = [90, 0]
		mockUpdateSongFile.mockResolvedValue({
			data: { ocs: { data: { songs: [{ id: 7 }] } } },
		})

		await actions.saveRotationsAndCrops()

		expect(mockUpdateSongFile).toHaveBeenCalledTimes(1)
		expect(mockUpdateSongFile.mock.calls[0][0]).toBe(3)
		expect(mockUpdateSongFile.mock.calls[0][1]).toBe(7)
		expect(mockUpdateSongFile.mock.calls[0][2]).toBe(42)
		expect(callbacks.onSaved).toHaveBeenCalledWith({ songs: [{ id: 7 }] }, 7)
		expect(mockShowSuccess).toHaveBeenCalledTimes(1)
		expect(actions.isSaving.value).toBe(false)
	})

	it('cleans up thumbnail observer and destroys active pdf.js doc on disposeActivePdfDoc', async () => {
		const { actions, activePdfDoc, callbacks } = createHarness()
		const fakePdf = { numPages: 2 }
		activePdfDoc.value = fakePdf

		await actions.disposeActivePdfDoc()

		expect(callbacks.cleanupThumbnailObserver).toHaveBeenCalledTimes(1)
		expect(mockDestroyPdfJsDocument).toHaveBeenCalledWith(fakePdf)
		expect(activePdfDoc.value).toBeNull()
	})
})
