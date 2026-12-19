<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import FilePreviewer from '../FilePreviewer.vue'
import SongAnnotationToolbar from '../song-viewer/SongAnnotationToolbar.vue'
import StylusFloatingPalette from '../song-viewer/StylusFloatingPalette.vue'
import { type AnnotationEditorContext, useAnnotationEditor } from '../../composables/useAnnotationEditor'
import { useAnnotationLayers } from '../../composables/useAnnotationLayers'
import { useStylusSettings } from '../../composables/useStylusSettings'
import type { SheetAnnotation } from '../../types/annotation'
import type { Bookmark } from '../../types/song'
import { translate as t } from '@nextcloud/l10n'
import SongLinkPickerModal from '../song-viewer/SongLinkPickerModal.vue'
import { useLinkTargetPicking } from '../../composables/useLinkTargetPicking'
import {
	getCachedFileMusicFont,
	loadFileMusicFont,
	persistFileMusicFont,
	type MusicFontId,
} from '../../utils/musicFont'
import { isPdfFile } from '../../utils/file'
import type { DoublePageTurnMode } from '../../utils/page-turn'
import type { NormalizedCropBox } from '../../utils/pdfCrop'
import type { ScoreColorMode } from '../../utils/performance-settings'

const props = withDefaults(defineProps<{
	filePath: string
	fileName?: string
	pageOrder?: string | null
	targetPage?: number
	startAtEnd?: boolean
	showExternalButton?: boolean
	hideToolbar?: boolean
	noPadding?: boolean
	previewKey?: string | number
	annotations?: SheetAnnotation[]
	showAnnotations?: boolean
	annotationContext: AnnotationEditorContext
	canAnnotate?: boolean
	stylusQuickDraw?: boolean
	showStylusPalette?: boolean
	bookmarks?: Bookmark[]
	initialPageLayout?: 'continuous' | 'single' | 'double' | 'auto'
	initialDoublePageTurnMode?: DoublePageTurnMode
	initialZoomMode?: 'fit-width' | 'fit-page' | 'custom'
	nextFilePath?: string
	nextTargetPage?: number
	nextPageOrder?: string | null
	interleaveSongs?: boolean
	interleavedStart?: boolean
	backgroundColor?: string
	tightCrop?: boolean
	scoreColorMode?: ScoreColorMode
	scoreBrightness?: number
	scoreSepia?: number
	lockZoom?: boolean
	fileId?: number
	initialCropBoxes?: Record<string, NormalizedCropBox> | null
	nextFileId?: number
	nextInitialCropBoxes?: Record<string, NormalizedCropBox> | null
}>(), {
	fileName: undefined,
	pageOrder: undefined,
	targetPage: undefined,
	startAtEnd: false,
	showExternalButton: false,
	hideToolbar: false,
	noPadding: false,
	previewKey: undefined,
	annotations: () => [],
	showAnnotations: true,
	canAnnotate: true,
	stylusQuickDraw: false,
	showStylusPalette: undefined,
	bookmarks: () => [],
	initialPageLayout: 'continuous',
	initialDoublePageTurnMode: 'half',
	initialZoomMode: 'fit-page',
	nextFilePath: undefined,
	nextTargetPage: undefined,
	nextPageOrder: undefined,
	interleaveSongs: false,
	interleavedStart: false,
	backgroundColor: '',
	tightCrop: false,
	scoreColorMode: 'normal',
	scoreBrightness: 100,
	scoreSepia: 0,
	lockZoom: false,
	fileId: undefined,
	initialCropBoxes: null,
	nextFileId: undefined,
	nextInitialCropBoxes: null,
})

const emit = defineEmits<{
	'update:annotations': [annotations: SheetAnnotation[]]
	'update:isEditing': [editing: boolean]
}>()

const filePreviewerRef = ref<InstanceType<typeof FilePreviewer> | null>(null)
const localAnnotations = ref<SheetAnnotation[]>([...props.annotations])
const musicFont = ref<MusicFontId>(getCachedFileMusicFont(props.annotationContext.fileId))
const { penDetected, penSessionActive, markPenDetected } = useStylusSettings()

watch(
	() => props.annotationContext.fileId,
	(fileId) => {
		musicFont.value = getCachedFileMusicFont(fileId)
		void loadFileMusicFont(fileId).then((loaded) => {
			if (props.annotationContext.fileId === fileId) {
				musicFont.value = loaded
			}
		})
	},
	{ immediate: true },
)

function updateMusicFont(font: MusicFontId) {
	musicFont.value = font
	void persistFileMusicFont(props.annotationContext.fileId, font)
}

watch(() => props.annotations, (next) => {
	if (next !== localAnnotations.value) {
		localAnnotations.value = [...next]
	}
})

watch(localAnnotations, (next) => {
	emit('update:annotations', next)
})

const {
	isEditing,
	activeTool,
	toolStyle,
	selectedUuid,
	selectedUuids,
	selectedAnnotation,
	selectedAnnotations,
	isSaving,
	canUndo,
	canRedo,
	enterEditMode: rawEnterEditMode,
	exitEditMode: rawExitEditMode,
	setTool,
	selectAnnotation,
	selectAnnotations,
	createAnnotation,
	updateAnnotation,
	batchUpdateAnnotations,
	updateSelectedStyle,
	updateSelectedData,
	deleteAnnotation,
	deleteSelected,
	clearPage,
	undo,
	redo,
} = useAnnotationEditor(localAnnotations, () => props.annotationContext)

const {
	layers: annotationLayers,
	activeLayerId,
	visibleAnnotations,
	addLayer: handleAddLayer,
	renameLayer: handleRenameLayer,
	toggleLayerVisibility: handleToggleLayerVisibility,
	reorderLayer: handleReorderLayer,
	deleteLayer: handleDeleteLayer,
	updateSelectedLayers: handleUpdateSelectedLayers,
	toggleSelectedLayer: handleToggleSelectedLayer,
	createAnnotationOnActiveLayer: handleCreateAnnotation,
} = useAnnotationLayers({
	fileId: () => props.annotationContext.fileId,
	annotations: localAnnotations,
	selectedAnnotation,
	selectedAnnotations,
	onClearSelection: () => selectAnnotation(null),
	onSelectAnnotations: selectAnnotations,
	onCreateAnnotation: createAnnotation,
	onUpdateAnnotation: updateAnnotation,
	onBatchUpdateAnnotations: batchUpdateAnnotations,
})

watch(isEditing, (editing) => {
	emit('update:isEditing', editing)
})

const isPdfScore = computed(() => isPdfFile(props.fileName || props.filePath))

const shouldShowStylusPalette = computed(() => {
	if (!props.canAnnotate || isEditing.value || !props.stylusQuickDraw || !isPdfScore.value) {
		return false
	}
	if (props.showStylusPalette !== undefined) {
		return props.showStylusPalette
	}
	return penSessionActive.value || penDetected.value
})

function onStagePointerDetect(e: PointerEvent) {
	if (e.pointerType === 'pen') {
		markPenDetected()
	}
}

function enterEditMode() {
	if (!props.canAnnotate) return
	if (filePreviewerRef.value && !filePreviewerRef.value.showAnnotationsState) {
		filePreviewerRef.value.toggleAnnotations()
	}
	rawEnterEditMode()
}

function exitEditMode() {
	rawExitEditMode()
}

function toggleEditMode() {
	if (isEditing.value) {
		exitEditMode()
	} else {
		enterEditMode()
	}
}

const currentPage = computed(() => filePreviewerRef.value?.currentPage ?? 1)
const totalPages = computed(() => filePreviewerRef.value?.totalPages ?? 1)
const currentPageDisplay = computed(() => filePreviewerRef.value?.currentPageDisplay ?? '1')
const pageLayout = computed(() => filePreviewerRef.value?.pageLayout ?? 'continuous')
const autoLayout = computed(() => filePreviewerRef.value?.autoLayout ?? false)
const doublePageTurnMode = computed(() => filePreviewerRef.value?.doublePageTurnMode ?? 'half')
const doubleSpread = computed(() => filePreviewerRef.value?.doubleSpread ?? [1, null])
const zoomMode = computed(() => filePreviewerRef.value?.zoomMode ?? 'fit-page')
const effectiveScale = computed(() => filePreviewerRef.value?.effectiveScale ?? 1)
const canGoPrev = computed(() => Boolean(filePreviewerRef.value?.canGoPrev))
const canGoNext = computed(() => Boolean(filePreviewerRef.value?.canGoNext))
const nextSongInterleaveSlot = computed(() => filePreviewerRef.value?.nextSongInterleaveSlot ?? null)
const isShowingNextSongFirstPage = computed(() => Boolean(filePreviewerRef.value?.isShowingNextSongFirstPage))
const fileSizeBytes = computed(() => filePreviewerRef.value?.fileSizeBytes ?? null)
const pageResolutions = computed(() => filePreviewerRef.value?.pageResolutions ?? [])
const showAnnotationsState = computed(() => filePreviewerRef.value?.showAnnotationsState ?? true)

const {
	linkTargetPick,
	linkPickerRequest,
	startPickTarget: handleStartPickLinkTarget,
	openLinkPicker: handleOpenLinkPicker,
	startPickForSelected: handlePickSelectedLinkTarget,
	openPickerForSelected: handleOpenSelectedLinkPicker,
	cancelPickTarget: cancelLinkTargetPick,
	closeLinkPicker,
	completePickTarget: handleCompletePickLinkTarget,
	saveLinkPicker: handleSaveLinkPicker,
} = useLinkTargetPicking({
	isEditing,
	currentPage,
	selectedAnnotation,
	toolStyle,
	onCreate: handleCreateAnnotation,
	onUpdate: updateAnnotation,
})

function toggleAnnotations() {
	filePreviewerRef.value?.toggleAnnotations()
}

defineExpose({
	currentPage,
	totalPages,
	currentPageDisplay,
	pageLayout,
	autoLayout,
	doublePageTurnMode,
	doubleSpread,
	zoomMode,
	effectiveScale,
	canGoPrev,
	canGoNext,
	nextSongInterleaveSlot,
	isShowingNextSongFirstPage,
	fileSizeBytes,
	pageResolutions,
	showAnnotationsState,
	annotationLayers,
	isEditing,
	enterEditMode,
	exitEditMode,
	toggleEditMode,
	toggleAnnotations,
	toggleLayerVisibility: handleToggleLayerVisibility,
	openInExternalViewer: () => filePreviewerRef.value?.openInExternalViewer(),
	goToPage: (page: number) => filePreviewerRef.value?.goToPage(page),
	renderPageThumbnail: (page: number, canvas: HTMLCanvasElement, targetWidth?: number) =>
		filePreviewerRef.value?.renderPageThumbnail(page, canvas, targetWidth),
	prevPage: () => filePreviewerRef.value?.prevPage(),
	nextPage: () => filePreviewerRef.value?.nextPage(),
	setPageLayout: (layout: 'continuous' | 'single' | 'double') => filePreviewerRef.value?.setPageLayout(layout),
	setAutoLayout: (enabled = true) => filePreviewerRef.value?.setAutoLayout(enabled),
	setDoublePageTurnMode: (mode: DoublePageTurnMode) => filePreviewerRef.value?.setDoublePageTurnMode(mode),
	setZoomMode: (mode: 'fit-width' | 'fit-page' | 'custom') => filePreviewerRef.value?.setZoomMode(mode),
	setZoomValue: (val: string) => filePreviewerRef.value?.setZoomValue(val),
	zoomIn: () => filePreviewerRef.value?.zoomIn(),
	zoomOut: () => filePreviewerRef.value?.zoomOut(),
	wasRecentlyPinching: () => Boolean(filePreviewerRef.value?.wasRecentlyPinching?.()),
	wasRecentlyDragging: () => Boolean(filePreviewerRef.value?.wasRecentlyDragging?.()),
	canPanHorizontally: () => Boolean(filePreviewerRef.value?.canPanHorizontally?.()),
	getScrollContainer: () => filePreviewerRef.value?.getScrollContainer?.() ?? null,
	getCachedPdfDoc: (path: string) => filePreviewerRef.value?.getCachedPdfDoc?.(path) ?? null,
})
</script>

<template>
	<div
		:class="$style.container"
		@pointermove.passive="onStagePointerDetect"
		@pointerdown.passive="onStagePointerDetect">
		<SongAnnotationToolbar
			v-if="canAnnotate && isEditing"
			:active-tool="activeTool"
			:tool-style="toolStyle"
			:selected-annotation="selectedAnnotation"
			:selected-annotations="selectedAnnotations"
			:can-undo="canUndo"
			:can-redo="canRedo"
			:is-saving="isSaving"
			:current-page="currentPage"
			:music-font="musicFont"
			:layers="annotationLayers"
			:active-layer-id="activeLayerId"
			@update:active-tool="setTool"
			@update:tool-style="toolStyle = $event"
			@update:music-font="updateMusicFont"
			@update:active-layer-id="activeLayerId = $event"
			@add-layer="handleAddLayer"
			@rename-layer="handleRenameLayer"
			@toggle-layer-visibility="handleToggleLayerVisibility"
			@reorder-layer="handleReorderLayer"
			@delete-layer="handleDeleteLayer"
			@update-selected-layers="handleUpdateSelectedLayers"
			@toggle-selected-layer="handleToggleSelectedLayer"
			@update-selected-style="updateSelectedStyle"
			@update-selected-data="updateSelectedData"
			@pick-selected-link-target="handlePickSelectedLinkTarget"
			@open-selected-link-picker="handleOpenSelectedLinkPicker"
			@undo="undo"
			@redo="redo"
			@delete-selected="deleteSelected"
			@clear-page="clearPage(currentPage - 1)"
			@done="exitEditMode" />

		<StylusFloatingPalette
			v-else-if="shouldShowStylusPalette"
			:active-tool="activeTool"
			:tool-style="toolStyle"
			:can-undo="canUndo"
			:can-redo="canRedo"
			@update:active-tool="setTool"
			@update:tool-style="toolStyle = $event"
			@undo="undo"
			@redo="redo"
			@expand-studio="enterEditMode" />

		<div
			v-if="linkTargetPick"
			:class="$style.pickBanner"
			role="status"
			data-test="link-target-pick-banner">
			<span>{{ t('sheetmusic', 'Click the exact destination measure on any page') }}</span>
			<button
				type="button"
				:class="$style.pickCancelBtn"
				data-test="link-target-pick-cancel"
				@click="cancelLinkTargetPick">
				{{ t('sheetmusic', 'Cancel') }}
			</button>
		</div>

		<FilePreviewer
			ref="filePreviewerRef"
			:key="previewKey"
			:file-path="filePath"
			:file-name="fileName"
			:page-order="pageOrder"
			:target-page="targetPage"
			:start-at-end="startAtEnd"
			:show-external-button="showExternalButton"
			:hide-toolbar="hideToolbar"
			:no-padding="noPadding"
			:annotations="visibleAnnotations"
			:show-annotations="showAnnotations"
			:editable-annotations="canAnnotate && isEditing"
			:stylus-quick-draw="canAnnotate && !isEditing && stylusQuickDraw"
			:active-annotation-tool="activeTool"
			:annotation-tool-style="toolStyle"
			:selected-annotation-uuid="selectedUuid"
			:selected-annotation-uuids="selectedUuids"
			:music-font="musicFont"
			:bookmarks="bookmarks"
			:picking-link-target="linkTargetPick !== null"
			:initial-page-layout="initialPageLayout"
			:initial-double-page-turn-mode="initialDoublePageTurnMode"
			:initial-zoom-mode="initialZoomMode"
			:next-file-path="nextFilePath"
			:next-target-page="nextTargetPage"
			:next-page-order="nextPageOrder"
			:interleave-songs="interleaveSongs"
			:interleaved-start="interleavedStart"
			:background-color="backgroundColor"
			:tight-crop="tightCrop"
			:score-color-mode="scoreColorMode"
			:score-brightness="scoreBrightness"
			:score-sepia="scoreSepia"
			:lock-zoom="lockZoom"
			:file-id="fileId"
			:initial-crop-boxes="initialCropBoxes"
			:next-file-id="nextFileId"
			:next-initial-crop-boxes="nextInitialCropBoxes"
			@select-annotation="selectAnnotation"
			@select-annotations="selectAnnotations"
			@create-annotation="handleCreateAnnotation"
			@update-annotation="updateAnnotation"
			@batch-update-annotations="batchUpdateAnnotations"
			@delete-annotation="deleteAnnotation"
			@start-pick-link-target="handleStartPickLinkTarget"
			@complete-pick-link-target="handleCompletePickLinkTarget"
			@open-link-picker="handleOpenLinkPicker" />

		<SongLinkPickerModal
			:open="linkPickerRequest !== null"
			:file-path="filePath"
			:total-pages="totalPages"
			:initial-source-page-index="linkPickerRequest?.sourcePageIndex ?? Math.max(0, currentPage - 1)"
			:initial-source-x="linkPickerRequest?.x ?? 0.5"
			:initial-source-y="linkPickerRequest?.y ?? 0.5"
			:initial-target-page-index="linkPickerRequest?.existing?.data?.targetPage ?? Math.min(Math.max(0, totalPages - 1), (linkPickerRequest?.sourcePageIndex ?? 0) + 1)"
			:initial-target-x="linkPickerRequest?.existing?.data?.targetX ?? 0.5"
			:initial-target-y="linkPickerRequest?.existing?.data?.targetY ?? 0.2"
			:initial-label="linkPickerRequest?.label ?? ''"
			:initial-link-style="linkPickerRequest?.linkStyle ?? 'box'"
			:initial-create-reverse="linkPickerRequest?.createReverse ?? false"
			:show-reverse-option="linkPickerRequest?.mode !== 'edit'"
			:bookmarks="bookmarks"
			@close="closeLinkPicker"
			@save="handleSaveLinkPicker" />
	</div>
</template>

<style module>
.container {
	position: relative;
	display: flex;
	flex-direction: column;
	flex: 1;
	min-height: 0;
	overflow: hidden;
}

.pickBanner {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 12px;
	padding: 6px 12px;
	background: var(--color-primary-element, #0082c9);
	color: var(--color-primary-element-text, #ffffff);
	font-size: 0.85rem;
	font-weight: 600;
}

button[type='button'].pickCancelBtn {
	margin: 0;
	padding: 2px 10px;
	min-height: 26px;
	border: 1px solid rgba(255, 255, 255, 0.7);
	border-radius: 4px;
	background: transparent;
	color: inherit;
	font-size: 0.8rem;
	cursor: pointer;
}
</style>
