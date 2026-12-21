import type { ComputedRef, Ref } from 'vue'
import { computed, ref } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import { showError, showSuccess } from '@nextcloud/dialogs'
import { apiPost } from '../../api/client'
import type { BookmarkFilePage, LibraryData, Song, SongFile } from '../../types/song'
import { describeRequestFailure } from '../../utils/api'
import { nextTwoClickPageRange } from '../../utils/page-range'
import type { BookmarkPageSummary } from '../song-pdf/pdf-ui-types'
import { ENTITY_COLUMNS } from '../songs/song-view-columns'

export interface DraftBookmark {
	localId: string
	id?: number
	name: string
	pageNum: number
	endPage: number | null
	showInLibrary?: number
	filePages: Record<string, BookmarkFilePage>
}

export interface UseSongBookmarksEditorOptions {
	song: ComputedRef<Song | null>
	libraryId: ComputedRef<number>
	canWrite: ComputedRef<boolean>
	pdfFiles: ComputedRef<SongFile[]>
	activeFile: ComputedRef<SongFile | null>
	totalPages: Ref<number>
	onUpdated: (data: LibraryData) => void
	onClose: () => void
}

export function getBookmarkEntryForFile(
	bm: DraftBookmark,
	fileId: number | null,
): BookmarkFilePage | null {
	if (!fileId) return null
	const entry = bm.filePages[String(fileId)]
	if (!entry || !Number.isFinite(entry.pageNum) || entry.pageNum < 1) return null
	return entry
}

export function useSongBookmarksEditor(options: UseSongBookmarksEditorOptions) {
	const draftBookmarks = ref<DraftBookmark[]>([])
	const selectedBookmarkIndex = ref<number>(0)
	const isSaving = ref(false)
	let localIdCounter = 0

	const selectedBookmark = computed<DraftBookmark | null>(() => {
		if (selectedBookmarkIndex.value < 0 || selectedBookmarkIndex.value >= draftBookmarks.value.length) {
			return null
		}
		return draftBookmarks.value[selectedBookmarkIndex.value] ?? null
	})

	function getPartProgress(fileId: number): { mapped: number; total: number; isComplete: boolean } {
		const total = draftBookmarks.value.length
		const mapped = draftBookmarks.value.filter((bm) => getBookmarkEntryForFile(bm, fileId) !== null).length
		return {
			mapped,
			total,
			isComplete: total > 0 && mapped === total,
		}
	}

	function getBookmarkCoverageCount(bm: DraftBookmark): number {
		return options.pdfFiles.value.filter((file) => getBookmarkEntryForFile(bm, file.id) !== null).length
	}

	const activeBookmarkSelectedPages = computed<number[]>(() => {
		const bm = selectedBookmark.value
		const file = options.activeFile.value
		if (!bm || !file) return []
		const entry = getBookmarkEntryForFile(bm, file.id)
		if (!entry) return []
		const start = Math.max(1, Math.floor(entry.pageNum))
		const end = entry.endPage && entry.endPage >= start ? Math.floor(entry.endPage) : start
		const maxPage = options.totalPages.value > 0 ? Math.min(end, options.totalPages.value) : end
		const pages: number[] = []
		for (let p = start; p <= maxPage; p++) {
			pages.push(p)
		}
		return pages
	})

	function getPageBookmarksSummary(pageNum: number): BookmarkPageSummary[] {
		const file = options.activeFile.value
		if (!file) return []
		const summaries: BookmarkPageSummary[] = []
		draftBookmarks.value.forEach((bm, idx) => {
			const entry = getBookmarkEntryForFile(bm, file.id)
			if (!entry) return
			const start = entry.pageNum
			const end = entry.endPage && entry.endPage >= start ? entry.endPage : start
			if (pageNum >= start && pageNum <= end) {
				summaries.push({
					id: bm.localId,
					name: bm.name.trim() || t('sheetmusic', 'Bookmark {num}', { num: idx + 1 }),
					index: idx,
				})
			}
		})
		return summaries
	}

	function initDrafts() {
		const song = options.song.value
		const files = options.pdfFiles.value
		const singleFileId = files.length === 1 ? String(files[0].id) : null

		draftBookmarks.value = (song?.bookmarks ?? []).map((bm) => {
			const clonedPages: Record<string, BookmarkFilePage> = {}
			if (bm.filePages) {
				for (const [k, v] of Object.entries(bm.filePages)) {
					if (v && Number.isFinite(v.pageNum) && v.pageNum >= 1) {
						clonedPages[String(k)] = {
							pageNum: v.pageNum,
							endPage: v.endPage ?? null,
						}
					}
				}
			}
			if (singleFileId && Object.keys(clonedPages).length === 0 && bm.pageNum >= 1) {
				clonedPages[singleFileId] = {
					pageNum: bm.pageNum,
					endPage: bm.endPage ?? null,
				}
			}
			return {
				localId: `draft-bm-${++localIdCounter}`,
				...(bm.id ? { id: bm.id } : {}),
				name: bm.name ?? '',
				pageNum: bm.pageNum || 1,
				endPage: bm.endPage ?? null,
				showInLibrary: bm.showInLibrary ?? 1,
				filePages: clonedPages,
			}
		})

		selectedBookmarkIndex.value = draftBookmarks.value.length > 0 ? 0 : -1
	}

	function addBookmark() {
		if (!options.canWrite.value) return
		const nextNum = draftBookmarks.value.length + 1
		draftBookmarks.value.push({
			localId: `draft-bm-${++localIdCounter}`,
			name: t('sheetmusic', 'Bookmark {num}', { num: nextNum }),
			pageNum: 1,
			endPage: null,
			showInLibrary: 1,
			filePages: {},
		})
		selectedBookmarkIndex.value = draftBookmarks.value.length - 1
	}

	function deleteBookmark(idx: number) {
		if (!options.canWrite.value) return
		draftBookmarks.value.splice(idx, 1)
		if (draftBookmarks.value.length === 0) {
			selectedBookmarkIndex.value = -1
		} else if (selectedBookmarkIndex.value >= draftBookmarks.value.length) {
			selectedBookmarkIndex.value = draftBookmarks.value.length - 1
		}
	}

	function unmapBookmarkForActiveFile(idx: number) {
		if (!options.canWrite.value || !options.activeFile.value) return
		const bm = draftBookmarks.value[idx]
		if (!bm) return
		const nextPages = { ...bm.filePages }
		delete nextPages[String(options.activeFile.value.id)]
		bm.filePages = nextPages
	}

	function updateBookmarkName(idx: number, name: string) {
		if (!options.canWrite.value) return
		const bm = draftBookmarks.value[idx]
		if (!bm) return
		bm.name = name
	}

	function updateStartPage(idx: number, rawValue: string) {
		if (!options.canWrite.value || !options.activeFile.value) return
		const bm = draftBookmarks.value[idx]
		if (!bm) return
		const parsed = Number.parseInt(rawValue, 10)
		if (!Number.isFinite(parsed) || parsed < 1) return
		const key = String(options.activeFile.value.id)
		const prev = bm.filePages[key]
		const nextEnd = prev?.endPage && prev.endPage >= parsed ? prev.endPage : null
		bm.filePages = {
			...bm.filePages,
			[key]: { pageNum: parsed, endPage: nextEnd },
		}
	}

	function updateEndPage(idx: number, rawValue: string) {
		if (!options.canWrite.value || !options.activeFile.value) return
		const bm = draftBookmarks.value[idx]
		if (!bm) return
		const key = String(options.activeFile.value.id)
		const prev = bm.filePages[key]
		if (!prev) return
		const trimmed = rawValue.trim()
		const parsed = trimmed === '' ? null : Number.parseInt(trimmed, 10)
		bm.filePages = {
			...bm.filePages,
			[key]: {
				pageNum: prev.pageNum,
				endPage: parsed && Number.isFinite(parsed) && parsed >= prev.pageNum ? parsed : null,
			},
		}
	}

	function handlePageClick(pageNum: number) {
		if (!options.canWrite.value || !options.activeFile.value) return
		const bm = selectedBookmark.value
		if (!bm) return
		const key = String(options.activeFile.value.id)
		const prev = bm.filePages[key]
		const currentRange = prev && prev.pageNum >= 1
			? { start: prev.pageNum, end: prev.endPage ?? prev.pageNum }
			: null
		const next = nextTwoClickPageRange(currentRange, pageNum)
		bm.filePages = {
			...bm.filePages,
			[key]: { pageNum: next.start, endPage: next.end },
		}
	}

	function handlePageRangeSelect(pageNum: number) {
		if (!options.canWrite.value || !options.activeFile.value) return
		const bm = selectedBookmark.value
		if (!bm) return
		const key = String(options.activeFile.value.id)
		const prev = bm.filePages[key]
		const start = prev ? Math.min(prev.pageNum, pageNum) : pageNum
		const end = prev ? Math.max(prev.pageNum, pageNum) : pageNum
		bm.filePages = {
			...bm.filePages,
			[key]: { pageNum: start, endPage: end },
		}
	}

	async function handleSave() {
		const song = options.song.value
		if (!song || !options.canWrite.value || isSaving.value) return
		isSaving.value = true
		try {
			const validBookmarks = draftBookmarks.value.filter((bm) => bm.name.trim() !== '')
			const payload: Record<string, unknown> = {
				libraryId: options.libraryId.value,
				title: song.title,
				sortTitle: song.sortTitle ?? '',
				...Object.fromEntries(
					ENTITY_COLUMNS.map((col) => [col.idField, col.getItems(song).map((item) => item.id)]),
				),
				stars: Number(song.stars) > 0 ? Number(song.stars) : null,
				difficulty: Number(song.difficulty) > 0 ? Number(song.difficulty) : null,
				duration: Number(song.duration) > 0 ? Number(song.duration) : null,
				keywords: song.keywords ?? '',
				custom: song.custom ?? '',
				custom2: song.custom2 ?? '',
				opus: song.opus ?? '',
				catalogNumber: song.catalogNumber ?? '',
				songNumber: song.songNumber ?? '',
				audioFiles: song.audioFiles ?? [],
				bookmarks: validBookmarks.map((bm, idx) => {
					const firstEntry = Object.values(bm.filePages).find((entry) => entry && entry.pageNum >= 1)
					return {
						...(bm.id ? { id: bm.id } : {}),
						name: bm.name.trim(),
						pageNum: firstEntry?.pageNum ?? bm.pageNum ?? 1,
						endPage: firstEntry?.endPage ?? bm.endPage ?? null,
						position: idx,
						showInLibrary: bm.showInLibrary ?? 1,
						filePages: bm.filePages,
					}
				}),
			}

			const postSong = apiPost as unknown as (
				path: string,
				body: unknown,
			) => Promise<{ data?: { ocs?: { data?: LibraryData } } | LibraryData }>
			const response = await postSong(`/api/songs/${song.id}`, payload)
			const rawData = response?.data
			const libraryData: LibraryData = (rawData && typeof rawData === 'object' && 'ocs' in rawData && rawData.ocs?.data)
				? rawData.ocs.data
				: rawData as LibraryData
			showSuccess(t('sheetmusic', 'Bookmarks saved'))
			options.onUpdated(libraryData)
			options.onClose()
		} catch (err) {
			showError(describeRequestFailure(err, t('sheetmusic', 'Failed to save bookmarks.')))
		} finally {
			isSaving.value = false
		}
	}

	return {
		draftBookmarks,
		selectedBookmarkIndex,
		selectedBookmark,
		isSaving,
		activeBookmarkSelectedPages,
		getPartProgress,
		getBookmarkCoverageCount,
		getPageBookmarksSummary,
		initDrafts,
		addBookmark,
		deleteBookmark,
		unmapBookmarkForActiveFile,
		updateBookmarkName,
		updateStartPage,
		updateEndPage,
		handlePageClick,
		handlePageRangeSelect,
		handleSave,
	}
}
