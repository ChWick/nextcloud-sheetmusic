<script setup lang="ts">
import type { Arranger, Artist, Book, Work, Composer, CreatedSongData, Tag, Genre, Key, LibraryData, MidiCommand, Signature, Song, SongFile, SongPrefill, VersionLabel, Voice, Year } from '../types/song'

import { showError, showSuccess } from '@nextcloud/dialogs'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import { apiPost } from '../api/client'
import { describeRequestFailure } from '../utils/api'
import { getPdfFiles } from '../utils/file'
import { buildResolvedBookNumbers, buildResolvedWorkNumbers, createEntityTag, createNamedTag, getWorkNumberKey, hydrateBookNumbers, hydrateWorkNumbers, matchSelected, prefillByName, resolveSongEntityIds } from './song-editor/entity-utils'
import { useSongEditorFiles } from './song-editor/useSongEditorFiles'
import { ENTITY_COLUMNS, type SongEntityProp } from './songs/song-view-columns'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
import CheckIcon from 'vue-material-design-icons/Check.vue'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import ContentSaveOutlineIcon from 'vue-material-design-icons/ContentSaveOutline.vue'
import PencilIcon from 'vue-material-design-icons/Pencil.vue'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import History from 'vue-material-design-icons/History.vue'
import AttachNextcloudFileDialog from './song-editor/AttachNextcloudFileDialog.vue'
import SongFileSection from './song-editor/SongFileSection.vue'
import SongMetadataFields from './song-editor/SongMetadataFields.vue'
import SongMidiCommandsEditor from './song-editor/SongMidiCommandsEditor.vue'
import SongNotesBookmarksEditor from './song-editor/SongNotesBookmarksEditor.vue'
import DeleteSongDialog from './DeleteSongDialog.vue'
import SongHistoryModal from './SongHistoryModal.vue'
import SongPageOrderModal from './song-pdf/SongPageOrderModal.vue'
import SongPdfMergeModal from './song-pdf/SongPdfMergeModal.vue'
import BookMetaDialog from './entities/BookMetaDialog.vue'
import WorkMetaDialog from './entities/WorkMetaDialog.vue'
import { useSongEditorEntityDialogs } from '../composables/useEntityMetaMutations'
import { incrementWorkPartNumber } from '../utils/work-meta'

const props = withDefaults(
	defineProps<{
		/** The song to edit. Null opens the editor for a new song. */
		song?: Song | null
		/** The source metadata when creating a copy; its attached files are deliberately excluded. */
		duplicateSong?: Song | null
		libraryId: number
		composers: Composer[]
		books: Book[]
		works: Work[]
		artists: Artist[]
		genres?: Genre[]
		keys?: Key[]
		tags?: Tag[]
		years?: Year[]
		signatures?: Signature[]
		versionLabels?: VersionLabel[]
		voices?: Voice[]
		arrangers?: Arranger[]
		/** Metadata read from an imported PDF, prefilled into a new song. */
		prefill?: SongPrefill | null
		/** The imported PDF itself, staged as the new song's file. */
		importedFile?: File | null
		/** An imported Nextcloud PDF file, staged as the new song's file attachment. */
		importedNextcloudNode?: { path: string, name: string, action?: 'copy' | 'move' } | null
		/** Hide the in-form buttons when the view provides persistent header actions. */
		hideActions?: boolean
		/** Show only the title and metadata fields (for inline editing inside SongViewer's Metadata card). */
		metadataOnly?: boolean
	}>(),
	{
		song: null,
		duplicateSong: null,
		genres: () => [],
		keys: () => [],
		tags: () => [],
		years: () => [],
		signatures: () => [],
		versionLabels: () => [],
		voices: () => [],
		arrangers: () => [],
		prefill: null,
		importedFile: null,
		importedNextcloudNode: null,
		hideActions: false,
	},
)

const emit = defineEmits<{
	/** The song was saved; the editor closes. The id of a created song is passed along. */
	saved: [data: LibraryData, songId?: number]
	/** The song's data changed and the editor stays open, e.g. after saving without closing. */
	updated: [data: LibraryData]
	/** The song was deleted. */
	deleted: [data: LibraryData | undefined, songId: number]
	cancel: []
}>()

const isNewSong = computed(() => !props.song)

const saveActionLabel = computed(() => (isNewSong.value
	? t('sheetmusic', 'Create song')
	: t('sheetmusic', 'Save and Close')))

const sourceSong = computed(() => props.song ?? props.duplicateSong)

const createComposerTag = (name: string) => createNamedTag(props.composers)(name)
const createBookTag = (title: string) => createEntityTag(props.books, (book) => book.title, (t) => ({ title: t }))(title)
const createWorkTag = (name: string) => createNamedTag(props.works)(name)
const createArtistTag = (name: string) => createNamedTag(props.artists)(name)
const createGenreTag = (name: string) => createNamedTag(props.genres)(name)
const createKeyTag = (name: string) => createNamedTag(props.keys)(name)
const createTagOption = (name: string) => createNamedTag(props.tags)(name)
const createYearTag = (name: string) => createNamedTag(props.years)(name)
const createSignatureTag = (name: string) => createNamedTag(props.signatures)(name)
const createVersionLabelTag = (name: string) => createNamedTag(props.versionLabels)(name)
const createVoiceTag = (name: string) => createNamedTag(props.voices)(name)
const createArrangerTag = (name: string) => createNamedTag(props.arrangers)(name)

const title = ref(sourceSong.value?.title ?? props.prefill?.title ?? '')
const selectedComposers = ref<Array<Composer | { name: string, id?: number }>>(
	sourceSong.value
		? matchSelected(props.composers, sourceSong.value.composers)
		: prefillByName(props.prefill?.composers, props.composers, (composer) => composer.name, createComposerTag),
)
const selectedBooks = ref<Array<Book | { title: string, id?: number }>>(
	sourceSong.value
		? matchSelected(props.books, sourceSong.value.books)
		: prefillByName(props.prefill?.books, props.books, (book) => book.title, createBookTag),
)
const selectedWorks = ref<Array<Work | { name: string, id?: number }>>(
	sourceSong.value
		? matchSelected(props.works, sourceSong.value.works)
		: prefillByName(props.prefill?.works, props.works, (collection) => collection.name, createWorkTag),
)
const selectedArtists = ref<Array<Artist | { name: string, id?: number }>>(
	sourceSong.value
		? matchSelected(props.artists, sourceSong.value.artists)
		: prefillByName(props.prefill?.artists, props.artists, (artist) => artist.name, createArtistTag),
)
const selectedGenres = ref<Array<Genre | { name: string, id?: number }>>(matchSelected(props.genres, sourceSong.value?.genres))
const selectedKeys = ref<Array<Key | { name: string, id?: number }>>(matchSelected(props.keys, sourceSong.value?.keys))
const selectedTags = ref<Array<Tag | { name: string, id?: number }>>(matchSelected(props.tags, sourceSong.value?.tags))
const selectedYears = ref<Array<Year | { name: string, id?: number }>>(matchSelected(props.years, sourceSong.value?.years))
const selectedSignatures = ref<Array<Signature | { name: string, id?: number }>>(matchSelected(props.signatures, sourceSong.value?.signatures))
const selectedVersionLabels = ref<Array<VersionLabel | { name: string, id?: number }>>(matchSelected(props.versionLabels, sourceSong.value?.versionLabels))
const selectedVoices = ref<Array<Voice | { name: string, id?: number }>>(matchSelected(props.voices, sourceSong.value?.voices))
const selectedArrangers = ref<Array<Arranger | { name: string, id?: number }>>(matchSelected(props.arrangers, sourceSong.value?.arrangers))

const opus = ref<string>(sourceSong.value?.opus ?? '')
const catalogNumber = ref<string>(sourceSong.value?.catalogNumber ?? '')
const songNumber = ref<string>(sourceSong.value?.songNumber ?? '')
const bookNumbers = ref<Record<string, string>>(hydrateBookNumbers(sourceSong.value?.books))
const workNumbers = ref<Record<string, string>>(hydrateWorkNumbers(sourceSong.value?.works))
const stars = ref<number | null>(sourceSong.value?.stars || null)
const difficulty = ref<number | null>(sourceSong.value?.difficulty || null)
const duration = ref<number | null>(sourceSong.value?.duration || null)
const keywords = ref<string>(sourceSong.value?.keywords ?? '')
const publisher = ref<string>(sourceSong.value?.publisher ?? '')
const proId = ref<string>(sourceSong.value?.proId ?? '')
const medleyContents = ref<string>(sourceSong.value?.medleyContents ?? '')
const custom = ref<string>(sourceSong.value?.custom ?? '')
const custom2 = ref<string>(sourceSong.value?.custom2 ?? '')
const tempo = ref<number>(sourceSong.value?.tempos?.[0]?.tempo ?? 0)
const notes = ref<Array<{ id?: number, note: string, title?: string }>>(
	(sourceSong.value?.notes ?? []).map((n) => ({ note: n.note, title: n.title ?? '' })),
)
const bookmarks = ref<Array<{ id?: number, name: string, pageNum: number, endPage?: number | null, filePages?: Record<string, { pageNum: number, endPage?: number | null }> }>>(
	(sourceSong.value?.bookmarks ?? []).map((b) => ({
		...(props.song ? { id: b.id } : {}),
		name: b.name,
		pageNum: b.pageNum,
		endPage: b.endPage ?? null,
		filePages: b.filePages ? { ...b.filePages } : undefined,
	})),
)
const audioFiles = ref<Array<{ id?: number, title?: string, file: string }>>(
	(sourceSong.value?.audioFiles ?? []).map((a) => ({ title: a.title, file: a.file })),
)
const midiCommands = ref<MidiCommand[]>(
	(sourceSong.value?.midiCommands ?? []).map((c) => ({ ...c })),
)
const activeTab = ref<'info' | 'files' | 'notes' | 'midi'>('info')
const catalogVoices = computed<Voice[]>(() => props.voices ?? [])

const isSaving = ref(false)
const allowNextSameSongHydration = ref(false)
const errorMessage = ref('')
const fileSection = ref<{ openUploadPicker: () => void }>()
const isHistoryOpen = ref(false)
const isPageOrderModalOpen = ref(false)
const selectedPageOrderFile = ref<SongFile | null>(null)
const isMergePdfsModalOpen = ref(false)
const isDeleteDialogOpen = ref(false)
const isDiscardDialogOpen = ref(false)

const {
	editingWork,
	isSavingWork,
	editingBook,
	isSavingBook,
	openWorkEditor,
	openBookEditor,
	handleSaveWork,
	handleSaveBook,
} = useSongEditorEntityDialogs({
	getLibraryId: () => props.libraryId,
	getComposers: () => props.composers,
	selectedComposers,
	selectedWorks,
	selectedBooks,
	workNumbers,
	bookNumbers,
	opus,
	catalogNumber,
	publisher,
	onLibraryUpdated: (data) => emit('updated', data),
})

// Apply async prefill (e.g. navigating to /new-song?workId=10 before library finishes loading)
watch(
	() => [props.prefill, props.works, props.composers] as const,
	([nextPrefill]) => {
		if (!isNewSong.value || props.duplicateSong || !nextPrefill) return
		if (selectedWorks.value.length === 0 && nextPrefill.works?.length) {
			selectedWorks.value = prefillByName(nextPrefill.works, props.works, (w) => w.name, createWorkTag)
		}
		if (selectedComposers.value.length === 0 && nextPrefill.composers?.length) {
			selectedComposers.value = prefillByName(nextPrefill.composers, props.composers, (c) => c.name, createComposerTag)
		}
	},
)

const {
	currentFiles,
	pendingDeleteFiles,
	pendingDetachFiles,
	pendingAdditions,
	isAttachDialogOpen,
	selectedNextcloudNode,
	attachAction,
	syncFilesOnSongChange,
	updateFilePageOrder,
	stageDeleteFile,
	stageDetachFile,
	openInExternalViewer,
	restoreDeletedFile,
	restoreDetachedFile,
	handleFileUpload,
	openNextcloudPicker,
	stageAttachNextcloudFile,
	getPendingRemovalRequests,
	getPendingAdditionRequests,
} = useSongEditorFiles({
	getSong: () => props.song,
	getLibraryId: () => props.libraryId,
	getTitle: () => title.value,
	importedFile: props.importedFile,
	importedNextcloudNode: props.importedNextcloudNode,
	onError: (msg) => { errorMessage.value = msg },
})

const currentPdfFiles = computed(() => getPdfFiles(currentFiles.value))
const canMergePdfs = computed(() => !isNewSong.value && currentPdfFiles.value.length >= 2)
const filesTabCount = computed(() => currentFiles.value.length + pendingAdditions.value.length)
const notesTabCount = computed(() => notes.value.length + bookmarks.value.length)
const midiTabCount = computed(() => midiCommands.value.length)

function serializeEntityList(items: ReadonlyArray<{ id?: number; name?: string; title?: string }>): string[] {
	return items.map((item) =>
		typeof item.id === 'number' && item.id > 0
			? `id:${item.id}`
			: `label:${(item.title ?? item.name ?? '').trim().toLocaleLowerCase()}`,
	)
}

const currentFormSnapshot = computed(() => JSON.stringify({
	title: title.value,
	composers: serializeEntityList(selectedComposers.value),
	books: serializeEntityList(selectedBooks.value),
	works: serializeEntityList(selectedWorks.value),
	artists: serializeEntityList(selectedArtists.value),
	genres: serializeEntityList(selectedGenres.value),
	keys: serializeEntityList(selectedKeys.value),
	tags: serializeEntityList(selectedTags.value),
	years: serializeEntityList(selectedYears.value),
	signatures: serializeEntityList(selectedSignatures.value),
	versionLabels: serializeEntityList(selectedVersionLabels.value),
	voices: serializeEntityList(selectedVoices.value),
	arrangers: serializeEntityList(selectedArrangers.value),
	opus: opus.value,
	catalogNumber: catalogNumber.value,
	bookNumbers: bookNumbers.value,
	workNumbers: workNumbers.value,
	stars: stars.value,
	difficulty: difficulty.value,
	duration: duration.value,
	keywords: keywords.value,
	publisher: publisher.value,
	proId: proId.value,
	medleyContents: medleyContents.value,
	custom: custom.value,
	custom2: custom2.value,
	tempo: tempo.value,
	notes: notes.value,
	bookmarks: bookmarks.value,
	audioFiles: audioFiles.value,
	midiCommands: midiCommands.value,
	pendingDeleteCount: pendingDeleteFiles.value.length,
	pendingDetachCount: pendingDetachFiles.value.length,
	pendingAdditionCount: pendingAdditions.value.length,
}))

const savedSnapshot = ref(currentFormSnapshot.value)
const hasUnsavedChanges = computed(() => currentFormSnapshot.value !== savedSnapshot.value)

function markClean() {
	savedSnapshot.value = currentFormSnapshot.value
}

function handleBeforeUnload(event: BeforeUnloadEvent) {
	if (!hasUnsavedChanges.value) return
	event.preventDefault()
}

onMounted(() => {
	markClean()
	window.addEventListener('beforeunload', handleBeforeUnload)
})

onBeforeUnmount(() => {
	window.removeEventListener('beforeunload', handleBeforeUnload)
})

function handleCancelClick() {
	if (hasUnsavedChanges.value) {
		isDiscardDialogOpen.value = true
		return
	}
	emit('cancel')
}

function confirmDiscardChanges() {
	isDiscardDialogOpen.value = false
	markClean()
	emit('cancel')
}

function handleEditorKeydown(event: KeyboardEvent) {
	if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
		event.preventDefault()
		void saveSong(isNewSong.value)
	}
}

function openPageOrderModal(file: SongFile) {
	selectedPageOrderFile.value = file
	isPageOrderModalOpen.value = true
}

function handlePageOrderSaved(data: LibraryData, updatedFile: SongFile) {
	updateFilePageOrder(updatedFile)
	emit('updated', data)
}

function handlePdfsMerged(data: LibraryData) {
	emit('updated', data)
}

function handleReverted(data: LibraryData) {
	allowNextSameSongHydration.value = true
	emit('updated', data)
	void nextTick(() => {
		allowNextSameSongHydration.value = false
	})
}

const selectedEntitiesByProp: Record<SongEntityProp, Ref<Array<{ id?: number, name?: string, title?: string }>>> = {
	composers: selectedComposers,
	books: selectedBooks,
	works: selectedWorks,
	artists: selectedArtists,
	genres: selectedGenres,
	keys: selectedKeys,
	tags: selectedTags,
	years: selectedYears,
	signatures: selectedSignatures,
	versionLabels: selectedVersionLabels,
	voices: selectedVoices,
	arrangers: selectedArrangers,
}

watch(
	sourceSong,
	(newSong, previousSong) => {
		const isSameSong = Boolean(newSong && previousSong && newSong.id === previousSong.id)
		if (isSameSong && !allowNextSameSongHydration.value) {
			// Preserve unsaved metadata edits (e.g. newly added books/works) when libraryData
			// refreshes in the background after inline Work/Book metadata edits or PDF actions.
			syncFilesOnSongChange(newSong, previousSong)
			return
		}
		allowNextSameSongHydration.value = false

		title.value = newSong?.title ?? ''
		for (const col of ENTITY_COLUMNS) {
			selectedEntitiesByProp[col.songProp].value = matchSelected(
				(props[col.songProp] ?? []) as Array<{ id: number }>,
				newSong?.[col.songProp] as Array<{ id: number }> | undefined,
			)
		}
		opus.value = newSong?.opus ?? ''
		catalogNumber.value = newSong?.catalogNumber ?? ''
		songNumber.value = newSong?.songNumber ?? ''
		bookNumbers.value = hydrateBookNumbers(newSong?.books)
		workNumbers.value = hydrateWorkNumbers(newSong?.works)
		stars.value = newSong?.stars || null
		difficulty.value = newSong?.difficulty || null
		duration.value = newSong?.duration || null
		keywords.value = newSong?.keywords ?? ''
		publisher.value = newSong?.publisher ?? ''
		proId.value = newSong?.proId ?? ''
		medleyContents.value = newSong?.medleyContents ?? ''
		custom.value = newSong?.custom ?? ''
		custom2.value = newSong?.custom2 ?? ''
		tempo.value = newSong?.tempos?.[0]?.tempo ?? 0
		notes.value = (newSong?.notes ?? []).map((n) => ({
			...(props.song ? { id: n.id } : {}),
			note: n.note,
			title: n.title ?? '',
		}))
		bookmarks.value = (newSong?.bookmarks ?? []).map((b) => ({
			...(props.song ? { id: b.id } : {}),
			name: b.name,
			pageNum: b.pageNum,
			endPage: b.endPage ?? null,
			filePages: b.filePages ? { ...b.filePages } : undefined,
		}))
		audioFiles.value = (newSong?.audioFiles ?? []).map((a) => ({
			...(props.song ? { id: a.id } : {}),
			title: a.title,
			file: a.file,
		}))
		midiCommands.value = (newSong?.midiCommands ?? []).map((c) => ({ ...c }))

		syncFilesOnSongChange(newSong, previousSong)
		markClean()
	},
)

function openUploadPicker() {
	fileSection.value?.openUploadPicker()
}

async function saveSong(closeAfter: boolean, addAnotherInWork = false) {
	if (isSaving.value) {
		return
	}

	if (!title.value.trim()) {
		errorMessage.value = t('sheetmusic', 'Song title cannot be empty.')
		showError(errorMessage.value)
		return
	}

	errorMessage.value = ''
	isSaving.value = true

	const existingSong = props.song
	const detachedFileCount = existingSong ? pendingDetachFiles.value.length : 0

	try {
		const pendingRemovals = getPendingRemovalRequests(existingSong)
		if (pendingRemovals.length === 1) {
			await pendingRemovals[0]()
		} else if (pendingRemovals.length > 1) {
			await Promise.all(pendingRemovals.map((runRemoval) => runRemoval()))
		}

		const entityIds = await resolveSongEntityIds(
			ENTITY_COLUMNS.map((col) => ({
				idField: col.idField,
				endpoint: col.endpoint as any,
				labelField: col.nameKey,
				selected: selectedEntitiesByProp[col.songProp].value,
				options: (props[col.songProp] ?? []) as Array<{ id: number, name?: string, title?: string }>,
			})),
			async (endpoint, labelField, label) => {
				const response = await apiPost(endpoint, {
					libraryId: props.libraryId,
					[labelField]: label,
				})
				return response.data.ocs.data.id
			},
		)

		const resolvedBookNumbers = buildResolvedBookNumbers(
			selectedBooks.value,
			entityIds.bookIds,
			bookNumbers.value,
		)
		const resolvedWorkNumbers = buildResolvedWorkNumbers(
			selectedWorks.value,
			entityIds.workIds,
			workNumbers.value,
		)

		const payload = {
			libraryId: props.libraryId,
			title: title.value.trim(),
			...entityIds,
			bookNumbers: resolvedBookNumbers,
			...(entityIds.workIds.length > 0 ? { workNumbers: resolvedWorkNumbers } : {}),
			opus: opus.value.trim(),
			catalogNumber: catalogNumber.value.trim(),
			songNumber: Object.values(resolvedBookNumbers)[0] ?? '',
			stars: Number(stars.value) > 0 ? Number(stars.value) : null,
			difficulty: Number(difficulty.value) > 0 ? Number(difficulty.value) : null,
			duration: Number(duration.value) > 0 ? Number(duration.value) : null,
			keywords: keywords.value.trim(),
			publisher: publisher.value.trim(),
			proId: proId.value.trim(),
			medleyContents: medleyContents.value.trim(),
			custom: custom.value.trim(),
			custom2: custom2.value.trim(),
			notes: notes.value.filter((n) => n.note.trim() !== '' || (n.title && n.title.trim() !== '')),
			tempos: Number(tempo.value) > 0 ? [Number(tempo.value)] : [],
			bookmarks: bookmarks.value.filter((b) => b.name.trim() !== ''),
			audioFiles: audioFiles.value.filter((a) => a.file.trim() !== ''),
			midiCommands: midiCommands.value,
		}
		const response = existingSong
			? await apiPost('/api/songs/{id}', payload, { pathParams: { id: existingSong.id } })
			: await apiPost('/api/songs', payload)

		let data = response.data.ocs.data as LibraryData
		const songId: number | undefined = existingSong?.id ?? (data as CreatedSongData).createdSongId

		for (const runAddition of getPendingAdditionRequests(songId)) {
			data = (await runAddition()).data.ocs.data as LibraryData
		}

		const songTitle = title.value?.trim()
		if (addAnotherInWork && isNewSong.value) {
			const savedWorkId = entityIds.workIds[0]
			const savedWork = data.works?.find((w) => w.id === savedWorkId) ?? selectedWorks.value[0]
			const savedWorkName = savedWork?.name ?? ''
			const prevPart = savedWorkId ? (resolvedWorkNumbers[savedWorkId] ?? '') : ''
			const nextPart = incrementWorkPartNumber(prevPart)

			// Reset song-specific fields while keeping the Work, Composers, and incremented part number
			title.value = ''
			opus.value = ''
			catalogNumber.value = ''
			songNumber.value = ''
			stars.value = null
			difficulty.value = null
			duration.value = null
			keywords.value = ''
			medleyContents.value = ''
			custom.value = ''
			custom2.value = ''
			tempo.value = 0
			notes.value = []
			bookmarks.value = []
			audioFiles.value = []
			midiCommands.value = []
			syncFilesOnSongChange(null, null)

			if (savedWork) {
				selectedWorks.value = [savedWork]
				const wKey = getWorkNumberKey(savedWork)
				workNumbers.value = nextPart ? { [wKey]: nextPart } : {}
			}
			if (entityIds.composerIds.length > 0 && data.composers) {
				selectedComposers.value = data.composers.filter((c) => entityIds.composerIds.includes(c.id))
			}

			const nextMsg = savedWorkName
				? t('sheetmusic', 'Saved "{title}". Ready for next piece in "{work}".', { title: songTitle, work: savedWorkName }, { escape: false })
				: t('sheetmusic', 'Song "{title}" created successfully.', { title: songTitle }, { escape: false })
			showSuccess(nextMsg)
			markClean()
			emit('updated', data)
			await nextTick()
			const titleEl = document.getElementById('song-title-input') as HTMLInputElement | null
			titleEl?.focus()
			return
		}

		if (detachedFileCount > 0) {
			const detachMsg = songTitle
				? t('sheetmusic', 'Song "{title}" updated successfully. {count} file(s) detached and kept in storage.', { title: songTitle, count: detachedFileCount }, { escape: false })
				: t('sheetmusic', 'Song updated successfully. {count} file(s) detached and kept in storage.', { count: detachedFileCount }, { escape: false })
			showSuccess(detachMsg)
		} else {
			const savedMsg = isNewSong.value
				? songTitle
					? t('sheetmusic', 'Song "{title}" created successfully.', { title: songTitle }, { escape: false })
					: t('sheetmusic', 'Song created successfully.')
				: songTitle
					? t('sheetmusic', 'Song "{title}" updated successfully.', { title: songTitle }, { escape: false })
					: t('sheetmusic', 'Song updated successfully.')
			showSuccess(savedMsg)
		}
		markClean()
		if (closeAfter) {
			emit('saved', data, songId)
		} else {
			allowNextSameSongHydration.value = true
			emit('updated', data)
			void nextTick(() => {
				allowNextSameSongHydration.value = false
			})
		}
	} catch (error) {
		const fallback = isNewSong.value
			? t('sheetmusic', 'Failed to create the song.')
			: t('sheetmusic', 'Failed to save song changes.')
		errorMessage.value = describeRequestFailure(error, fallback)
		showError(errorMessage.value)
	} finally {
		isSaving.value = false
	}
}

function handleSongDeleted(data: LibraryData | undefined, songId: number) {
	emit('deleted', data, songId)
}

defineExpose({
	saveSong,
	hasUnsavedChanges,
	promptDelete: () => { isDeleteDialogOpen.value = true },
	openUploadPicker,
	openNextcloudPicker,
})
</script>

<template>
	<div :class="[$style.editor, metadataOnly && $style.editorFlat]">
		<form :class="$style.form" @submit.prevent="saveSong(true)" @keydown="handleEditorKeydown">
			<div :class="[$style.header, metadataOnly && $style.headerFlat]">
				<PencilIcon v-if="!isNewSong" :size="20" :class="$style.editIndicator" />
				<div :class="$style.titleInputWrapper">
					<NcTextField
						id="song-title-input"
						v-model="title"
						:placeholder="isNewSong ? t('sheetmusic', 'New Song') : t('sheetmusic', 'Enter song title')"
						:label="t('sheetmusic', 'Song Title')"
						required />
				</div>
				<NcButton
					v-if="!isNewSong && song"
					type="button"
					variant="tertiary"
					:title="t('sheetmusic', 'Song history & revisions')"
					:aria-label="t('sheetmusic', 'Song history & revisions')"
					@click="isHistoryOpen = true">
					<template #icon>
						<History :size="20" />
					</template>
				</NcButton>
			</div>

			<nav v-if="!metadataOnly" :class="$style.editorTabs" role="tablist">
				<button
					type="button"
					role="tab"
					:aria-selected="activeTab === 'info'"
					:class="[$style.editorTabBtn, activeTab === 'info' && $style.editorTabBtnActive]"
					data-test="editor-tab-info"
					@click="activeTab = 'info'">
					{{ t('sheetmusic', 'Info') }}
				</button>
				<button
					type="button"
					role="tab"
					:aria-selected="activeTab === 'files'"
					:class="[$style.editorTabBtn, activeTab === 'files' && $style.editorTabBtnActive]"
					data-test="editor-tab-files"
					@click="activeTab = 'files'">
					<span>{{ t('sheetmusic', 'Files & Voices') }}</span>
					<span v-if="filesTabCount > 0" :class="$style.tabCountBadge" data-test="editor-tab-files-count">{{ filesTabCount }}</span>
				</button>
				<button
					type="button"
					role="tab"
					:aria-selected="activeTab === 'notes'"
					:class="[$style.editorTabBtn, activeTab === 'notes' && $style.editorTabBtnActive]"
					data-test="editor-tab-notes"
					@click="activeTab = 'notes'">
					<span>{{ t('sheetmusic', 'Notes & Bookmarks') }}</span>
					<span v-if="notesTabCount > 0" :class="$style.tabCountBadge" data-test="editor-tab-notes-count">{{ notesTabCount }}</span>
				</button>
				<button
					type="button"
					role="tab"
					:aria-selected="activeTab === 'midi'"
					:class="[$style.editorTabBtn, activeTab === 'midi' && $style.editorTabBtnActive]"
					data-test="editor-tab-midi"
					@click="activeTab = 'midi'">
					<span>{{ t('sheetmusic', 'MIDI') }}</span>
					<span v-if="midiTabCount > 0" :class="$style.tabCountBadge" data-test="editor-tab-midi-count">{{ midiTabCount }}</span>
				</button>
			</nav>

			<div v-show="activeTab === 'info'">
				<SongMetadataFields
					v-model:selected-composers="selectedComposers"
					v-model:selected-books="selectedBooks"
					v-model:selected-works="selectedWorks"
					v-model:selected-artists="selectedArtists"
					v-model:selected-genres="selectedGenres"
					v-model:selected-keys="selectedKeys"
					v-model:selected-tags="selectedTags"
					v-model:selected-years="selectedYears"
					v-model:selected-signatures="selectedSignatures"
					v-model:selected-version-labels="selectedVersionLabels"
					v-model:selected-voices="selectedVoices"
					v-model:selected-arrangers="selectedArrangers"
					v-model:opus="opus"
					v-model:catalog-number="catalogNumber"
					v-model:song-number="songNumber"
					v-model:book-numbers="bookNumbers"
					v-model:work-numbers="workNumbers"
					v-model:stars="stars"
					v-model:difficulty="difficulty"
					v-model:duration="duration"
					v-model:keywords="keywords"
					v-model:publisher="publisher"
					v-model:pro-id="proId"
					v-model:medley-contents="medleyContents"
					v-model:custom="custom"
					v-model:custom2="custom2"
					v-model:tempo="tempo"
					:composers="composers"
					:books="books"
					:works="works"
					:artists="artists"
					:genres="genres"
					:keys="keys"
					:tags="tags"
					:years="years"
					:signatures="signatures"
					:version-labels="versionLabels"
					:voices="voices"
					:arrangers="arrangers"
					:create-composer-tag="createComposerTag"
					:create-book-tag="createBookTag"
					:create-work-tag="createWorkTag"
					:create-artist-tag="createArtistTag"
					:create-genre-tag="createGenreTag"
					:create-key-tag="createKeyTag"
					:create-tag-option="createTagOption"
					:create-year-tag="createYearTag"
					:create-signature-tag="createSignatureTag"
					:create-version-label-tag="createVersionLabelTag"
					:create-voice-tag="createVoiceTag"
					:create-arranger-tag="createArrangerTag"
					:can-edit-entities="true"
					@edit-work="openWorkEditor"
					@edit-book="openBookEditor" />
			</div>

			<div v-if="!metadataOnly" v-show="activeTab === 'files'">
				<SongFileSection
					ref="fileSection"
					:current-files="currentFiles"
					:pending-delete-files="pendingDeleteFiles"
					:pending-detach-files="pendingDetachFiles"
					:pending-additions="pendingAdditions"
					:save-action-label="saveActionLabel"
					:is-saving="isSaving"
					:can-merge-pdfs="canMergePdfs"
					@upload-file="handleFileUpload"
					@choose-nextcloud-file="openNextcloudPicker"
					@merge-pdfs="isMergePdfsModalOpen = true"
					@open-external="openInExternalViewer"
					@detach="stageDetachFile"
					@delete="stageDeleteFile"
					@edit-page-order="openPageOrderModal"
					@restore-delete="restoreDeletedFile"
					@restore-detach="restoreDetachedFile"
					@remove-addition="(addition) => addition.remove()" />
			</div>

			<div v-if="!metadataOnly" v-show="activeTab === 'notes'">
				<SongNotesBookmarksEditor
					:notes="notes"
					:bookmarks="bookmarks"
					:score-files="currentFiles"
					:voices="catalogVoices"
					@update:notes="notes = $event"
					@update:bookmarks="bookmarks = $event" />
			</div>

			<div v-if="!metadataOnly" v-show="activeTab === 'midi'">
				<SongMidiCommandsEditor
					:model-value="midiCommands"
					:voices="catalogVoices"
					:files="currentFiles"
					@update:model-value="midiCommands = $event" />
			</div>

			<p v-if="errorMessage" :class="$style.error" role="alert">{{ errorMessage }}</p>

			<div v-if="!hideActions" :class="$style.actions">
				<span
					v-if="hasUnsavedChanges"
					:class="$style.unsavedBadge"
					data-test="unsaved-changes-badge">
					{{ t('sheetmusic', 'Unsaved changes') }}
				</span>
				<NcButton
					type="button"
					variant="secondary"
					:disabled="isSaving"
					:title="t('sheetmusic', 'Cancel')"
					:aria-label="t('sheetmusic', 'Cancel')"
					@click="handleCancelClick">
					<template #icon>
						<CloseIcon :size="20" />
					</template>
					{{ t('sheetmusic', 'Cancel') }}
				</NcButton>

				<NcButton
					v-if="isNewSong && selectedWorks.length > 0"
					type="button"
					variant="secondary"
					:disabled="isSaving || !title.trim()"
					data-test="save-and-add-next-in-work-btn"
					@click="saveSong(false, true)">
					<template #icon>
						<PlusIcon :size="20" />
					</template>
					{{ t('sheetmusic', 'Save & add next in work') }}
				</NcButton>

				<NcButton
					v-if="!isNewSong"
					type="button"
					variant="secondary"
					:disabled="isSaving"
					:title="t('sheetmusic', 'Save without closing')"
					:aria-label="t('sheetmusic', 'Save without closing')"
					@click="saveSong(false)">
					<template #icon>
						<ContentSaveOutlineIcon :size="20" />
					</template>
					{{ t('sheetmusic', 'Save') }}
				</NcButton>

				<NcButton
					type="button"
					variant="primary"
					:disabled="isSaving"
					:title="saveActionLabel"
					:aria-label="saveActionLabel"
					@click="saveSong(true)">
					<template #icon>
						<CheckIcon :size="20" />
					</template>
					{{ saveActionLabel }}
				</NcButton>
			</div>

			<div v-else-if="isNewSong && selectedWorks.length > 0" :class="$style.actions">
				<NcButton
					type="button"
					variant="secondary"
					:disabled="isSaving || !title.trim()"
					data-test="save-and-add-next-in-work-btn"
					@click="saveSong(false, true)">
					<template #icon>
						<PlusIcon :size="20" />
					</template>
					{{ t('sheetmusic', 'Save & add next in work') }}
				</NcButton>
			</div>
		</form>

		<!-- Nextcloud File Choice Modal (Copy vs Move) -->
		<AttachNextcloudFileDialog
			v-model:open="isAttachDialogOpen"
			v-model:action="attachAction"
			:filename="selectedNextcloudNode?.basename"
			@confirm="stageAttachNextcloudFile" />

		<!-- Delete Song Confirmation Modal -->
		<DeleteSongDialog
			v-model:open="isDeleteDialogOpen"
			:song="song"
			:library-id="libraryId"
			:file-count="currentFiles.length"
			@deleted="handleSongDeleted" />

		<!-- Song History Modal -->
		<SongHistoryModal
			v-if="song && isHistoryOpen"
			v-model:open="isHistoryOpen"
			:song-id="song.id"
			:song-title="song.title"
			@reverted="handleReverted" />

		<!-- Page Order Modal -->
		<SongPageOrderModal
			v-if="song && isPageOrderModalOpen"
			v-model:open="isPageOrderModalOpen"
			:file="selectedPageOrderFile"
			:song-id="song.id"
			:library-id="libraryId"
			@saved="handlePageOrderSaved" />

		<!-- Merge PDFs Modal -->
		<SongPdfMergeModal
			v-if="song && isMergePdfsModalOpen"
			v-model:open="isMergePdfsModalOpen"
			:song="song"
			:library-id="libraryId"
			:pdf-files="currentPdfFiles"
			@merged="handlePdfsMerged" />

		<WorkMetaDialog
			:open="Boolean(editingWork)"
			:work="editingWork"
			:composers="composers"
			:suggested-composers="selectedComposers"
			:suggested-opus="opus"
			:suggested-catalog-number="catalogNumber"
			:is-saving="isSavingWork"
			@close="editingWork = null"
			@save="handleSaveWork" />

		<BookMetaDialog
			:open="Boolean(editingBook)"
			:book="editingBook"
			:suggested-publisher="publisher"
			:is-saving="isSavingBook"
			@close="editingBook = null"
			@save="handleSaveBook" />

		<NcDialog
			v-if="isDiscardDialogOpen"
			:name="t('sheetmusic', 'Discard unsaved changes?')"
			size="small"
			data-test="discard-changes-dialog"
			@closing="isDiscardDialogOpen = false">
			<div :class="$style.discardBody">
				<p>{{ t('sheetmusic', 'You have unsaved changes to this song. Discard them and close the editor?') }}</p>
			</div>
			<template #actions>
				<NcButton
					type="button"
					variant="tertiary"
					data-test="keep-editing-btn"
					@click="isDiscardDialogOpen = false">
					{{ t('sheetmusic', 'Keep editing') }}
				</NcButton>
				<NcButton
					type="button"
					variant="error"
					data-test="confirm-discard-btn"
					@click="confirmDiscardChanges">
					{{ t('sheetmusic', 'Discard changes') }}
				</NcButton>
			</template>
		</NcDialog>
	</div>
</template>

<style module>
.editor {
	display: flex;
	flex-direction: column;
	width: 100%;
	box-sizing: border-box;
	padding: 16px;
	background: var(--color-main-background);
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 8px);
	min-width: 0;
}

.editorFlat {
	padding: 0;
	background: transparent;
	border: 0;
	border-radius: 0;
}

.header {
	display: flex;
	align-items: center;
	gap: 12px;
	margin-bottom: 20px;
	padding-bottom: 10px;
	border-bottom: 1px solid var(--color-border);
}

.headerFlat {
	margin-bottom: 0;
	padding-bottom: 0;
	border-bottom: 0;
}

.titleInputWrapper {
	flex: 1;
	min-width: 0;
}

.editIndicator {
	color: var(--color-text-maxcontrast);
	display: inline-flex;
	align-items: center;
	flex-shrink: 0;
}

.form {
	display: flex;
	flex-direction: column;
	gap: 16px;
	min-width: 0;
}

.actions {
	position: sticky;
	bottom: 0;
	z-index: 20;
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: flex-end;
	gap: 10px;
	margin: 12px -16px -16px;
	padding: 12px 16px;
	background: var(--color-main-background);
	border-top: 1px solid var(--color-border);
	border-radius: 0 0 var(--border-radius-large, 8px) var(--border-radius-large, 8px);
}

.unsavedBadge {
	margin-inline-end: auto;
	padding: 3px 10px;
	border-radius: var(--border-radius-pill, 999px);
	background-color: var(--color-warning-hover, var(--color-background-dark));
	color: var(--color-warning-text, var(--color-main-text));
	font-size: 0.8rem;
	font-weight: 600;
}

.discardBody {
	padding: 4px 0 8px;
}

.editorFlat .actions {
	margin: 4px 0 0;
	padding: 12px 0 0;
	border-radius: 0;
}

.error {
	color: var(--color-error-text);
	margin: 8px 0;
}

.dialogActions {
	display: flex;
	justify-content: flex-end;
	gap: 12px;
	margin-top: 24px;
}

.editorTabs {
	display: flex;
	gap: 6px;
	flex-wrap: wrap;
	padding-bottom: 8px;
	border-bottom: 1px solid var(--color-border);
}

button[type='button'].editorTabBtn {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	min-height: 32px;
	margin: 0;
	padding: 4px 14px;
	border: 1px solid var(--color-border);
	border-radius: 999px;
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.86rem;
	font-weight: 500;
	cursor: pointer;
}

button[type='button'].editorTabBtnActive {
	background: var(--color-primary-element);
	border-color: var(--color-primary-element);
	color: var(--color-primary-element-text);
	font-weight: 600;
}

.tabCountBadge {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	min-width: 18px;
	height: 18px;
	padding: 0 5px;
	border-radius: var(--border-radius-pill, 999px);
	background-color: var(--color-background-dark);
	color: var(--color-text-maxcontrast);
	font-size: 0.72rem;
	font-weight: 600;
}

button[type='button'].editorTabBtnActive .tabCountBadge {
	background-color: var(--color-primary-element-light);
	color: var(--color-primary-element-text-dark, var(--color-main-text));
}
</style>
