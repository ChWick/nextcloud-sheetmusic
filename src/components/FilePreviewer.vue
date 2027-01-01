<script setup lang="ts">
import { computed, onUnmounted, ref, shallowRef, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import { releaseChildCanvases } from '../utils/pdfjs'
import { openFileExternally } from '../utils/file'
import { classifyPreviewFileKind } from '../utils/file-preview-kind'
import ArrowULeftTopIcon from 'vue-material-design-icons/ArrowULeftTop.vue'
import FilePreviewerToolbar from './file-preview/FilePreviewerToolbar.vue'
import NonPdfPreviewPane from './file-preview/NonPdfPreviewPane.vue'
import { useAnnotationOverlayHost } from '../composables/useAnnotationOverlayHost'
import { useFilePreviewLoader } from '../composables/useFilePreviewLoader'
import { useFilePreviewZoom } from '../composables/useFilePreviewZoom'
import { useLinkJumpNavigation } from '../composables/useLinkJumpNavigation'
import { usePdfPageNavigation } from '../composables/usePdfPageNavigation'
import { usePdfResizeObserver } from '../composables/usePdfResizeObserver'
import { usePdfStageRenderer } from '../composables/usePdfStageRenderer'
import { usePdfTouchZoom } from '../composables/usePdfTouchZoom'
import { useStylusSettings } from '../composables/useStylusSettings'
import { parsePageOrder } from '../utils/page-order'
import type { SheetAnnotation } from '../types/annotation'
import type { Bookmark } from '../types/song'
import type { LinkTargetPickRequest, LinkTargetPickResult } from '../utils/annotationLinks'
import type { MusicFontId } from '../utils/musicFont'
import type { EditorTool, EditorToolStyle } from '../composables/useAnnotationEditor'
import { defaultFileBinaryCache, type FileBinaryCache } from '../utils/file-cache'
import { hydratePdfCropCache, type NormalizedCropBox } from '../utils/pdfCrop'
import { precomputeSongThumbnailsInIdle } from '../utils/pdf-thumbnail-cache'
import {
	getEffectiveStageBackground,
	getScoreFilterCss,
	isNightScoreMode,
	sanitizeScoreBrightness,
	SCORE_BRIGHTNESS_MAX,
	type ScoreColorMode,
} from '../utils/performance-settings'
import {
	type DoublePageTurnMode,
	getDoubleSpreadForPage,
	getInitialDoubleSpread,
	getInterleavedStartDoubleSpread,
	getLastDoubleSpread,
} from '../utils/page-turn'

const props = withDefaults(
	defineProps<{
		filePath: string
		fileName?: string
		showExternalButton?: boolean
		hideToolbar?: boolean
		targetPage?: number
		pageOrder?: string | null
		annotations?: SheetAnnotation[]
		showAnnotations?: boolean
		editableAnnotations?: boolean
		stylusQuickDraw?: boolean
		activeAnnotationTool?: EditorTool
		annotationToolStyle?: EditorToolStyle
		selectedAnnotationUuid?: string | null
		selectedAnnotationUuids?: string[]
		musicFont?: MusicFontId
		bookmarks?: Bookmark[]
		pickingLinkTarget?: boolean
		binaryCache?: FileBinaryCache
		initialPageLayout?: 'continuous' | 'single' | 'double' | 'auto'
		initialDoublePageTurnMode?: DoublePageTurnMode
		initialZoomMode?: 'fit-width' | 'fit-page' | 'custom'
		startAtEnd?: boolean
		noPadding?: boolean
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
	}>(),
	{
		fileName: undefined,
		showExternalButton: true,
		hideToolbar: false,
		targetPage: undefined,
		pageOrder: undefined,
		annotations: () => [],
		showAnnotations: true,
		editableAnnotations: false,
		stylusQuickDraw: false,
		activeAnnotationTool: 'select',
		annotationToolStyle: undefined,
		selectedAnnotationUuid: null,
		selectedAnnotationUuids: () => [],
		musicFont: 'bravura',
		bookmarks: () => [],
		pickingLinkTarget: false,
		binaryCache: () => defaultFileBinaryCache,
		initialPageLayout: 'continuous',
		initialDoublePageTurnMode: 'half',
		initialZoomMode: 'fit-page',
		startAtEnd: false,
		noPadding: false,
		nextFilePath: undefined,
		nextTargetPage: undefined,
		nextPageOrder: undefined,
		interleaveSongs: false,
		interleavedStart: false,
		backgroundColor: '',
		tightCrop: false,
		scoreColorMode: 'normal',
		scoreBrightness: SCORE_BRIGHTNESS_MAX,
		scoreSepia: 0,
		lockZoom: false,
		fileId: undefined,
		initialCropBoxes: null,
		nextFileId: undefined,
		nextInitialCropBoxes: null,
	},
)

const emit = defineEmits<{
	'select-annotation': [uuid: string | null]
	'select-annotations': [uuids: string[]]
	'create-annotation': [draft: Omit<SheetAnnotation, 'songId' | 'fileId' | 'uuid'> & { uuid?: string }]
	'update-annotation': [before: SheetAnnotation, after: SheetAnnotation]
	'batch-update-annotations': [pairs: Array<{ before: SheetAnnotation; after: SheetAnnotation }>]
	'delete-annotation': [annotation: SheetAnnotation]
	'start-pick-link-target': [req: LinkTargetPickRequest]
	'complete-pick-link-target': [res: LinkTargetPickResult]
	'open-link-picker': [req: LinkTargetPickRequest]
}>()

const pdfContainer = ref<HTMLElement>()
const pdfStage = ref<HTMLElement>()
const loadedPdf = shallowRef<any>(null)
const totalPages = ref(1)
const currentPage = ref(1)

const previewFileKind = computed(() => classifyPreviewFileKind(props.filePath, props.fileName))
const isPdfFile = computed(() => previewFileKind.value === 'pdf')
const isImageFile = computed(() => previewFileKind.value === 'image')

const {
	zoomMode,
	customScale,
	effectiveScale,
	rotation,
	imageScale,
	zoomSelectValue,
	isCustomZoom,
	imageStyle,
	setZoomMode,
	setZoomValue,
	onZoomSelect,
	zoomIn,
	zoomOut,
	rotateClockwise,
} = useFilePreviewZoom({
	initialZoomMode: props.initialZoomMode,
	pdfContainer,
	isPdfFile,
	isImageFile,
	onResetPan: () => resetPan(),
	onRerender: () => renderCurrentView(),
})

const {
	activeBeacon: linkBeacon,
	jumpBackEntry,
	jumpFromLink,
	jumpBack,
} = useLinkJumpNavigation({
	goToPage: (page) => goToPage(page),
})

const {
	showAnnotationsState,
	toggleAnnotations,
	mountAnnotationOverlay,
	unmountAnnotationOverlay,
	unmountAnnotationOverlays,
} = useAnnotationOverlayHost({
	pdfContainer,
	totalPages,
	annotations: computed(() => props.annotations),
	showAnnotations: computed(() => props.showAnnotations),
	editableAnnotations: computed(() => props.editableAnnotations),
	stylusQuickDraw: computed(() => props.stylusQuickDraw),
	activeAnnotationTool: computed(() => props.activeAnnotationTool),
	annotationToolStyle: computed(() => props.annotationToolStyle),
	selectedAnnotationUuid: computed(() => props.selectedAnnotationUuid),
	selectedAnnotationUuids: computed(() => props.selectedAnnotationUuids),
	musicFont: computed(() => props.musicFont),
	bookmarks: computed(() => props.bookmarks),
	linkBeacon,
	pickingLinkTarget: computed(() => props.pickingLinkTarget),
	nightMode: computed(() => isNightScoreMode(props.scoreColorMode)),
	canRefresh: () => !getRenderedFilePath() || getRenderedFilePath() === props.filePath,
	onJumpToPage: jumpFromLink,
	onStartPickLinkTarget: (req) => emit('start-pick-link-target', req),
	onCompletePickLinkTarget: (res) => emit('complete-pick-link-target', res),
	onOpenLinkPicker: (req) => emit('open-link-picker', req),
	onSelect: (uuid) => emit('select-annotation', uuid),
	onSelectMany: (uuids) => emit('select-annotations', uuids),
	onCreate: (draft) => emit('create-annotation', draft),
	onUpdate: (before, after) => emit('update-annotation', before, after),
	onBatchUpdate: (pairs) => emit('batch-update-annotations', pairs),
	onDelete: (ann) => emit('delete-annotation', ann),
})

const {
	autoLayout,
	pageLayout,
	doublePageTurnMode,
	doubleSpread,
	canInterleaveWithNext,
	effectiveDoubleTotalPages,
	nextSongInterleaveSlot,
	isShowingNextSongFirstPage,
	currentPageDisplay,
	canGoPrev,
	canGoNext,
	hasResponsiveLayoutChanged,
	resolveAutoLayoutForPage,
	prevPage,
	nextPage,
	goToPage,
	setPageLayout,
	setAutoLayout,
	setDoublePageTurnMode,
} = usePdfPageNavigation({
	pdfContainer,
	loadedPdf,
	totalPages,
	currentPage,
	rotation,
	pageOrder: computed(() => props.pageOrder),
	initialPageLayout: props.initialPageLayout,
	initialDoublePageTurnMode: props.initialDoublePageTurnMode,
	interleaveSongs: computed(() => props.interleaveSongs),
	interleavedStart: computed(() => props.interleavedStart),
	nextFilePath: computed(() => props.nextFilePath),
	onRerender: () => renderCurrentView(),
})

function openInExternalViewer() {
	if (!props.filePath) return
	openFileExternally(props.filePath)
}

let cancelIdleThumbPrecompute: (() => void) | null = null

function stopIdleThumbPrecompute() {
	if (cancelIdleThumbPrecompute) {
		cancelIdleThumbPrecompute()
		cancelIdleThumbPrecompute = null
	}
}

const {
	cleanupObserver,
	cancelIdleCropPrefetch,
	getRenderedFilePath,
	clearRenderedStages,
	renderPageThumbnail,
	renderCurrentView,
	renderedPageCache,
} = usePdfStageRenderer({
	pdfContainer,
	pdfStage,
	loadedPdf,
	currentPage,
	rotation,
	autoLayout,
	pageLayout,
	doublePageTurnMode,
	doubleSpread,
	effectiveDoubleTotalPages,
	canInterleaveWithNext,
	zoomMode,
	customScale,
	effectiveScale,
	getFilePath: () => props.filePath,
	getNextFilePath: () => props.nextFilePath,
	getPageOrder: () => props.pageOrder,
	getNextPageOrder: () => props.nextPageOrder,
	getNextTargetPage: () => props.nextTargetPage,
	getNoPadding: () => props.noPadding,
	getTightCrop: () => props.tightCrop,
	getStartAtEnd: () => props.startAtEnd,
	getFileId: () => props.fileId,
	getNextFileId: () => props.nextFileId,
	resolveAutoLayoutForPage,
	getCachedPdfDoc: (path) => getCachedPdfDoc(path),
	cachePdfDoc: (path, doc) => cachePdfDoc(path, doc),
	fetchBinaryForNextFile: (path) => fetchBinaryData(path),
	mountAnnotationOverlay,
	unmountAnnotationOverlay,
	unmountAnnotationOverlays,
	onAfterSwap: () => {
		if (zoomMode.value === 'custom') {
			syncObservedSize()
		}
	},
	onIdleAfterPreload: ({ pdf, filePath, orderedPages, currentPage: pageNum, isStale }) => {
		scheduleNextPdfPrewarm()
		stopIdleThumbPrecompute()
		cancelIdleThumbPrecompute = precomputeSongThumbnailsInIdle({
			pdf,
			fileKey: filePath,
			fileId: props.fileId,
			orderedPages,
			currentLogicalPage: pageNum,
			isStale,
		})
	},
})

const {
	docxBinary,
	xlsxSheets,
	textContent,
	notationBinary,
	midiBinary,
	isLoading,
	isTransitionLoading,
	errorMessage,
	fileSizeBytes,
	pageResolutions,
	getCachedPdfDoc,
	cachePdfDoc,
	fetchBinaryData,
	scheduleNextPdfPrewarm,
	loadAndRenderFile,
	disposeLoader,
} = useFilePreviewLoader({
	getFilePath: () => props.filePath,
	getNextFilePath: () => props.nextFilePath,
	getBinaryCache: () => props.binaryCache,
	getPageOrder: () => props.pageOrder,
	getInitialPageLayout: () => props.initialPageLayout,
	getStartAtEnd: () => props.startAtEnd,
	getTargetPage: () => props.targetPage,
	getInterleavedStart: () => props.interleavedStart,
	deferNextPdfPrewarm: true,
	previewFileKind,
	pdfStage,
	loadedPdf,
	totalPages,
	currentPage,
	rotation,
	autoLayout,
	pageLayout,
	doublePageTurnMode,
	doubleSpread,
	effectiveDoubleTotalPages,
	resolveAutoLayoutForPage,
	clearRenderedStages,
	renderCurrentView,
	resetPan: () => resetPan(),
	syncObservedSize: () => syncObservedSize(),
})

function handleImageError() {
	errorMessage.value = t('sheetmusic', 'Missing file: The file does not exist on the file system.')
}

function handleDocxRenderError() {
	errorMessage.value = t('sheetmusic', 'Could not load the selected file.')
}

const { syncObservedSize } = usePdfResizeObserver({
	containerRef: pdfContainer,
	shouldRerenderOnResize: () => {
		if (isZoomActive()) return false
		if (zoomMode.value === 'fit-width' || zoomMode.value === 'fit-page') return true
		return autoLayout.value && hasResponsiveLayoutChanged()
	},
	canRerender: () => Boolean(loadedPdf.value),
	onRerender: () => {
		renderCurrentView()
	},
})

onUnmounted(() => {
	stopIdleThumbPrecompute()
	cancelIdleCropPrefetch()
	unmountAnnotationOverlays()
	cleanupObserver()
	renderedPageCache.clear()
	releaseChildCanvases(pdfStage.value)
	disposeLoader()
})

watch(() => [props.filePath, props.fileName] as const, loadAndRenderFile, { immediate: true })

watch(
	() => [props.filePath, props.initialCropBoxes] as const,
	([filePath, boxes]) => {
		if (filePath && boxes) {
			hydratePdfCropCache(filePath, boxes)
		}
	},
	{ immediate: true },
)

watch(
	() => [props.nextFilePath, props.nextInitialCropBoxes] as const,
	([filePath, boxes]) => {
		if (filePath && boxes) {
			hydratePdfCropCache(filePath, boxes)
		}
	},
	{ immediate: true },
)

watch(
	() => props.tightCrop,
	() => {
		if (loadedPdf.value && getRenderedFilePath() === props.filePath) {
			renderCurrentView()
		}
	},
)

watch(
	() => props.pageOrder,
	() => {
		if (loadedPdf.value && getRenderedFilePath() === props.filePath) {
			const ordered = parsePageOrder(props.pageOrder, loadedPdf.value.numPages)
			totalPages.value = ordered.length
			currentPage.value = props.startAtEnd && totalPages.value > 0
				? totalPages.value
				: (props.targetPage && props.targetPage >= 1 ? Math.min(props.targetPage, totalPages.value) : 1)
			if (props.startAtEnd) {
				doubleSpread.value = getLastDoubleSpread(effectiveDoubleTotalPages.value, doublePageTurnMode.value)
			} else if (props.interleavedStart) {
				doubleSpread.value = getInterleavedStartDoubleSpread(effectiveDoubleTotalPages.value, doublePageTurnMode.value)
			} else {
				doubleSpread.value = effectiveDoubleTotalPages.value > 1
					? getDoubleSpreadForPage(currentPage.value, effectiveDoubleTotalPages.value, doublePageTurnMode.value)
					: getInitialDoubleSpread(effectiveDoubleTotalPages.value)
			}
			renderCurrentView()
		}
	},
)

watch(
	() => props.interleaveSongs,
	() => {
		if (loadedPdf.value && getRenderedFilePath() === props.filePath && pageLayout.value === 'double') {
			const [left, right] = doubleSpread.value
			const maxPage = effectiveDoubleTotalPages.value
			if (left > maxPage || (right !== null && right > maxPage)) {
				doubleSpread.value = getLastDoubleSpread(maxPage, doublePageTurnMode.value)
			} else if (right === null && left === totalPages.value && maxPage > totalPages.value) {
				doubleSpread.value = [left, totalPages.value + 1]
			}
			renderCurrentView()
		}
	},
)

watch(
	() => props.targetPage,
	(newPage) => {
		if (loadedPdf.value && getRenderedFilePath() === props.filePath && newPage && newPage >= 1) {
			goToPage(newPage)
		}
	},
)

watch(
	() => props.startAtEnd,
	(atEnd) => {
		if (atEnd && loadedPdf.value && getRenderedFilePath() === props.filePath && totalPages.value > 0) {
			if (pageLayout.value === 'double') {
				currentPage.value = totalPages.value
				doubleSpread.value = getLastDoubleSpread(effectiveDoubleTotalPages.value, doublePageTurnMode.value)
				renderCurrentView()
			} else {
				goToPage(totalPages.value)
			}
		}
	},
)

watch(
	() => props.nextFilePath,
	() => {
		if (loadedPdf.value && getRenderedFilePath() === props.filePath) {
			scheduleNextPdfPrewarm()
		}
	},
)

const { settings: stylusSettings } = useStylusSettings()

const { wasRecentlyPinching, wasRecentlyDragging, isZoomActive, resetPan } = usePdfTouchZoom({
	containerRef: pdfContainer,
	stageRef: pdfStage,
	getCurrentScale: () => effectiveScale.value,
	isEnabled: () => !props.lockZoom && isPdfFile.value && !isLoading.value && !errorMessage.value,
	isAnnotating: () => props.editableAnnotations,
	isTouchZoomLocked: () => stylusSettings.value.lockTouchZoomWhileAnnotating,
	onCommitZoom: async (scale, onBeforeSwap) => {
		zoomMode.value = 'custom'
		customScale.value = scale
		return renderCurrentView(onBeforeSwap)
	},
})

function canPanHorizontally(): boolean {
	const el = pdfContainer.value
	return Boolean(el && el.scrollWidth > el.clientWidth + 2)
}

function getScrollContainer(): HTMLElement | null {
	return pdfContainer.value
}

defineExpose({
	openInExternalViewer,
	goToPage,
	renderPageThumbnail,
	prevPage,
	nextPage,
	setPageLayout,
	setAutoLayout,
	setDoublePageTurnMode,
	setZoomMode,
	wasRecentlyPinching,
	wasRecentlyDragging,
	canPanHorizontally,
	getScrollContainer,
	getCachedPdfDoc,
	currentPage,
	totalPages,
	currentPageDisplay,
	pageLayout,
	autoLayout,
	doublePageTurnMode,
	doubleSpread,
	zoomMode,
	effectiveScale,
	zoomIn,
	zoomOut,
	setZoomValue,
	canGoPrev,
	canGoNext,
	nextSongInterleaveSlot,
	isShowingNextSongFirstPage,
	fileSizeBytes,
	pageResolutions,
	showAnnotationsState,
	toggleAnnotations,
})

const effectiveStageBackground = computed(() =>
	getEffectiveStageBackground(props.backgroundColor, props.scoreColorMode, props.scoreSepia),
)

const scoreStageStyle = computed<Record<string, string>>(() => {
	const style: Record<string, string> = {}
	if (effectiveStageBackground.value) {
		style.backgroundColor = effectiveStageBackground.value
	}
	const filterCss = getScoreFilterCss(props.scoreColorMode, props.scoreBrightness, props.scoreSepia)
	if (filterCss) {
		style['--sheetmusic-score-filter'] = filterCss
	}
	const brightness = sanitizeScoreBrightness(props.scoreBrightness)
	if (brightness < SCORE_BRIGHTNESS_MAX) {
		style['--sheetmusic-annotation-filter'] = `brightness(${(brightness / 100).toFixed(2)})`
	}
	return style
})
</script>

<template>
	<div :class="$style.wrapper">
		<div v-if="isLoading" :class="$style.loading">
			<NcLoadingIcon :size="32" :name="t('sheetmusic', 'Loading file...')" />
		</div>

		<div
			v-if="isTransitionLoading && !isLoading"
			:class="$style.transitionLoading"
			role="status"
			aria-live="polite"
			data-test="file-preview-transition-loading">
			<NcLoadingIcon :size="24" :name="t('sheetmusic', 'Loading file...')" />
		</div>

		<p v-if="errorMessage" :class="$style.error" role="alert">
			{{ errorMessage }}
		</p>

		<div
			v-show="!isLoading && !errorMessage && isPdfFile"
			ref="pdfContainer"
			:style="scoreStageStyle"
			:data-score-color-mode="scoreColorMode"
			:data-score-brightness="scoreBrightness"
			:data-score-sepia="scoreSepia"
			data-test="pdf-viewer-container"
			:class="[$style.pdfContainer, !editableAnnotations && $style.pdfContainerGrabbable]">
			<div
				ref="pdfStage"
				:class="[$style.pdfStage, $style[`layout-${pageLayout}`], noPadding && $style.noPadding]" />
		</div>

		<NonPdfPreviewPane
			v-if="!isLoading && !errorMessage && !isPdfFile"
			:kind="previewFileKind"
			:file-path="filePath"
			:file-name="fileName"
			:image-style="imageStyle"
			:stage-style="scoreStageStyle"
			:score-color-mode="scoreColorMode"
			:score-brightness="scoreBrightness"
			:score-sepia="scoreSepia"
			:docx-binary="docxBinary"
			:xlsx-sheets="xlsxSheets"
			:text-content="textContent"
			:notation-binary="notationBinary"
			:midi-binary="midiBinary"
			:file-size-bytes="fileSizeBytes"
			:show-external-button="showExternalButton"
			@image-error="handleImageError"
			@docx-error="handleDocxRenderError"
			@open-external="openInExternalViewer" />

		<!-- Floating Jump-Back Chip after clicking a page link -->
		<button
			v-if="jumpBackEntry && !isLoading && isPdfFile"
			type="button"
			:class="$style.linkJumpBackChip"
			:aria-label="t('sheetmusic', 'Return to page {page}', { page: jumpBackEntry.returnPage })"
			data-test="link-jump-back-button"
			@click.stop="jumpBack">
			<ArrowULeftTopIcon :size="16" />
			<span>{{ t('sheetmusic', 'Return to p. {page}', { page: jumpBackEntry.returnPage }) }}</span>
		</button>

		<!-- PDF / Image Viewer Toolbar -->
		<FilePreviewerToolbar
			v-if="!hideToolbar && !isLoading && !errorMessage && (isPdfFile || isImageFile)"
			:is-pdf="isPdfFile"
			:current-page="currentPage"
			:total-pages="totalPages"
			:current-page-display="currentPageDisplay"
			:page-layout="pageLayout"
			:double-page-turn-mode="doublePageTurnMode"
			:can-go-prev="canGoPrev"
			:can-go-next="canGoNext"
			:zoom-select-value="zoomSelectValue"
			:is-custom-zoom="isCustomZoom"
			:display-scale="isImageFile ? imageScale : effectiveScale"
			:show-external-button="showExternalButton"
			:show-annotations="showAnnotationsState"
			@previous-page="prevPage"
			@next-page="nextPage"
			@page-layout="setPageLayout"
			@double-page-turn-mode="setDoublePageTurnMode"
			@zoom-select="onZoomSelect"
			@zoom-in="zoomIn"
			@zoom-out="zoomOut"
			@fit-width="setZoomMode('fit-width')"
			@rotate="rotateClockwise"
			@open-external="openInExternalViewer"
			@toggle-annotations="toggleAnnotations" />
	</div>
</template>

<style module>
.wrapper {
	position: relative;
	display: flex;
	flex-direction: column;
	width: 100%;
	height: 100%;
	flex: 1;
	min-height: 0;
}

button[type='button'].linkJumpBackChip {
	position: absolute;
	left: 50%;
	bottom: 64px;
	transform: translateX(-50%);
	z-index: 25;
	display: inline-flex;
	align-items: center;
	gap: 6px;
	margin: 0;
	padding: 6px 14px;
	border: 1px solid var(--color-primary-element);
	border-radius: 999px;
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.85rem;
	font-weight: 600;
	box-shadow: 0 4px 14px rgba(0, 0, 0, 0.22);
	cursor: pointer;
}

button[type='button'].linkJumpBackChip:hover {
	background: var(--color-primary-element);
	color: var(--color-primary-element-text, var(--color-primary-text));
}

.loading {
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 48px;
}

.transitionLoading {
	position: absolute;
	top: 50%;
	left: 50%;
	transform: translate(-50%, -50%);
	z-index: 20;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 12px 16px;
	border-radius: 999px;
	background: rgba(15, 23, 42, 0.72);
	color: white;
	box-shadow: 0 6px 20px rgba(0, 0, 0, 0.28);
	pointer-events: none;
}

.error {
	margin: 16px;
	padding: 14px 16px;
	border: 1px solid var(--color-element-error, var(--color-error-text));
	border-left-width: 4px;
	border-radius: var(--border-radius-large, 8px);
	background-color: var(--color-background-hover);
	color: var(--color-main-text);
}

.pdfContainer {
	display: flex;
	overflow: auto;
	flex: 1;
	min-height: 0;
	width: 100%;
	box-sizing: border-box;
	background-color: var(--color-background-dark);
	touch-action: pan-x pan-y;
	-webkit-overflow-scrolling: touch;
}

.pdfContainerGrabbable {
	cursor: grab;
}

:global(html:not(.sheetmusic-panning)) .pdfContainer:global(.sheetmusic-pan-ready),
:global(html:not(.sheetmusic-panning)) .pdfContainer:global(.sheetmusic-pan-ready) * {
	cursor: grab !important;
}

:global(html.sheetmusic-panning),
:global(html.sheetmusic-panning *) {
	cursor: grabbing !important;
}

.pdfStage {
	display: flex;
	flex-direction: column;
	align-items: center;
	flex-shrink: 0;
	gap: 16px;
	padding: 24px;
	min-width: 100%;
	width: max-content;
	margin: auto;
	box-sizing: border-box;
}

.pdfStage :global(canvas) {
	filter: var(--sheetmusic-score-filter, none);
	transition: filter 0.15s ease;
}

.pdfStage :global(.sheetmusic-annotation-item) {
	filter: var(--sheetmusic-annotation-filter, none);
	transition: filter 0.15s ease;
}

.pdfStage.layout-double {
	flex-direction: row;
	flex-wrap: nowrap;
	align-items: center;
	justify-content: center;
}

.pdfStage.noPadding {
	padding: 0;
	gap: 4px;
}

.pdfStage.noPadding.layout-single {
	justify-content: center;
}
</style>
