/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { computed, ref, watch } from 'vue'
import type { Book, Composer, Work, WorkType } from '../../types/song'
import { WORK_TYPE_OPTIONS } from '../../utils/work-meta'
import { createNamedTag } from '../song-editor/entity-utils'
import type { BookMetaSavePayload, WorkMetaSavePayload } from '../../composables/useEntityMetaMutations'

export type ComposerEntry = Composer | { id?: number, name: string }

/**
 * Splits a multi-select composer list (existing entities + newly typed tags) into
 * deduplicated existing `composerIds` and `newComposerNames` to create on save.
 */
export function partitionComposerSelection(
	selected: readonly ComposerEntry[],
	existingComposers: readonly Composer[],
): { composerIds: number[], newComposerNames: string[] } {
	const composerIds: number[] = []
	const newComposerNames: string[] = []
	const seenNew = new Set<string>()

	for (const entry of selected) {
		if (typeof entry.id === 'number' && entry.id > 0) {
			if (!composerIds.includes(entry.id)) {
				composerIds.push(entry.id)
			}
			continue
		}
		const trimmed = entry.name?.trim() ?? ''
		if (!trimmed) continue
		const existing = existingComposers.find(
			(c) => c.name.trim().toLocaleLowerCase() === trimmed.toLocaleLowerCase(),
		)
		if (existing) {
			if (!composerIds.includes(existing.id)) {
				composerIds.push(existing.id)
			}
		} else {
			const norm = trimmed.toLocaleLowerCase()
			if (!seenNew.has(norm)) {
				seenNew.add(norm)
				newComposerNames.push(trimmed)
			}
		}
	}

	return { composerIds, newComposerNames }
}

/**
 * Sorts songs linked to a Book or Work naturally by their entry/part number, then title.
 */
export function sortLinkedEntitySongs<T extends { title: string, orderKey: string }>(rows: T[]): T[] {
	return [...rows].sort((a, b) => {
		if (a.orderKey && b.orderKey) {
			const cmp = a.orderKey.localeCompare(b.orderKey, undefined, { numeric: true, sensitivity: 'base' })
			if (cmp !== 0) return cmp
		} else if (a.orderKey || b.orderKey) {
			return a.orderKey ? -1 : 1
		}
		return a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' })
	})
}

export function useBookMetaForm(options: {
	getOpen: () => boolean
	getBook: () => Book | null
	getSuggestedPublisher: () => string
}) {
	const isCreateMode = computed(() => {
		const b = options.getBook()
		return !b?.id || b.id <= 0
	})

	const bookTitle = ref('')
	const publisher = ref('')
	const edition = ref('')
	const editor = ref('')
	const isbn = ref('')
	const movePublisherFromSong = ref(false)

	const hasSuggestedPublisher = computed(() =>
		isCreateMode.value && Boolean(options.getSuggestedPublisher().trim()),
	)

	watch(
		() => [options.getOpen(), options.getBook()] as const,
		([isOpen, book]) => {
			if (!isOpen || !book) return
			const isNew = !book.id || book.id <= 0
			const suggestedPub = options.getSuggestedPublisher().trim()
			bookTitle.value = book.title ?? ''
			publisher.value = book.publisher || (isNew ? suggestedPub : '')
			movePublisherFromSong.value = isNew && Boolean(suggestedPub)
			edition.value = book.edition ?? ''
			editor.value = book.editor ?? ''
			isbn.value = book.isbn ?? ''
		},
		{ immediate: true },
	)

	function buildSavePayload(): BookMetaSavePayload | null {
		const trimmedTitle = bookTitle.value.trim()
		if (!trimmedTitle) return null
		const originalTitle = (options.getBook()?.title ?? '').trim()
		const renamed = isCreateMode.value || trimmedTitle !== originalTitle
		const suggestedPub = options.getSuggestedPublisher().trim()
		const clearSongPublisher = Boolean(
			movePublisherFromSong.value
			&& suggestedPub
			&& publisher.value.trim().toLocaleLowerCase() === suggestedPub.toLocaleLowerCase(),
		)

		return {
			...(renamed ? { title: trimmedTitle } : {}),
			publisher: publisher.value.trim(),
			edition: edition.value.trim(),
			editor: editor.value.trim(),
			isbn: isbn.value.trim(),
			...(clearSongPublisher ? { clearSongPublisher: true } : {}),
		}
	}

	return {
		isCreateMode,
		bookTitle,
		publisher,
		edition,
		editor,
		isbn,
		movePublisherFromSong,
		hasSuggestedPublisher,
		buildSavePayload,
	}
}

export function useWorkMetaForm(options: {
	getOpen: () => boolean
	getWork: () => Work | null
	getComposers: () => Composer[]
	getSuggestedComposers: () => ComposerEntry[]
	getSuggestedOpus: () => string
	getSuggestedCatalogNumber: () => string
	getCanSync?: () => boolean
}) {
	const isCreateMode = computed(() => {
		const w = options.getWork()
		return !w?.id || w.id <= 0
	})

	const workName = ref('')
	const workType = ref<WorkType>('')
	const opus = ref('')
	const catalogNumber = ref('')
	const altTitles = ref('')
	const selectedComposers = ref<ComposerEntry[]>([])
	const syncSongComposers = ref(false)
	const moveCatalogFromSong = ref(false)

	const typeOptions = computed(() =>
		WORK_TYPE_OPTIONS.map((opt) => ({ id: opt.id, label: opt.label() })),
	)

	const selectedType = computed({
		get: () => typeOptions.value.find((o) => o.id === workType.value) ?? typeOptions.value[0],
		set: (val: { id: WorkType, label: string } | null) => {
			workType.value = val?.id ?? ''
		},
	})

	const createComposerTag = (name: string) => createNamedTag(options.getComposers())(name)

	const hasSuggestedCatalog = computed(() =>
		isCreateMode.value
		&& Boolean(options.getSuggestedOpus().trim() || options.getSuggestedCatalogNumber().trim()),
	)

	const canSyncSongComposers = computed(() =>
		(options.getCanSync ? options.getCanSync() : !isCreateMode.value) && selectedComposers.value.length > 0,
	)

	watch(
		() => [options.getOpen(), options.getWork()] as const,
		([isOpen, work]) => {
			if (!isOpen || !work) return
			const isNew = !work.id || work.id <= 0
			const sugOpus = options.getSuggestedOpus().trim()
			const sugCatalog = options.getSuggestedCatalogNumber().trim()
			const sugComposers = options.getSuggestedComposers()

			workName.value = work.name ?? ''
			workType.value = (work.workType ?? '') as WorkType
			opus.value = work.opus || (isNew ? sugOpus : '')
			catalogNumber.value = work.catalogNumber || (isNew ? sugCatalog : '')
			moveCatalogFromSong.value = isNew && Boolean(sugOpus || sugCatalog)
			altTitles.value = work.altTitles ?? ''
			const ids = new Set(work.composerIds ?? [])
			const existing = options.getComposers().filter((c) => ids.has(c.id))
			selectedComposers.value = existing.length > 0
				? existing
				: (isNew && sugComposers.length > 0 ? [...sugComposers] : [])
			syncSongComposers.value = false
		},
		{ immediate: true },
	)

	function buildSavePayload(): WorkMetaSavePayload | null {
		const trimmedName = workName.value.trim()
		if (!trimmedName) return null

		const { composerIds, newComposerNames } = partitionComposerSelection(
			selectedComposers.value,
			options.getComposers(),
		)

		const originalName = (options.getWork()?.name ?? '').trim()
		const renamed = isCreateMode.value || trimmedName !== originalName
		const sugOpus = options.getSuggestedOpus().trim()
		const sugCatalog = options.getSuggestedCatalogNumber().trim()
		const clearSongOpus = Boolean(
			moveCatalogFromSong.value
			&& sugOpus
			&& opus.value.trim().toLocaleLowerCase() === sugOpus.toLocaleLowerCase(),
		)
		const clearSongCatalogNumber = Boolean(
			moveCatalogFromSong.value
			&& sugCatalog
			&& catalogNumber.value.trim().toLocaleLowerCase() === sugCatalog.toLocaleLowerCase(),
		)

		return {
			...(renamed ? { name: trimmedName } : {}),
			workType: selectedType.value?.id ?? '',
			opus: opus.value.trim(),
			catalogNumber: catalogNumber.value.trim(),
			altTitles: altTitles.value.trim(),
			composerIds,
			...(newComposerNames.length > 0 ? { newComposerNames } : {}),
			syncSongComposers: canSyncSongComposers.value && syncSongComposers.value,
			...(clearSongOpus ? { clearSongOpus: true } : {}),
			...(clearSongCatalogNumber ? { clearSongCatalogNumber: true } : {}),
		}
	}

	return {
		isCreateMode,
		workName,
		opus,
		catalogNumber,
		altTitles,
		selectedComposers,
		syncSongComposers,
		moveCatalogFromSong,
		typeOptions,
		selectedType,
		createComposerTag,
		hasSuggestedCatalog,
		canSyncSongComposers,
		buildSavePayload,
	}
}
