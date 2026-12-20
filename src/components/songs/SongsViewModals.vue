<script setup lang="ts">
import { computed, defineAsyncComponent, ref } from 'vue'
import { t } from '@nextcloud/l10n'
import type { LibraryData, SetlistItem, Song, Voice } from '../../types/song'
import type { SmartCollection } from '../../utils/smart-collections'

const CatalogImportDialog = defineAsyncComponent(() => import('./CatalogImportDialog.vue'))
const PublicDomainImportDialog = defineAsyncComponent(() => import('./PublicDomainImportDialog.vue'))
const BatchClusterSongsDialog = defineAsyncComponent(() => import('./BatchClusterSongsDialog.vue'))
const BatchSongEditorDialog = defineAsyncComponent(() => import('../song-editor/BatchSongEditorDialog.vue'))
const BatchDeleteSongsDialog = defineAsyncComponent(() => import('../BatchDeleteSongsDialog.vue'))
const SongMergeDialog = defineAsyncComponent(() => import('../song-editor/SongMergeDialog.vue'))
const SongHistoryModal = defineAsyncComponent(() => import('../SongHistoryModal.vue'))
const SetlistPerformanceViewer = defineAsyncComponent(() => import('../setlists/SetlistPerformanceViewer.vue'))
const SongInspectorDrawer = defineAsyncComponent(() => import('../song-editor/SongInspectorDrawer.vue'))
const SmartCollectionEditorModal = defineAsyncComponent(() => import('./SmartCollectionEditorModal.vue'))
const AddToSetlistDialog = defineAsyncComponent(() => import('../setlists/AddToSetlistDialog.vue'))

const props = defineProps<{
	selectedLibrary: number
	canWrite: boolean
	songs: Song[]
	sortedSongs: Song[]
	voices: Voice[]
	entityListsProps: Record<string, any>
	currentLibraryData: LibraryData
	openSong: Song | null
	selectedCount: number
	selectedSongIds: number[]
	selectedSongs: Song[]
	isBatchEditorOpen: boolean
	isApplyingBatchUpdate: boolean
	batchUpdateProgressPercent: number
	batchUpdateProgressMessage: string
	isBatchDeleteDialogOpen: boolean
	isMergeDialogOpen: boolean
	mergeIssue: any
	isMerging: boolean
	mergeError: string
	isHistoryModalOpen: boolean
	isBatchAddToSetlistOpen: boolean
	isBatchClusterDialogOpen: boolean
	isSmartEditorOpen: boolean
	editingSmartCollection: SmartCollection | null
	lastPracticedBySongId: Map<number, number>
	lastOpenedBySongId: Map<number, number>
	isCatalogImportOpen: boolean
	isPublicDomainImportOpen: boolean
	playingSong: Song | null
	playingSongItems: SetlistItem[]
	isSmartPerformanceOpen: boolean
	smartPerformanceItems: SetlistItem[]
	activeSmartCollection: SmartCollection | null
}>()

const emit = defineEmits<{
	'update:isBatchEditorOpen': [open: boolean]
	'apply-batch-update': [payload: any]
	'update:isBatchDeleteDialogOpen': [open: boolean]
	'batch-deleted': [data: LibraryData | undefined, payload: number[] | number]
	'update:isMergeDialogOpen': [open: boolean]
	'execute-merge': [payload: any]
	'execute-resolve-both': [payload: any]
	'update:isHistoryModalOpen': [open: boolean]
	'library-data-update': [data: LibraryData]
	'clear-selection': []
	'close-batch-add-to-setlist': []
	'update:isBatchClusterDialogOpen': [open: boolean]
	'batch-clustered': [data: LibraryData]
	'close-smart-editor': []
	'save-smart-collection': [col: SmartCollection]
	'close-catalog-import': []
	'close-public-domain-import': []
	'public-domain-imported': [data: LibraryData, createdSongId: number]
	'close-playing-song': []
	'close-smart-performance': []
}>()

const inspectorSongId = ref<number | null>(null)
const inspectedSong = computed<Song | null>(() =>
	inspectorSongId.value !== null
		? props.songs.find((s) => s.id === inspectorSongId.value) ?? null
		: null,
)
</script>

<template>
	<BatchSongEditorDialog
		v-if="isBatchEditorOpen"
		:open="isBatchEditorOpen"
		:selected-count="selectedCount"
		:is-applying="isApplyingBatchUpdate"
		:progress-percent="batchUpdateProgressPercent"
		:progress-message="batchUpdateProgressMessage"
		v-bind="entityListsProps"
		@update:open="emit('update:isBatchEditorOpen', $event)"
		@apply="emit('apply-batch-update', $event)" />

	<BatchDeleteSongsDialog
		v-if="isBatchDeleteDialogOpen"
		:open="isBatchDeleteDialogOpen"
		:library-id="selectedLibrary"
		:song-ids="selectedSongIds"
		@update:open="emit('update:isBatchDeleteDialogOpen', $event)"
		@deleted="(data, payload) => emit('batch-deleted', data, payload)" />

	<SongMergeDialog
		v-if="isMergeDialogOpen && mergeIssue && currentLibraryData"
		:open="isMergeDialogOpen"
		:issue="mergeIssue"
		:library-data="currentLibraryData"
		:is-merging="isMerging"
		:error="mergeError"
		@update:open="emit('update:isMergeDialogOpen', $event)"
		@merge="emit('execute-merge', $event)"
		@resolve-both="emit('execute-resolve-both', $event)" />

	<SongHistoryModal
		v-if="openSong && isHistoryModalOpen"
		:open="isHistoryModalOpen"
		:song-id="openSong.id"
		:song-title="openSong.title"
		@update:open="emit('update:isHistoryModalOpen', $event)"
		@reverted="emit('library-data-update', $event)" />

	<AddToSetlistDialog
		v-if="isBatchAddToSetlistOpen"
		:open="isBatchAddToSetlistOpen"
		:library-id="selectedLibrary"
		:songs="selectedSongs"
		@added="emit('clear-selection')"
		@close="emit('close-batch-add-to-setlist')" />

	<BatchClusterSongsDialog
		v-if="isBatchClusterDialogOpen"
		:open="isBatchClusterDialogOpen"
		:library-id="selectedLibrary"
		:selected-songs="selectedSongs"
		:all-songs="songs"
		@update:open="emit('update:isBatchClusterDialogOpen', $event)"
		@clustered="emit('batch-clustered', $event)" />

	<SmartCollectionEditorModal
		v-if="isSmartEditorOpen"
		:open="isSmartEditorOpen"
		:editing="editingSmartCollection"
		:songs="songs"
		:last-practiced-by-song-id="lastPracticedBySongId"
		:last-opened-by-song-id="lastOpenedBySongId"
		@close="emit('close-smart-editor')"
		@save="emit('save-smart-collection', $event)" />

	<CatalogImportDialog
		v-if="isCatalogImportOpen"
		:open="isCatalogImportOpen"
		:library-id="selectedLibrary"
		:composers="entityListsProps.composers"
		:arrangers="entityListsProps.arrangers"
		@imported="emit('library-data-update', $event)"
		@close="emit('close-catalog-import')" />

	<PublicDomainImportDialog
		v-if="isPublicDomainImportOpen"
		:open="isPublicDomainImportOpen"
		:library-id="selectedLibrary"
		:existing-songs="songs"
		@imported="(data, songId) => emit('public-domain-imported', data, songId)"
		@close="emit('close-public-domain-import')" />

	<SetlistPerformanceViewer
		v-if="playingSong"
		:items="playingSongItems"
		:songs="[playingSong]"
		:voices="voices"
		:library-id="selectedLibrary"
		:can-write="canWrite"
		:can-inspect="canWrite"
		@open-inspector="(song) => (inspectorSongId = song.id)"
		@updated-library="emit('library-data-update', $event)"
		@close="inspectorSongId = null; emit('close-playing-song')" />

	<SetlistPerformanceViewer
		v-if="isSmartPerformanceOpen && smartPerformanceItems.length > 0"
		:setlist-name="activeSmartCollection?.name || t('sheetmusic', 'Smart Collection')"
		:items="smartPerformanceItems"
		:songs="sortedSongs"
		:voices="voices"
		:library-id="selectedLibrary"
		:can-write="canWrite"
		:can-inspect="canWrite"
		@open-inspector="(song) => (inspectorSongId = song.id)"
		@updated-library="emit('library-data-update', $event)"
		@close="inspectorSongId = null; emit('close-smart-performance')" />

	<SongInspectorDrawer
		v-if="inspectorSongId !== null"
		:open="inspectorSongId !== null"
		:song="inspectedSong"
		:all-songs="songs"
		:library-id="selectedLibrary"
		v-bind="entityListsProps"
		:voices="voices"
		:can-write="canWrite"
		@updated="emit('library-data-update', $event)"
		@close="inspectorSongId = null" />
</template>
