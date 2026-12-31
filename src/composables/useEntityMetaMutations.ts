/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { ref, type Ref } from 'vue'
import { showError, showSuccess } from '@nextcloud/dialogs'
import { translate as t } from '@nextcloud/l10n'
import { apiPost } from '../api/client'
import { getBookNumberKey, getWorkNumberKey } from '../components/song-editor/entity-utils'
import { describeRequestFailure } from '../utils/api'
import type { Book, Composer, LibraryData, Work, WorkType } from '../types/song'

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

	return {
		editingWork,
		isSavingWork,
		editingBook,
		isSavingBook,
		openWorkEditor,
		openBookEditor,
		handleSaveWork,
		handleSaveBook,
	}
}
