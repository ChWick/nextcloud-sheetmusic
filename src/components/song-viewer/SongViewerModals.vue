<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import type { SheetAnnotation } from '../../types/annotation'
import type { Bookmark, LibraryData, SetlistItem, Song, SongFile, Voice } from '../../types/song'
import type { FileVersionInfo } from '../song-pdf/SongPdfVersionsModal.vue'
import DeleteSongDialog from '../DeleteSongDialog.vue'

const PdfExportDialog = defineAsyncComponent(() => import('../PdfExportDialog.vue'))
const AddToSetlistDialog = defineAsyncComponent(() => import('../setlists/AddToSetlistDialog.vue'))
const SetlistPerformanceViewer = defineAsyncComponent(() => import('../setlists/SetlistPerformanceViewer.vue'))
const SongInspectorDrawer = defineAsyncComponent(() => import('../song-editor/SongInspectorDrawer.vue'))
const SongPdfMergeModal = defineAsyncComponent(() => import('../song-pdf/SongPdfMergeModal.vue'))
const SongPdfVersionsModal = defineAsyncComponent(() => import('../song-pdf/SongPdfVersionsModal.vue'))
const SongBookmarksDialog = defineAsyncComponent(() => import('./SongBookmarksDialog.vue'))

defineProps<{
	song: Song | null
	allSongs: Song[]
	libraryId: number
	songFilesCount: number
	songPdfFiles: SongFile[]
	selectedFileId?: number | null
	catalogVoices: Voice[]
	activeVoiceId: number | null
	entityListsProps: Record<string, unknown>
	fileVersions: FileVersionInfo[]
	isLoadingVersions: boolean
	isRevertingVersion: boolean
	performanceItems: SetlistItem[]
	annotations: SheetAnnotation[]
	canWrite: boolean
	autoStartPractice: boolean
	inspectorInitialTab: 'info' | 'files' | 'notes' | 'midi'
	bookmarksDialogFileId: number | string | null
	addToSetlistBookmark: Bookmark | null
}>()

const isDeleteDialogOpen = defineModel<boolean>('isDeleteDialogOpen', { required: true })
const isAddToSetlistOpen = defineModel<boolean>('isAddToSetlistOpen', { required: true })
const isVersionsModalOpen = defineModel<boolean>('isVersionsModalOpen', { required: true })
const isMergePdfsModalOpen = defineModel<boolean>('isMergePdfsModalOpen', { required: true })
const isPerformanceMode = defineModel<boolean>('isPerformanceMode', { required: true })
const isInspectorOpen = defineModel<boolean>('isInspectorOpen', { required: true })
const isBookmarksDialogOpen = defineModel<boolean>('isBookmarksDialogOpen', { required: true })
const isExportPdfOpen = defineModel<boolean>('isExportPdfOpen', { required: true })

const emit = defineEmits<{
	deleted: [data: LibraryData | undefined, songId: number]
	'revert-version': [revision: number]
	updated: [data: LibraryData]
	'open-inspector': [song: Song]
	'update:annotations': [annotations: SheetAnnotation[]]
	'close-performance': []
}>()
</script>

<template>
	<DeleteSongDialog
		v-model:open="isDeleteDialogOpen"
		:song="song"
		:library-id="libraryId ?? -1"
		:file-count="songFilesCount"
		@deleted="(data, songId) => emit('deleted', data, songId)" />

	<AddToSetlistDialog
		v-if="isAddToSetlistOpen"
		:open="isAddToSetlistOpen"
		:library-id="libraryId ?? -1"
		:song="song"
		:bookmark="addToSetlistBookmark"
		@close="isAddToSetlistOpen = false" />

	<SongPdfVersionsModal
		v-if="isVersionsModalOpen"
		v-model:open="isVersionsModalOpen"
		:versions="fileVersions"
		:is-loading="isLoadingVersions"
		:is-reverting="isRevertingVersion"
		@revert="emit('revert-version', $event)" />

	<SongPdfMergeModal
		v-if="song && isMergePdfsModalOpen"
		v-model:open="isMergePdfsModalOpen"
		:song="song"
		:library-id="libraryId ?? -1"
		:pdf-files="songPdfFiles"
		@merged="emit('updated', $event)" />

	<SetlistPerformanceViewer
		v-if="isPerformanceMode && song"
		:items="performanceItems"
		:songs="[song]"
		:voices="catalogVoices"
		:library-id="libraryId"
		:preferred-file-id="selectedFileId ?? undefined"
		:initial-annotations="annotations"
		:can-write="canWrite"
		:can-inspect="canWrite"
		:auto-start-practice="autoStartPractice"
		@open-inspector="emit('open-inspector', $event)"
		@updated-library="emit('updated', $event)"
		@update:annotations="emit('update:annotations', $event)"
		@close="emit('close-performance')" />

	<SongInspectorDrawer
		:open="isInspectorOpen"
		:initial-tab="inspectorInitialTab"
		:song="song ?? null"
		:all-songs="allSongs"
		:library-id="libraryId"
		v-bind="entityListsProps"
		:voices="catalogVoices"
		:can-write="canWrite"
		@updated="emit('updated', $event)"
		@close="isInspectorOpen = false" />

	<SongBookmarksDialog
		:open="isBookmarksDialogOpen"
		:song="song ?? null"
		:library-id="libraryId ?? -1"
		:voices="catalogVoices"
		:initial-file-id="bookmarksDialogFileId"
		:can-write="canWrite"
		@updated="emit('updated', $event)"
		@close="isBookmarksDialogOpen = false" />

	<PdfExportDialog
		v-if="isExportPdfOpen"
		:open="isExportPdfOpen"
		mode="song"
		:song="song ?? null"
		:initial-file-id="selectedFileId ?? null"
		:active-voice-id="activeVoiceId"
		@close="isExportPdfOpen = false" />
</template>
