<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, shallowRef, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import { loadPdfJsDocument, releaseChildCanvases } from '../utils/pdfjs'
import { createPdfDocCache, scheduleIdleTask } from '../utils/pdf-doc-cache'
import { isPdfFile as checkIsPdfFile, openFileExternally } from '../utils/file'
import { classifyPreviewFileKind, requiresBinaryPreload } from '../utils/file-preview-kind'
import ArrowULeftTopIcon from 'vue-material-design-icons/ArrowULeftTop.vue'
import FilePreviewerToolbar from './file-preview/FilePreviewerToolbar.vue'
import NonPdfPreviewPane from './file-preview/NonPdfPreviewPane.vue'
import type { XlsxSheet } from './file-preview/XlsxPreviewPane.vue'
import { useAnnotationOverlayHost } from '../composables/useAnnotationOverlayHost'
import { useFilePreviewZoom } from '../composables/useFilePreviewZoom'
import { useLinkJumpNavigation } from '../composables/useLinkJumpNavigation'
import { usePdfPageNavigation } from '../composables/usePdfPageNavigation'
import { usePdfResizeObserver } from '../composables/usePdfResizeObserver'
import { usePdfStageRenderer } from '../composables/usePdfStageRenderer'
import { usePdfTouchZoom } from '../composables/usePdfTouchZoom'
import { useStylusSettings } from '../composables/useStylusSettings'
import { fetchCachedBinaryFile, preloadCachedBinaryFile } from '../utils/file-binary'
import { inspectPdfDocumentResolutions, type PdfPageResolutionSummary } from './song-pdf/pdf-enhance-engine'
import { parsePageOrder } from '../utils/page-order'
import type { SheetAnnotation } from '../types/annotation'
import type { Bookmark } from '../types/song'
import type { LinkTargetPickRequest, LinkTargetPickResult } from '../utils/annotationLinks'
import type { MusicFontId } from '../utils/musicFont'
import type { EditorTool, EditorToolStyle } from '../composables/useAnnotationEditor'
import { defaultFileBinaryCache, type FileBinaryCache } from '../utils/file-cache'
import { hydratePdfCropCache, type NormalizedCropBox } from '../utils/pdfCrop'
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
const docxBinary = shallowRef<Uint8Array | null>(null)
const xlsxSheets = ref<XlsxSheet[]>([])
const textContent = ref('')
const notationBinary = shallowRef<Uint8Array | null>(null)
const midiBinary = shallowRef<Uint8Array | null>(null)
const isLoading = ref(false)
const isTransitionLoading = ref(false)
const errorMessage = ref('')
let currentLoadId = 0
let transitionSpinnerTimer: ReturnType<typeof setTimeout> | null = null
let nextPdfPrewarmCancel: (() => void) | null = null
let isUnmounted = false

const TRANSITION_SPINNER_DELAY_MS = 180
const pdfDocCache = createPdfDocCache(3)

const loadedPdf = shallowRef<any>(null)
const totalPages = ref(1)
const currentPage = ref(1)
const fileSizeBytes = ref<number | null>(null)
const pageResolutions = ref<PdfPageResolutionSummary[]>([])

function clearTransitionSpinnerTimer() {
	if (transitionSpinnerTimer) {
		clearTimeout(transitionSpinnerTimer)
		transitionSpinnerTimer = null
	}
}

function cancelNextPdfPrewarm() {
	if (nextPdfPrewarmCancel) {
		nextPdfPrewarmCancel()
		nextPdfPrewarmCancel = null
	}
}

function cachePdfDoc(path: string, doc: any) {
	pdfDocCache.set(path, doc, [props.filePath, props.nextFilePath])
}

function scheduleNextPdfPrewarm() {
	cancelNextPdfPrewarm()
	const nextPath = props.nextFilePath
	if (!nextPath || !checkIsPdfFile(nextPath.split('?')[0].toLowerCase()) || pdfDocCache.has(nextPath)) {
		return
	}
	nextPdfPrewarmCancel = scheduleIdleTask(() => {
		nextPdfPrewarmCancel = null
		void (async () => {
			if (isUnmounted || props.nextFilePath !== nextPath || pdfDocCache.has(nextPath)) return
			const bytes = await preloadCachedBinaryFile(nextPath, {
				cache: props.binaryCache ?? defaultFileBinaryCache,
				requirePdfHeader: true,
			})
			if (!bytes || isUnmounted || props.nextFilePath !== nextPath || pdfDocCache.has(nextPath)) return
			try {
				const doc = await loadPdfJsDocument(bytes.slice())
				cachePdfDoc(nextPath, doc)
			} catch {
				// Best-effort background pre-warm
			}
		})()
	})
}

const previewFileKind = computed(() => classifyPreviewFileKind(props.filePath, props.fileName))
const isPdfFile = computed(() => previewFileKind.value === 'pdf')
const isImageFile = computed(() => previewFileKind.value === 'image')
const isDocxFile = computed(() => previewFileKind.value === 'docx')
const isXlsxFile = computed(() => previewFileKind.value === 'xlsx')
const isTextScoreFile = computed(() => previewFileKind.value === 'text')
const isNotationFile = computed(() => previewFileKind.value === 'notation')
const isMidiFile = computed(() => previewFileKind.value === 'midi')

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

async function fetchBinaryData(cacheKey: string, loadId: number): Promise<Uint8Array | null> {
	return fetchCachedBinaryFile(cacheKey, {
		cache: props.binaryCache ?? defaultFileBinaryCache,
		isStale: () => loadId !== currentLoadId,
	})
}

const {
	cleanupObserver,
	cancelIdleCropPrefetch,
	getRenderedFilePath,
	clearRenderedStages,
	renderPageThumbnail,
	renderCurrentView,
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
	getCachedPdfDoc: (path) => pdfDocCache.get(path),
	cachePdfDoc,
	fetchBinaryForNextFile: (path) => fetchBinaryData(path, currentLoadId),
	mountAnnotationOverlay,
	unmountAnnotationOverlay,
	unmountAnnotationOverlays,
})

function hasRenderedPdfStage(): boolean {
	return Boolean(pdfStage.value && pdfStage.value.childElementCount > 0 && !errorMessage.value)
}

async function loadAndRenderFile() {
	const loadId = ++currentLoadId
	const targetFilePath = props.filePath
	clearTransitionSpinnerTimer()
	cancelNextPdfPrewarm()

	const preservePreviousPdfStage = Boolean(targetFilePath) && isPdfFile.value && hasRenderedPdfStage()

	if (!preservePreviousPdfStage) {
		errorMessage.value = ''
		loadedPdf.value = null
		totalPages.value = 1
		currentPage.value = 1
		rotation.value = 0
		fileSizeBytes.value = null
		pageResolutions.value = []
		docxBinary.value = null
		xlsxSheets.value = []
		textContent.value = ''
		notationBinary.value = null
		midiBinary.value = null

		await nextTick()
		if (loadId !== currentLoadId) return
		clearRenderedStages()
	}

	if (!targetFilePath) {
		isLoading.value = false
		isTransitionLoading.value = false
		errorMessage.value = t('sheetmusic', 'Missing file: The file does not exist on the file system.')
		return
	}

	if (!requiresBinaryPreload(previewFileKind.value)) {
		isLoading.value = false
		isTransitionLoading.value = false
		return
	}

	if (preservePreviousPdfStage) {
		isTransitionLoading.value = false
		transitionSpinnerTimer = setTimeout(() => {
			if (loadId === currentLoadId) {
				isTransitionLoading.value = true
			}
		}, TRANSITION_SPINNER_DELAY_MS)
	} else {
		isLoading.value = true
	}

	try {
		if (!isPdfFile.value) {
			const binaryData = await fetchBinaryData(targetFilePath, loadId)
			if (loadId !== currentLoadId) return

			fileSizeBytes.value = typeof binaryData?.byteLength === 'number' ? binaryData.byteLength : null

			if (isDocxFile.value) {
				if (!binaryData) {
					errorMessage.value = t('sheetmusic', 'Failed to load document.')
					return
				}
				docxBinary.value = binaryData
				return
			}

			if (isXlsxFile.value) {
				if (!binaryData) {
					errorMessage.value = t('sheetmusic', 'Failed to load spreadsheet.')
					return
				}
				const XLSX = await import('xlsx')
				if (loadId !== currentLoadId) return
				const workbook = XLSX.read(binaryData, { type: 'array' })
				xlsxSheets.value = workbook.SheetNames.map((name) => ({
					name,
					html: XLSX.utils.sheet_to_html(workbook.Sheets[name], { editable: false }),
				}))
				return
			}

			if (isTextScoreFile.value) {
				if (!binaryData) {
					errorMessage.value = t('sheetmusic', 'Failed to load lead sheet.')
					return
				}
				textContent.value = new TextDecoder('utf-8').decode(binaryData)
				return
			}

			if (isNotationFile.value) {
				if (!binaryData) {
					errorMessage.value = t('sheetmusic', 'Failed to load notation file.')
					return
				}
				notationBinary.value = binaryData
				return
			}

			if (isMidiFile.value) {
				if (!binaryData) {
					errorMessage.value = t('sheetmusic', 'Failed to load MIDI file.')
					return
				}
				midiBinary.value = binaryData
				return
			}
		}

		const cache = props.binaryCache ?? defaultFileBinaryCache
		let pdf = pdfDocCache.get(targetFilePath)
		let binaryData: Uint8Array | null = cache.get(targetFilePath)

		if (!pdf) {
			binaryData = await fetchBinaryData(targetFilePath, loadId)
			if (loadId !== currentLoadId) return
			pdf = await loadPdfJsDocument(binaryData ? binaryData.slice() : binaryData)
			if (loadId !== currentLoadId) {
				cachePdfDoc(targetFilePath, pdf)
				return
			}
			cachePdfDoc(targetFilePath, pdf)
		}

		fileSizeBytes.value = typeof binaryData?.byteLength === 'number' ? binaryData.byteLength : null
		errorMessage.value = ''
		rotation.value = 0
		pageResolutions.value = []
		loadedPdf.value = pdf
		const ordered = parsePageOrder(props.pageOrder, pdf.numPages)
		totalPages.value = ordered.length

		if (props.startAtEnd && totalPages.value > 0) {
			currentPage.value = totalPages.value
		} else {
			currentPage.value = props.targetPage && props.targetPage >= 1
				? Math.min(props.targetPage, totalPages.value)
				: 1
		}

		if (!preservePreviousPdfStage) {
			isLoading.value = false
			await nextTick()
			if (loadId !== currentLoadId) return
			syncObservedSize()
		}

		// If the document is large (>30 pages) and caller didn't specify a paged/auto layout, default to single page
		if (pdf.numPages > 30 && props.initialPageLayout === 'continuous') {
			pageLayout.value = 'single'
		} else if (autoLayout.value) {
			pageLayout.value = await resolveAutoLayoutForPage(currentPage.value)
			if (loadId !== currentLoadId) return
		}

		if (props.startAtEnd) {
			doubleSpread.value = getLastDoubleSpread(effectiveDoubleTotalPages.value, doublePageTurnMode.value)
		} else if (props.interleavedStart) {
			doubleSpread.value = getInterleavedStartDoubleSpread(effectiveDoubleTotalPages.value, doublePageTurnMode.value)
		} else {
			doubleSpread.value = effectiveDoubleTotalPages.value > 1
				? getDoubleSpreadForPage(currentPage.value, effectiveDoubleTotalPages.value, doublePageTurnMode.value)
				: getInitialDoubleSpread(effectiveDoubleTotalPages.value)
		}

		await renderCurrentView(() => resetPan())
		if (loadId !== currentLoadId) return

		// Collect page resolution summaries in the background so initial page paint is never delayed
		void inspectPdfDocumentResolutions(pdf, 25)
			.then((summaries) => {
				if (loadId === currentLoadId && loadedPdf.value === pdf) {
					pageResolutions.value = summaries
				}
			})
			.catch(() => {
				// Ignore resolution inspection errors on mock or malformed PDFs
			})

		scheduleNextPdfPrewarm()
	} catch (error: any) {
		console.error('Failed to load or render PDF:', error)
		if (loadId === currentLoadId) {
			if (preservePreviousPdfStage) {
				loadedPdf.value = null
				clearRenderedStages()
			}
			const status = error?.response?.status ?? error?.status
			if (status === 404) {
				errorMessage.value = t('sheetmusic', 'Missing file: The file does not exist on the file system.')
			} else {
				errorMessage.value = t('sheetmusic', 'Could not load the selected file.')
			}
		}
	} finally {
		if (loadId === currentLoadId) {
			clearTransitionSpinnerTimer()
			isLoading.value = false
			isTransitionLoading.value = false
		}
	}
}

function handleImageError() {
	errorMessage.value = t('sheetmusic', 'Missing file: The file does not exist on the file system.')
}

function handleDocxRenderError() {
	errorMessage.value = t('sheetmusic', 'Could not load the selected file.')
}

const { syncObservedSize } = usePdfResizeObserver({
	containerRef: pdfContainer,
	shouldRerenderOnResize: () => autoLayout.value || zoomMode.value === 'fit-width' || zoomMode.value === 'fit-page',
	canRerender: () => Boolean(loadedPdf.value),
	onRerender: () => {
		renderCurrentView()
	},
})

onUnmounted(() => {
	isUnmounted = true
	clearTransitionSpinnerTimer()
	cancelNextPdfPrewarm()
	cancelIdleCropPrefetch()
	unmountAnnotationOverlays()
	cleanupObserver()
	releaseChildCanvases(pdfStage.value)
	pdfDocCache.destroyAll(loadedPdf.value)
	loadedPdf.value = null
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

const { wasRecentlyPinching, wasRecentlyDragging, resetPan } = usePdfTouchZoom({
	containerRef: pdfContainer,
	stageRef: pdfStage,
	getCurrentScale: () => effectiveScale.value,
	isEnabled: () => !props.lockZoom && isPdfFile.value && !isLoading.value && !errorMessage.value,
	isAnnotating: () => props.editableAnnotations,
	isTouchZoomLocked: () => stylusSettings.value.lockTouchZoomWhileAnnotating,
	onCommitZoom: async (scale, onBeforeSwap) => {
		zoomMode.value = 'custom'
		customScale.value = scale
		await renderCurrentView(onBeforeSwap)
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
	border: 1px solid var(--color-primary-element, #0082c9);
	border-radius: 999px;
	background: var(--color-main-background, #ffffff);
	color: var(--color-main-text, #222222);
	font-size: 0.85rem;
	font-weight: 600;
	box-shadow: 0 4px 14px rgba(0, 0, 0, 0.22);
	cursor: pointer;
}

button[type='button'].linkJumpBackChip:hover {
	background: var(--color-primary-element, #0082c9);
	color: var(--color-primary-text, #ffffff);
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
	color: #ffffff;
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
	background-color: var(--color-background-dark, #f5f5f5);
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
