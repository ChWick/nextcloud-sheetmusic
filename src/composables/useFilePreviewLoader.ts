import { nextTick, ref, shallowRef, type ComputedRef, type Ref, type ShallowRef } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import { loadPdfJsDocument } from '../utils/pdfjs'
import { createPdfDocCache, scheduleIdleTask } from '../utils/pdf-doc-cache'
import { isPdfFile as checkIsPdfFile } from '../utils/file'
import { requiresBinaryPreload, type PreviewFileKind } from '../utils/file-preview-kind'
import { fetchCachedBinaryFile, preloadCachedBinaryFile } from '../utils/file-binary'
import { defaultFileBinaryCache, type FileBinaryCache } from '../utils/file-cache'
import { inspectPdfDocumentResolutions, type PdfPageResolutionSummary } from '../components/song-pdf/pdf-enhance-engine'
import { parsePageOrder } from '../utils/page-order'
import {
	type DoublePageTurnMode,
	getDoubleSpreadForPage,
	getInitialDoubleSpread,
	getInterleavedStartDoubleSpread,
	getLastDoubleSpread,
} from '../utils/page-turn'
import type { XlsxSheet } from '../components/file-preview/XlsxPreviewPane.vue'

const TRANSITION_SPINNER_DELAY_MS = 180
const LARGE_PDF_ZERO_COPY_BYTES = 24 * 1024 * 1024

export interface UseFilePreviewLoaderOptions {
	getFilePath: () => string
	getNextFilePath: () => string | undefined
	getBinaryCache: () => FileBinaryCache | undefined
	getPageOrder: () => string | null | undefined
	getInitialPageLayout: () => 'continuous' | 'single' | 'double' | 'auto'
	getStartAtEnd: () => boolean
	getTargetPage: () => number | undefined
	getInterleavedStart: () => boolean
	/** When true, caller triggers `scheduleNextPdfPrewarm()` after current-page preloading finishes. */
	deferNextPdfPrewarm?: boolean
	/** When true, eagerly inspects up to 25 pages for DPI metadata after load (default: false). */
	eagerInspectResolutions?: boolean
	previewFileKind: ComputedRef<PreviewFileKind>
	pdfStage: Ref<HTMLElement | undefined>
	loadedPdf: ShallowRef<any>
	totalPages: Ref<number>
	currentPage: Ref<number>
	rotation: Ref<number>
	autoLayout: Ref<boolean>
	pageLayout: Ref<'continuous' | 'single' | 'double'>
	doublePageTurnMode: Ref<DoublePageTurnMode>
	doubleSpread: Ref<[number, number | null]>
	effectiveDoubleTotalPages: ComputedRef<number>
	resolveAutoLayoutForPage: (page: number) => Promise<'single' | 'double'>
	clearRenderedStages: () => void
	renderCurrentView: (onBeforeSwap?: () => void) => Promise<void>
	resetPan: () => void
	syncObservedSize: () => void
}

export function useFilePreviewLoader(options: UseFilePreviewLoaderOptions) {
	const docxBinary = shallowRef<Uint8Array | null>(null)
	const xlsxSheets = ref<XlsxSheet[]>([])
	const textContent = ref('')
	const notationBinary = shallowRef<Uint8Array | null>(null)
	const midiBinary = shallowRef<Uint8Array | null>(null)
	const isLoading = ref(false)
	const isTransitionLoading = ref(false)
	const errorMessage = ref('')
	const fileSizeBytes = ref<number | null>(null)
	const pageResolutions = ref<PdfPageResolutionSummary[]>([])

	let currentLoadId = 0
	let transitionSpinnerTimer: ReturnType<typeof setTimeout> | null = null
	let nextPdfPrewarmCancel: (() => void) | null = null
	let isUnmounted = false

	const pdfDocCache = createPdfDocCache(3)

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
		pdfDocCache.set(path, doc, [options.getFilePath(), options.getNextFilePath()])
	}

	function getCachedPdfDoc(path: string): any | null {
		return pdfDocCache.get(path)
	}

	async function fetchBinaryData(cacheKey: string, loadId: number = currentLoadId): Promise<Uint8Array | null> {
		return fetchCachedBinaryFile(cacheKey, {
			cache: options.getBinaryCache() ?? defaultFileBinaryCache,
			isStale: () => loadId !== currentLoadId,
		})
	}

	function scheduleNextPdfPrewarm() {
		cancelNextPdfPrewarm()
		const nextPath = options.getNextFilePath()
		if (!nextPath || !checkIsPdfFile(nextPath.split('?')[0].toLowerCase()) || pdfDocCache.has(nextPath)) {
			return
		}
		nextPdfPrewarmCancel = scheduleIdleTask(() => {
			nextPdfPrewarmCancel = null
			void (async () => {
				if (isUnmounted || options.getNextFilePath() !== nextPath || pdfDocCache.has(nextPath)) return
				const bytes = await preloadCachedBinaryFile(nextPath, {
					cache: options.getBinaryCache() ?? defaultFileBinaryCache,
					requirePdfHeader: true,
				})
				if (!bytes || isUnmounted || options.getNextFilePath() !== nextPath || pdfDocCache.has(nextPath)) return
				try {
					const doc = await loadPdfJsDocument(bytes.slice())
					cachePdfDoc(nextPath, doc)
				} catch {
					// Best-effort background pre-warm
				}
			})()
		})
	}

	function hasRenderedPdfStage(): boolean {
		return Boolean(options.pdfStage.value && options.pdfStage.value.childElementCount > 0 && !errorMessage.value)
	}

	async function loadNonPdfContent(kind: PreviewFileKind, targetFilePath: string, loadId: number): Promise<void> {
		const binaryData = await fetchBinaryData(targetFilePath, loadId)
		if (loadId !== currentLoadId) return

		fileSizeBytes.value = typeof binaryData?.byteLength === 'number' ? binaryData.byteLength : null

		if (kind === 'docx') {
			if (!binaryData) {
				errorMessage.value = t('sheetmusic', 'Failed to load document.')
				return
			}
			docxBinary.value = binaryData
			return
		}

		if (kind === 'xlsx') {
			if (!binaryData) {
				errorMessage.value = t('sheetmusic', 'Failed to load spreadsheet.')
				return
			}
			const XLSX = await import('xlsx')
			if (loadId !== currentLoadId) return
			const workbook = XLSX.read(binaryData, { type: 'array' })
			xlsxSheets.value = workbook.SheetNames.map((name) => ({
				name,
				rows: XLSX.utils.sheet_to_json(workbook.Sheets[name], {
					header: 1,
					defval: '',
					blankrows: false,
				}) as Array<Array<string | number | boolean | null>>,
			}))
			return
		}

		if (kind === 'text') {
			if (!binaryData) {
				errorMessage.value = t('sheetmusic', 'Failed to load lead sheet.')
				return
			}
			textContent.value = new TextDecoder('utf-8').decode(binaryData)
			return
		}

		if (kind === 'notation') {
			if (!binaryData) {
				errorMessage.value = t('sheetmusic', 'Failed to load notation file.')
				return
			}
			notationBinary.value = binaryData
			return
		}

		if (kind === 'midi') {
			if (!binaryData) {
				errorMessage.value = t('sheetmusic', 'Failed to load MIDI file.')
				return
			}
			midiBinary.value = binaryData
		}
	}

	async function loadAndRenderFile() {
		const loadId = ++currentLoadId
		const targetFilePath = options.getFilePath()
		const kind = options.previewFileKind.value
		const isPdf = kind === 'pdf'
		clearTransitionSpinnerTimer()
		cancelNextPdfPrewarm()

		const preservePreviousPdfStage = Boolean(targetFilePath) && isPdf && hasRenderedPdfStage()

		if (!preservePreviousPdfStage) {
			errorMessage.value = ''
			options.loadedPdf.value = null
			options.totalPages.value = 1
			options.currentPage.value = 1
			options.rotation.value = 0
			fileSizeBytes.value = null
			pageResolutions.value = []
			docxBinary.value = null
			xlsxSheets.value = []
			textContent.value = ''
			notationBinary.value = null
			midiBinary.value = null

			await nextTick()
			if (loadId !== currentLoadId) return
			options.clearRenderedStages()
		}

		if (!targetFilePath) {
			isLoading.value = false
			isTransitionLoading.value = false
			errorMessage.value = t('sheetmusic', 'Missing file: The file does not exist on the file system.')
			return
		}

		if (!requiresBinaryPreload(kind)) {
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
			if (!isPdf) {
				await loadNonPdfContent(kind, targetFilePath, loadId)
				return
			}

			const cache = options.getBinaryCache() ?? defaultFileBinaryCache
			let pdf = pdfDocCache.get(targetFilePath)
			let binaryData: Uint8Array | null = cache.get(targetFilePath)

			if (!pdf) {
				binaryData = await fetchBinaryData(targetFilePath, loadId)
				if (loadId !== currentLoadId) return
				// For huge PDFs (> 24 MiB) or uncached payloads, transfer the ArrayBuffer directly
				// to the PDF.js worker without `.slice()` to avoid doubling RAM usage on weak tablets.
				let dataForWorker: Uint8Array | null = binaryData
				if (binaryData) {
					if (binaryData.byteLength >= LARGE_PDF_ZERO_COPY_BYTES || !cache.has(targetFilePath)) {
						cache.delete(targetFilePath)
						dataForWorker = binaryData
					} else {
						dataForWorker = binaryData.slice()
					}
				}
				pdf = await loadPdfJsDocument(dataForWorker as Uint8Array)
				if (loadId !== currentLoadId) {
					cachePdfDoc(targetFilePath, pdf)
					return
				}
				cachePdfDoc(targetFilePath, pdf)
			}

			fileSizeBytes.value = typeof binaryData?.byteLength === 'number' ? binaryData.byteLength : null
			errorMessage.value = ''
			options.rotation.value = 0
			pageResolutions.value = []
			options.loadedPdf.value = pdf
			const ordered = parsePageOrder(options.getPageOrder(), pdf.numPages)
			options.totalPages.value = ordered.length

			const startAtEnd = options.getStartAtEnd()
			const targetPage = options.getTargetPage()
			if (startAtEnd && options.totalPages.value > 0) {
				options.currentPage.value = options.totalPages.value
			} else {
				options.currentPage.value = targetPage && targetPage >= 1
					? Math.min(targetPage, options.totalPages.value)
					: 1
			}

			if (!preservePreviousPdfStage) {
				isLoading.value = false
				await nextTick()
				if (loadId !== currentLoadId) return
				options.syncObservedSize()
			}

			if (pdf.numPages > 30 && options.getInitialPageLayout() === 'continuous') {
				options.pageLayout.value = 'single'
			} else if (options.autoLayout.value) {
				options.pageLayout.value = await options.resolveAutoLayoutForPage(options.currentPage.value)
				if (loadId !== currentLoadId) return
			}

			if (startAtEnd) {
				options.doubleSpread.value = getLastDoubleSpread(options.effectiveDoubleTotalPages.value, options.doublePageTurnMode.value)
			} else if (options.getInterleavedStart()) {
				options.doubleSpread.value = getInterleavedStartDoubleSpread(options.effectiveDoubleTotalPages.value, options.doublePageTurnMode.value)
			} else {
				options.doubleSpread.value = options.effectiveDoubleTotalPages.value > 1
					? getDoubleSpreadForPage(options.currentPage.value, options.effectiveDoubleTotalPages.value, options.doublePageTurnMode.value)
					: getInitialDoubleSpread(options.effectiveDoubleTotalPages.value)
			}

			await options.renderCurrentView(() => options.resetPan())
			if (loadId !== currentLoadId) return

			if (options.eagerInspectResolutions) {
				void ensurePageResolutions()
			}

			if (!options.deferNextPdfPrewarm) {
				scheduleNextPdfPrewarm()
			}
		} catch (error: any) {
			console.error('Failed to load or render PDF:', error)
			if (loadId === currentLoadId) {
				if (preservePreviousPdfStage) {
					options.loadedPdf.value = null
					options.clearRenderedStages()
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

	async function ensurePageResolutions(): Promise<PdfPageResolutionSummary[]> {
		const pdf = options.loadedPdf.value
		if (!pdf) return []
		if (pageResolutions.value.length > 0) return pageResolutions.value
		const loadId = currentLoadId
		try {
			const summaries = await inspectPdfDocumentResolutions(pdf, 25)
			if (loadId === currentLoadId && options.loadedPdf.value === pdf) {
				pageResolutions.value = summaries
			}
			return summaries
		} catch {
			return []
		}
	}

	function disposeLoader() {
		isUnmounted = true
		clearTransitionSpinnerTimer()
		cancelNextPdfPrewarm()
		pdfDocCache.destroyAll(options.loadedPdf.value)
		options.loadedPdf.value = null
	}

	return {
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
		ensurePageResolutions,
		getCachedPdfDoc,
		cachePdfDoc,
		fetchBinaryData,
		scheduleNextPdfPrewarm,
		loadAndRenderFile,
		disposeLoader,
	}
}
