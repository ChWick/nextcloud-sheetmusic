<template>
  <div :class="(isViewingSong || (!hasSongParamInUrl && !standaloneCreate)) && $style.viewerShell">
  <ViewHeader
    :title="headerTitle"
    :show-back="hasSongParamInUrl || standaloneCreate"
    :create-label="!hasSongParamInUrl && !standaloneCreate && canWrite ? t('sheetmusic', 'New song') : undefined"
    :import-label="!hasSongParamInUrl && !standaloneCreate && canWrite ? t('sheetmusic', 'Import') : undefined"
    :import-nextcloud-label="!hasSongParamInUrl && !standaloneCreate && canWrite ? t('sheetmusic', 'Import from Nextcloud') : undefined"
    :filter-bar-visible="!hasSongParamInUrl && !standaloneCreate ? filterBarVisible : undefined"
    :show-filter-toggle="!hasSongParamInUrl && !standaloneCreate"
    @back="goBackToSongs"
    @create="startNewSong"
    @import="startImport"
    @import-nextcloud="startImportNextcloud"
    @toggle-filters="toggleFilterBar">
    <div v-if="!hasSongParamInUrl && !standaloneCreate" :class="$style.headerControls">
      <NcButton
        :variant="isSelectionMode ? 'primary' : 'tertiary'"
        :aria-pressed="isSelectionMode"
        :title="isSelectionMode ? t('sheetmusic', 'Exit selection mode') : t('sheetmusic', 'Select songs')"
        :aria-label="isSelectionMode ? t('sheetmusic', 'Exit selection mode') : t('sheetmusic', 'Select songs')"
        data-test="toggle-selection-mode-btn"
        @click="toggleSelectionMode">
        <template #icon>
          <CheckboxMarkedOutlineIcon :size="20" />
        </template>
      </NcButton>
      <NcActions
        :aria-label="t('sheetmusic', 'Catalog import and export')"
        data-test="catalog-spreadsheet-menu">
        <template #icon>
          <FileExcelOutlineIcon :size="20" />
        </template>
        <NcActionButton
          v-if="canWrite"
          :close-after-click="true"
          data-test="catalog-import-open-btn"
          @click="isCatalogImportOpen = true">
          {{ t('sheetmusic', 'Import spreadsheet (.xlsx / .ods / .csv)') }}
        </NcActionButton>
        <NcActionButton
          v-if="sortedSongs.length > 0"
          :close-after-click="true"
          data-test="catalog-export-xlsx-btn"
          @click="handleExportCatalog('xlsx')">
          {{ t('sheetmusic', 'Export catalog (.xlsx)') }}
        </NcActionButton>
        <NcActionButton
          v-if="sortedSongs.length > 0"
          :close-after-click="true"
          data-test="catalog-export-csv-btn"
          @click="handleExportCatalog('csv')">
          {{ t('sheetmusic', 'Export catalog (.csv)') }}
        </NcActionButton>
      </NcActions>
      <SongListDisplayMenu
        v-model:visible-columns="visibleColumns"
        v-model:sort-key="sortKey"
        v-model:sort-order="sortOrder"
        v-model:view-mode="viewMode"
        v-model:song-click-mode="songClickMode"
        v-model:group-related-songs="groupRelatedSongs" />
    </div>
    <SongViewHeaderButtons
      v-else
      :is-edit-in-url="isEditInUrl"
      :open-song="openSong"
      :standalone-create="standaloneCreate"
      :is-modify-pdf-in-url="isModifyPdfInUrl"
      :can-write="canWrite"
      @delete-edit="songEditorRef?.promptDelete()"
      @save-edit="(close) => songEditorRef?.saveSong(close)"
      @cancel-create="goBackToSongs"
      @save-create="createSongEditorRef?.saveSong(true)"
      @open-history="openSong && (isHistoryModalOpen = true)"
      @add-to-setlist="songViewerRef?.openAddToSetlist()"
      @export-pdf="songViewerRef?.openExportPdf()"
      @duplicate="openSong && duplicateSong(openSong)"
      @edit="openSong && openSongEdit(openSong)"
      @delete-view="songViewerRef?.promptDelete()" />
  </ViewHeader>
  <!-- Import reuses the create editor: the picked PDF is read for its metadata and
       staged as the new song's file. -->
  <input
    ref="importInput"
    type="file"
    hidden
    @change="handleImportFile">
  <!-- The URL opens one song full screen ("?song=12"), for viewing it or - with the
       edit flag - for editing it; without a song the list is shown. -->
  <div v-if="hasSongParamInUrl" :class="[$style.fullscreenArea, isViewingSong && $style.fullscreenAreaViewer]">
    <div v-if="(isLoading || !hasLoaded) && songIdInUrl !== null && !openSong" :class="$style.songLoadingState" data-test="song-loading-state">
      <NcLoadingIcon :size="36" />
      <span>{{ t('sheetmusic', 'Loading song…') }}</span>
    </div>
    <NotFoundState
      v-else-if="isSongNotFound"
      :title="t('sheetmusic', 'Song not found')"
      :description="t('sheetmusic', 'The requested song does not exist or may have been deleted.')"
      :action-label="t('sheetmusic', 'Back to songs')"
      test-id="song-not-found"
      @action="goBackToSongs" />
    <SongEditor v-else-if="isEditInUrl"
                ref="songEditorRef"
                :song="openSong"
                :all-songs="songs"
                :library-id="selectedLibrary"
                v-bind="entityListsProps"
                @saved="handleSaved"
                @updated="handleLibraryDataUpdate"
                @deleted="handleDeleted"
                @cancel="goBackToSongs" />
    <SongPdfModifier
      v-else-if="isModifyPdfInUrl && openSong"
      :song="openSong"
      :file-id="route.query.fileId as string"
      :library-id="selectedLibrary"
      :initial-mode="(route.query.pdfMode as 'rotate' | 'split' | 'crop' | 'enhance' | 'bookmarks' | undefined)"
      :initial-fullscreen="route.query.fullscreen === '1'"
      :auto-pdf-metadata="autoPdfMetadata"
      v-bind="entityListsProps"
      @saved="handlePdfModifierSaved"
      @cancel="closeModifyPdf" />
    <SongViewer
      v-else
      ref="songViewerRef"
      :key="openSong ? openSong.id : 'no-song'"
      :hide-header="true"
      :song="openSong"
      :all-songs="songs"
      :library-id="selectedLibrary"
      :can-write="canWrite"
      :initial-fullscreen="route.query.fullscreen === '1'"
      v-bind="entityListsProps"
      :voices="voices"
      @back="goBackToSongs"
      @select-song="openSongView"
      @modify-pdf="openModifyPdf"
      @saved="handleSaved"
      @updated="handleLibraryDataUpdate"
      @deleted="handleDeleted" />
  </div>
  <div v-else :class="$style.songsLayout">
  <div :class="[$style.songArea, standaloneCreate && $style.createSongArea]">
    <SongSelectionBanner
      v-if="!standaloneCreate && (isSelectionMode || selectedCount > 0)"
      :selected-count="selectedCount"
      :can-write="canWrite"
      :total-in-view="sortedSongs.length"
      :all-in-view-selected="sortedSongs.length > 0 && sortedSongs.every((s) => selectedSongIdSet.has(s.id))"
      @select-all-in-view="selectAll(sortedSongs.map((s) => s.id))"
      @add-to-setlist="isBatchAddToSetlistOpen = true"
      @cluster-selected="isBatchClusterDialogOpen = true"
      @compare-merge="openCompareMergeDialog"
      @edit-selected="isBatchEditorOpen = true"
      @delete-selected="isBatchDeleteDialogOpen = true"
      @clear-selection="exitSelectionMode" />

    <div v-if="!standaloneCreate && filterBarVisible" :class="$style.filterBarWrapper">
      <SmartCollectionsBar
        :collections="allSmartCollections"
        :active-id="activeSmartCollectionId"
        :songs="songs"
        :can-save-preset="canSaveCurrentPreset"
        :can-play-active="sortedSongs.length > 0"
        :last-practiced-by-song-id="lastPracticedBySongId"
        :last-opened-by-song-id="lastOpenedBySongId"
        @select="applySmartCollection"
        @create="openNewSmartCollection"
        @edit="openEditSmartCollection"
        @delete="handleDeleteSmartCollection"
        @play="isSmartPerformanceOpen = true"
        @save-preset="handleSaveFilterPreset" />
      <SongFilterBar
      v-model:search-title="searchTitle"
      v-model:without-files="withoutFiles"
      v-model:selected-composers="selectedComposers"
      v-model:selected-books="selectedBooks"
      v-model:selected-collections="selectedCollections"
      v-model:selected-artists="selectedArtists"
      v-model:selected-genres="selectedGenres"
      v-model:selected-keys="selectedKeys"
      v-model:selected-custom-groups="selectedCustomGroups"
      v-model:selected-years="selectedYears"
      v-model:selected-signatures="selectedSignatures"
      v-model:selected-source-types="selectedSourceTypes"
      v-model:selected-voices="selectedVoices"
      v-model:selected-arrangers="selectedArrangers"
      v-model:selected-sublibraries="selectedSublibraries"
      v-bind="entityListsProps"
      @clear="clearFilters"/>
    </div>
    <SongEditor v-if="isCreatingSong"
                ref="createSongEditorRef"
                :song="null"
                :all-songs="songs"
                :library-id="selectedLibrary"
                :hide-actions="standaloneCreate"
                v-bind="entityListsProps"
                :duplicate-song="duplicateSourceSong"
                :prefill="importPrefill"
                :imported-file="importedFile"
                :imported-nextcloud-node="importedNextcloudNode"
                @saved="handleSaved"
                @cancel="isCreatingSong = false" />
    <div v-if="!standaloneCreate && !isLoading && !fileError && songs.length === 0" :class="$style.emptyNotice">
      {{ t('sheetmusic', 'No songs found in this library.') }}
    </div>
    <div v-else-if="!standaloneCreate && !isLoading && !fileError && songs.length > 0 && filteredSongs.length === 0" :class="$style.emptyNotice">
      {{ t('sheetmusic', 'No songs match the selected filters.') }}
    </div>
    <template v-else-if="!standaloneCreate">
      <SongTableView
        v-if="viewMode === 'table'"
        :songs="paginatedSongs"
        :group-visuals="songGroupVisuals"
        :group-related-songs="groupRelatedSongs"
        :selected-song-ids="selectedSongIds"
        :selection-mode="isSelectionMode"
        :is-filtered="isFiltered"
        :visible-columns="visibleColumns"
        :can-write="canWrite"
        v-bind="entityListsProps"
        v-model:sort-key="sortKey"
        v-model:sort-order="sortOrder"
        :pre-sorted="true"
        @view-song="handleSongRowClick"
        @preview-song="openSongPreview"
        @play-song="openSongPlay"
        @edit-song="openSongEdit"
        @inline-update-song="handleInlineUpdateSong"
        @filter-entity="toggleFilter"
        @toggle-select-song="handleToggleSelect"
        @select-all="selectAll" />
      <SongCardView
        v-else-if="viewMode === 'cards'"
        :songs="paginatedSongs"
        :group-visuals="songGroupVisuals"
        :selected-song-ids="selectedSongIds"
        :selection-mode="isSelectionMode"
        :is-filtered="isFiltered"
        :visible-columns="visibleColumns"
        :can-write="canWrite"
        @view-song="handleSongRowClick"
        @preview-song="openSongPreview"
        @play-song="openSongPlay"
        @edit-song="openSongEdit"
        @inline-update-song="handleInlineUpdateSong"
        @filter-entity="toggleFilter"
        @toggle-select-song="handleToggleSelect" />
      <SongSimpleListView
        v-else
        :songs="paginatedSongs"
        :group-visuals="songGroupVisuals"
        :selected-song-ids="selectedSongIds"
        :selection-mode="isSelectionMode"
        :is-filtered="isFiltered"
        :visible-columns="visibleColumns"
        :can-write="canWrite"
        @view-song="handleSongRowClick"
        @preview-song="openSongPreview"
        @play-song="openSongPlay"
        @edit-song="openSongEdit"
        @inline-update-song="handleInlineUpdateSong"
        @filter-entity="toggleFilter"
        @toggle-select-song="handleToggleSelect" />

      <SongPagination
        v-if="filteredSongs.length > 0"
        v-model:current-page="currentPage"
        v-model:page-size="pageSize"
        :total-items="filteredSongs.length" />
    </template>
  </div>
  <SongFilePreviewSidebar
    v-if="previewSong"
    :open="true"
    :song="previewSong"
    :file="previewFile"
    :files="previewSongFiles"
    :file-url="previewFileUrl"
    :bookmarks="previewBookmarks"
    :show-open-song="true"
    :library-id="selectedLibrary"
    :can-write="canWrite"
    @select-file="selectPreviewFile"
    @open-song="openSongFromPreview"
    @close="closeSongPreview" />
  </div>
  </div>

  <BatchSongEditorDialog
    v-if="isBatchEditorOpen"
    v-model:open="isBatchEditorOpen"
    :selected-count="selectedCount"
    :is-applying="isApplyingBatchUpdate"
    :progress-percent="batchUpdateProgressPercent"
    :progress-message="batchUpdateProgressMessage"
    v-bind="entityListsProps"
    @apply="handleApplyBatchUpdate" />

  <BatchDeleteSongsDialog
    v-if="isBatchDeleteDialogOpen"
    v-model:open="isBatchDeleteDialogOpen"
    :library-id="selectedLibrary"
    :song-ids="selectedSongIds"
    @deleted="handleBatchDeleted" />

  <SongMergeDialog
    v-if="isMergeDialogOpen && mergeIssue && currentLibraryData"
    v-model:open="isMergeDialogOpen"
    :issue="mergeIssue"
    :library-data="currentLibraryData"
    :is-merging="isMerging"
    :error="mergeError"
    @merge="executeMerge"
    @resolve-both="executeResolveBoth" />

  <SongHistoryModal
    v-if="openSong && isHistoryModalOpen"
    v-model:open="isHistoryModalOpen"
    :song-id="openSong.id"
    :song-title="openSong.title"
    @reverted="handleLibraryDataUpdate" />

  <AddToSetlistDialog
    v-if="isBatchAddToSetlistOpen"
    :open="isBatchAddToSetlistOpen"
    :library-id="selectedLibrary"
    :songs="selectedSongs"
    @added="clearSelection"
    @close="isBatchAddToSetlistOpen = false" />

  <BatchClusterSongsDialog
    v-if="isBatchClusterDialogOpen"
    v-model:open="isBatchClusterDialogOpen"
    :library-id="selectedLibrary"
    :selected-songs="selectedSongs"
    :all-songs="songs"
    @clustered="handleBatchClustered" />

  <SmartCollectionEditorModal
    v-if="isSmartEditorOpen"
    :open="isSmartEditorOpen"
    :editing="editingSmartCollection"
    :songs="songs"
    :last-practiced-by-song-id="lastPracticedBySongId"
    :last-opened-by-song-id="lastOpenedBySongId"
    @close="isSmartEditorOpen = false"
    @save="handleSaveSmartCollection" />

  <CatalogImportDialog
    v-if="isCatalogImportOpen"
    :open="isCatalogImportOpen"
    :library-id="selectedLibrary"
    :composers="composers"
    :arrangers="arrangers"
    @imported="handleLibraryDataUpdate"
    @close="isCatalogImportOpen = false" />

  <SetlistPerformanceViewer
    v-if="playingSong"
    :setlist-name="playingSong.title"
    :items="playingSongItems"
    :songs="[playingSong]"
    :voices="voices"
    :library-id="selectedLibrary"
    :can-write="canWrite"
    @updated-library="handleLibraryDataUpdate"
    @close="playingSong = null" />

  <SetlistPerformanceViewer
    v-if="isSmartPerformanceOpen && smartPerformanceItems.length > 0"
    :setlist-name="activeSmartCollection?.name || t('sheetmusic', 'Smart Collection')"
    :items="smartPerformanceItems"
    :songs="sortedSongs"
    :voices="voices"
    :library-id="selectedLibrary"
    :can-write="canWrite"
    @updated-library="handleLibraryDataUpdate"
    @close="isSmartPerformanceOpen = false" />
</template>

<script setup lang="ts">
import { t } from '@nextcloud/l10n';
import { showSuccess } from '@nextcloud/dialogs';
import { loadState } from '@nextcloud/initial-state';
import { ref, computed, defineAsyncComponent, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import NcActionButton from '@nextcloud/vue/components/NcActionButton';
import NcActions from '@nextcloud/vue/components/NcActions';
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon';
import FileExcelOutlineIcon from 'vue-material-design-icons/FileExcelOutline.vue';
import { downloadLibrarySpreadsheet } from '../utils/catalog-spreadsheet';
import SongEditor from '../components/SongEditor.vue';
import SongViewer from '../components/SongViewer.vue';
import SongFilterBar from '../components/SongFilterBar.vue';
import ViewHeader from '../components/ViewHeader.vue';
import NotFoundState from '../components/NotFoundState.vue';
import SongViewHeaderButtons from './songs/SongViewHeaderButtons.vue';
import SongSelectionBanner from './songs/SongSelectionBanner.vue';

const CatalogImportDialog = defineAsyncComponent(() => import('./songs/CatalogImportDialog.vue'));
const SongPdfModifier = defineAsyncComponent(() => import('../components/song-pdf/SongPdfModifier.vue'));
const BatchClusterSongsDialog = defineAsyncComponent(() => import('./songs/BatchClusterSongsDialog.vue'));
const BatchSongEditorDialog = defineAsyncComponent(() => import('../components/song-editor/BatchSongEditorDialog.vue'));
const BatchDeleteSongsDialog = defineAsyncComponent(() => import('../components/BatchDeleteSongsDialog.vue'));
const SongMergeDialog = defineAsyncComponent(() => import('../components/song-editor/SongMergeDialog.vue'));
const SongHistoryModal = defineAsyncComponent(() => import('../components/SongHistoryModal.vue'));
const SetlistPerformanceViewer = defineAsyncComponent(() => import('./setlists/SetlistPerformanceViewer.vue'));
const SmartCollectionEditorModal = defineAsyncComponent(() => import('./songs/SmartCollectionEditorModal.vue'));
const AddToSetlistDialog = defineAsyncComponent(() => import('./setlists/AddToSetlistDialog.vue'));
const SongFilePreviewSidebar = defineAsyncComponent(() => import('./song-viewer/SongFilePreviewSidebar.vue'));
import type { Song, LibraryData, SetlistItem } from '../types/song';
import { sortSongs } from '../utils/song-formatter';
import { buildSongGroupVisuals, groupSongsByCluster } from '../utils/song-group-visuals';
import { useSongFilters } from '../composables/useSongFilters';
import { useSongSelection } from '../composables/useSongSelection';
import { useLibraryData } from '../composables/useLibraryData';
import { useSongImport } from '../composables/useSongImport';
import { useSongMerge } from '../composables/useSongMerge';
import { useSongListPreferences } from '../composables/useSongListPreferences';
import { useSongBatchUpdate } from '../composables/useSongBatchUpdate';
import SongListDisplayMenu from './songs/SongListDisplayMenu.vue';
import SongTableView from './songs/SongTableView.vue';
import SongCardView from './songs/SongCardView.vue';
import SongSimpleListView from './songs/SongSimpleListView.vue';
import SongPagination from './songs/SongPagination.vue';
import SmartCollectionsBar from './songs/SmartCollectionsBar.vue';
import NcButton from '@nextcloud/vue/components/NcButton';
import CheckboxMarkedOutlineIcon from 'vue-material-design-icons/CheckboxMarkedOutline.vue';
import { useSongPreviewSidebar } from '../composables/useSongPreviewSidebar';
import { useSmartCollectionsState } from '../composables/useSmartCollectionsState';
import { useSongsViewNavigation } from '../composables/useSongsViewNavigation';
import { filterBySmartCollection } from '../utils/smart-collections';
import { executeInlineSongUpdate } from './songs/song-inline-update';
import type { Library } from '../types/library';

// Props from parent (App.vue)
const props = withDefaults(defineProps<{
  selectedLibrary: number;
  libraries?: Library[];
  standaloneCreate?: boolean;
}>(), {
  libraries: () => [],
  standaloneCreate: false,
});

const isPublicShare = Boolean(loadState('sheetmusic', 'isPublicShare', false));
const currentLibrary = computed(() => props.libraries.find(lib => lib.id === props.selectedLibrary));
const canWrite = computed(() => {
  if (isPublicShare) {
    return false;
  }
  return currentLibrary.value ? (currentLibrary.value.canWrite ?? true) : true;
});
const autoPdfMetadata = computed(() => currentLibrary.value?.autoPdfMetadata ?? true);

const songViewerRef = ref<InstanceType<typeof SongViewer> | null>(null);
const songEditorRef = ref<InstanceType<typeof SongEditor> | null>(null);
const createSongEditorRef = ref<InstanceType<typeof SongEditor> | null>(null);

const {
  viewMode,
  sortKey,
  sortOrder,
  visibleColumns,
  pageSize,
  songClickMode,
  groupRelatedSongs,
} = useSongListPreferences();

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
  sublibraries,
  fileError,
  isLoading,
  hasLoaded,
  handleLibraryDataUpdate,
  loadLibraryData,
} = useLibraryData();

const route = useRoute();
const router = useRouter();

/** The editor is open for a song that does not exist yet. */
const isCreatingSong = ref(props.standaloneCreate);

const {
  importInput,
  importPrefill,
  importedFile,
  importedNextcloudNode,
  clearImportState,
  startImport,
  startImportNextcloud,
  handleImportFile,
} = useSongImport({
  onSongReady: () => openNewSong(),
});

const {
  hasSongParamInUrl,
  songIdInUrl,
  openSong,
  isSongNotFound,
  duplicateSourceSong,
  isEditInUrl,
  isModifyPdfInUrl,
  isViewingSong,
  headerTitle,
  queryWithoutOpenSong,
  openSongView,
  openSongEdit,
  openModifyPdf,
  closeModifyPdf,
  handlePdfModifierSaved,
  goBackToSongs,
  openNewSong,
  startNewSong,
  duplicateSong,
  handleSaved,
  handleDeleted,
} = useSongsViewNavigation({
  route,
  router,
  getSelectedLibrary: () => props.selectedLibrary,
  getStandaloneCreate: () => props.standaloneCreate,
  songs,
  isLoading,
  hasLoaded,
  fileError,
  isCreatingSong,
  clearImportState,
  handleLibraryDataUpdate,
  loadLibraryData,
});

const entityListsProps = computed(() => ({
  composers: composers.value,
  books: books.value,
  collections: collections.value,
  artists: artists.value,
  genres: genres.value,
  keys: keys.value,
  customGroups: customGroups.value,
  years: years.value,
  signatures: signatures.value,
  sourceTypes: sourceTypes.value,
  voices: voices.value,
  arrangers: arrangers.value,
  sublibraries: sublibraries.value,
}));

// The filter bar reads and writes its selections in the URL query, so the browser
// history restores them when going back or forward.
const { searchTitle, withoutFiles, selectedComposers, selectedBooks, selectedCollections, selectedArtists, selectedGenres, selectedKeys, selectedCustomGroups, selectedYears, selectedSignatures, selectedSourceTypes, selectedVoices, selectedArrangers, selectedSublibraries, activeSmartCollectionId, filterSongs, clearFilters, applySmartCollection, filterBarVisible, toggleFilterBar, isFiltered, toggleFilter } =
  useSongFilters(() => entityListsProps.value);

const {
  lastPracticedBySongId,
  lastOpenedBySongId,
  isSmartEditorOpen,
  isSmartPerformanceOpen,
  editingSmartCollection,
  smartPerformanceItems,
  allSmartCollections,
  activeSmartCollection,
  canSaveCurrentPreset,
  openNewSmartCollection,
  openEditSmartCollection,
  handleSaveSmartCollection,
  handleDeleteSmartCollection,
  handleSaveFilterPreset,
  recordSongOpened,
} = useSmartCollectionsState({
  getLibraryId: () => props.selectedLibrary,
  hasSongParamInUrl,
  openSong,
  activeSmartCollectionId,
  getSortedSongs: () => sortedSongs.value,
  getRouteQuery: () => route.query,
  applySmartCollection,
});

const { selectedSongIds, selectedCount, toggleSelect, selectAll, clearSelection } = useSongSelection();
const isSelectionMode = ref(false);
function toggleSelectionMode() {
  if (isSelectionMode.value) {
    isSelectionMode.value = false;
    clearSelection();
  } else {
    isSelectionMode.value = true;
  }
}
function exitSelectionMode() {
  isSelectionMode.value = false;
  clearSelection();
}
function handleToggleSelect(songId: number) {
  if (!isSelectionMode.value) {
    isSelectionMode.value = true;
  }
  toggleSelect(songId);
}

const {
  previewSong,
  previewFiles: previewSongFiles,
  previewFile,
  previewFileUrl,
  previewBookmarks,
  openPreview: openSongPreview,
  selectPreviewFile,
  closePreview: closeSongPreview,
} = useSongPreviewSidebar();

function openSongFromPreview() {
  if (!previewSong.value) return;
  const target = previewSong.value;
  closeSongPreview();
  router.push({
    name: 'LibraryView',
    params: { library: props.selectedLibrary, view: 'songs' },
    query: { ...queryWithoutOpenSong(), song: String(target.id) },
  });
}

const isBatchAddToSetlistOpen = ref(false);
const selectedSongIdSet = computed(() => new Set(selectedSongIds.value));
const selectedSongs = computed(() =>
  songs.value.filter((s) => selectedSongIdSet.value.has(s.id)),
);

const {
  isBatchEditorOpen,
  isApplyingBatchUpdate,
  batchUpdateProgressPercent,
  batchUpdateProgressMessage,
  handleApplyBatchUpdate,
} = useSongBatchUpdate({
  selectedLibrary: computed(() => props.selectedLibrary),
  selectedSongIds,
  entityListsProps,
  onUpdated: handleLibraryDataUpdate,
  onClearSelection: clearSelection,
});

const isBatchDeleteDialogOpen = ref(false);
const isBatchClusterDialogOpen = ref(false);

const currentLibraryData = computed<LibraryData>(() => ({
  ...entityListsProps.value,
  songs: songs.value,
}));

const isHistoryModalOpen = ref(false);
const isCatalogImportOpen = ref(false);

async function handleExportCatalog(format: 'xlsx' | 'csv') {
  await downloadLibrarySpreadsheet(sortedSongs.value, 'sheetmusic-catalog', format);
}

const {
  isMergeDialogOpen,
  isMerging,
  mergeError,
  mergeIssue,
  openCompareMergeDialog,
  executeMerge,
  executeResolveBoth,
} = useSongMerge({
  selectedLibrary: computed(() => props.selectedLibrary),
  selectedSongIds,
  songs,
  onMerged: handleLibraryDataUpdate,
  onClearSelection: clearSelection,
  reloadLibrary: loadLibraryData,
});

async function handleInlineUpdateSong(song: Song, updates: Record<string, any>) {
  await executeInlineSongUpdate(
    props.selectedLibrary,
    song,
    updates,
    currentLibraryData.value,
    handleLibraryDataUpdate,
  );
}

function handleBatchClustered(data: LibraryData) {
  handleLibraryDataUpdate(data);
  clearSelection();
}

function handleBatchDeleted(data: LibraryData | undefined, payload: number[] | number) {
  isBatchDeleteDialogOpen.value = false;
  const deletedSongIds = Array.isArray(payload) ? payload : [];
  const count = Array.isArray(payload) ? payload.length : payload;
  const shouldGoBack = songIdInUrl.value !== null && deletedSongIds.includes(songIdInUrl.value);
  clearSelection();
  if (data) {
    handleLibraryDataUpdate(data);
  } else {
    loadLibraryData(props.selectedLibrary);
  }
  showSuccess(t('sheetmusic', 'Successfully deleted {count} songs.', { count }, { escape: false }));
  if (shouldGoBack) {
    goBackToSongs();
  }
}

// Computed filtered list
const filteredSongs = computed(() => filterBySmartCollection(
  filterSongs(songs.value),
  activeSmartCollection.value,
  { lastPracticedBySongId: lastPracticedBySongId.value, lastOpenedBySongId: lastOpenedBySongId.value },
));
const activeBookIdForSort = computed(() =>
  selectedBooks.value.length === 1 ? selectedBooks.value[0].id : null,
);
const songGroupVisuals = computed(() => buildSongGroupVisuals(songs.value));
const sortedSongs = computed(() => {
  const base = sortSongs(filteredSongs.value, sortKey.value, sortOrder.value, activeBookIdForSort.value);
  return groupRelatedSongs.value ? groupSongsByCluster(base) : base;
});

const currentPage = ref(1);

// When search, filter selections, sorting, or library change, reset page to 1
watch([searchTitle, withoutFiles, selectedComposers, selectedBooks, selectedCollections, selectedArtists, selectedGenres, selectedKeys, selectedCustomGroups, selectedYears, selectedSignatures, selectedSourceTypes, selectedVoices, selectedArrangers, selectedSublibraries, activeSmartCollectionId, () => props.selectedLibrary], () => {
  currentPage.value = 1;
});

watch([sortKey, sortOrder], () => {
  currentPage.value = 1;
});

// Clamp current page if total filtered items shrink
watch([filteredSongs, pageSize], () => {
  const maxPage = pageSize.value === 'all' ? 1 : Math.max(1, Math.ceil(filteredSongs.value.length / (pageSize.value as number)));
  if (currentPage.value > maxPage) {
    currentPage.value = maxPage;
  }
});

const paginatedSongs = computed(() => {
  if (pageSize.value === 'all') {
    return sortedSongs.value;
  }
  const size = typeof pageSize.value === 'number' ? pageSize.value : 50;
  const start = (currentPage.value - 1) * size;
  return sortedSongs.value.slice(start, start + size);
});

// Watch for library prop changes
watch(() => props.selectedLibrary, (newLib) => {
  if (newLib) loadLibraryData(newLib);
}, { immediate: true });

watch(() => props.standaloneCreate, (standaloneCreate) => {
  isCreatingSong.value = standaloneCreate;
}, { immediate: true });

function handleSongRowClick(song: Song) {
  if (songClickMode.value === 'player') {
    openSongPlay(song);
  } else {
    openSongView(song);
  }
}

/** Open a song straight into the unified ScorePlayer ("?song=12&play=1"). */
const playingSong = ref<Song | null>(null);
const playingSongItems = computed<SetlistItem[]>(() =>
  playingSong.value
    ? [{
      id: playingSong.value.id,
      setlistId: 0,
      songId: playingSong.value.id,
      position: 0,
      songTitle: playingSong.value.title,
      duration: playingSong.value.duration ?? null,
    }]
    : [],
);

/** Open a song directly in Performance Mode over the list so closing returns to the exact list state. */
function openSongPlay(song: Song) {
  isCreatingSong.value = false;
  playingSong.value = song;
  recordSongOpened(song.id);
}

/** Leaving the create editor drops whatever an import staged for it. */
watch(isCreatingSong, (creating) => {
  if (!creating) {
    clearImportState();
  }
});
</script>

<style module>
.songsLayout {
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  align-items: stretch;
  overflow: hidden;
}

.songArea {
  flex: 1 1 0;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 16px;
  box-sizing: border-box;
}
.createSongArea {
  display: block;
}
.filterBarWrapper {
  margin-bottom: 12px;
}

.viewerShell {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  overflow: hidden;
}

.viewerShell > :first-child {
  flex-shrink: 0;
}

.fullscreenArea {
  margin: 0;
  padding: 8px 16px 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.fullscreenAreaViewer {
  flex: 1;
  min-height: 0;
  overflow: hidden;
  padding-bottom: 0;
}

.headerControls {
  display: flex;
  align-items: center;
  gap: 8px;
}

.songLoadingState {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  flex: 1;
  min-height: 240px;
  color: var(--color-text-maxcontrast);
}
</style>
