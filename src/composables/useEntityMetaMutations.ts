/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { computed, ref, type Ref } from 'vue'
import { showError, showSuccess } from '@nextcloud/dialogs'
import { translate as t } from '@nextcloud/l10n'
import { apiPost } from '../api/client'
import { getBookNumberKey, getWorkNumberKey } from '../components/song-editor/entity-utils'
import { describeRequestFailure } from '../utils/api'
import type { Book, Composer, LibraryData, Song, Work, WorkType } from '../types/song'
import { indexComposersById } from '../utils/work-meta'

export interface WorkMetaSavePayload {
	name?: string
	workType: WorkType
	opus: string
	catalogNumber: string
	altTitles: string
	composerIds: number[]
	newComposerNames?: string[]
	syncSongComposers: boolean
	clearSongOpus?: boolean
	clearSongCatalogNumber?: boolean
}

export interface BookMetaSavePayload {
	title?: string
	publisher: string
	edition: string
	editor: string
	isbn: string
	clearSongPublisher?: boolean
}

export interface BookWorkConflict {
	id: number
	title: string
	existingWorkName?: string
}

export type ConvertEntityPayload =
	| {
		targetType: 'work'
		name: string
		workType: WorkType
		opus: string
		catalogNumber: string
		altTitles: string
		composerIds: number[]
		newComposerNames?: string[]
		syncSongComposers: boolean
		overwriteConflicts?: boolean
		overwriteSongIds?: number[]
	}
	| {
		targetType: 'book'
		title: string
		publisher: string
		edition: string
		editor: string
		isbn: string
	}

/**
 * Returns active songs linked to `bookId` that already have a work assigned.
 */
export function findBookWorkConflicts(
	bookId: number,
	songs: readonly Song[],
): BookWorkConflict[] {
	if (!bookId || bookId <= 0) return []
	const conflicts: BookWorkConflict[] = []
	for (const song of songs) {
		const works = song.works ?? []
		if (works.length === 0) continue
		if ((song.books ?? []).some((b) => b.id === bookId)) {
			const existingWorkName = works
				.map((w) => w.name?.trim() ?? '')
				.filter(Boolean)
				.join(', ')
			conflicts.push({
				id: song.id,
				title: song.title,
				...(existingWorkName ? { existingWorkName } : {}),
			})
		}
	}
	return conflicts
}

/**
 * Formats a descriptive tooltip / aria-label for the clickable Book -> Work conversion button.
 */
export function formatBookConvertToWorkTitle(
	conflicts: ReadonlyArray<BookWorkConflict>,
): string {
	if (conflicts.length === 0) {
		return t('sheetmusic', 'Convert to work')
	}
	if (conflicts.length === 1) {
		return t('sheetmusic', 'Convert to work (1 song already has a work assigned)')
	}
	return t('sheetmusic', 'Convert to work ({count} songs already have a work assigned)', { count: conflicts.length }, { escape: false })
}

/**
 * Suggests default composers when converting a Book -> Work if all linked songs
 * that have composers share the exact same composer set.
 */
export function findUniformComposersForBook(
	bookId: number,
	songs: readonly Song[],
	composers: readonly Composer[],
): Composer[] {
	if (!bookId || bookId <= 0) return []
	const composersById = indexComposersById(composers)
	let sharedKey: string | null = null
	let sharedIds: number[] = []

	for (const song of songs) {
		if (!(song.books ?? []).some((b) => b.id === bookId)) continue
		const ids = Array.from(new Set((song.composers ?? []).map((c) => c.id))).sort((a, b) => a - b)
		if (ids.length === 0) continue
		const key = ids.join(',')
		if (sharedKey === null) {
			sharedKey = key
			sharedIds = ids
		} else if (sharedKey !== key) {
			return []
		}
	}

	return sharedIds
		.map((id) => composersById.get(id))
		.filter((c): c is Composer => Boolean(c))
}

/**
 * Resolves existing composer IDs plus any newly tagged composer names (creating missing ones via API).
 */
export async function resolveOrCreateComposerIds(
	libraryId: number,
	existingComposers: readonly Composer[],
	composerIds: readonly number[],
	newComposerNames?: readonly string[],
): Promise<number[]> {
	const resolvedComposerIds = [...composerIds]
	for (const rawName of newComposerNames ?? []) {
		const name = rawName.trim()
		if (!name) continue
		const existing = existingComposers.find(
			(c) => c.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase(),
		)
		if (existing) {
			if (!resolvedComposerIds.includes(existing.id)) {
				resolvedComposerIds.push(existing.id)
			}
			continue
		}
		const createdRes = await apiPost('/api/composers', {
			libraryId,
			name,
		})
		const createdId = Number(createdRes.data?.ocs?.data?.id ?? 0)
		if (createdId > 0 && !resolvedComposerIds.includes(createdId)) {
			resolvedComposerIds.push(createdId)
		}
	}
	return resolvedComposerIds
}

/**
 * Converts a Book to a Work or a Work to a Book (auto-creating any newly tagged composers),
 * returning the refreshed `LibraryData`.
 */
export async function convertEntityDetails(
	libraryId: number,
	entityId: number,
	existingComposers: readonly Composer[],
	payload: ConvertEntityPayload,
): Promise<{ data?: LibraryData }> {
	const body = payload.targetType === 'work'
		? {
			libraryId,
			targetType: 'work' as const,
			name: payload.name.trim(),
			workType: payload.workType,
			opus: payload.opus,
			catalogNumber: payload.catalogNumber,
			altTitles: payload.altTitles,
			composerIds: await resolveOrCreateComposerIds(
				libraryId,
				existingComposers,
				payload.composerIds,
				payload.newComposerNames,
			),
			syncSongComposers: payload.syncSongComposers,
			...(payload.overwriteConflicts ? { overwriteConflicts: true } : {}),
			...(payload.overwriteSongIds && payload.overwriteSongIds.length > 0 ? { overwriteSongIds: payload.overwriteSongIds } : {}),
		}
		: {
			libraryId,
			targetType: 'book' as const,
			title: payload.title.trim(),
			publisher: payload.publisher,
			edition: payload.edition,
			editor: payload.editor,
			isbn: payload.isbn,
		}

	const res = await apiPost('/api/entities/{id}/convert', body, { pathParams: { id: entityId } })
	return { data: res.data?.ocs?.data as LibraryData | undefined }
}

/**
 * Persists a Work's metadata (optional rename, auto-creation of newly tagged composers,
 * and `/api/works/{id}/meta` update), returning the refreshed `LibraryData` and work ID.
 */
export async function saveWorkDetails(
	libraryId: number,
	work: Pick<Work, 'id' | 'name'>,
	existingComposers: readonly Composer[],
	payload: WorkMetaSavePayload,
): Promise<{ data?: LibraryData; workId: number; resolvedComposerIds: number[] }> {
	let workId = work.id
	let latestData: LibraryData | undefined

	if (!workId || workId <= 0) {
		const createName = (payload.name ?? work.name).trim()
		const createdWorkRes = await apiPost('/api/works' as any, {
			libraryId,
			name: createName,
		} as any)
		workId = Number((createdWorkRes.data as any)?.ocs?.data?.id ?? 0)
	} else if (payload.name && payload.name.trim() !== '' && payload.name.trim() !== work.name.trim()) {
		const renameRes = await apiPost(
			'/api/entities/{id}' as any,
			{
				libraryId,
				entityType: 'works',
				name: payload.name.trim(),
			} as any,
			{ pathParams: { id: workId } } as any,
		)
		latestData = ((renameRes.data as any)?.ocs?.data as LibraryData | undefined) ?? latestData
	}

	const resolvedComposerIds = await resolveOrCreateComposerIds(
		libraryId,
		existingComposers,
		payload.composerIds,
		payload.newComposerNames,
	)

	const metaRes = await apiPost(
		'/api/works/{id}/meta',
		{
			libraryId,
			workType: payload.workType,
			opus: payload.opus,
			catalogNumber: payload.catalogNumber,
			altTitles: payload.altTitles,
			composerIds: resolvedComposerIds,
			syncSongComposers: payload.syncSongComposers,
		},
		{ pathParams: { id: workId } },
	)
	latestData = ((metaRes.data as any)?.ocs?.data as LibraryData | undefined) ?? latestData

	return { data: latestData, workId, resolvedComposerIds }
}

/**
 * Persists a Book's metadata (optional rename and `/api/books/{id}/meta` update),
 * returning the refreshed `LibraryData` and book ID.
 */
export async function saveBookDetails(
	libraryId: number,
	book: Pick<Book, 'id' | 'title'>,
	payload: BookMetaSavePayload,
): Promise<{ data?: LibraryData; bookId: number }> {
	let bookId = book.id
	let latestData: LibraryData | undefined

	if (!bookId || bookId <= 0) {
		const createTitle = (payload.title ?? book.title).trim()
		const createdBookRes = await apiPost('/api/books', {
			libraryId,
			title: createTitle,
		})
		bookId = Number((createdBookRes.data as any)?.ocs?.data?.id ?? 0)
	} else if (payload.title && payload.title.trim() !== '' && payload.title.trim() !== book.title.trim()) {
		const renameRes = await apiPost(
			'/api/entities/{id}' as any,
			{
				libraryId,
				entityType: 'books',
				title: payload.title.trim(),
			} as any,
			{ pathParams: { id: bookId } } as any,
		)
		latestData = ((renameRes.data as any)?.ocs?.data as LibraryData | undefined) ?? latestData
	}

	const metaRes = await apiPost(
		'/api/books/{id}/meta',
		{
			libraryId,
			publisher: payload.publisher,
			edition: payload.edition,
			editor: payload.editor,
			isbn: payload.isbn,
		},
		{ pathParams: { id: bookId } },
	)
	latestData = ((metaRes.data as any)?.ocs?.data as LibraryData | undefined) ?? latestData

	return { data: latestData, bookId }
}

/**
 * Shared state and handlers for editing a Work or Book directly from SongEditor
 * or SongInspectorDrawer without discarding unsaved song edits.
 */
export function useSongEditorEntityDialogs(options: {
	getLibraryId: () => number
	getComposers: () => Composer[]
	getAllSongs?: () => Song[]
	getCurrentSongId?: () => number | null
	selectedComposers: Ref<Array<Composer | { name: string; id?: number }>>
	selectedWorks: Ref<Array<Work | { name: string; id?: number }>>
	selectedBooks: Ref<Array<Book | { title: string; id?: number }>>
	workNumbers: Ref<Record<string, string>>
	bookNumbers: Ref<Record<string, string>>
	opus?: Ref<string>
	catalogNumber?: Ref<string>
	publisher?: Ref<string>
	onLibraryUpdated: (data: LibraryData) => void
}) {
	const editingWork = ref<Work | null>(null)
	const isSavingWork = ref(false)
	const editingBook = ref<Book | null>(null)
	const isSavingBook = ref(false)
	const convertingTarget = ref<{ entity: Book | Work; sourceType: 'book' | 'work' } | null>(null)
	const isConvertingEntity = ref(false)
	const convertEntityError = ref('')

	function openWorkEditor(work: Work | { name: string; id?: number }) {
		editingBook.value = null
		editingWork.value = {
			id: typeof work.id === 'number' ? work.id : 0,
			name: work.name,
			...('workType' in work ? { workType: work.workType } : {}),
			...('opus' in work ? { opus: work.opus } : {}),
			...('catalogNumber' in work ? { catalogNumber: work.catalogNumber } : {}),
			...('altTitles' in work ? { altTitles: work.altTitles } : {}),
			...('composerIds' in work ? { composerIds: work.composerIds } : {}),
		}
	}

	function openBookEditor(book: Book | { title: string; id?: number }) {
		editingWork.value = null
		editingBook.value = {
			id: typeof book.id === 'number' ? book.id : 0,
			title: book.title,
			...('publisher' in book ? { publisher: book.publisher } : {}),
			...('edition' in book ? { edition: book.edition } : {}),
			...('editor' in book ? { editor: book.editor } : {}),
			...('isbn' in book ? { isbn: book.isbn } : {}),
		}
	}

	async function handleSaveWork(payload: WorkMetaSavePayload) {
		if (!editingWork.value || isSavingWork.value) return
		isSavingWork.value = true
		const prevWork = editingWork.value
		const prevKey = getWorkNumberKey(prevWork)
		try {
			const { data, workId, resolvedComposerIds } = await saveWorkDetails(
				options.getLibraryId(),
				prevWork,
				options.getComposers(),
				payload,
			)
			const updatedWork: Work = data?.works?.find((w) => w.id === workId) ?? {
				...prevWork,
				id: workId,
				name: payload.name?.trim() || prevWork.name,
				workType: payload.workType,
				opus: payload.opus,
				catalogNumber: payload.catalogNumber,
				altTitles: payload.altTitles,
				composerIds: resolvedComposerIds,
			}

			// Keep selected work in sync & migrate unsaved partNumber key if work was newly created
			const nextKey = getWorkNumberKey(updatedWork)
			if (prevKey !== nextKey && prevKey in options.workNumbers.value) {
				const nextMap = { ...options.workNumbers.value }
				nextMap[nextKey] = nextMap[prevKey]
				delete nextMap[prevKey]
				options.workNumbers.value = nextMap
			}
			options.selectedWorks.value = [updatedWork]

			// Auto-fill composers if empty, or sync if user explicitly asked to update work songs
			if ((options.selectedComposers.value.length === 0 || payload.syncSongComposers) && resolvedComposerIds.length > 0) {
				const allComposers = data?.composers ?? options.getComposers()
				const matched = resolvedComposerIds
					.map((cid) => allComposers.find((c) => c.id === cid))
					.filter((c): c is Composer => Boolean(c))
				if (matched.length > 0) {
					options.selectedComposers.value = matched
				}
			}

			if (payload.clearSongOpus && options.opus) {
				options.opus.value = ''
			}
			if (payload.clearSongCatalogNumber && options.catalogNumber) {
				options.catalogNumber.value = ''
			}

			if (data) {
				options.onLibraryUpdated(data)
			}
			showSuccess(t('sheetmusic', 'Work details updated.'))
			editingWork.value = null
		} catch (err) {
			showError(describeRequestFailure(err, t('sheetmusic', 'Could not save work details.')))
		} finally {
			isSavingWork.value = false
		}
	}

	async function handleSaveBook(payload: BookMetaSavePayload) {
		if (!editingBook.value || isSavingBook.value) return
		isSavingBook.value = true
		const prevBook = editingBook.value
		const prevKey = getBookNumberKey(prevBook)
		try {
			const { data, bookId } = await saveBookDetails(options.getLibraryId(), prevBook, payload)
			const updatedBook: Book = data?.books?.find((b) => b.id === bookId) ?? {
				...prevBook,
				id: bookId,
				title: payload.title?.trim() || prevBook.title,
				publisher: payload.publisher,
				edition: payload.edition,
				editor: payload.editor,
				isbn: payload.isbn,
			}

			const nextKey = getBookNumberKey(updatedBook)
			if (prevKey !== nextKey && prevKey in options.bookNumbers.value) {
				const nextMap = { ...options.bookNumbers.value }
				nextMap[nextKey] = nextMap[prevKey]
				delete nextMap[prevKey]
				options.bookNumbers.value = nextMap
			}

			options.selectedBooks.value = options.selectedBooks.value.map((b) =>
				getBookNumberKey(b) === prevKey ? updatedBook : b,
			)

			if (payload.clearSongPublisher && options.publisher) {
				options.publisher.value = ''
			}

			if (data) {
				options.onLibraryUpdated(data)
			}
			showSuccess(t('sheetmusic', 'Book details updated.'))
			editingBook.value = null
		} catch (err) {
			showError(describeRequestFailure(err, t('sheetmusic', 'Could not save book details.')))
		} finally {
			isSavingBook.value = false
		}
	}

	const convertingSongCount = computed(() => {
		const target = convertingTarget.value
		const allSongs = options.getAllSongs?.() ?? []
		if (!target || !target.entity.id) return 0
		const id = target.entity.id
		let count = 0
		for (const s of allSongs) {
			const list = target.sourceType === 'book' ? (s.books ?? []) : (s.works ?? [])
			if (list.some((item) => item.id === id)) {
				count++
			}
		}
		return count
	})

	const convertingBookConflicts = computed(() => {
		const target = convertingTarget.value
		if (!target || target.sourceType !== 'book' || !target.entity.id) return []
		return findBookWorkConflicts(target.entity.id, options.getAllSongs?.() ?? [])
	})

	const convertingSuggestedComposers = computed<Composer[]>(() => {
		const target = convertingTarget.value
		if (!target || target.sourceType !== 'book' || !target.entity.id) return []
		return findUniformComposersForBook(
			target.entity.id,
			options.getAllSongs?.() ?? [],
			options.getComposers(),
		)
	})

	function openConvertCurrentWork() {
		if (!editingWork.value || !editingWork.value.id || editingWork.value.id <= 0) return
		convertEntityError.value = ''
		convertingTarget.value = { entity: editingWork.value, sourceType: 'work' }
	}

	function openConvertCurrentBook() {
		if (!editingBook.value || !editingBook.value.id || editingBook.value.id <= 0) return
		convertEntityError.value = ''
		convertingTarget.value = { entity: editingBook.value, sourceType: 'book' }
	}

	function closeConvertDialog() {
		convertingTarget.value = null
		convertEntityError.value = ''
	}

	async function handleConvertEntity(payload: ConvertEntityPayload) {
		const target = convertingTarget.value
		if (!target || isConvertingEntity.value) return
		const entityId = target.entity.id
		if (!entityId || entityId <= 0) return

		const label = payload.targetType === 'work' ? payload.name.trim() : payload.title.trim()
		isConvertingEntity.value = true
		convertEntityError.value = ''
		try {
			const { data } = await convertEntityDetails(
				options.getLibraryId(),
				entityId,
				options.getComposers(),
				payload,
			)

			if (payload.targetType === 'work') {
				const oldBookKey = getBookNumberKey(target.entity as Book)
				const convertedWork: Work = data?.works?.find((w) => w.id === entityId) ?? {
					id: entityId,
					name: payload.name.trim(),
					workType: payload.workType,
					opus: payload.opus,
					catalogNumber: payload.catalogNumber,
					altTitles: payload.altTitles,
					composerIds: payload.composerIds,
				}
				const carriedNum = options.bookNumbers.value[oldBookKey]
				if (oldBookKey in options.bookNumbers.value) {
					const nextBookNums = { ...options.bookNumbers.value }
					delete nextBookNums[oldBookKey]
					options.bookNumbers.value = nextBookNums
				}
				options.selectedBooks.value = options.selectedBooks.value.filter((b) => b.id !== entityId)

				// Only replace current song's selectedWorks if it wasn't an unselected conflicting song
				const currentSongId = options.getCurrentSongId?.() ?? null
				const currentSongWasConflicting = currentSongId !== null
					&& convertingBookConflicts.value.some((c) => c.id === currentSongId)
				const currentSongOverwritten = !currentSongWasConflicting
					|| Boolean(payload.overwriteConflicts)
					|| (currentSongId !== null && (payload.overwriteSongIds ?? []).includes(currentSongId))

				if (currentSongOverwritten) {
					options.selectedWorks.value = [convertedWork]
					if (carriedNum) {
						options.workNumbers.value = {
							...options.workNumbers.value,
							[getWorkNumberKey(convertedWork)]: carriedNum,
						}
					}
					const resolvedIds = convertedWork.composerIds ?? payload.composerIds
					if ((options.selectedComposers.value.length === 0 || payload.syncSongComposers) && resolvedIds.length > 0) {
						const allComposers = data?.composers ?? options.getComposers()
						const matched = resolvedIds
							.map((cid) => allComposers.find((c) => c.id === cid))
							.filter((c): c is Composer => Boolean(c))
						if (matched.length > 0) {
							options.selectedComposers.value = matched
						}
					}
				}
				editingBook.value = null
			} else {
				const oldWorkKey = getWorkNumberKey(target.entity as Work)
				const convertedBook: Book = data?.books?.find((b) => b.id === entityId) ?? {
					id: entityId,
					title: payload.title.trim(),
					publisher: payload.publisher,
					edition: payload.edition,
					editor: payload.editor,
					isbn: payload.isbn,
				}
				const carriedNum = options.workNumbers.value[oldWorkKey]
				if (oldWorkKey in options.workNumbers.value) {
					const nextWorkNums = { ...options.workNumbers.value }
					delete nextWorkNums[oldWorkKey]
					options.workNumbers.value = nextWorkNums
				}
				options.selectedWorks.value = options.selectedWorks.value.filter((w) => w.id !== entityId)
				if (!options.selectedBooks.value.some((b) => b.id === entityId)) {
					options.selectedBooks.value = [...options.selectedBooks.value, convertedBook]
				}
				if (carriedNum) {
					options.bookNumbers.value = {
						...options.bookNumbers.value,
						[getBookNumberKey(convertedBook)]: carriedNum,
					}
				}
				editingWork.value = null
			}

			if (data) {
				options.onLibraryUpdated(data)
			}
			closeConvertDialog()
			showSuccess(
				payload.targetType === 'work'
					? t('sheetmusic', 'Converted "{name}" to a work.', { name: label }, { escape: false })
					: t('sheetmusic', 'Converted "{name}" to a book.', { name: label }, { escape: false }),
			)
		} catch (err) {
			const message = describeRequestFailure(
				err,
				payload.targetType === 'work'
					? t('sheetmusic', 'Could not convert book to work.')
					: t('sheetmusic', 'Could not convert work to book.'),
			)
			convertEntityError.value = message
			showError(message)
		} finally {
			isConvertingEntity.value = false
		}
	}

	return {
		editingWork,
		isSavingWork,
		editingBook,
		isSavingBook,
		convertingTarget,
		convertingSongCount,
		convertingBookConflicts,
		convertingSuggestedComposers,
		isConvertingEntity,
		convertEntityError,
		openWorkEditor,
		openBookEditor,
		handleSaveWork,
		handleSaveBook,
		openConvertCurrentWork,
		openConvertCurrentBook,
		closeConvertDialog,
		handleConvertEntity,
	}
}
