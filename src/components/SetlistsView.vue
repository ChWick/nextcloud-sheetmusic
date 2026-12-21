<template>
  <template v-if="!selectedSetlist && !isSetlistNotFound">
    <ViewHeader
      :title="t('sheetmusic', 'Setlists')"
      :create-label="canWrite ? t('sheetmusic', 'New setlist') : undefined"
      @create="openCreateDialog" />

    <div :class="$style.listViewArea">
      <SetlistsSidebar
        v-model:search-query="searchQuery"
        :visible-setlists="visibleSetlists"
        :total-setlists-count="setlists.length"
        :selected-setlist="selectedSetlist"
        :is-loading="isLoading"
        :error-message="errorMessage"
        :can-write="canWrite"
        :offline-setlist-ids="offlineSetlistIds"
        :syncing-offline-setlist-ids="syncingOfflineSetlistIds"
        @select="handleSelectSetlist"
        @rename="openRenameDialog"
        @delete="openDeleteDialog" />
    </div>
  </template>

  <NotFoundState
    v-else-if="isSetlistNotFound"
    :title="t('sheetmusic', 'Setlist not found')"
    :description="t('sheetmusic', 'The requested setlist does not exist or may have been deleted.')"
    :action-label="t('sheetmusic', 'Show all setlists')"
    test-id="setlist-not-found"
    @action="clearSetlistQuery" />

  <template v-else-if="selectedSetlist">
    <ViewHeader
      :title="selectedSetlist.name"
      :show-back="true"
      :back-title="t('sheetmusic', 'Back to setlists')"
      @back="handleBackToSetlists">
      <NcButton
        v-if="activeVoiceId"
        size="small"
        :variant="onlyMyVoice ? 'primary' : 'tertiary'"
        :aria-pressed="onlyMyVoice"
        :title="t('sheetmusic', 'Show only songs where my voice plays')"
        data-test="setlist-voice-filter-btn"
        @click="onlyMyVoice = !onlyMyVoice">
        <template #icon>
          <FilterVariantIcon :size="18" />
        </template>
        {{ t('sheetmusic', 'My voice only') }}
      </NcButton>
      <VoiceSelectorPill
        :voices="voices"
        :model-value="activeVoiceId"
        @update:model-value="setActiveVoiceId" />
    </ViewHeader>

    <div :class="$style.detailViewArea">
      <div :class="$style.detailColumn">
        <SetlistDetailHeader
          :item-count="selectedSetlistItems.length"
          :break-count="selectedSetlistBreaks.length"
          :song-seconds="setlistTiming.songSeconds"
          :break-seconds="setlistTiming.breakSeconds"
          :transition-count="concertTiming.transitionCount"
          :transition-seconds-total="concertTiming.moderationTotalSeconds"
          :total-duration-formatted="combinedDurationFormatted"
          :target-duration-formatted="targetDurationFormatted"
          :overtime-seconds="concertTiming.overtimeSeconds"
          :concert-plan="selectedConcertPlan"
          :is-draft="Boolean(selectedSetlist.isDraft)"
          :books="books"
          :reference-book-id="selectedSetlist.referenceBookId ?? null"
          :is-exporting-pdf="isExportingSetlistPdf"
          :can-write="canWrite"
          :offline-supported="offlineSupported"
          :is-offline="isSelectedSetlistOffline"
          :is-syncing-offline="isSelectedSetlistSyncingOffline"
          :offline-progress-text="selectedSetlistOfflineProgressText"
          :offline-synced-at="selectedSetlistOfflineSyncedAt"
          @add-item="openAddItemDialog"
          @play="openPerformanceMode(0)"
          @toggle-offline="toggleSelectedSetlistOffline"
          @sync-offline-now="syncSelectedSetlistNow"
          @update-concert-plan="handleUpdateConcertPlan"
          @toggle-draft="handleToggleSetlistDraft"
          @update-reference-book="handleUpdateReferenceBook"
          @export-pdf="handleExportSetlistPdf"
          @export-booklet="isBookletExportOpen = true"
          @export-spreadsheet="handleExportSetlistSpreadsheet" />

        <SetlistFilesSection
          v-if="canWrite || selectedSetlistFiles.length > 0"
          :files="selectedSetlistFiles"
          :can-write="canWrite"
          :is-uploading="isUploadingFile"
          :upload-error="fileUploadError"
          @upload="handleUploadSetlistFiles"
          @attach="handleAttachNextcloudFile"
          @preview="openFilePreview"
          @remove="handleRemoveSetlistFile" />

        <SetlistItemsTable
          :items="displayedSetlistItems"
          :breaks="onlyMyVoice ? [] : selectedSetlistBreaks"
          :available-songs="songs"
          :voices="voices"
          :active-voice-id="activeVoiceId"
          :reference-book-id="selectedSetlist.referenceBookId ?? null"
          :is-loading="isLoadingItems"
          :can-write="canWrite"
          @move="handleMoveItem"
          @open-song="openItemSong"
          @play-from="handlePlayFromItem"
          @update-bookmark="handleUpdateItemBookmark"
          @update-song="handleUpdateItemSong"
          @remove="handleRemoveItem"
          @add-item="openAddItemDialog"
          @add-break="handleAddBreak"
          @update-break="handleUpdateBreak"
          @remove-break="handleRemoveBreak" />
      </div>

      <SongFilePreviewSidebar
        v-if="previewingFile"
        :title="previewingFile.filename"
        :subname="selectedSetlist.name"
        :file-id="previewingFile.id"
        :file-url="getSetlistFileContentUrl(selectedLibrary, selectedSetlist.id, previewingFile.id, previewingFile.updatedAt)"
        :annotation-context="{
          libraryId: selectedLibrary,
          setlistId: selectedSetlist.id,
          setlistFileId: previewingFile.id,
          fileId: previewingFile.ocFileId,
        }"
        :can-write="canWrite"
        @close="previewingFile = null" />
      <SongFilePreviewSidebar
        v-else-if="previewSong"
        :open="true"
        :song="previewSong"
        :file="previewSongFile"
        :files="previewSongFiles"
        :file-url="previewSongFileUrl"
        :subname="previewSongSubname"
        :bookmarks="previewSongBookmarks"
        :target-page="previewSongTargetPage"
        :show-open-song="true"
        :library-id="selectedLibrary"
        :can-write="canWrite"
        @select-file="selectPreviewSongFile"
        @open-song="previewSong && navigateToSong(previewSong, previewSongTargetPage)"
        @close="closeSongPreview" />
    </div>
  </template>

  <NameInputDialog
    v-model:name="newSetlistName"
    :open="isCreateDialogOpen"
    :title="t('sheetmusic', 'New setlist')"
    :prompt="t('sheetmusic', 'Enter a name for the new setlist:')"
    :field-label="t('sheetmusic', 'Name')"
    :placeholder="t('sheetmusic', 'e.g. Autumn Recital 2026')"
    :submit-label="t('sheetmusic', 'Create setlist')"
    :is-submitting="isCreating"
    :error="createError"
    @close="closeCreateDialog"
    @submit="handleCreateSetlist" />

  <NameInputDialog
    v-model:name="renameSetlistName"
    :open="isRenameDialogOpen"
    :title="t('sheetmusic', 'Rename setlist')"
    :prompt="t('sheetmusic', 'Enter a new name for this setlist:')"
    :field-label="t('sheetmusic', 'Name')"
    :submit-label="t('sheetmusic', 'Save')"
    :is-submitting="isRenaming"
    :error="renameError"
    @close="closeRenameDialog"
    @submit="handleRenameSetlist" />

  <ConfirmDeleteDialog
    :open="isDeleteDialogOpen"
    :title="t('sheetmusic', 'Delete setlist')"
    :confirm-label="t('sheetmusic', 'Delete setlist')"
    :is-deleting="isDeleting"
    :error="deleteError"
    :show-loading-icon="false"
    @close="closeDeleteDialog"
    @confirm="handleDeleteSetlist">
    <p>
      {{ t('sheetmusic', 'Are you sure you want to delete "{name}"?', { name: setlistToDelete?.name ?? '' }, { escape: false }) }}
    </p>
    <p>{{ t('sheetmusic', 'Songs and bookmarks in your library will not be deleted.') }}</p>
  </ConfirmDeleteDialog>

  <AddSetlistItemDialog
    :open="isAddItemDialogOpen"
    :available-songs="songs"
    :is-adding="isAddingItem"
    :error="addItemError"
    @close="closeAddItemDialog"
    @add="handleAddItem" />

  <SetlistPerformanceViewer
    v-if="isPerformanceMode && selectedSetlist && selectedSetlistItems.length > 0"
    :setlist-id="selectedSetlist.id"
    :setlist-name="selectedSetlist.name"
    :items="selectedSetlistItems"
    :files="selectedSetlistFiles"
    :songs="songs"
    :voices="voices"
    :library-id="selectedLibrary"
    :initial-index="performanceStartIndex"
    :can-write="canWrite"
    :can-inspect="canWrite"
    @open-inspector="(song) => (inspectorSongId = song.id)"
    @updated-library="handleLibraryDataUpdate"
    @close="inspectorSongId = null; isPerformanceMode = false" />

  <SongInspectorDrawer
    v-if="inspectorSongId !== null"
    :open="inspectorSongId !== null"
    :song="inspectedSong"
    :all-songs="songs"
    :library-id="selectedLibrary"
    :composers="composers"
    :books="books"
    :collections="collections"
    :artists="artists"
    :genres="genres"
    :keys="keys"
    :custom-groups="customGroups"
    :years="years"
    :signatures="signatures"
    :source-types="sourceTypes"
    :voices="voices"
    :arrangers="arrangers"
    :can-write="canWrite"
    @updated="handleLibraryDataUpdate"
    @close="inspectorSongId = null" />

  <PdfExportDialog
    v-if="isBookletExportOpen"
    :open="isBookletExportOpen"
    mode="setlist"
    :setlist-title="selectedSetlist?.name ?? ''"
    :setlist-items="selectedSetlistItems"
    :songs-by-id="songsByIdMap"
    :breaks="selectedSetlistBreaks"
    :plan="selectedConcertPlan"
    :voices="voices"
    :active-voice-id="activeVoiceId"
    @close="isBookletExportOpen = false" />
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { hasQueryParam, parsePositiveIntQueryParam } from '../utils/route'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import FilterVariantIcon from 'vue-material-design-icons/FilterVariant.vue'
import ViewHeader from './ViewHeader.vue'
import NotFoundState from './NotFoundState.vue'
import SetlistsSidebar from './setlists/SetlistsSidebar.vue'
import SetlistDetailHeader from './setlists/SetlistDetailHeader.vue'
import SetlistFilesSection from './setlists/SetlistFilesSection.vue'
import VoiceSelectorPill from './setlists/VoiceSelectorPill.vue'
import { getSetlistFileContentUrl, updateSetlistMeta } from '../api/setlists'
import SetlistItemsTable from './setlists/SetlistItemsTable.vue'
import NameInputDialog from './NameInputDialog.vue'
import ConfirmDeleteDialog from './ConfirmDeleteDialog.vue'

const SongFilePreviewSidebar = defineAsyncComponent(() => import('./song-viewer/SongFilePreviewSidebar.vue'))
const PdfExportDialog = defineAsyncComponent(() => import('./PdfExportDialog.vue'))
const AddSetlistItemDialog = defineAsyncComponent(() => import('./setlists/AddSetlistItemDialog.vue'))
const SetlistPerformanceViewer = defineAsyncComponent(() => import('./setlists/SetlistPerformanceViewer.vue'))
const SongInspectorDrawer = defineAsyncComponent(() => import('./song-editor/SongInspectorDrawer.vue'))
import type { Setlist, SetlistFile, SetlistItem, Song } from '../types/song'
import { useLibraryData } from '../composables/useLibraryData'
import { isVoiceTacetForSong, useActiveVoicePreference } from '../composables/useActiveVoicePreference'
import { useSetlistOfflineSync } from '../composables/useSetlistOfflineSync'
import { useSetlists } from '../composables/useSetlists'
import { useSongPreviewSidebar } from '../composables/useSongPreviewSidebar'
import {
  computeConcertTiming,
  computeSetlistTiming,
  DEFAULT_BREAK_MINUTES,
  formatStageDuration,
  loadSetlistBreaks,
  loadSetlistConcertPlan,
  normalizeSetlistBreaks,
  normalizeSetlistConcertPlan,
  remapBreaksOnRemove,
  saveSetlistBreaks,
  saveSetlistConcertPlan,
  setlistTimingSyncVersion,
  type SetlistBreak,
  type SetlistConcertPlan,
} from '../utils/setlist-timing'

const props = withDefaults(
  defineProps<{
    selectedLibrary: number
    canWrite?: boolean
  }>(),
  {
    canWrite: true,
  },
)

const route = useRoute()
const router = useRouter()
const {
  songs,
  composers,
  books,
  collections,
  artists,
  genres,
  keys,
  customGroups,
  years,
  signatures,
  sourceTypes,
  voices,
  arrangers,
  loadLibraryData,
  handleLibraryDataUpdate,
} = useLibraryData()

const inspectorSongId = ref<number | null>(null)
const inspectedSong = computed<Song | null>(() =>
  inspectorSongId.value !== null
    ? songs.value.find((s) => s.id === inspectorSongId.value) ?? null
    : null,
)
const { activeVoiceId, setActiveVoiceId } = useActiveVoicePreference(
  () => props.selectedLibrary,
  () => selectedSetlist.value?.id,
)

const {
  setlists,
  selectedSetlist,
  selectedSetlistItems,
  selectedSetlistFiles,
  isLoading,
  isLoadingItems,
  errorMessage,
  searchQuery,
  visibleSetlists,
  totalDurationFormatted,
  loadSetlists,
  selectSetlist,
  createSetlist,
  renameSetlist,
  deleteSetlist,
  addItem,
  updateItemBookmark,
  updateItemSong,
  removeItem,
  moveItem,
  uploadFile,
  attachFile,
  removeFile,
} = useSetlists(() => props.selectedLibrary)

const onlyMyVoice = ref(false)
watch(activeVoiceId, (val) => {
  if (!val) onlyMyVoice.value = false
})
const displayedSetlistItems = computed(() => {
  if (!onlyMyVoice.value || !activeVoiceId.value) {
    return selectedSetlistItems.value
  }
  const byId = new Map(songs.value.map((s) => [s.id, s]))
  return selectedSetlistItems.value.filter((item) => {
    const song = byId.get(item.songId)
    return !song || !isVoiceTacetForSong(song, activeVoiceId.value)
  })
})

const isUploadingFile = ref(false)
const fileUploadError = ref('')
const previewingFile = ref<SetlistFile | null>(null)
const isBookletExportOpen = ref(false)
const songsByIdMap = computed(() => new Map(songs.value.map((s) => [s.id, s])))

const {
  previewSong,
  previewFiles: previewSongFiles,
  previewFile: previewSongFile,
  previewFileUrl: previewSongFileUrl,
  previewBookmarks: previewSongBookmarks,
  previewTargetPage: previewSongTargetPage,
  previewSubname: previewSongSubname,
  openPreview: openSongPreview,
  selectPreviewFile: selectPreviewSongFile,
  closePreview: closeSongPreview,
} = useSongPreviewSidebar({
  activeVoiceId: () => activeVoiceId.value,
})

async function handleUploadSetlistFiles(files: File[]) {
  isUploadingFile.value = true
  fileUploadError.value = ''
  try {
    for (const file of files) {
      await uploadFile(file)
    }
    scheduleSelectedSetlistResync()
  } catch (err: unknown) {
    fileUploadError.value = err instanceof Error ? err.message : t('sheetmusic', 'Could not upload file')
  } finally {
    isUploadingFile.value = false
  }
}

async function handleAttachNextcloudFile(payload: { sourcePath: string; action: 'copy' | 'move' }) {
  isUploadingFile.value = true
  fileUploadError.value = ''
  try {
    await attachFile(payload.sourcePath, payload.action)
    scheduleSelectedSetlistResync()
  } catch (err: unknown) {
    fileUploadError.value = err instanceof Error ? err.message : t('sheetmusic', 'Could not attach file from Nextcloud')
  } finally {
    isUploadingFile.value = false
  }
}

function openFilePreview(file: SetlistFile) {
  closeSongPreview()
  previewingFile.value = file
}

async function handleRemoveSetlistFile(fileId: number) {
  fileUploadError.value = ''
  try {
    await removeFile(fileId)
    if (previewingFile.value?.id === fileId) {
      previewingFile.value = null
    }
    scheduleSelectedSetlistResync()
  } catch (err: unknown) {
    fileUploadError.value = err instanceof Error ? err.message : t('sheetmusic', 'Could not remove file')
  }
}

async function handleUpdateItemBookmark(item: SetlistItem, bookmarkId: number | null) {
  if (item.id) {
    await updateItemBookmark(item.id, bookmarkId)
    scheduleSelectedSetlistResync()
  }
}

async function handleUpdateItemSong(item: SetlistItem, songId: number) {
  if (item.id) {
    await updateItemSong(item.id, songId)
    scheduleSelectedSetlistResync()
  }
}

async function handleMoveItem(index: number, direction: number) {
  await moveItem(index, direction)
  scheduleSelectedSetlistResync()
}

const selectedSetlistBreaks = ref<SetlistBreak[]>([])
const selectedConcertPlan = ref<SetlistConcertPlan>({ targetMinutes: null, moderationSeconds: 0 })
const isExportingSetlistPdf = ref(false)

watch(
  () => [props.selectedLibrary, selectedSetlist.value?.id, setlistTimingSyncVersion.value] as const,
  ([libId, setlistId]) => {
    selectedSetlistBreaks.value = setlistId ? loadSetlistBreaks(libId, setlistId) : []
    selectedConcertPlan.value = setlistId
      ? loadSetlistConcertPlan(libId, setlistId)
      : { targetMinutes: null, moderationSeconds: 0 }
  },
  { immediate: true },
)

watch(
  () => [props.selectedLibrary, selectedSetlist.value?.id] as const,
  () => {
    previewingFile.value = null
    closeSongPreview()
  },
)

function handleUpdateConcertPlan(plan: SetlistConcertPlan) {
  const normalized = normalizeSetlistConcertPlan(plan)
  selectedConcertPlan.value = normalized
  if (selectedSetlist.value?.id) {
    saveSetlistConcertPlan(props.selectedLibrary, selectedSetlist.value.id, normalized)
  }
}

async function handleToggleSetlistDraft() {
  if (!selectedSetlist.value?.id || !props.canWrite) return
  const nextDraft = !selectedSetlist.value.isDraft
  const updated = await updateSetlistMeta(props.selectedLibrary, selectedSetlist.value.id, {
    isDraft: nextDraft,
  })
  selectedSetlist.value = {
    ...selectedSetlist.value,
    isDraft: updated.isDraft,
  }
  const idx = setlists.value.findIndex((s) => s.id === selectedSetlist.value?.id)
  if (idx >= 0) {
    setlists.value[idx] = { ...setlists.value[idx], isDraft: updated.isDraft }
  }
}

async function handleUpdateReferenceBook(bookId: number | null) {
  if (!selectedSetlist.value?.id || !props.canWrite) return
  const updated = await updateSetlistMeta(props.selectedLibrary, selectedSetlist.value.id, {
    referenceBookId: bookId,
  })
  selectedSetlist.value = {
    ...selectedSetlist.value,
    referenceBookId: updated.referenceBookId,
  }
  const idx = setlists.value.findIndex((s) => s.id === selectedSetlist.value?.id)
  if (idx >= 0) {
    setlists.value[idx] = { ...setlists.value[idx], referenceBookId: updated.referenceBookId }
  }
}

async function handleExportSetlistSpreadsheet(format: 'xlsx' | 'csv') {
  if (!selectedSetlist.value || selectedSetlistItems.value.length === 0) {
    return
  }
  const songsById = new Map(songs.value.map((s) => [s.id, s]))
  const { downloadSetlistSpreadsheet } = await import('../utils/catalog-spreadsheet')
  await downloadSetlistSpreadsheet(
    selectedSetlist.value.name,
    selectedSetlistItems.value,
    songsById,
    format,
    selectedSetlist.value.referenceBookId ?? null,
  )
}

async function handleExportSetlistPdf() {
  if (!selectedSetlist.value || selectedSetlistItems.value.length === 0 || isExportingSetlistPdf.value) {
    return
  }
  isExportingSetlistPdf.value = true
  try {
    const songsById = new Map(songs.value.map((s) => [s.id, s]))
    const { downloadSetlistPdf } = await import('../utils/setlist-pdf-export')
    await downloadSetlistPdf({
      title: selectedSetlist.value.name,
      items: selectedSetlistItems.value,
      songsById,
      breaks: selectedSetlistBreaks.value,
      plan: selectedConcertPlan.value,
    })
  } finally {
    isExportingSetlistPdf.value = false
  }
}

function persistBreaks(next: SetlistBreak[]) {
  const normalized = normalizeSetlistBreaks(next, selectedSetlistItems.value.length)
  selectedSetlistBreaks.value = normalized
  if (selectedSetlist.value?.id) {
    saveSetlistBreaks(props.selectedLibrary, selectedSetlist.value.id, normalized)
  }
}

function handleAddBreak(afterIndex: number) {
  persistBreaks([
    ...selectedSetlistBreaks.value,
    {
      id: `brk-${Date.now()}-${afterIndex}`,
      afterIndex,
      label: t('sheetmusic', 'Intermission'),
      durationMinutes: DEFAULT_BREAK_MINUTES,
    },
  ])
}

function handleUpdateBreak(updated: SetlistBreak) {
  persistBreaks(
    selectedSetlistBreaks.value.map((b) => (b.afterIndex === updated.afterIndex ? updated : b)),
  )
}

function handleRemoveBreak(afterIndex: number) {
  persistBreaks(selectedSetlistBreaks.value.filter((b) => b.afterIndex !== afterIndex))
}

async function handleRemoveItem(item: SetlistItem) {
  const idx = selectedSetlistItems.value.findIndex((i) => i.id === item.id)
  await removeItem(item)
  if (idx >= 0) {
    persistBreaks(remapBreaksOnRemove(selectedSetlistBreaks.value, idx, selectedSetlistItems.value.length))
  }
  scheduleSelectedSetlistResync()
}

const setlistTiming = computed(() =>
  computeSetlistTiming(selectedSetlistItems.value, selectedSetlistBreaks.value),
)

const concertTiming = computed(() =>
  computeConcertTiming(
    setlistTiming.value.songSeconds,
    setlistTiming.value.breakSeconds,
    selectedSetlistItems.value.length,
    selectedConcertPlan.value,
    selectedSetlistBreaks.value.length,
  ),
)

const combinedDurationFormatted = computed(() => {
  if (concertTiming.value.totalSeconds <= 0) return totalDurationFormatted.value
  return formatStageDuration(concertTiming.value.totalSeconds)
})

const targetDurationFormatted = computed(() =>
  concertTiming.value.targetSeconds !== null
    ? formatStageDuration(concertTiming.value.targetSeconds)
    : null,
)

const isPerformanceMode = ref(false)
const performanceStartIndex = ref(0)

function openPerformanceMode(startIndex = 0) {
  if (selectedSetlistItems.value.length === 0) return
  performanceStartIndex.value = startIndex
  isPerformanceMode.value = true
}

function handlePlayFromItem(item: SetlistItem, fallbackIndex: number) {
  const fullIndex = item.id !== undefined
    ? selectedSetlistItems.value.findIndex((it) => it.id === item.id)
    : selectedSetlistItems.value.indexOf(item)
  openPerformanceMode(fullIndex >= 0 ? fullIndex : fallbackIndex)
}

// Create Dialog
const isCreateDialogOpen = ref(false)
const newSetlistName = ref('')
const isCreating = ref(false)
const createError = ref('')

function openCreateDialog() {
  newSetlistName.value = ''
  createError.value = ''
  isCreateDialogOpen.value = true
}

function closeCreateDialog() {
  isCreateDialogOpen.value = false
  createError.value = ''
}

async function handleCreateSetlist() {
  const name = newSetlistName.value.trim()
  if (!name || isCreating.value) return
  isCreating.value = true
  createError.value = ''
  try {
    await createSetlist(name)
    closeCreateDialog()
  } catch (err: unknown) {
    createError.value = err instanceof Error ? err.message : t('sheetmusic', 'Could not create setlist')
  } finally {
    isCreating.value = false
  }
}

// Rename Dialog
const isRenameDialogOpen = ref(false)
const setlistToRename = ref<Setlist | null>(null)
const renameSetlistName = ref('')
const isRenaming = ref(false)
const renameError = ref('')

function openRenameDialog(setlist: Setlist) {
  setlistToRename.value = setlist
  renameSetlistName.value = setlist.name
  renameError.value = ''
  isRenameDialogOpen.value = true
}

function closeRenameDialog() {
  isRenameDialogOpen.value = false
  setlistToRename.value = null
  renameError.value = ''
}

async function handleRenameSetlist() {
  if (!setlistToRename.value || isRenaming.value) return
  const name = renameSetlistName.value.trim()
  if (!name) return
  isRenaming.value = true
  renameError.value = ''
  try {
    await renameSetlist(setlistToRename.value.id, name)
    closeRenameDialog()
    scheduleSelectedSetlistResync()
  } catch (err: unknown) {
    renameError.value = err instanceof Error ? err.message : t('sheetmusic', 'Could not rename setlist')
  } finally {
    isRenaming.value = false
  }
}

// Delete Dialog
const isDeleteDialogOpen = ref(false)
const setlistToDelete = ref<Setlist | null>(null)
const isDeleting = ref(false)
const deleteError = ref('')

function openDeleteDialog(setlist: Setlist) {
  setlistToDelete.value = setlist
  deleteError.value = ''
  isDeleteDialogOpen.value = true
}

function closeDeleteDialog() {
  isDeleteDialogOpen.value = false
  setlistToDelete.value = null
  deleteError.value = ''
}

async function handleDeleteSetlist() {
  if (!setlistToDelete.value || isDeleting.value) return
  isDeleting.value = true
  deleteError.value = ''
  try {
    const deletedId = setlistToDelete.value.id
    await deleteSetlist(deletedId)
    await removeOffline(deletedId)
    if (Number(route.query?.setlist) === deletedId) {
      clearSetlistQuery()
    }
    closeDeleteDialog()
  } catch (err: unknown) {
    deleteError.value = err instanceof Error ? err.message : t('sheetmusic', 'Could not delete setlist')
  } finally {
    isDeleting.value = false
  }
}

const {
  offlineSupported,
  offlineSetlistIds,
  syncingOfflineSetlistIds,
  isSelectedSetlistOffline,
  isSelectedSetlistSyncingOffline,
  selectedSetlistOfflineProgressText,
  selectedSetlistOfflineSyncedAt,
  removeOffline,
  scheduleSelectedSetlistResync,
  toggleSelectedSetlistOffline,
  syncSelectedSetlistNow,
} = useSetlistOfflineSync({
  getLibraryId: () => props.selectedLibrary,
  selectedSetlist,
  songs,
})

// Add Item Dialog
const isAddItemDialogOpen = ref(false)
const isAddingItem = ref(false)
const addItemError = ref('')

function openAddItemDialog() {
  addItemError.value = ''
  isAddItemDialogOpen.value = true
}

function closeAddItemDialog() {
  isAddItemDialogOpen.value = false
  addItemError.value = ''
}

async function handleAddItem(payload: { songId: number, bookmarkId: number | null }) {
  if (!selectedSetlist.value || isAddingItem.value) return
  isAddingItem.value = true
  addItemError.value = ''
  try {
    await addItem(payload.songId, payload.bookmarkId)
    closeAddItemDialog()
    scheduleSelectedSetlistResync()
  } catch (err: unknown) {
    addItemError.value = err instanceof Error ? err.message : t('sheetmusic', 'Could not add item to setlist')
  } finally {
    isAddingItem.value = false
  }
}

function navigateToSong(song: Song, pageNum?: number) {
  closeSongPreview()
  router.push({
    name: 'LibraryView',
    params: { library: props.selectedLibrary, view: 'songs' },
    query: {
      song: String(song.id),
      page: pageNum ? String(pageNum) : undefined,
    },
  })
}

function openItemSong(item: SetlistItem) {
  const song = songs.value.find((s) => s.id === item.songId)
  if (song) {
    previewingFile.value = null
    openSongPreview(song, {
      bookmarkId: item.bookmarkId ?? null,
      fallbackPage: item.pageNum ?? undefined,
    })
    return
  }
  router.push({
    name: 'LibraryView',
    params: { library: props.selectedLibrary, view: 'songs' },
    query: {
      song: String(item.songId),
      page: item.pageNum ? String(item.pageNum) : undefined,
    },
  })
}

const hasLoadedSetlists = ref(false)

const hasSetlistParamInUrl = computed(() => hasQueryParam(route.query?.setlist))

const isSetlistNotFound = computed(() =>
  hasSetlistParamInUrl.value
  && !selectedSetlist.value
  && hasLoadedSetlists.value
  && !isLoading.value
  && !errorMessage.value,
)

function clearSetlistQuery() {
  if (typeof router.replace === 'function') {
    const nextQuery = { ...route.query }
    delete nextQuery.setlist
    delete nextQuery.play
    delete nextQuery.item
    void router.replace({ query: nextQuery })
  }
}

async function handleSelectSetlist(setlist: Setlist) {
  await selectSetlist(setlist)
  if (typeof router.replace === 'function') {
    void router.replace({
      query: { ...route.query, setlist: String(setlist.id) },
    })
  }
}

function handleBackToSetlists() {
  previewingFile.value = null
  closeSongPreview()
  selectedSetlist.value = null
  clearSetlistQuery()
}

async function restoreSetlistFromRouteQuery() {
  if (!hasSetlistParamInUrl.value) {
    return
  }
  const targetId = parsePositiveIntQueryParam(route.query?.setlist)
  if (targetId === null) {
    selectedSetlist.value = null
    return
  }
  const match = setlists.value.find(s => s.id === targetId)
  if (!match) {
    selectedSetlist.value = null
    return
  }
  await selectSetlist(match)
  if (route.query?.play === '1' && selectedSetlistItems.value.length > 0) {
    const rawIdx = Number(route.query?.item)
    const itemIndex = Number.isFinite(rawIdx) && rawIdx >= 0 ? rawIdx : 0
    openPerformanceMode(itemIndex)
    if (typeof router.replace === 'function') {
      const nextQuery = { ...route.query }
      delete nextQuery.play
      delete nextQuery.item
      void router.replace({ query: nextQuery })
    }
  }
}

async function loadLibraryAndSetlists(libraryId: number) {
  hasLoadedSetlists.value = false
  loadLibraryData(libraryId)
  await loadSetlists()
  hasLoadedSetlists.value = true
  await restoreSetlistFromRouteQuery()
}

onMounted(async () => {
  await loadLibraryAndSetlists(props.selectedLibrary)
})

watch(() => props.selectedLibrary, async (newLib) => {
  if (newLib > 0) {
    await loadLibraryAndSetlists(newLib)
  }
})

watch(
  () => [route.query?.setlist, route.query?.play, route.query?.item],
  () => {
    if (setlists.value.length > 0) {
      void restoreSetlistFromRouteQuery()
    }
  },
)
</script>

<style module>
.listViewArea {
  padding: 16px;
  max-width: 960px;
  margin: 0 auto;
  box-sizing: border-box;
}

.detailViewArea {
  display: flex;
  align-items: stretch;
  gap: 16px;
  height: calc(var(--body-height, calc(100vh - var(--header-height, 50px))) - 56px);
  min-height: 400px;
  padding: 16px;
  box-sizing: border-box;
  overflow: hidden;
}

@media (max-width: 768px) {
  .detailViewArea {
    flex-direction: column;
    height: auto;
    overflow: visible;
  }
}

.detailColumn {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 16px;
  overflow-y: auto;
}
</style>
