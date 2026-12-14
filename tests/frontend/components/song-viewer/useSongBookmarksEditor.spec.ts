import { computed, ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Song, SongFile } from '../../../../src/types/song'
import {
	getBookmarkEntryForFile,
	useSongBookmarksEditor,
} from '../../../../src/components/song-viewer/useSongBookmarksEditor'

const { mockApiPost, mockShowSuccess, mockShowError } = vi.hoisted(() => ({
	mockApiPost: vi.fn(),
	mockShowSuccess: vi.fn(),
	mockShowError: vi.fn(),
}))

vi.mock('../../../../src/api/client', () => ({
	apiPost: mockApiPost,
}))

vi.mock('@nextcloud/dialogs', () => ({
	showSuccess: mockShowSuccess,
	showError: mockShowError,
}))

function createHarness(songOverrides: Partial<Song> = {}, canWriteVal = true) {
	const file1 = { id: 10, path: '/Songs/Demo/part1.pdf', type: 1 } as SongFile
	const file2 = { id: 20, path: '/Songs/Demo/part2.pdf', type: 1 } as SongFile
	const songRef = ref<Song | null>({
		id: 5,
		title: 'Sonata',
		files: [file1, file2],
		bookmarks: [
			{
				id: 101,
				name: 'Allegro',
				pageNum: 1,
				endPage: 3,
				showInLibrary: 1,
				filePages: {
					10: { pageNum: 1, endPage: 3 },
				},
			},
		],
		...songOverrides,
	} as unknown as Song)
	const pdfFiles = computed(() => (songRef.value?.files ?? []) as SongFile[])
	const activeFile = ref<SongFile | null>(file1)
	const totalPages = ref(8)
	const onUpdated = vi.fn()
	const onClose = vi.fn()

	const editor = useSongBookmarksEditor({
		song: computed(() => songRef.value),
		libraryId: computed(() => 2),
		canWrite: computed(() => canWriteVal),
		pdfFiles,
		activeFile: computed(() => activeFile.value),
		totalPages,
		onUpdated,
		onClose,
	})

	return { editor, file1, file2, activeFile, onUpdated, onClose }
}

describe('useSongBookmarksEditor', () => {
	beforeEach(() => {
		vi.clearAllMocks()
	})

	it('initializes drafts and computes part progress, coverage, and selected pages', () => {
		const { editor, file1, file2 } = createHarness()
		editor.initDrafts()

		expect(editor.draftBookmarks.value).toHaveLength(1)
		expect(editor.selectedBookmarkIndex.value).toBe(0)
		expect(editor.activeBookmarkSelectedPages.value).toEqual([1, 2, 3])
		expect(editor.getPartProgress(file1.id)).toEqual({ mapped: 1, total: 1, isComplete: true })
		expect(editor.getPartProgress(file2.id)).toEqual({ mapped: 0, total: 1, isComplete: false })
		expect(editor.getBookmarkCoverageCount(editor.draftBookmarks.value[0])).toBe(1)
		expect(editor.getPageBookmarksSummary(2)).toHaveLength(1)
		expect(editor.getPageBookmarksSummary(5)).toEqual([])
	})

	it('adds, updates, unmaps, and deletes bookmarks', () => {
		const { editor, file1 } = createHarness()
		editor.initDrafts()

		editor.addBookmark()
		expect(editor.draftBookmarks.value).toHaveLength(2)
		expect(editor.selectedBookmarkIndex.value).toBe(1)

		editor.updateBookmarkName(1, 'Finale')
		editor.updateStartPage(1, '4')
		editor.updateEndPage(1, '6')
		expect(getBookmarkEntryForFile(editor.draftBookmarks.value[1], file1.id)).toEqual({
			pageNum: 4,
			endPage: 6,
		})

		editor.unmapBookmarkForActiveFile(1)
		expect(getBookmarkEntryForFile(editor.draftBookmarks.value[1], file1.id)).toBeNull()

		editor.deleteBookmark(1)
		expect(editor.draftBookmarks.value).toHaveLength(1)
		expect(editor.selectedBookmarkIndex.value).toBe(0)
	})

	it('supports two-click page selection and range selection on active file', () => {
		const { editor, file1 } = createHarness()
		editor.initDrafts()
		editor.addBookmark()

		editor.handlePageClick(3)
		expect(getBookmarkEntryForFile(editor.draftBookmarks.value[1], file1.id)).toEqual({
			pageNum: 3,
			endPage: 3,
		})

		editor.handlePageClick(5)
		expect(getBookmarkEntryForFile(editor.draftBookmarks.value[1], file1.id)).toEqual({
			pageNum: 3,
			endPage: 5,
		})

		editor.handlePageRangeSelect(2)
		expect(getBookmarkEntryForFile(editor.draftBookmarks.value[1], file1.id)).toEqual({
			pageNum: 2,
			endPage: 3,
		})
	})

	it('saves non-empty bookmarks via API and invokes onUpdated + onClose', async () => {
		mockApiPost.mockResolvedValue({
			data: { ocs: { data: { songs: [{ id: 5 }] } } },
		})

		const { editor, onUpdated, onClose } = createHarness()
		editor.initDrafts()
		editor.addBookmark()
		editor.updateBookmarkName(1, '   ') // blank name should be filtered out

		await editor.handleSave()

		expect(mockApiPost).toHaveBeenCalledTimes(1)
		expect(mockApiPost.mock.calls[0][0]).toBe('/api/songs/5')
		const payload = mockApiPost.mock.calls[0][1]
		expect(payload.bookmarks).toHaveLength(1)
		expect(payload.bookmarks[0].name).toBe('Allegro')
		expect(mockShowSuccess).toHaveBeenCalledTimes(1)
		expect(onUpdated).toHaveBeenCalledWith({ songs: [{ id: 5 }] })
		expect(onClose).toHaveBeenCalledTimes(1)
	})
})
