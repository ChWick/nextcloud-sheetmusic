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
import { hasQueryParam, parsePositiveIntQueryParam } from '../utils/route';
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
import {
  BUILT_IN_SMART_COLLECTIONS,
  extractFilterQuerySnapshot,
  filterBySmartCollection,
  loadLastOpenedMap,
  loadSmartCollections,
  type SmartCollection,
} from '../utils/smart-collections';
import { getLastPracticedMap } from '../utils/practice-tracker';
import {
  fetchPracticeData,
  fetchRecentlyOpened,
  fetchSmartCollections,
  persistSmartCollection,
  persistSongOpened,
  removeSmartCollection,
} from '../api/practiceAndSmartCollections';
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

// The open song lives in the URL query ("?song=12") like the filters do, so the
// browser history restores it and going back returns to the song list.
const route = useRoute();
const router = useRouter();

/** True when a `?song=...` query parameter is present in the URL (valid or invalid). */
const hasSongParamInUrl = computed(() => hasQueryParam(route.query.song));

/** Id of the song the URL opens; null while the song list is shown or when param is invalid. */
const songIdInUrl = computed(() => parsePositiveIntQueryParam(route.query.song));

/** The open song, resolved against the loaded library data. */
const openSong = computed(() => songs.value.find(song => song.id === songIdInUrl.value) ?? null);

/** True when the URL targets a song that does not exist (invalid ID or absent after library load). */
const isSongNotFound = computed(() => {
  if (!hasSongParamInUrl.value || openSong.value) return false;
  if (songIdInUrl.value === null) return true;
  return hasLoaded.value && !isLoading.value && !fileError.value;
});

const duplicateSourceId = computed(() => parsePositiveIntQueryParam(route.query.duplicate));
const duplicateSourceSong = computed(() =>
  props.standaloneCreate && duplicateSourceId.value !== null
    ? songs.value.find(song => song.id === duplicateSourceId.value) ?? null
    : null,
);

/** The URL asks for the editor of the open song ("?song=12&edit=1"). */
const isEditInUrl = computed(() => route.query.edit !== undefined && route.query.edit !== null);

/** The URL asks for the PDF modifier view ("?song=12&modifyPdf=1"). */
const isModifyPdfInUrl = computed(() => route.query.modifyPdf !== undefined && route.query.modifyPdf !== null);

const headerTitle = computed(() => {
  if (props.standaloneCreate) {
    return duplicateSourceSong.value
      ? t('sheetmusic', 'Duplicate: {title}', { title: duplicateSourceSong.value.title }, { escape: false })
      : t('sheetmusic', 'Create Song');
  }
  if (isSongNotFound.value) {
    return t('sheetmusic', 'Song not found');
  }
  if (songIdInUrl.value !== null) {
    if (isModifyPdfInUrl.value) {
      return openSong.value?.title
        ? t('sheetmusic', 'Modify PDF: {title}', { title: openSong.value.title }, { escape: false })
        : t('sheetmusic', 'Modify PDF');
    }
    if (isEditInUrl.value) {
      return openSong.value?.title
        ? t('sheetmusic', 'Edit: {title}', { title: openSong.value.title }, { escape: false })
        : t('sheetmusic', 'Edit song');
    }
    return openSong.value?.title ?? t('sheetmusic', 'Songs');
  }
  return t('sheetmusic', 'Songs');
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

const userSmartCollections = ref<SmartCollection[]>([]);
const lastPracticedBySongId = ref<Map<number, number>>(new Map());
const lastOpenedBySongId = ref<Map<number, number>>(new Map());
const isSmartEditorOpen = ref(false);
const isSmartPerformanceOpen = ref(false);
const editingSmartCollection = ref<SmartCollection | null>(null);

const smartPerformanceItems = computed<SetlistItem[]>(() => {
  if (!isSmartPerformanceOpen.value) return [];
  return sortedSongs.value.map((song, idx) => ({
    id: song.id,
    setlistId: 0,
    songId: song.id,
    position: idx,
    songTitle: song.title,
    duration: song.duration ?? null,
  }));
});

watch([() => props.selectedLibrary, hasSongParamInUrl], ([libId, viewingSong]) => {
  userSmartCollections.value = loadSmartCollections(libId);
  lastOpenedBySongId.value = loadLastOpenedMap(libId);
  if (!viewingSong) {
    lastPracticedBySongId.value = getLastPracticedMap(libId);
    if (libId > 0) {
      void fetchSmartCollections(libId).then((loaded) => {
        if (props.selectedLibrary === libId) {
          userSmartCollections.value = loaded;
        }
      });
      void fetchPracticeData(libId).then(() => {
        if (props.selectedLibrary === libId) {
          lastPracticedBySongId.value = getLastPracticedMap(libId);
        }
      });
      void fetchRecentlyOpened(libId).then((loaded) => {
        if (props.selectedLibrary === libId) {
          lastOpenedBySongId.value = loaded;
        }
      });
    }
  }
}, { immediate: true });

watch(
  () => openSong.value?.id,
  (songId) => {
    if (songId && props.selectedLibrary > 0) {
      const libId = props.selectedLibrary;
      void persistSongOpened(libId, songId).then((updated) => {
        if (props.selectedLibrary === libId) {
          lastOpenedBySongId.value = updated;
        }
      });
    }
  },
  { immediate: true },
);

const allSmartCollections = computed(() => [
  ...BUILT_IN_SMART_COLLECTIONS,
  ...userSmartCollections.value,
]);

const activeSmartCollection = computed(() =>
  allSmartCollections.value.find((c) => c.id === activeSmartCollectionId.value) ?? null,
);

const canSaveCurrentPreset = computed(() =>
  Object.keys(extractFilterQuerySnapshot(route.query)).length > 0,
);

function openNewSmartCollection() {
  editingSmartCollection.value = null;
  isSmartEditorOpen.value = true;
}

function openEditSmartCollection(col: SmartCollection) {
  editingSmartCollection.value = col;
  isSmartEditorOpen.value = true;
}

function handleSaveSmartCollection(saved: SmartCollection) {
  const existingIdx = userSmartCollections.value.findIndex((c) => c.id === saved.id);
  const next = existingIdx >= 0
    ? userSmartCollections.value.map((c, idx) => (idx === existingIdx ? saved : c))
    : [...userSmartCollections.value, saved];
  userSmartCollections.value = next;
  void persistSmartCollection(props.selectedLibrary, saved);
  isSmartEditorOpen.value = false;
  editingSmartCollection.value = null;
  applySmartCollection(saved);
}

function handleDeleteSmartCollection(id: string) {
  const next = userSmartCollections.value.filter((c) => c.id !== id);
  userSmartCollections.value = next;
  void removeSmartCollection(props.selectedLibrary, id);
  if (activeSmartCollectionId.value === id) {
    applySmartCollection(null);
  }
}

function handleSaveFilterPreset(name: string) {
  const snapshot = extractFilterQuerySnapshot(route.query);
  if (Object.keys(snapshot).length === 0) return;
  const activeRules = activeSmartCollection.value?.rules ?? [];
  const preset: SmartCollection = {
    id: `preset-${Date.now()}`,
    name,
    matchMode: activeSmartCollection.value?.matchMode ?? 'all',
    rules: activeRules.map((r) => ({ ...r })),
    filterQuery: snapshot,
  };
  userSmartCollections.value = [...userSmartCollections.value, preset];
  void persistSmartCollection(props.selectedLibrary, preset);
  applySmartCollection(preset);
}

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
  onSongReady: openNewSong,
});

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

/**
 * View a song full screen. It becomes one history entry - the filters of the list
 * stay in the URL - so the browser back button returns to the song list as well.
 */
function openSongView(song: Song) {
  // Opening a song leaves the editor for a new song behind, like pressing Cancel.
  isCreatingSong.value = false;
  router.push({
    name: 'LibraryView',
    params: { library: props.selectedLibrary, view: 'songs' },
    query: { ...queryWithoutOpenSong(), song: String(song.id) },
  });
}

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
  if (props.selectedLibrary > 0) {
    const libId = props.selectedLibrary;
    void persistSongOpened(libId, song.id).then((updated) => {
      if (props.selectedLibrary === libId) {
        lastOpenedBySongId.value = updated;
      }
    });
  }
}

/** Edit a song right away: the URL opens its editor instead of the song view. */
function openSongEdit(song: Song) {
  isCreatingSong.value = false;
  router.push({
    name: 'LibraryView',
    params: { library: props.selectedLibrary, view: 'songs' },
    query: { ...queryWithoutOpenSong(), song: String(song.id), edit: '1' },
  });
}

/** Open the PDF modifier for a song. */
function openModifyPdf(song: Song, fileId?: string | number, mode?: string, fullscreen?: boolean) {
  isCreatingSong.value = false;
  router.push({
    name: 'LibraryView',
    params: { library: props.selectedLibrary, view: 'songs' },
    query: {
      ...queryWithoutOpenSong(),
      song: String(song.id),
      modifyPdf: '1',
      ...(fileId ? { fileId: String(fileId) } : {}),
      ...(mode ? { pdfMode: mode } : {}),
      ...(fullscreen ? { fullscreen: '1' } : {}),
    },
  });
}

function isEditorFullscreenActive(): boolean {
  return (typeof document !== 'undefined' && (
    Boolean(document.fullscreenElement)
    || document.body.classList.contains('sheetmusic-fullscreen-active')
  )) || route.query.fullscreen === '1';
}

function returnToSongFromModifier(songId: number, fullscreen: boolean) {
  router.push({
    name: 'LibraryView',
    params: { library: props.selectedLibrary, view: 'songs' },
    query: {
      ...queryWithoutOpenSong(),
      song: String(songId),
      ...(fullscreen ? { fullscreen: '1' } : {}),
    },
  });
}

/** Close the PDF modifier and return to viewing the song. */
function closeModifyPdf() {
  if (!openSong.value) {
    goBackToSongs();
    return;
  }
  returnToSongFromModifier(openSong.value.id, isEditorFullscreenActive());
}

function handlePdfModifierSaved(data: LibraryData, songId?: number) {
  const fullscreen = isEditorFullscreenActive();
  handleLibraryDataUpdate(data);
  if (!songId) {
    goBackToSongs();
    return;
  }
  const targetSong = songs.value.find(s => s.id === songId)
    ?? data.songs?.find(s => s.id === songId);
  if (targetSong && !fullscreen) {
    openSongView(targetSong);
    return;
  }
  returnToSongFromModifier(songId, fullscreen);
}

const isViewingSong = computed(() =>
  songIdInUrl.value !== null && !isEditInUrl.value && !isModifyPdfInUrl.value,
)

/** The query without the open song and its edit flag; the filters stay. */
function queryWithoutOpenSong() {
  const query = { ...route.query };
  delete query.song;
  delete query.edit;
  delete query.duplicate;
  delete query.modifyPdf;
  delete query.fileId;
  delete query.pdfMode;
  delete query.fullscreen;
  delete query.play;
  return query;
}

/** Return to the song list, which the URL keeps exactly as it was. */
function goBackToSongs() {
  if (props.standaloneCreate) {
    router.push({
      name: 'LibraryView',
      params: { library: props.selectedLibrary, view: 'songs' },
      query: queryWithoutOpenSong(),
    });
    return;
  }

  if (window.history.state?.back) {
    router.back();
  } else {
    // A shared URL opened the song directly, so the list is entered anew.
    router.push({ query: queryWithoutOpenSong() });
  }
}

/** Open the editor for a song that does not exist yet. Cancelling leaves no trace. */
function startNewSong() {
  clearImportState();
  openNewSong();
}

/** Open the create editor. */
function openNewSong() {
  isCreatingSong.value = true;
  router.push({
    name: 'LibraryView',
    params: { library: props.selectedLibrary, view: 'new-song' },
    query: queryWithoutOpenSong(),
  });
}

/** Open the new-song editor prefilled with the selected song, without its attached files. */
function duplicateSong(song: Song) {
  isCreatingSong.value = true;
  clearImportState();
  router.push({
    name: 'LibraryView',
    params: { library: props.selectedLibrary, view: 'new-song' },
    query: { ...queryWithoutOpenSong(), duplicate: String(song.id) },
  });
}

/** Leaving the create editor drops whatever an import staged for it. */
watch(isCreatingSong, (creating) => {
  if (!creating) {
    clearImportState();
  }
});

/** The editor saved: refresh the library data and show the song that was saved. */
function handleSaved(data: LibraryData, songId?: number) {
  const wasCreatingSong = isCreatingSong.value;
  isCreatingSong.value = false;
  handleLibraryDataUpdate(data);

  if (songId === undefined) {
    if (wasCreatingSong) {
      router.push({
        name: 'LibraryView',
        params: { library: props.selectedLibrary, view: 'songs' },
        query: queryWithoutOpenSong(),
      });
    }
    return;
  }
  const saved = songs.value.find(song => song.id === songId);
  if (!saved) {
    if (wasCreatingSong) {
      router.push({
        name: 'LibraryView',
        params: { library: props.selectedLibrary, view: 'songs' },
        query: queryWithoutOpenSong(),
      });
    }
    return;
  }
  if (songIdInUrl.value === saved.id) {
    // Saving the open song keeps it open and only drops the edit flag. Replacing
    // keeps the history clean: going back should leave the song, not re-open the
    // editor.
    router.replace({ query: { ...queryWithoutOpenSong(), song: String(saved.id) } });
  } else {
    openSongView(saved);
  }
}

/**
 * The song was deleted. The refreshed data no longer contains it, so the URL has to
 * drop it explicitly: it would otherwise keep the removed song open.
 */
async function handleDeleted(data: LibraryData | undefined, songId: number) {
  const deletedSong = songs.value.find(s => s.id === songId);
  const songTitle = deletedSong?.title ?? openSong.value?.title;
  if (data) {
    handleLibraryDataUpdate(data);
  } else {
    // The response carried no data, e.g. because it was empty; ask the server instead.
    await loadLibraryData(props.selectedLibrary);
  }
  if (songTitle) {
    showSuccess(t('sheetmusic', 'Song "{title}" deleted successfully.', { title: songTitle }, { escape: false }));
  } else {
    showSuccess(t('sheetmusic', 'Song deleted successfully.'));
  }
  if (songIdInUrl.value === songId) goBackToSongs();
}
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

.voicePill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 8px;
  border: 1px solid var(--color-border);
  border-radius: 999px;
  background: var(--color-background-hover);
  font-size: 0.82rem;
}

.voicePillLabel {
  color: var(--color-text-maxcontrast);
  font-weight: 600;
  white-space: nowrap;
}

.voicePillSelect {
  height: 28px;
  border: none;
  background: transparent;
  color: var(--color-main-text);
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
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
