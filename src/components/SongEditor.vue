<script setup lang="ts">
import type { Arranger, Artist, Book, Work, Composer, CreatedSongData, Tag, Genre, Key, LibraryData, Signature, Song, SongFile, SongPrefill, VersionLabel, Voice, Year } from '../types/song'

import { showError, showSuccess } from '@nextcloud/dialogs'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import { apiPost } from '../api/client'
import { describeRequestFailure } from '../utils/api'
import { getPdfFiles } from '../utils/file'
import { useSongEditorFiles } from './song-editor/useSongEditorFiles'
import { useSongFormState } from './song-editor/useSongFormState'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import CheckIcon from 'vue-material-design-icons/Check.vue'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import ContentSaveOutlineIcon from 'vue-material-design-icons/ContentSaveOutline.vue'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import AttachNextcloudFileDialog from './song-editor/AttachNextcloudFileDialog.vue'
import SongFileSection from './song-editor/SongFileSection.vue'
import SongMetadataFields from './song-editor/SongMetadataFields.vue'
import SongMidiCommandsEditor from './song-editor/SongMidiCommandsEditor.vue'
import SongNotesBookmarksEditor from './song-editor/SongNotesBookmarksEditor.vue'
import DeleteSongDialog from './DeleteSongDialog.vue'
import SongPageOrderModal from './song-pdf/SongPageOrderModal.vue'
import SongPdfMergeModal from './song-pdf/SongPdfMergeModal.vue'
import BookDetailsSidebar from './entities/BookDetailsSidebar.vue'
import ConvertEntityDialog from './entities/ConvertEntityDialog.vue'
import WorkDetailsSidebar from './entities/WorkDetailsSidebar.vue'
import { getBookNumberKey, getWorkNumberKey } from './song-editor/entity-utils'
import { useSongEditorEntityDialogs } from '../composables/useEntityMetaMutations'
import { useRouter } from 'vue-router'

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
		/** Optional DOM target inside a host view (e.g. SongViewer's flex row) to dock entity detail sidebars inline. */
		entitySidebarTarget?: HTMLElement | null
		/** All songs in the library (used to list linked songs inside Work/Book detail sidebars). */
		allSongs?: Song[]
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
		entitySidebarTarget: null,
		allSongs: () => [],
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
	'entity-sidebar-change': [open: boolean]
}>()

const isNewSong = computed(() => !props.song)

const saveActionLabel = computed(() => (isNewSong.value
	? t('sheetmusic', 'Create song')
	: t('sheetmusic', 'Save and Close')))

const sourceSong = computed(() => props.song ?? props.duplicateSong)

const {
	title,
	selectedComposers,
	selectedBooks,
	selectedWorks,
	selectedArtists,
	selectedGenres,
	selectedKeys,
	selectedTags,
	selectedYears,
	selectedSignatures,
	selectedVersionLabels,
	selectedArrangers,
	opus,
	catalogNumber,
	bookNumbers,
	workNumbers,
	stars,
	difficulty,
	duration,
	keywords,
	publisher,
	proId,
	medleyContents,
	custom,
	custom2,
	tempo,
	notes,
	bookmarks,
	audioFiles,
	midiCommands,
	createComposerTag,
	createBookTag,
	createWorkTag,
	createArtistTag,
	createGenreTag,
	createTagOption,
	createYearTag,
	createVersionLabelTag,
	createArrangerTag,
	hydrateFromSong,
	applyAsyncWorkPrefill,
	resetForNextInWork,
	resolveEntityIds,
	assembleSavePayload,
	getFormSnapshotData,
} = useSongFormState({
	getLibraryId: () => props.libraryId,
	getCatalogs: () => ({
		composers: props.composers,
		books: props.books,
		works: props.works,
		artists: props.artists,
		genres: props.genres,
		keys: props.keys,
		tags: props.tags,
		years: props.years,
		signatures: props.signatures,
		versionLabels: props.versionLabels,
		voices: props.voices,
		arrangers: props.arrangers,
	}),
	initialSong: sourceSong.value,
	initialPrefill: props.prefill,
	preserveChildIds: () => Boolean(props.song),
})
const activeTab = ref<'info' | 'files' | 'notes' | 'midi'>('info')
const catalogVoices = computed<Voice[]>(() => props.voices ?? [])

const isSaving = ref(false)
const allowNextSameSongHydration = ref(false)
const errorMessage = ref('')
const fileSection = ref<{ openUploadPicker: () => void }>()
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
} = useSongEditorEntityDialogs({
	getLibraryId: () => props.libraryId,
	getComposers: () => props.composers,
	getAllSongs: () => props.allSongs,
	getCurrentSongId: () => props.song?.id ?? null,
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

const router = useRouter()

function openConflictingSongFromEditor(songId: number) {
	closeConvertDialog()
	editingBook.value = null
	router?.push({
		name: 'LibraryView',
		params: { library: props.libraryId, view: 'songs' },
		query: { song: String(songId) },
	})
}

const activeWorkKey = computed(() => (editingWork.value ? getWorkNumberKey(editingWork.value) : ''))
const activeBookKey = computed(() => (editingBook.value ? getBookNumberKey(editingBook.value) : ''))

watch(
	() => Boolean(editingWork.value || editingBook.value),
	(isOpen) => {
		emit('entity-sidebar-change', isOpen)
	},
)

// Apply async prefill (e.g. navigating to /new-song?workId=10 before library finishes loading)
watch(
	() => [props.prefill, props.works, props.composers] as const,
	([nextPrefill]) => {
		if (!isNewSong.value || props.duplicateSong || !nextPrefill) return
		applyAsyncWorkPrefill(nextPrefill)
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

const currentFormSnapshot = computed(() => JSON.stringify({
	...getFormSnapshotData(),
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

		hydrateFromSong(newSong ?? null)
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

		const entityIds = await resolveEntityIds()
		const { payload, resolvedWorkNumbers } = assembleSavePayload(entityIds, {
			includeAudioFiles: true,
		})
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

			// Reset song-specific fields while keeping the Work, Composers, and incremented part number
			resetForNextInWork(savedWork, prevPart, entityIds.composerIds, data.composers)
			syncFilesOnSongChange(null, null)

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
	closeEntitySidebar: () => {
		editingWork.value = null
		editingBook.value = null
	},
	openNextcloudPicker,
})
</script>

<template>
	<div :class="[$style.editor, metadataOnly && $style.editorFlat]">
		<form :class="$style.form" @submit.prevent="saveSong(true)" @keydown="handleEditorKeydown">
			<div v-if="!metadataOnly" :class="$style.header">
				<div :class="$style.titleInputWrapper">
					<NcTextField
						id="song-title-input"
						v-model="title"
						:placeholder="isNewSong ? t('sheetmusic', 'New Song') : t('sheetmusic', 'Enter song title')"
						:label="t('sheetmusic', 'Song Title')"
						required />
				</div>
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
					v-model:selected-arrangers="selectedArrangers"
					v-model:opus="opus"
					v-model:catalog-number="catalogNumber"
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
					:arrangers="arrangers"
					:create-composer-tag="createComposerTag"
					:create-book-tag="createBookTag"
					:create-work-tag="createWorkTag"
					:create-artist-tag="createArtistTag"
					:create-genre-tag="createGenreTag"
					:create-tag-option="createTagOption"
					:create-year-tag="createYearTag"
					:create-version-label-tag="createVersionLabelTag"
					:create-arranger-tag="createArrangerTag"
					:can-edit-entities="true"
					:active-work-key="activeWorkKey"
					:active-book-key="activeBookKey"
					@edit-work="openWorkEditor"
					@edit-book="openBookEditor">
					<template v-if="metadataOnly" #title>
						<NcTextField
							id="song-title-input"
							v-model="title"
							:placeholder="isNewSong ? t('sheetmusic', 'New Song') : t('sheetmusic', 'Enter song title')"
							:label="t('sheetmusic', 'Song Title')"
							required />
					</template>
				</SongMetadataFields>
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

		<Teleport
			:to="entitySidebarTarget || 'body'"
			:disabled="!entitySidebarTarget">
			<WorkDetailsSidebar
				:open="Boolean(editingWork)"
				:work="editingWork"
				:composers="composers"
				:suggested-composers="selectedComposers"
				:suggested-opus="opus"
				:suggested-catalog-number="catalogNumber"
				:all-songs="allSongs"
				:current-song-id="song?.id ?? null"
				:docked="Boolean(entitySidebarTarget)"
				:is-saving="isSavingWork"
				:can-convert="true"
				@close="editingWork = null"
				@save="handleSaveWork"
				@convert="openConvertCurrentWork" />
			<BookDetailsSidebar
				:open="Boolean(editingBook)"
				:book="editingBook"
				:suggested-publisher="publisher"
				:all-songs="allSongs"
				:current-song-id="song?.id ?? null"
				:docked="Boolean(entitySidebarTarget)"
				:is-saving="isSavingBook"
				:can-convert="true"
				:current-song-has-work="selectedWorks.length > 0"
				@close="editingBook = null"
				@save="handleSaveBook"
				@convert="openConvertCurrentBook" />
		</Teleport>

		<ConvertEntityDialog
			v-if="convertingTarget"
			:open="Boolean(convertingTarget)"
			:entity="convertingTarget.entity"
			:source-type="convertingTarget.sourceType"
			:song-count="convertingSongCount"
			:composers="composers"
			:suggested-composers="convertingSuggestedComposers"
			:conflicting-songs="convertingBookConflicts"
			:is-converting="isConvertingEntity"
			:error="convertEntityError"
			@close="closeConvertDialog"
			@confirm="handleConvertEntity"
			@open-song="openConflictingSongFromEditor" />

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
	min-width: 0;
}

.titleInputWrapper {
	flex: 1;
	min-width: 0;
}

.titleInputWrapper :deep(.input-field),
.titleInputWrapper :deep(.input-field__main-wrapper) {
	width: 100%;
	margin: 0;
}

.titleInputWrapper :deep(input) {
	font-size: 1.08rem;
	font-weight: 600;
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
	color: var(--color-primary-element-light-text, var(--color-main-text));
}
</style>
