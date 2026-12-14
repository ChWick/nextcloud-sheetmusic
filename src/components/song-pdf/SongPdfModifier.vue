<script lang="ts">
export type { SplitSegment } from './SongPdfSplitSidebar.vue'
export type { OriginalSongAction } from './OriginalSongActionSelector.vue'
</script>

<script setup lang="ts">
import type { Song, SongFile, Book, Composer, Collection, Artist, Genre, Arranger, Key, CustomGroup, Year, Signature, SourceType, Voice, LibraryData } from '../../types/song'
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import { getPdfFiles, pickPrimarySongFile } from '../../utils/file'

import SongPdfHeader from './SongPdfHeader.vue'
import SongPdfToolbar from './SongPdfToolbar.vue'
import SongPdfSaveProgress from './SongPdfSaveProgress.vue'
import SongPdfLoadingState from './SongPdfLoadingState.vue'
import { type BookmarkPageSummary } from './SongPdfPageCard.vue'
import SongPdfPageGrid from './SongPdfPageGrid.vue'
import SongPdfSplitSidebar from './SongPdfSplitSidebar.vue'
import SongPdfBookmarksSidebar from './SongPdfBookmarksSidebar.vue'
import SongPdfModifierModals from './SongPdfModifierModals.vue'
import { useFileVersions } from './useFileVersions'
import { usePdfZoomLightbox } from './usePdfZoomLightbox'
import { usePdfThumbnails } from './usePdfThumbnails'
import { usePdfSplit } from './usePdfSplit'
import { usePdfBookmarks } from './usePdfBookmarks'
import { usePdfPageEdits } from './usePdfPageEdits'
import { usePdfDocumentActions } from './usePdfDocumentActions'
import { useFullscreenBody } from '../../composables/useFullscreenBody'
import FullscreenShell from '../FullscreenShell.vue'

const props = withDefaults(
	defineProps<{
		song: Song
		fileId?: string | number
		libraryId: number
		autoPdfMetadata?: boolean
		initialMode?: 'rotate' | 'split' | 'crop' | 'enhance' | 'bookmarks'
		initialFullscreen?: boolean
		books?: Book[]
		composers?: Composer[]
		collections?: Collection[]
		artists?: Artist[]
		genres?: Genre[]
		keys?: Key[]
		customGroups?: CustomGroup[]
		years?: Year[]
		signatures?: Signature[]
		sourceTypes?: SourceType[]
		voices?: Voice[]
		arrangers?: Arranger[]
	}>(),
	{
		autoPdfMetadata: true,
		initialFullscreen: false,
		books: () => [],
		composers: () => [],
		collections: () => [],
		artists: () => [],
		genres: () => [],
		keys: () => [],
		customGroups: () => [],
		years: () => [],
		signatures: () => [],
		sourceTypes: () => [],
		voices: () => [],
		arrangers: () => [],
	},
)

const emit = defineEmits<{
	saved: [data: LibraryData, songId?: number]
	cancel: []
}>()

// Target PDF file
const targetFile = computed<SongFile | undefined>(() =>
	pickPrimarySongFile(props.song.files, props.fileId) ?? undefined,
)
const songPdfFiles = computed<SongFile[]>(() => getPdfFiles(props.song.files))

// State
type Mode = 'rotate' | 'split' | 'crop' | 'enhance' | 'bookmarks'
const activeMode = ref<Mode>(props.initialMode ?? 'rotate')
watch(() => props.initialMode, (mode) => {
	if (mode) activeMode.value = mode
})
const thumbnailSize = ref<'small' | 'medium' | 'large'>('medium')

const totalPages = ref(0)
const originalPdfBytes = shallowRef<Uint8Array | null>(null)
const activePdfDoc = shallowRef<any>(null)

// Modal open state
const isPageOrderModalOpen = ref(false)
const isMergePdfsModalOpen = ref(false)
const isJoinModalOpen = ref(false)
const joinModalPageA = ref(1)
const joinModalPageB = ref(2)
const isPlaceOnPageModalOpen = ref(false)
const placeOnPageInitialPage = ref(1)

const {
	isFullscreen,
	toggleFullscreen,
	preserveFullscreenOnUnmount,
} = useFullscreenBody(() => Boolean(props.initialFullscreen))

function finishAndReturn(fn: () => void) {
	if (isFullscreen.value) {
		preserveFullscreenOnUnmount()
	}
	fn()
}

function handlePageOrderSaved(data: LibraryData) {
	finishAndReturn(() => emit('saved', data, props.song.id))
}

function handlePdfsMerged(data: LibraryData) {
	finishAndReturn(() => emit('saved', data, props.song.id))
}

// Page edits state & helpers (rotations, crops, deletions, enhancements)
const {
	pageRotations,
	pageRotateCropToOriginal,
	pageCrops,
	pageEnhancements,
	deletedPages,
	isRotateModalOpen,
	rotateModalPage,
	isCropModalOpen,
	cropModalPage,
	isEnhanceModalOpen,
	enhanceModalPage,
	hasAnyJoin,
	hasAnyPlace,
	hasAnyRotation,
	hasAnyCrop,
	hasAnyDeletion,
	remainingPagesCount,
	hasAnyEnhance,
	hasAnyChange,
	resetEditsForPageCount,
	reindexEditsAfterJoin,
	clearEditsForPlacedPages,
	rotatePage,
	rotateAll,
	resetRotations,
	openRotateModal,
	handleApplyCustomRotation,
	openCropModal,
	handleApplyCrop,
	resetAllCrops,
	isPageCropped,
	getCropIndicatorText,
	isPageDeleted,
	toggleDeletePage,
	restoreAllPages,
	openEnhanceModal,
	handleApplyEnhancements,
	resetAllEnhancements,
	getEnhanceIndicatorText,
} = usePdfPageEdits({
	totalPages,
	songTitle: () => props.song.title,
	onEnhanceThumbnailUpdate: (pageNum) => updateThumbnailForPage(pageNum),
})

// Thumbnails
const {
	thumbnailCanvases,
	cleanupThumbnailObserver,
	initThumbnailObserver,
	updateThumbnailForPage,
	setContainerRef,
	isPageEnhanced,
} = usePdfThumbnails(activePdfDoc, pageEnhancements)

// Split state & operations
const {
	originalSongAction,
	attachedFilesCount,
	canRemoveExtractedPages,
	splitSegments,
	selectedPages,
	initSplitSegments,
	addSegment,
	removeSegment,
	assignSelectedPagesToSegment,
	togglePageSelection,
	getPageSegmentsSummary,
	saveSplits: executeSaveSplits,
} = usePdfSplit({
	song: computed(() => props.song),
	libraryId: computed(() => props.libraryId),
	totalPages,
	pageRotations,
	originalPdfBytes,
	targetFile,
	onSaved: (data, targetSongId) => finishAndReturn(() => emit('saved', data, targetSongId)),
	onCancel: () => finishAndReturn(() => emit('cancel')),
})

// Bookmarks state & operations
const {
	bookmarks,
	isExtractingOutline,
	initBookmarksFromSong,
	addBookmark,
	addBookmarkFromSelection,
	removeBookmark,
	updateBookmark,
	assignPagesToBookmark,
	extractFromPdfOutline,
	executeSaveBookmarks,
} = usePdfBookmarks({
	song: computed(() => props.song),
	libraryId: computed(() => props.libraryId),
	totalPages,
	activePdfDoc,
	originalPdfBytes,
	targetFile,
	autoPdfMetadata: computed(() => props.autoPdfMetadata ?? true),
	onPdfUpdated: async (bytes: Uint8Array) => {
		originalPdfBytes.value = bytes
	},
	onSaved: (data, targetSongId) => finishAndReturn(() => emit('saved', data, targetSongId)),
	onCancel: () => finishAndReturn(() => emit('cancel')),
})

// Document loading, join, place-on-page, and save actions
const {
	isLoading,
	isSaving,
	saveProgressPercent,
	saveProgressText,
	errorMessage,
	pageResolutions,
	updateSaveProgress,
	resetSaveProgress,
	disposeActivePdfDoc,
	loadPdf,
	handleExecutePlaceOnPage,
	handleExecuteJoin,
	saveRotationsAndCrops,
} = usePdfDocumentActions({
	song: computed(() => props.song),
	libraryId: computed(() => props.libraryId),
	targetFile,
	totalPages,
	originalPdfBytes,
	activePdfDoc,
	pageRotations,
	pageRotateCropToOriginal,
	pageCrops,
	pageEnhancements,
	deletedPages,
	hasAnyJoin,
	hasAnyPlace,
	hasAnyEnhance,
	thumbnailCanvases,
	selectedPages,
	isPageEnhanced,
	cleanupThumbnailObserver,
	initThumbnailObserver,
	resetEditsForPageCount,
	reindexEditsAfterJoin,
	clearEditsForPlacedPages,
	initSplitSegments,
	initBookmarksFromSong,
	onSaved: (data, songId) => finishAndReturn(() => emit('saved', data, songId)),
})

function getPageBookmarksSummary(pageNum: number): BookmarkPageSummary[] {
	if (activeMode.value !== 'bookmarks') return []
	const res: BookmarkPageSummary[] = []
	bookmarks.value.forEach((b, idx) => {
		const start = b.pageNum
		const end = b.endPage ?? b.pageNum
		if (pageNum >= start && pageNum <= end) {
			res.push({
				id: b.id,
				name: b.name,
				index: idx + 1,
			})
		}
	})
	return res
}

async function saveSplits() {
	await executeSaveSplits(
		(v) => {
			isSaving.value = v
			if (!v) {
				resetSaveProgress()
			}
		},
		(msg) => { errorMessage.value = msg },
		async (percent, text, current = 0, total = 0) => {
			await updateSaveProgress(percent, text, current, total, false)
		},
	)
}

// Version History state & operations
const {
	isVersionsModalOpen,
	fileVersions,
	isLoadingVersions,
	isRevertingVersion,
	openVersionsModal,
	revertToVersion,
} = useFileVersions({
	libraryId: () => props.libraryId,
	songId: () => props.song.id,
	fileId: () => targetFile.value?.id,
	onReverted: async (data) => {
		finishAndReturn(() => emit('saved', data, props.song.id))
		await loadPdf()
	},
})

function resetAllCurrentEdits() {
	resetRotations()
	resetAllCrops()
	resetAllEnhancements()
	restoreAllPages()
	isVersionsModalOpen.value = false
}

async function saveBookmarks() {
	isSaving.value = true
	try {
		await executeSaveBookmarks(async (pct, text) => {
			await updateSaveProgress(pct, text, 0, 0, false)
		})
	} finally {
		isSaving.value = false
		resetSaveProgress()
	}
}

function handleHeaderSave() {
	if (activeMode.value === 'rotate' || activeMode.value === 'crop' || activeMode.value === 'enhance') {
		saveRotationsAndCrops()
	} else if (activeMode.value === 'split') {
		saveSplits()
	} else if (activeMode.value === 'bookmarks') {
		saveBookmarks()
	}
}

function openJoinModal(pageA: number, pageB?: number) {
	joinModalPageA.value = pageA
	joinModalPageB.value = pageB ?? (pageA < totalPages.value ? pageA + 1 : (pageA > 1 ? pageA - 1 : 1))
	isJoinModalOpen.value = true
}

function openPlaceOnPageModal(pageNum = 1) {
	placeOnPageInitialPage.value = Math.max(1, Math.min(totalPages.value || 1, pageNum))
	isPlaceOnPageModalOpen.value = true
}

function selectAllPages() {
	selectedPages.value = Array.from({ length: totalPages.value }, (_, i) => i + 1)
}

const isDiscardConfirmOpen = ref(false)
const discardConfirmMessage = ref('')
const pendingDiscardAction = ref<(() => void) | null>(null)

function requestDiscardConfirm(message: string, onConfirm: () => void) {
	discardConfirmMessage.value = message
	pendingDiscardAction.value = onConfirm
	isDiscardConfirmOpen.value = true
}

function handleConfirmDiscard() {
	const action = pendingDiscardAction.value
	isDiscardConfirmOpen.value = false
	pendingDiscardAction.value = null
	action?.()
}

function handleCancelDiscard() {
	isDiscardConfirmOpen.value = false
	pendingDiscardAction.value = null
}

function handleCancel() {
	if (hasAnyChange.value) {
		requestDiscardConfirm(
			t('sheetmusic', 'You have unsaved PDF changes. Discard all changes and leave?'),
			() => finishAndReturn(() => emit('cancel')),
		)
		return
	}
	finishAndReturn(() => emit('cancel'))
}

function handleDiscardAllEdits() {
	if (!hasAnyChange.value) return
	requestDiscardConfirm(
		t('sheetmusic', 'Discard all unsaved rotations, crops, enhancements, and deletions?'),
		() => resetAllCurrentEdits(),
	)
}

// Page Zoom Lightbox Modal state (reuses SongPageOrderZoomModal)
const {
	isZoomModalOpen,
	zoomPageNum,
	zoomHighResCache,
	isLoadingZoomHighRes,
	zoomThumbnailUrl,
	goToZoomPage,
	openPageZoom,
} = usePdfZoomLightbox({
	activePdfDoc,
	totalPages,
	thumbnailCanvases,
})

const isAnyModalOpen = computed(() =>
	isCropModalOpen.value
	|| isRotateModalOpen.value
	|| isEnhanceModalOpen.value
	|| isJoinModalOpen.value
	|| isPlaceOnPageModalOpen.value
	|| isVersionsModalOpen.value
	|| isPageOrderModalOpen.value
	|| isMergePdfsModalOpen.value
	|| isZoomModalOpen.value,
)

function handleKeyDown(event: KeyboardEvent) {
	if (isAnyModalOpen.value || isSaving.value || isLoading.value) return

	const target = event.target as HTMLElement | null
	if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
		return
	}

	if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
		event.preventDefault()
		const canSave = activeMode.value === 'split'
			? splitSegments.value.length > 0
			: activeMode.value === 'bookmarks'
				? bookmarks.value.length > 0
				: (hasAnyChange.value && remainingPagesCount.value > 0)
		if (canSave) {
			handleHeaderSave()
		}
		return
	}

	if (event.key === 'Escape' && selectedPages.value.length > 0) {
		selectedPages.value = []
		return
	}

	if (!event.ctrlKey && !event.metaKey && !event.altKey) {
		const modeMap: Record<string, Mode> = {
			1: 'rotate',
			2: 'crop',
			3: 'enhance',
			4: 'split',
		}
		if (modeMap[event.key]) {
			activeMode.value = modeMap[event.key]
		}
	}
}

onMounted(() => {
	loadPdf()
	window.addEventListener('keydown', handleKeyDown)
})

onUnmounted(() => {
	window.removeEventListener('keydown', handleKeyDown)
	void disposeActivePdfDoc()
	originalPdfBytes.value = null
})

watch(() => targetFile.value?.path, () => {
	loadPdf()
})
</script>

<template>
	<FullscreenShell :active="isFullscreen">
		<div :class="$style.container">
			<!-- Top Bar / Sub-header -->
			<SongPdfHeader
				:song="song"
				:target-file="targetFile"
				:total-pages="totalPages"
				:remaining-pages-count="remainingPagesCount"
				:has-any-deletion="hasAnyDeletion"
				:has-any-change="hasAnyChange"
				:has-any-rotation="hasAnyRotation"
				:has-any-crop="hasAnyCrop"
				:has-any-enhance="hasAnyEnhance"
				:has-any-join="hasAnyJoin"
				:has-any-place="hasAnyPlace"
				:active-mode="activeMode"
				:is-saving="isSaving"
				:is-loading="isLoading"
				:split-segments-count="splitSegments.length"
				:bookmarks-count="bookmarks.length"
				:save-progress="saveProgressPercent"
				:file-size-bytes="originalPdfBytes?.byteLength ?? targetFile?.fileSize ?? null"
				:page-resolutions="pageResolutions"
				:is-fullscreen="isFullscreen"
				:pdf-files-count="songPdfFiles.length"
				@update:active-mode="activeMode = $event"
				@cancel="handleCancel"
				@open-page-order-modal="isPageOrderModalOpen = true"
				@open-join-modal="openJoinModal(1, 2)"
				@open-place-on-page-modal="openPlaceOnPageModal(1)"
				@open-merge-pdfs-modal="isMergePdfsModalOpen = true"
				@open-versions-modal="openVersionsModal"
				@toggle-fullscreen="toggleFullscreen"
				@save="handleHeaderSave" />

			<!-- Saving Progress Bar Banner -->
			<SongPdfSaveProgress
				v-if="isSaving"
				:progress-text="saveProgressText"
				:progress-percent="saveProgressPercent" />

			<!-- Error Banner -->
			<div v-if="errorMessage" :class="$style.errorBanner">
				{{ errorMessage }}
			</div>

			<!-- Main Workspace Area -->
			<SongPdfLoadingState v-if="isLoading" />

			<div v-else :class="$style.contentLayout">
				<!-- Left / Main Panel: Page Preview Grid -->
				<div :class="$style.previewSection">
					<!-- Global Toolbar for Active Mode -->
					<SongPdfToolbar
						:active-mode="activeMode"
						:total-pages="totalPages"
						:has-any-rotation="hasAnyRotation"
						:has-any-crop="hasAnyCrop"
						:has-any-enhance="hasAnyEnhance"
						:has-any-deletion="hasAnyDeletion"
						:has-any-change="hasAnyChange"
						:deleted-pages-count="deletedPages.size"
						:selected-pages-count="selectedPages.length"
						:thumbnail-size="thumbnailSize"
						@rotate-all="rotateAll($event)"
						@open-rotate-modal="openRotateModal(1)"
						@reset-rotations="resetRotations"
						@restore-all-pages="restoreAllPages"
						@open-crop-modal="openCropModal(1)"
						@reset-all-crops="resetAllCrops"
						@open-enhance-modal="openEnhanceModal(1)"
						@reset-all-enhancements="resetAllEnhancements"
						@clear-selection="selectedPages = []"
						@select-all-pages="selectAllPages"
						@discard-all-edits="handleDiscardAllEdits"
						@update:thumbnail-size="thumbnailSize = $event" />

					<!-- Thumbnail Grid -->
					<SongPdfPageGrid
						:total-pages="totalPages"
						:active-mode="activeMode"
						:selected-pages="selectedPages"
						:is-page-cropped="isPageCropped"
						:is-page-enhanced="isPageEnhanced"
						:is-page-deleted="isPageDeleted"
						:page-rotations="pageRotations"
						:page-crops="pageCrops"
						:thumbnail-size="thumbnailSize"
						:get-crop-indicator-text="getCropIndicatorText"
						:get-enhance-indicator-text="getEnhanceIndicatorText"
						:get-page-segments-summary="getPageSegmentsSummary"
						:get-page-bookmarks-summary="getPageBookmarksSummary"
						:remaining-pages-count="remainingPagesCount"
						@card-click="(activeMode === 'split' || activeMode === 'bookmarks') ? togglePageSelection($event, false) : undefined"
						@card-range-select="(activeMode === 'split' || activeMode === 'bookmarks') ? togglePageSelection($event, true) : undefined"
						@zoom-page="openPageZoom"
						@open-crop-modal="openCropModal"
						@open-enhance-modal="openEnhanceModal"
						@rotate-page="rotatePage"
						@open-rotate-modal="openRotateModal"
						@open-join-modal="openJoinModal"
						@toggle-delete-page="toggleDeletePage"
						@set-container-ref="setContainerRef" />
				</div>

				<SongPdfSplitSidebar
					v-if="activeMode === 'split'"
					v-model:original-song-action="originalSongAction"
					:segments="splitSegments"
					:attached-files-count="attachedFilesCount"
					:can-remove-pages="canRemoveExtractedPages"
					:total-pages="totalPages"
					:selected-pages="selectedPages"
					@add-segment="addSegment"
					@remove-segment="removeSegment"
					@assign-selected="assignSelectedPagesToSegment" />

				<SongPdfBookmarksSidebar
					v-if="activeMode === 'bookmarks'"
					:bookmarks="bookmarks"
					:total-pages="totalPages"
					:selected-pages="selectedPages"
					:is-extracting-outline="isExtractingOutline"
					:auto-pdf-metadata="props.autoPdfMetadata ?? true"
					@add-bookmark="addBookmark"
					@add-bookmark-from-selection="() => {
						if (selectedPages.length > 0) {
							addBookmarkFromSelection(Math.min(...selectedPages), Math.max(...selectedPages))
							selectedPages = []
						}
					}"
					@remove-bookmark="removeBookmark"
					@update-bookmark="updateBookmark"
					@assign-selected="(id) => {
						if (selectedPages.length > 0) {
							assignPagesToBookmark(id, Math.min(...selectedPages), Math.max(...selectedPages))
							selectedPages = []
						}
					}"
					@extract-outline="extractFromPdfOutline" />
			</div>

			<SongPdfModifierModals
				v-model:is-crop-modal-open="isCropModalOpen"
				v-model:crop-modal-page="cropModalPage"
				v-model:is-join-modal-open="isJoinModalOpen"
				v-model:is-place-on-page-modal-open="isPlaceOnPageModalOpen"
				v-model:is-rotate-modal-open="isRotateModalOpen"
				v-model:rotate-modal-page="rotateModalPage"
				v-model:is-enhance-modal-open="isEnhanceModalOpen"
				v-model:enhance-modal-page="enhanceModalPage"
				v-model:is-versions-modal-open="isVersionsModalOpen"
				v-model:is-page-order-modal-open="isPageOrderModalOpen"
				v-model:is-merge-pdfs-modal-open="isMergePdfsModalOpen"
				v-model:is-zoom-modal-open="isZoomModalOpen"
				:song="song"
				:library-id="libraryId"
				:target-file="targetFile"
				:song-pdf-files="songPdfFiles"
				:total-pages="totalPages"
				:active-pdf-doc="activePdfDoc"
				:page-rotations="pageRotations"
				:page-rotate-crop-to-original="pageRotateCropToOriginal"
				:page-crops="pageCrops"
				:page-enhancements="pageEnhancements"
				:has-any-change="hasAnyChange"
				:join-modal-page-a="joinModalPageA"
				:join-modal-page-b="joinModalPageB"
				:place-on-page-initial-page="placeOnPageInitialPage"
				:file-versions="fileVersions"
				:is-loading-versions="isLoadingVersions"
				:is-reverting-version="isRevertingVersion"
				:is-discard-confirm-open="isDiscardConfirmOpen"
				:discard-confirm-message="discardConfirmMessage"
				:zoom-page-num="zoomPageNum"
				:zoom-high-res-cache="zoomHighResCache"
				:zoom-thumbnail-url="zoomThumbnailUrl"
				:is-loading-zoom-high-res="isLoadingZoomHighRes"
				@apply-crop="handleApplyCrop"
				@execute-join="handleExecuteJoin"
				@execute-place-on-page="handleExecutePlaceOnPage"
				@apply-custom-rotation="handleApplyCustomRotation"
				@apply-enhancements="handleApplyEnhancements"
				@discard-unsaved="resetAllCurrentEdits"
				@revert-version="revertToVersion"
				@page-order-saved="handlePageOrderSaved"
				@cancel-discard="handleCancelDiscard"
				@confirm-discard="handleConfirmDiscard"
				@pdfs-merged="handlePdfsMerged"
				@go-to-zoom-page="goToZoomPage" />
		</div>
	</FullscreenShell>
</template>

<style module>
.container {
	display: flex;
	flex-direction: column;
	width: 100%;
	height: calc(100vh - var(--header-height, 50px) - 80px);
	height: calc(100dvh - var(--header-height, 50px) - 80px);
	max-height: calc(100vh - var(--header-height, 50px) - 80px);
	max-height: calc(100dvh - var(--header-height, 50px) - 80px);
	min-height: 420px;
	background-color: var(--color-main-background);
	overflow: hidden;
}

.errorBanner {
	background-color: var(--color-error);
	color: var(--color-error-text);
	border-bottom: 1px solid var(--color-element-error);
	padding: 8px 16px;
	font-size: 13px;
}

.contentLayout {
	display: flex;
	flex: 1;
	min-height: 0;
	overflow: hidden;
}

.previewSection {
	flex: 1;
	display: flex;
	flex-direction: column;
	min-width: 0;
	min-height: 0;
	height: 100%;
	overflow: hidden;
}

@media (max-width: 840px) {
	.container {
		height: calc(100vh - var(--header-height, 50px));
		height: calc(100dvh - var(--header-height, 50px));
		max-height: 100vh;
		max-height: 100dvh;
		min-height: 360px;
	}

	.contentLayout {
		flex-direction: column;
	}

	.previewSection {
		flex: 1 1 0;
		min-height: 220px;
	}
}
</style>
