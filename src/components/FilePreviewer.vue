<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, shallowRef, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import { cleanupPdfJsPage, getEffectivePageRotation, loadPdfJsDocument, releaseCanvas, releaseChildCanvases, renderPdfPageToCanvas } from '../utils/pdfjs'
import { createPdfDocCache, scheduleIdleTask } from '../utils/pdf-doc-cache'
import {
	formatFileSize,
	getFileName,
	getSourceFormatLabel,
	isAudioStreamFile as checkIsAudioFile,
	isChordProOrTextFile as checkIsTextFile,
	isImageFile as checkIsImageFile,
	isMidiFile as checkIsMidiFile,
	isMusicXmlOrAbcFile as checkIsMusicXmlOrAbc,
	isPdfFile as checkIsPdfFile,
	isSourceNotationFile as checkIsSourceFile,
	openFileExternally,
} from '../utils/file'
import DownloadIcon from 'vue-material-design-icons/Download.vue'
import MusicBoxOutlineIcon from 'vue-material-design-icons/MusicBoxOutline.vue'
import OpenInNewIcon from 'vue-material-design-icons/OpenInNew.vue'
import ArrowULeftTopIcon from 'vue-material-design-icons/ArrowULeftTop.vue'
import AudioMidiPreviewPane from './file-preview/AudioMidiPreviewPane.vue'
import ChordProTextPreviewPane from './file-preview/ChordProTextPreviewPane.vue'
import FilePreviewerToolbar from './file-preview/FilePreviewerToolbar.vue'
import MusicXmlAbcPreviewPane from './file-preview/MusicXmlAbcPreviewPane.vue'
import XlsxPreviewPane, { type XlsxSheet } from './file-preview/XlsxPreviewPane.vue'
import { useAnnotationOverlayHost } from '../composables/useAnnotationOverlayHost'
import { useFilePreviewZoom } from '../composables/useFilePreviewZoom'
import { useLinkJumpNavigation } from '../composables/useLinkJumpNavigation'
import { usePdfPageNavigation } from '../composables/usePdfPageNavigation'
import { usePdfResizeObserver } from '../composables/usePdfResizeObserver'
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
import {
	computeDoublePageScale,
	computeFitScale,
	MAX_CUSTOM_SCALE,
	MIN_CUSTOM_SCALE,
	resolvePagesToRender,
} from '../utils/pdf-layout'
import {
	buildCropCacheKey,
	detectPdfPageCropBox,
	FULL_PAGE_CROP,
	getCachedPdfPageCropBox,
	hydratePdfCropCache,
	isCropped,
	scheduleSaveFileCropBox,
	type NormalizedCropBox,
} from '../utils/pdfCrop'
import { observeContinuousPdfPages } from '../utils/pdf-continuous-renderer'
import {
	getEffectiveStageBackground,
	getScoreFilterCss,
	isNightScoreMode,
	sanitizeScoreBrightness,
	SCORE_BRIGHTNESS_MAX,
	type ScoreColorMode,
} from '../utils/performance-settings'
import {
	applyStageLayoutStyles,
	createContinuousPagePlaceholder,
	createDoublePageSlot,
	createPagePlaceholder,
} from '../utils/pdf-stage-dom'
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
const docxContainer = ref<HTMLElement>()
const xlsxSheets = ref<XlsxSheet[]>([])
const textContent = ref('')
const notationBinary = shallowRef<Uint8Array | null>(null)
const midiBinary = shallowRef<Uint8Array | null>(null)
const isLoading = ref(false)
const isTransitionLoading = ref(false)
const errorMessage = ref('')
let currentLoadId = 0
let currentRenderId = 0
let renderedFilePath = ''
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

const fileExtTarget = computed(() => (props.fileName || props.filePath).split('?')[0].toLowerCase())
const isPdfFile = computed(() => checkIsPdfFile(fileExtTarget.value))
const isImageFile = computed(() => checkIsImageFile(fileExtTarget.value))
const isDocxFile = computed(() => fileExtTarget.value.endsWith('.docx'))
const isXlsxFile = computed(() => {
	const path = fileExtTarget.value
	return path.endsWith('.xlsx') || path.endsWith('.xls') || path.endsWith('.csv') || path.endsWith('.ods')
})
const isTextScoreFile = computed(() => checkIsTextFile(fileExtTarget.value))
const isNotationFile = computed(() => checkIsMusicXmlOrAbc(fileExtTarget.value))
const isMidiFile = computed(() => checkIsMidiFile(fileExtTarget.value))
const isAudioFile = computed(() => checkIsAudioFile(fileExtTarget.value))
const isSourceFile = computed(() => checkIsSourceFile(fileExtTarget.value))
const isUnsupportedFile = computed(() =>
	!isPdfFile.value
	&& !isImageFile.value
	&& !isDocxFile.value
	&& !isXlsxFile.value
	&& !isTextScoreFile.value
	&& !isNotationFile.value
	&& !isMidiFile.value
	&& !isAudioFile.value
	&& !isSourceFile.value,
)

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
	canRefresh: () => !renderedFilePath || renderedFilePath === props.filePath,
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

async function renderPageThumbnail(logicalPage: number, canvas: HTMLCanvasElement, targetWidth = 110): Promise<void> {
	const pdf = loadedPdf.value
	if (!pdf) return
	let page: any = null
	try {
		const ordered = parsePageOrder(props.pageOrder, pdf.numPages)
		const idx = Math.min(Math.max(1, logicalPage), ordered.length) - 1
		const physicalPage = ordered[idx] || 1
		page = await pdf.getPage(physicalPage)
		const pageRotation = getEffectivePageRotation(page, rotation.value)
		const baseViewport = page.getViewport({ scale: 1.0, rotation: pageRotation })
		const scale = targetWidth / Math.max(1, baseViewport.width)
		const viewport = page.getViewport({ scale, rotation: pageRotation })
		await renderPdfPageToCanvas(page, canvas, viewport, { applyCssSize: false })
	} catch {
		// Ignore thumbnail render errors
	} finally {
		cleanupPdfJsPage(page)
	}
}

let intersectionObserver: IntersectionObserver | null = null

function cleanupObserver() {
	if (intersectionObserver) {
		intersectionObserver.disconnect()
		intersectionObserver = null
	}
}

let idlePrefetchCancel: (() => void) | null = null

function cancelIdleCropPrefetch() {
	if (idlePrefetchCancel) {
		idlePrefetchCancel()
		idlePrefetchCancel = null
	}
}

function resolvePageCropBox(
	page: any,
	pageRotation: number,
	filePath: string,
	pageNum: number,
	fileId?: number,
): Promise<NormalizedCropBox> {
	return detectPdfPageCropBox(
		page,
		pageRotation,
		buildCropCacheKey(filePath, pageNum, pageRotation),
		{
			fileKey: filePath,
			pageNum,
			onComputed: (box) => scheduleSaveFileCropBox(fileId, pageNum, box),
		},
	)
}

async function renderCurrentView(onBeforeSwap?: () => void) {
	if (!loadedPdf.value || !pdfContainer.value || !pdfStage.value) return

	cancelIdleCropPrefetch()
	const renderId = ++currentRenderId
	const pdf = loadedPdf.value
	const ordered = parsePageOrder(props.pageOrder, pdf.numPages)

	await nextTick()
	if (!pdfContainer.value || !pdfStage.value || renderId !== currentRenderId) return

	if (autoLayout.value) {
		const resolved = await resolveAutoLayoutForPage(currentPage.value)
		if (renderId !== currentRenderId) return
		if (pageLayout.value !== resolved) {
			pageLayout.value = resolved
			if (resolved === 'double') {
				doubleSpread.value = getDoubleSpreadForPage(currentPage.value, effectiveDoubleTotalPages.value, doublePageTurnMode.value)
			}
		}
	}

	const pagesToRender = resolvePagesToRender({
		layout: pageLayout.value,
		currentPage: currentPage.value,
		doubleSpread: doubleSpread.value,
		orderedPages: ordered,
		canInterleaveWithNext: canInterleaveWithNext.value,
		nextTargetPage: props.nextTargetPage,
	})

	const pad = props.noPadding ? 0 : 48
	const doubleGap = props.noPadding ? 4 : 24
	const containerW = (pdfContainer.value?.clientWidth && pdfContainer.value.clientWidth > 100)
		? pdfContainer.value.clientWidth - pad
		: 800
	const containerH = (pdfContainer.value?.clientHeight && pdfContainer.value.clientHeight > 100)
		? pdfContainer.value.clientHeight - pad
		: 700
	const isDoubleLayout = pageLayout.value === 'double'
	const doubleSlotW = Math.max(1, Math.floor((containerW - doubleGap) / 2))
	const targetW = isDoubleLayout ? doubleSlotW : containerW

	// Calculate base scale. When tightCrop is enabled, anchor to the active page so we never
	// probe non-active pages on startup, and retain the loaded PDFPageProxy for reuse by renderPage
	// so PDF.js does not decode the same page twice.
	let scale = 1.25
	let docRefFitScale = 1.0
	const preloadedPages = new Map<number, any>()
	let refPage: any = null
	let refPageNum = 1
	try {
		refPageNum = (isDoubleLayout && !props.tightCrop)
			? (ordered[0] || 1)
			: (pagesToRender[0]?.pageNum || ordered[0] || 1)
		refPage = await pdf.getPage(refPageNum)
		const pageRotation = getEffectivePageRotation(refPage, rotation.value)
		const unscaledViewport = refPage.getViewport({ scale: 1.0, rotation: pageRotation })
		const refCrop = props.tightCrop
			? await resolvePageCropBox(refPage, pageRotation, props.filePath, refPageNum, props.fileId)
			: FULL_PAGE_CROP
		const refW = unscaledViewport.width * (refCrop.right - refCrop.left)
		const refH = unscaledViewport.height * (refCrop.bottom - refCrop.top)

		if (zoomMode.value === 'fit-width' || zoomMode.value === 'fit-page') {
			scale = computeFitScale(refW, refH, targetW, containerH, zoomMode.value)
			docRefFitScale = scale
		} else {
			docRefFitScale = computeFitScale(refW, refH, targetW, containerH, 'fit-page')
			scale = Math.max(MIN_CUSTOM_SCALE, Math.min(customScale.value, MAX_CUSTOM_SCALE))
		}

		// Keep refPage warm if it will be rendered immediately in this pass
		const willRenderRef = pagesToRender.some((p) => !p.isNextFile && p.pageNum === refPageNum)
		if (willRenderRef && refPage) {
			preloadedPages.set(refPageNum, refPage)
			refPage = null
		}
	} catch {
		scale = 1.25
		docRefFitScale = 1.0
	} finally {
		if (refPage) {
			cleanupPdfJsPage(refPage)
		}
	}
	effectiveScale.value = scale
	const nextStageGap = isDoubleLayout
		? `${doubleGap}px`
		: `${Math.round((props.noPadding ? 4 : 16) * scale)}px`

	const renderedPlaceholders = new Set<HTMLElement>()

	async function getNextPdfDocument(): Promise<any | null> {
		if (!props.nextFilePath) return null
		const cached = pdfDocCache.get(props.nextFilePath)
		if (cached) {
			return cached
		}
		const binaryData = await fetchBinaryData(props.nextFilePath, currentLoadId)
		if (!binaryData) return null
		const nextPdf = await loadPdfJsDocument(binaryData.slice())
		cachePdfDoc(props.nextFilePath, nextPdf)
		return nextPdf
	}

	// Helper to render a specific page into its placeholder
	const renderPage = async (
		pageNumber: number,
		placeholder: HTMLElement,
		isNextFile = false,
		onRenderTask?: (task: { cancel?: () => void } | null) => void,
	) => {
		if (renderId !== currentRenderId || renderedPlaceholders.has(placeholder)) return
		renderedPlaceholders.add(placeholder)

		let page: any = null
		let canvas: HTMLCanvasElement | null = null
		try {
			let targetPdf = pdf
			let resolvedPageNum = pageNumber
			if (isNextFile) {
				const nextPdf = await getNextPdfDocument()
				if (!nextPdf || renderId !== currentRenderId) return
				targetPdf = nextPdf
				const nextOrdered = parsePageOrder(props.nextPageOrder, nextPdf.numPages)
				const idx = Math.min(Math.max(1, pageNumber), nextOrdered.length) - 1
				resolvedPageNum = nextOrdered[idx] || 1
			}
			if (!isNextFile && preloadedPages.has(resolvedPageNum)) {
				page = preloadedPages.get(resolvedPageNum)
				preloadedPages.delete(resolvedPageNum)
			} else {
				page = await targetPdf.getPage(resolvedPageNum)
			}
			if (renderId !== currentRenderId) return

			const pageRotation = getEffectivePageRotation(page, rotation.value)
			const unscaledViewport = page.getViewport({ scale: 1.0, rotation: pageRotation })
			const cachePath = isNextFile ? (props.nextFilePath || '') : props.filePath
			const targetFileId = isNextFile ? props.nextFileId : props.fileId
			const cropBox: NormalizedCropBox = props.tightCrop
				? await resolvePageCropBox(page, pageRotation, cachePath, resolvedPageNum, targetFileId)
				: FULL_PAGE_CROP
			if (renderId !== currentRenderId) return

			const cropped = isCropped(cropBox)
			const cropW = cropBox.right - cropBox.left
			const cropH = cropBox.bottom - cropBox.top
			const effUnscaledW = unscaledViewport.width * cropW
			const effUnscaledH = unscaledViewport.height * cropH

			let pageScale = effectiveScale.value
			if (isDoubleLayout) {
				pageScale = computeDoublePageScale({
					unscaledWidth: effUnscaledW,
					unscaledHeight: effUnscaledH,
					doubleSlotW,
					containerH,
					zoomMode: zoomMode.value,
					effectiveScale: effectiveScale.value,
					docRefFitScale,
				})
			} else if (cropped && (zoomMode.value === 'fit-width' || zoomMode.value === 'fit-page')) {
				pageScale = computeFitScale(effUnscaledW, effUnscaledH, targetW, containerH, zoomMode.value)
			}
			const viewport = page.getViewport({ scale: pageScale, rotation: pageRotation })
			const displayW = cropped ? viewport.width * cropW : viewport.width
			const displayH = cropped ? viewport.height * cropH : viewport.height

			canvas = document.createElement('canvas')
			canvas.className = 'sheetmusic-pdf-page'
			canvas.style.display = 'block'
			canvas.style.boxShadow = '0 2px 8px rgba(0, 0, 0, 0.2)'

			await renderPdfPageToCanvas(page, canvas, viewport, {
				onRenderTask,
				maxDpr: pageLayout.value === 'continuous' ? 2 : undefined,
				cssWidth: cropped ? displayW : undefined,
				cssHeight: cropped ? displayH : undefined,
				offsetX: cropped ? -cropBox.left * viewport.width : 0,
				offsetY: cropped ? -cropBox.top * viewport.height : 0,
			})

			if (renderId === currentRenderId) {
				placeholder.replaceChildren(canvas)
				canvas = null
				placeholder.style.position = 'relative'
				placeholder.style.isolation = 'isolate'
				placeholder.style.minHeight = ''
				placeholder.style.minWidth = ''
				placeholder.dataset.pageWidth = String(viewport.width)
				placeholder.dataset.pageHeight = String(viewport.height)
				if (cropped) {
					placeholder.dataset.cropLeft = String(cropBox.left)
					placeholder.dataset.cropTop = String(cropBox.top)
					placeholder.dataset.cropRight = String(cropBox.right)
					placeholder.dataset.cropBottom = String(cropBox.bottom)
				} else {
					delete placeholder.dataset.cropLeft
					delete placeholder.dataset.cropTop
					delete placeholder.dataset.cropRight
					delete placeholder.dataset.cropBottom
				}
				if (isNextFile) {
					placeholder.dataset.isNextFile = 'true'
				} else {
					delete placeholder.dataset.isNextFile
					mountAnnotationOverlay(placeholder, resolvedPageNum, viewport.width, viewport.height, cropped ? cropBox : undefined)
				}
			}
		} catch (err: any) {
			if (err?.name === 'RenderingCancelledException') {
				renderedPlaceholders.delete(placeholder)
				return
			}
			console.warn(`Could not render page ${pageNumber}:`, err)
		} finally {
			onRenderTask?.(null)
			releaseCanvas(canvas)
			cleanupPdfJsPage(page)
		}
	}

	function swapStageContent(children: HTMLElement[]) {
		if (!pdfStage.value) return
		cleanupObserver()
		unmountAnnotationOverlays()
		releaseChildCanvases(pdfStage.value)
		onBeforeSwap?.()
		applyStageLayoutStyles(pdfStage.value, {
			gap: nextStageGap,
			isDoubleTwoPage: isDoubleLayout && children.length === 2,
			isCustomZoom: zoomMode.value === 'custom',
		})
		pdfStage.value.replaceChildren(...children)
		renderedFilePath = props.filePath
	}

	if (pageLayout.value === 'continuous') {
		if (typeof IntersectionObserver === 'undefined') {
			swapStageContent([])
			for (const item of pagesToRender) {
				const placeholder = createPagePlaceholder(item, 'sheetmusic-page-placeholder')
				pdfStage.value.append(placeholder)
				await renderPage(item.pageNum, placeholder)
			}
			return
		}

		const placeholders = pagesToRender.map((item) => createContinuousPagePlaceholder(item, effectiveScale.value))

		// Render the active page(s) off-DOM before the atomic DOM swap.
		// When tightCrop is enabled, only pre-render the active page to keep startup fast.
		const preRenderIndices = new Set<number>()
		pagesToRender.forEach((item, idx) => {
			const radius = props.tightCrop ? 0 : 1
			if (Math.abs(item.index - currentPage.value) <= radius) {
				preRenderIndices.add(idx)
			}
		})
		if (preRenderIndices.size === 0 && pagesToRender.length > 0) {
			preRenderIndices.add(0)
		}
		await Promise.all(
			Array.from(preRenderIndices)
				.filter((idx) => placeholders[idx] && pagesToRender[idx])
				.map((idx) => renderPage(pagesToRender[idx].pageNum, placeholders[idx])),
		)
		if (renderId !== currentRenderId || !pdfContainer.value || !pdfStage.value) {
			return
		}

		swapStageContent(placeholders)

		if (currentPage.value > 1 || props.startAtEnd) {
			const targetPlaceholder = placeholders[Math.max(0, currentPage.value - 1)]
			if (targetPlaceholder) {
				targetPlaceholder.scrollIntoView({
					behavior: 'auto',
					block: props.startAtEnd ? 'end' : 'start',
				})
			}
		} else if (pdfContainer.value) {
			pdfContainer.value.scrollTop = 0
			pdfContainer.value.scrollLeft = 0
		}

		intersectionObserver = observeContinuousPdfPages({
			root: pdfContainer.value,
			placeholders,
			preRenderedPlaceholders: Array.from(preRenderIndices)
				.map((idx) => placeholders[idx])
				.filter((el): el is HTMLElement => Boolean(el)),
			renderedPlaceholders,
			isStale: () => renderId !== currentRenderId,
			renderPage: (pageNum, targetEl, onRenderTask) => renderPage(pageNum, targetEl, false, onRenderTask),
			onEvict: (el) => {
				unmountAnnotationOverlay(el)
				releaseChildCanvases(el)
			},
		})
	} else if (isDoubleLayout) {
		const isTwoPageSpread = pagesToRender.length === 2
		const slotPairs = pagesToRender.map((item) => createDoublePageSlot(item, {
			doubleSlotW,
			isTwoPageSpread,
			isCustomZoom: zoomMode.value === 'custom',
		}))
		await Promise.all(
			pagesToRender.map((item, idx) => renderPage(item.pageNum, slotPairs[idx].placeholder, Boolean(item.isNextFile))),
		)
		if (renderId !== currentRenderId || !pdfContainer.value || !pdfStage.value) {
			return
		}
		swapStageContent(slotPairs.map((pair) => pair.slot))
	} else {
		// Single page mode: render off-DOM first, then swap atomically to avoid flicker
		const newPlaceholders = pagesToRender.map((item) => createPagePlaceholder(item))
		await Promise.all(
			pagesToRender.map((item, idx) => renderPage(item.pageNum, newPlaceholders[idx], Boolean(item.isNextFile))),
		)
		if (renderId !== currentRenderId || !pdfContainer.value || !pdfStage.value) {
			return
		}
		swapStageContent(newPlaceholders)
	}

	// Clean up any unused preloaded pages (e.g. if render was aborted early)
	for (const leftover of preloadedPages.values()) {
		cleanupPdfJsPage(leftover)
	}
	preloadedPages.clear()

	// Lazily prefetch crop boxes for the next 1-2 upcoming pages during idle time
	// so page flipping stays instant without slowing initial startup.
	if (props.tightCrop && pageLayout.value !== 'continuous') {
		const activeNums = new Set(pagesToRender.filter((p) => !p.isNextFile).map((p) => p.pageNum))
		const lastActiveIdx = ordered.findIndex((n) => n === pagesToRender[pagesToRender.length - 1]?.pageNum)
		const upcoming = (lastActiveIdx >= 0 ? ordered.slice(lastActiveIdx + 1, lastActiveIdx + 3) : [])
			.filter((n) => !activeNums.has(n))
		if (upcoming.length > 0) {
			const runPrefetch = () => {
				idlePrefetchCancel = null
				void (async () => {
					for (const nextPageNum of upcoming) {
						if (renderId !== currentRenderId || loadedPdf.value !== pdf) return
						let p: any = null
						try {
							p = await pdf.getPage(nextPageNum)
							if (renderId !== currentRenderId) return
							const rot = getEffectivePageRotation(p, rotation.value)
							const key = buildCropCacheKey(props.filePath, nextPageNum, rot)
							if (!getCachedPdfPageCropBox(key)) {
								await resolvePageCropBox(p, rot, props.filePath, nextPageNum, props.fileId)
							}
						} catch {
							// Best-effort prefetch
						} finally {
							cleanupPdfJsPage(p)
						}
					}
				})()
			}
			idlePrefetchCancel = scheduleIdleTask(runPrefetch, { idleTimeout: 600, fallbackDelay: 150 })
		}
	}
}

async function fetchBinaryData(cacheKey: string, loadId: number): Promise<Uint8Array | null> {
	return fetchCachedBinaryFile(cacheKey, {
		cache: props.binaryCache ?? defaultFileBinaryCache,
		isStale: () => loadId !== currentLoadId,
	})
}

function clearRenderedStages() {
	renderedFilePath = ''
	cleanupObserver()
	unmountAnnotationOverlays()
	if (pdfStage.value) {
		releaseChildCanvases(pdfStage.value)
		pdfStage.value.replaceChildren()
	} else if (pdfContainer.value) {
		pdfContainer.value.replaceChildren()
	}
	if (docxContainer.value) {
		docxContainer.value.replaceChildren()
	}
}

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

	if (!isPdfFile.value && !isDocxFile.value && !isXlsxFile.value && !isTextScoreFile.value && !isNotationFile.value && !isMidiFile.value) {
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
				const { renderAsync } = await import('docx-preview')
				if (loadId !== currentLoadId) return
				isLoading.value = false
				await nextTick()
				if (loadId !== currentLoadId || !docxContainer.value) return
				await renderAsync(binaryData.slice().buffer, docxContainer.value, undefined, {
					inWrapper: true,
					ignoreWidth: false,
					ignoreHeight: false,
				})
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
		if (loadedPdf.value && renderedFilePath === props.filePath) {
			renderCurrentView()
		}
	},
)

watch(
	() => props.pageOrder,
	() => {
		if (loadedPdf.value && renderedFilePath === props.filePath) {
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
		if (loadedPdf.value && renderedFilePath === props.filePath && pageLayout.value === 'double') {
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
		if (loadedPdf.value && renderedFilePath === props.filePath && newPage && newPage >= 1) {
			goToPage(newPage)
		}
	},
)

watch(
	() => props.startAtEnd,
	(atEnd) => {
		if (atEnd && loadedPdf.value && renderedFilePath === props.filePath && totalPages.value > 0) {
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
		if (loadedPdf.value && renderedFilePath === props.filePath) {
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
			v-if="!isLoading && !errorMessage && isImageFile"
			:class="$style.imageViewer"
			:style="scoreStageStyle"
			:data-score-color-mode="scoreColorMode"
			:data-score-brightness="scoreBrightness"
			:data-score-sepia="scoreSepia">
			<img
				:src="filePath"
				:alt="filePath"
				:style="imageStyle"
				:class="$style.previewImage"
				@error="handleImageError">
		</div>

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

		<div
			v-show="!isLoading && !errorMessage && isDocxFile"
			ref="docxContainer"
			:class="$style.docxContainer" />

		<XlsxPreviewPane
			v-if="!isLoading && !errorMessage && isXlsxFile"
			:sheets="xlsxSheets" />

		<ChordProTextPreviewPane
			v-if="!isLoading && !errorMessage && isTextScoreFile"
			:text="textContent"
			:file-name="fileName || getFileName(filePath)"
			:night-mode="isNightScoreMode(scoreColorMode)"
			:stage-style="scoreStageStyle" />

		<MusicXmlAbcPreviewPane
			v-if="!isLoading && !errorMessage && isNotationFile"
			:binary-data="notationBinary"
			:file-name="fileName || getFileName(filePath)"
			:file-path="filePath"
			:night-mode="isNightScoreMode(scoreColorMode)"
			:stage-style="scoreStageStyle"
			@open-external="openInExternalViewer" />

		<AudioMidiPreviewPane
			v-if="!isLoading && !errorMessage && (isMidiFile || isAudioFile)"
			:kind="isMidiFile ? 'midi' : 'audio'"
			:file-path="filePath"
			:file-name="fileName || getFileName(filePath)"
			:binary-data="midiBinary"
			:file-size-bytes="fileSizeBytes"
			:show-external-button="showExternalButton"
			@open-external="openInExternalViewer" />

		<div
			v-if="!isLoading && !errorMessage && isSourceFile"
			:class="$style.sourceCardWrap"
			data-test="source-notation-card">
			<div :class="$style.sourceCard">
				<div :class="$style.sourceIconCircle">
					<MusicBoxOutlineIcon :size="32" />
				</div>
				<span :class="$style.sourceFormatBadge">{{ getSourceFormatLabel(fileName || filePath) }}</span>
				<h3 :class="$style.sourceFileName">{{ fileName || getFileName(filePath) }}</h3>
				<p :class="$style.sourceHint">
					{{ t('sheetmusic', 'Master notation project file stored in this song folder. Download to edit in your notation software or sync via Nextcloud.') }}
				</p>
				<p v-if="fileSizeBytes" :class="$style.sourceMeta">{{ formatFileSize(fileSizeBytes) }}</p>
				<div :class="$style.sourceActions">
					<a
						:href="filePath"
						:download="fileName || getFileName(filePath)"
						:class="$style.downloadLinkBtn"
						data-test="source-download-button">
						<DownloadIcon :size="18" />
						<span>{{ t('sheetmusic', 'Download Source File') }}</span>
					</a>
					<NcButton
						v-if="showExternalButton"
						type="secondary"
						@click="openInExternalViewer">
						<template #icon>
							<OpenInNewIcon :size="18" />
						</template>
						{{ t('sheetmusic', 'Open in Nextcloud') }}
					</NcButton>
				</div>
			</div>
		</div>

		<div v-if="!isLoading && !errorMessage && isUnsupportedFile" :class="$style.unsupported">
			<p>{{ t('sheetmusic', 'Preview is not available for this file type.') }}</p>
			<div :class="$style.sourceActions">
				<a
					:href="filePath"
					:download="fileName || getFileName(filePath)"
					:class="$style.downloadLinkBtn"
					data-test="unsupported-download-button">
					<DownloadIcon :size="18" />
					<span>{{ t('sheetmusic', 'Download') }}</span>
				</a>
				<NcButton
					v-if="showExternalButton"
					variant="primary"
					@click="openInExternalViewer">
					<template #icon>
						<OpenInNewIcon :size="18" />
					</template>
					{{ t('sheetmusic', 'Open File Externally') }}
				</NcButton>
			</div>
		</div>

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

.imageViewer {
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 24px;
	overflow: auto;
	flex: 1;
	min-height: 0;
}

.previewImage {
	max-width: 100%;
	max-height: 100%;
	object-fit: contain;
	filter: var(--sheetmusic-score-filter, none);
	transition: filter 0.15s ease;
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

.docxContainer {
	flex: 1;
	min-height: 0;
	overflow: auto;
	padding: 16px;
	background-color: var(--color-background-dark, #f5f5f5);
}

.docxContainer :global(.docx-wrapper) {
	background: transparent;
	padding: 8px;
}

.docxContainer :global(.docx-wrapper > section.docx) {
	margin-bottom: 16px;
	box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);
}

.unsupported {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	padding: 48px 16px;
	gap: 16px;
	color: var(--color-text-maxcontrast);
}

.sourceCardWrap {
	display: flex;
	align-items: center;
	justify-content: center;
	flex: 1;
	min-height: 0;
	padding: 32px 16px;
	background: var(--color-background-dark, #f4f5f7);
}

.sourceCard {
	display: flex;
	flex-direction: column;
	align-items: center;
	text-align: center;
	max-width: 460px;
	padding: 28px 24px;
	border: 1px solid var(--color-border);
	border-radius: 14px;
	background: var(--color-main-background, #ffffff);
	box-shadow: 0 4px 18px rgba(0, 0, 0, 0.08);
	gap: 10px;
}

.sourceIconCircle {
	display: flex;
	align-items: center;
	justify-content: center;
	width: 56px;
	height: 56px;
	border-radius: 50%;
	background: var(--color-primary-light, rgba(0, 130, 201, 0.14));
	color: var(--color-primary-element, #0082c9);
}

.sourceFormatBadge {
	padding: 2px 10px;
	border-radius: 999px;
	background: var(--color-primary-element, #0082c9);
	color: var(--color-primary-element-text, #ffffff);
	font-size: 0.75rem;
	font-weight: 700;
	letter-spacing: 0.04em;
	text-transform: uppercase;
}

.sourceFileName {
	margin: 2px 0 0;
	font-size: 1.05rem;
	font-weight: 700;
	overflow-wrap: anywhere;
}

.sourceHint {
	margin: 0;
	font-size: 0.86rem;
	line-height: 1.45;
	color: var(--color-text-maxcontrast);
}

.sourceMeta {
	margin: 0;
	font-size: 0.8rem;
	color: var(--color-text-maxcontrast);
}

.sourceActions {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 10px;
	flex-wrap: wrap;
	margin-top: 6px;
}

.downloadLinkBtn {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	padding: 8px 16px;
	border-radius: var(--border-radius-large, 8px);
	background: var(--color-primary-element, #0082c9);
	color: var(--color-primary-element-text, #ffffff) !important;
	font-size: 0.88rem;
	font-weight: 600;
	text-decoration: none;
}

.downloadLinkBtn:hover {
	filter: brightness(1.06);
}
</style>
