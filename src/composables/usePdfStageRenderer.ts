import { nextTick, type ComputedRef, type Ref, type ShallowRef } from 'vue'
import { cleanupPdfJsPage, getEffectivePageRotation, loadPdfJsDocument, releaseCanvas, releaseChildCanvases, renderPdfPageToCanvas } from '../utils/pdfjs'
import { scheduleIdleTask } from '../utils/pdf-doc-cache'
import { parsePageOrder } from '../utils/page-order'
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
	isCropped,
	scheduleSaveFileCropBox,
	type NormalizedCropBox,
} from '../utils/pdfCrop'
import { observeContinuousPdfPages } from '../utils/pdf-continuous-renderer'
import {
	applyStageLayoutStyles,
	createContinuousPagePlaceholder,
	createDoublePageSlot,
	createPagePlaceholder,
} from '../utils/pdf-stage-dom'
import {
	buildRenderedPageCacheKey,
	type CachedRenderedPdfPage,
	computeAdjacentPagesToPreload,
	createRenderedPdfPageCache,
	estimateCanvasPixelBytes,
	getAdaptivePdfRenderBudget,
} from '../utils/pdf-page-cache'
import {
	buildThumbnailCacheKey,
	DEFAULT_THUMBNAIL_WIDTH,
	defaultPdfThumbnailCache,
	drawThumbnailBlobToCanvas,
} from '../utils/pdf-thumbnail-cache'
import {
	type DoublePageTurnMode,
	getDoubleSpreadForPage,
} from '../utils/page-turn'

interface CachedPageMetrics {
	width: number
	height: number
	rotation: number
}

export interface PdfStageRendererOptions {
	pdfContainer: Ref<HTMLElement | undefined>
	pdfStage: Ref<HTMLElement | undefined>
	loadedPdf: ShallowRef<any>
	currentPage: Ref<number>
	rotation: Ref<number>
	autoLayout: Ref<boolean>
	pageLayout: Ref<'continuous' | 'single' | 'double'>
	doublePageTurnMode: Ref<DoublePageTurnMode>
	doubleSpread: Ref<[number, number | null]>
	effectiveDoubleTotalPages: ComputedRef<number>
	canInterleaveWithNext: ComputedRef<boolean>
	zoomMode: Ref<'fit-width' | 'fit-page' | 'custom'>
	customScale: Ref<number>
	effectiveScale: Ref<number>
	getFilePath: () => string
	getNextFilePath: () => string | undefined
	getPageOrder: () => string | null | undefined
	getNextPageOrder: () => string | null | undefined
	getNextTargetPage: () => number | undefined
	getNoPadding: () => boolean
	getTightCrop: () => boolean
	getStartAtEnd: () => boolean
	getFileId: () => number | undefined
	getNextFileId: () => number | undefined
	resolveAutoLayoutForPage: (page: number) => Promise<'single' | 'double'>
	getCachedPdfDoc: (path: string) => any | null
	cachePdfDoc: (path: string, doc: any) => void
	fetchBinaryForNextFile: (path: string) => Promise<Uint8Array | null>
	mountAnnotationOverlay: (
		placeholder: HTMLElement,
		pageNum: number,
		width: number,
		height: number,
		cropBox?: NormalizedCropBox,
	) => void
	unmountAnnotationOverlay: (placeholder: HTMLElement) => void
	unmountAnnotationOverlays: () => void
	onIdleAfterPreload?: (context: {
		pdf: any
		filePath: string
		orderedPages: number[]
		currentPage: number
		isStale: () => boolean
	}) => void
}

export function usePdfStageRenderer(options: PdfStageRendererOptions) {
	const renderBudget = getAdaptivePdfRenderBudget()
	const renderedPageCache = createRenderedPdfPageCache({
		maxEntries: renderBudget.maxCacheEntries,
		maxBytes: renderBudget.maxCacheBytes,
	})
	const pageMetricsCache = new WeakMap<object, Map<string, CachedPageMetrics>>()

	let currentRenderId = 0
	let renderedFilePath = ''
	let intersectionObserver: IntersectionObserver | null = null
	let idlePrefetchCancel: (() => void) | null = null
	let activePreloadRenderTask: { cancel?: () => void } | null = null
	let displayedCacheKeys = new Set<string>()

	function cleanupObserver() {
		if (intersectionObserver) {
			intersectionObserver.disconnect()
			intersectionObserver = null
		}
	}

	function cancelIdleCropPrefetch() {
		if (idlePrefetchCancel) {
			idlePrefetchCancel()
			idlePrefetchCancel = null
		}
		if (activePreloadRenderTask) {
			try {
				activePreloadRenderTask.cancel?.()
			} catch {
				// Ignore cancel errors
			}
			activePreloadRenderTask = null
		}
	}

	function getCachedPageMetrics(pdf: any, pageNum: number, extraRotation: number): CachedPageMetrics | null {
		if (!pdf || typeof pdf !== 'object') return null
		const key = `${pageNum}:${extraRotation}`
		return pageMetricsCache.get(pdf)?.get(key) ?? null
	}

	function setCachedPageMetrics(pdf: any, pageNum: number, extraRotation: number, metrics: CachedPageMetrics): void {
		if (!pdf || typeof pdf !== 'object') return
		let map = pageMetricsCache.get(pdf)
		if (!map) {
			map = new Map<string, CachedPageMetrics>()
			pageMetricsCache.set(pdf, map)
		}
		map.set(`${pageNum}:${extraRotation}`, metrics)
	}

	function releaseUncachedChildCanvases(container: ParentNode | null | undefined): void {
		if (!container || typeof container.querySelectorAll !== 'function') return
		const canvases = container.querySelectorAll('canvas')
		for (const canvas of canvases) {
			if (!renderedPageCache.ownsCanvas(canvas)) {
				releaseCanvas(canvas)
			}
		}
	}

	function getRenderedFilePath(): string {
		return renderedFilePath
	}

	function clearRenderedStages() {
		renderedFilePath = ''
		cancelIdleCropPrefetch()
		cleanupObserver()
		options.unmountAnnotationOverlays()
		displayedCacheKeys.clear()
		renderedPageCache.clear()
		if (options.pdfStage.value) {
			releaseChildCanvases(options.pdfStage.value)
			options.pdfStage.value.replaceChildren()
		} else if (options.pdfContainer.value) {
			options.pdfContainer.value.replaceChildren()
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

	async function renderPageThumbnail(logicalPage: number, canvas: HTMLCanvasElement, targetWidth = 110): Promise<void> {
		const pdf = options.loadedPdf.value
		if (!pdf) return
		let page: any = null
		try {
			const ordered = parsePageOrder(options.getPageOrder(), pdf.numPages)
			const idx = Math.min(Math.max(1, logicalPage), ordered.length) - 1
			const physicalPage = ordered[idx] || 1
			page = await pdf.getPage(physicalPage)
			const pageRotation = getEffectivePageRotation(page, options.rotation.value)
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

	async function renderCurrentView(onBeforeSwap?: () => void) {
		if (!options.loadedPdf.value || !options.pdfContainer.value || !options.pdfStage.value) return

		cancelIdleCropPrefetch()
		const renderId = ++currentRenderId
		const pdf = options.loadedPdf.value
		const filePath = options.getFilePath()
		const nextFilePath = options.getNextFilePath()
		const noPadding = options.getNoPadding()
		const tightCrop = options.getTightCrop()
		const fileId = options.getFileId()
		const nextFileId = options.getNextFileId()
		const ordered = parsePageOrder(options.getPageOrder(), pdf.numPages)

		await nextTick()
		if (!options.pdfContainer.value || !options.pdfStage.value || renderId !== currentRenderId) return

		if (options.autoLayout.value) {
			const resolved = await options.resolveAutoLayoutForPage(options.currentPage.value)
			if (renderId !== currentRenderId) return
			if (options.pageLayout.value !== resolved) {
				options.pageLayout.value = resolved
				if (resolved === 'double') {
					options.doubleSpread.value = getDoubleSpreadForPage(
						options.currentPage.value,
						options.effectiveDoubleTotalPages.value,
						options.doublePageTurnMode.value,
					)
				}
			}
		}

		const pagesToRender = resolvePagesToRender({
			layout: options.pageLayout.value,
			currentPage: options.currentPage.value,
			doubleSpread: options.doubleSpread.value,
			orderedPages: ordered,
			canInterleaveWithNext: options.canInterleaveWithNext.value,
			nextTargetPage: options.getNextTargetPage(),
		})

		const pad = noPadding ? 0 : 48
		const doubleGap = noPadding ? 4 : 24
		const containerW = (options.pdfContainer.value?.clientWidth && options.pdfContainer.value.clientWidth > 100)
			? options.pdfContainer.value.clientWidth - pad
			: 800
		const containerH = (options.pdfContainer.value?.clientHeight && options.pdfContainer.value.clientHeight > 100)
			? options.pdfContainer.value.clientHeight - pad
			: 700
		const isDoubleLayout = options.pageLayout.value === 'double'
		const doubleSlotW = Math.max(1, Math.floor((containerW - doubleGap) / 2))
		const targetW = isDoubleLayout ? doubleSlotW : containerW

		const isPagedLayout = options.pageLayout.value !== 'continuous'
		const effectiveDpr = Math.max(
			1,
			Math.min(
				typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio) && window.devicePixelRatio > 0
					? window.devicePixelRatio
					: 1,
				renderBudget.maxDpr,
			),
		)

		let scale = 1.25
		let docRefFitScale = 1.0
		const preloadedPages = new Map<number, any>()
		let refPage: any = null
		let refPageNum = 1
		try {
			refPageNum = (isDoubleLayout && !tightCrop)
				? (ordered[0] || 1)
				: (pagesToRender[0]?.pageNum || ordered[0] || 1)
			const cachedRefMetrics = getCachedPageMetrics(pdf, refPageNum, options.rotation.value)
			const cachedRefCrop = tightCrop && cachedRefMetrics
				? getCachedPdfPageCropBox(buildCropCacheKey(filePath, refPageNum, cachedRefMetrics.rotation))
				: null

			let refUnscaledW: number
			let refUnscaledH: number
			let refCrop: NormalizedCropBox
			if (cachedRefMetrics && (!tightCrop || cachedRefCrop)) {
				refUnscaledW = cachedRefMetrics.width
				refUnscaledH = cachedRefMetrics.height
				refCrop = cachedRefCrop ?? FULL_PAGE_CROP
			} else {
				refPage = await pdf.getPage(refPageNum)
				const pageRotation = getEffectivePageRotation(refPage, options.rotation.value)
				const unscaledViewport = refPage.getViewport({ scale: 1.0, rotation: pageRotation })
				setCachedPageMetrics(pdf, refPageNum, options.rotation.value, {
					width: unscaledViewport.width,
					height: unscaledViewport.height,
					rotation: pageRotation,
				})
				refUnscaledW = unscaledViewport.width
				refUnscaledH = unscaledViewport.height
				refCrop = tightCrop
					? await resolvePageCropBox(refPage, pageRotation, filePath, refPageNum, fileId)
					: FULL_PAGE_CROP
			}
			const refW = refUnscaledW * (refCrop.right - refCrop.left)
			const refH = refUnscaledH * (refCrop.bottom - refCrop.top)

			if (options.zoomMode.value === 'fit-width' || options.zoomMode.value === 'fit-page') {
				scale = computeFitScale(refW, refH, targetW, containerH, options.zoomMode.value)
				docRefFitScale = scale
			} else {
				docRefFitScale = computeFitScale(refW, refH, targetW, containerH, 'fit-page')
				scale = Math.max(MIN_CUSTOM_SCALE, Math.min(options.customScale.value, MAX_CUSTOM_SCALE))
			}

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
		options.effectiveScale.value = scale
		const nextStageGap = isDoubleLayout
			? `${doubleGap}px`
			: `${Math.round((noPadding ? 4 : 16) * scale)}px`

		const renderedPlaceholders = new Set<HTMLElement>()
		const activeCacheKeys = new Set<string>()

		async function getNextPdfDocument(): Promise<any | null> {
			if (!nextFilePath) return null
			const cached = options.getCachedPdfDoc(nextFilePath)
			if (cached) return cached
			const binaryData = await options.fetchBinaryForNextFile(nextFilePath)
			if (!binaryData) return null
			const nextPdf = await loadPdfJsDocument(binaryData.slice())
			options.cachePdfDoc(nextFilePath, nextPdf)
			return nextPdf
		}

		function computePageScaleForMetrics(unscaledW: number, unscaledH: number, cropBox: NormalizedCropBox): number {
			const cropped = isCropped(cropBox)
			const effUnscaledW = unscaledW * (cropBox.right - cropBox.left)
			const effUnscaledH = unscaledH * (cropBox.bottom - cropBox.top)
			if (isDoubleLayout) {
				return computeDoublePageScale({
					unscaledWidth: effUnscaledW,
					unscaledHeight: effUnscaledH,
					doubleSlotW,
					containerH,
					zoomMode: options.zoomMode.value,
					effectiveScale: options.effectiveScale.value,
					docRefFitScale,
				})
			}
			if (cropped && (options.zoomMode.value === 'fit-width' || options.zoomMode.value === 'fit-page')) {
				return computeFitScale(effUnscaledW, effUnscaledH, targetW, containerH, options.zoomMode.value)
			}
			return options.effectiveScale.value
		}

		function tryGetCachedPageEntry(
			targetPdf: any,
			cachePath: string,
			resolvedPageNum: number,
		): CachedRenderedPdfPage | null {
			if (!isPagedLayout || !cachePath) return null
			const metrics = getCachedPageMetrics(targetPdf, resolvedPageNum, options.rotation.value)
			if (!metrics) return null
			const cropBox = tightCrop
				? getCachedPdfPageCropBox(buildCropCacheKey(cachePath, resolvedPageNum, metrics.rotation))
				: FULL_PAGE_CROP
			if (!cropBox) return null
			const pageScale = computePageScaleForMetrics(metrics.width, metrics.height, cropBox)
			const key = buildRenderedPageCacheKey({
				filePath: cachePath,
				physicalPage: resolvedPageNum,
				rotation: metrics.rotation,
				tightCrop,
				scale: pageScale,
				dpr: effectiveDpr,
			})
			return renderedPageCache.get(key)
		}

		function attachRenderedPageToPlaceholder(
			placeholder: HTMLElement,
			entry: {
				canvas: HTMLCanvasElement
				viewportWidth: number
				viewportHeight: number
				cropBox: NormalizedCropBox
				cropped: boolean
			},
			resolvedPageNum: number,
			isNextFile: boolean,
		): void {
			placeholder.replaceChildren(entry.canvas)
			placeholder.style.position = 'relative'
			placeholder.style.isolation = 'isolate'
			placeholder.style.minHeight = ''
			placeholder.style.minWidth = ''
			placeholder.dataset.pageWidth = String(entry.viewportWidth)
			placeholder.dataset.pageHeight = String(entry.viewportHeight)
			if (entry.cropped) {
				placeholder.dataset.cropLeft = String(entry.cropBox.left)
				placeholder.dataset.cropTop = String(entry.cropBox.top)
				placeholder.dataset.cropRight = String(entry.cropBox.right)
				placeholder.dataset.cropBottom = String(entry.cropBox.bottom)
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
				options.mountAnnotationOverlay(
					placeholder,
					resolvedPageNum,
					entry.viewportWidth,
					entry.viewportHeight,
					entry.cropped ? entry.cropBox : undefined,
				)
			}
		}

		async function renderPageToCacheEntry(
			targetPdf: any,
			cachePath: string,
			resolvedPageNum: number,
			targetFileId: number | undefined,
			storeInCache: boolean,
			onRenderTask?: (task: { cancel?: () => void } | null) => void,
			preloadedPage?: any,
		): Promise<CachedRenderedPdfPage | null> {
			let page: any = preloadedPage ?? null
			let canvas: HTMLCanvasElement | null = null
			try {
				if (!page) {
					page = await targetPdf.getPage(resolvedPageNum)
				}
				if (renderId !== currentRenderId) return null

				const pageRotation = getEffectivePageRotation(page, options.rotation.value)
				const unscaledViewport = page.getViewport({ scale: 1.0, rotation: pageRotation })
				setCachedPageMetrics(targetPdf, resolvedPageNum, options.rotation.value, {
					width: unscaledViewport.width,
					height: unscaledViewport.height,
					rotation: pageRotation,
				})
				const cropBox: NormalizedCropBox = tightCrop
					? await resolvePageCropBox(page, pageRotation, cachePath, resolvedPageNum, targetFileId)
					: FULL_PAGE_CROP
				if (renderId !== currentRenderId) return null

				const cropped = isCropped(cropBox)
				const cropW = cropBox.right - cropBox.left
				const cropH = cropBox.bottom - cropBox.top
				const pageScale = computePageScaleForMetrics(unscaledViewport.width, unscaledViewport.height, cropBox)

				const cacheKey = buildRenderedPageCacheKey({
					filePath: cachePath,
					physicalPage: resolvedPageNum,
					rotation: pageRotation,
					tightCrop,
					scale: pageScale,
					dpr: effectiveDpr,
				})

				if (storeInCache) {
					const existing = renderedPageCache.get(cacheKey)
					if (existing) {
						return existing
					}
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
					maxDpr: renderBudget.maxDpr,
					maxCanvasPixels: renderBudget.maxCanvasPixels,
					cssWidth: cropped ? displayW : undefined,
					cssHeight: cropped ? displayH : undefined,
					offsetX: cropped ? -cropBox.left * viewport.width : 0,
					offsetY: cropped ? -cropBox.top * viewport.height : 0,
				})

				if (renderId !== currentRenderId) return null

				const entry: CachedRenderedPdfPage = {
					key: cacheKey,
					filePath: cachePath,
					physicalPage: resolvedPageNum,
					canvas,
					viewportWidth: viewport.width,
					viewportHeight: viewport.height,
					displayWidth: displayW,
					displayHeight: displayH,
					cropBox,
					cropped,
					pixelBytes: estimateCanvasPixelBytes(canvas),
				}
				canvas = null
				if (storeInCache && cachePath) {
					const protectedKeys = new Set<string>(displayedCacheKeys)
					for (const k of activeCacheKeys) protectedKeys.add(k)
					renderedPageCache.set(entry, protectedKeys)
				}
				return entry
			} finally {
				onRenderTask?.(null)
				releaseCanvas(canvas)
				cleanupPdfJsPage(page)
			}
		}

		const pendingCommits: Array<() => void> = []

		const renderPage = async (
			pageNumber: number,
			placeholder: HTMLElement,
			isNextFile = false,
			onRenderTask?: (task: { cancel?: () => void } | null) => void,
			deferAttach = false,
		) => {
			if (renderId !== currentRenderId || renderedPlaceholders.has(placeholder)) return
			renderedPlaceholders.add(placeholder)

			let takenPreloadedPage: any = null
			try {
				let targetPdf = pdf
				let resolvedPageNum = pageNumber
				if (isNextFile) {
					const nextPdf = await getNextPdfDocument()
					if (!nextPdf || renderId !== currentRenderId) return
					targetPdf = nextPdf
					const nextOrdered = parsePageOrder(options.getNextPageOrder(), nextPdf.numPages)
					const idx = Math.min(Math.max(1, pageNumber), nextOrdered.length) - 1
					resolvedPageNum = nextOrdered[idx] || 1
				}

				const cachePath = isNextFile ? (nextFilePath || '') : filePath
				const targetFileId = isNextFile ? nextFileId : fileId

				// Fast path: reuse already-rendered canvas from LRU cache (0 pdf.js work)
				const cachedEntry = tryGetCachedPageEntry(targetPdf, cachePath, resolvedPageNum)
				if (cachedEntry) {
					activeCacheKeys.add(cachedEntry.key)
					if (renderId === currentRenderId) {
						const commit = () => attachRenderedPageToPlaceholder(placeholder, cachedEntry, resolvedPageNum, isNextFile)
						if (deferAttach) {
							pendingCommits.push(commit)
						} else {
							commit()
						}
					}
					return
				}

				if (!isNextFile && preloadedPages.has(resolvedPageNum)) {
					takenPreloadedPage = preloadedPages.get(resolvedPageNum)
					preloadedPages.delete(resolvedPageNum)
				}

				const entry = await renderPageToCacheEntry(
					targetPdf,
					cachePath,
					resolvedPageNum,
					targetFileId,
					isPagedLayout,
					onRenderTask,
					takenPreloadedPage,
				)
				takenPreloadedPage = null
				if (!entry || renderId !== currentRenderId) return

				if (isPagedLayout) {
					activeCacheKeys.add(entry.key)
				}
				const commit = () => attachRenderedPageToPlaceholder(placeholder, entry, resolvedPageNum, isNextFile)
				if (deferAttach) {
					pendingCommits.push(commit)
				} else {
					commit()
				}
			} catch (err: any) {
				if (err?.name === 'RenderingCancelledException') {
					renderedPlaceholders.delete(placeholder)
					return
				}
				console.warn(`Could not render page ${pageNumber}:`, err)
			} finally {
				cleanupPdfJsPage(takenPreloadedPage)
			}
		}

		function swapStageContent(children: HTMLElement[], commits: Array<() => void> = []) {
			if (!options.pdfStage.value) return
			cleanupObserver()
			options.unmountAnnotationOverlays()
			releaseUncachedChildCanvases(options.pdfStage.value)
			onBeforeSwap?.()
			for (const commit of commits) {
				commit()
			}
			applyStageLayoutStyles(options.pdfStage.value, {
				gap: nextStageGap,
				isDoubleTwoPage: isDoubleLayout && children.length === 2,
				isCustomZoom: options.zoomMode.value === 'custom',
			})
			options.pdfStage.value.replaceChildren(...children)
			displayedCacheKeys = new Set(activeCacheKeys)
			renderedFilePath = filePath
		}

		function scheduleLowResJumpPreview(
			buildPreviewChildren: () => Promise<HTMLElement[] | null>,
		): () => void {
			let cancelled = false
			const timer = setTimeout(() => {
				if (cancelled || renderId !== currentRenderId || !options.pdfStage.value) return
				void buildPreviewChildren().then((previewChildren) => {
					if (cancelled || renderId !== currentRenderId || !previewChildren || !options.pdfStage.value) return
					releaseUncachedChildCanvases(options.pdfStage.value)
					applyStageLayoutStyles(options.pdfStage.value, {
						gap: nextStageGap,
						isDoubleTwoPage: isDoubleLayout && previewChildren.length === 2,
						isCustomZoom: options.zoomMode.value === 'custom',
					})
					options.pdfStage.value.replaceChildren(...previewChildren)
				})
			}, 140)
			return () => {
				cancelled = true
				clearTimeout(timer)
			}
		}

		async function buildThumbPreviewSlots(
			items: typeof pagesToRender,
			wrapSlot: (item: (typeof pagesToRender)[number], canvas: HTMLCanvasElement) => HTMLElement,
		): Promise<HTMLElement[] | null> {
			if (items.length === 0 || items.some((p) => p.isNextFile)) return null
			const thumbEntries = items.map((p) =>
				defaultPdfThumbnailCache.getFromMemory(buildThumbnailCacheKey(filePath, p.pageNum, DEFAULT_THUMBNAIL_WIDTH)),
			)
			if (thumbEntries.some((entry) => !entry)) return null

			const slots: HTMLElement[] = []
			for (let i = 0; i < items.length; i++) {
				const item = items[i]
				const entry = thumbEntries[i]!
				const previewCanvas = document.createElement('canvas')
				previewCanvas.className = 'sheetmusic-pdf-page sheetmusic-pdf-page-preview'
				previewCanvas.style.display = 'block'
				previewCanvas.style.boxShadow = '0 2px 8px rgba(0, 0, 0, 0.2)'
				const aspect = entry.width > 0 && entry.height > 0 ? entry.height / entry.width : 1.414
				const displayW = isDoubleLayout
					? Math.min(doubleSlotW, Math.round(containerH / aspect))
					: Math.min(targetW, Math.round(containerH / aspect))
				const displayH = Math.round(displayW * aspect)
				previewCanvas.style.width = `${displayW}px`
				previewCanvas.style.height = `${displayH}px`
				const painted = await drawThumbnailBlobToCanvas(entry, previewCanvas)
				if (!painted) {
					releaseCanvas(previewCanvas)
					return null
				}
				slots.push(wrapSlot(item, previewCanvas))
			}
			return slots
		}

		if (options.pageLayout.value === 'continuous') {
			if (typeof IntersectionObserver === 'undefined') {
				swapStageContent([])
				for (const item of pagesToRender) {
					const placeholder = createPagePlaceholder(item, 'sheetmusic-page-placeholder')
					options.pdfStage.value.append(placeholder)
					await renderPage(item.pageNum, placeholder)
				}
				return
			}

			const placeholders = pagesToRender.map((item) => createContinuousPagePlaceholder(item, options.effectiveScale.value))
			const preRenderIndices = new Set<number>()
			pagesToRender.forEach((item, idx) => {
				const radius = tightCrop ? 0 : 1
				if (Math.abs(item.index - options.currentPage.value) <= radius) {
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
			if (renderId !== currentRenderId || !options.pdfContainer.value || !options.pdfStage.value) {
				return
			}

			swapStageContent(placeholders)

			if (options.currentPage.value > 1 || options.getStartAtEnd()) {
				const targetPlaceholder = placeholders[Math.max(0, options.currentPage.value - 1)]
				if (targetPlaceholder) {
					targetPlaceholder.scrollIntoView({
						behavior: 'auto',
						block: options.getStartAtEnd() ? 'end' : 'start',
					})
				}
			} else if (options.pdfContainer.value) {
				options.pdfContainer.value.scrollTop = 0
				options.pdfContainer.value.scrollLeft = 0
			}

			intersectionObserver = observeContinuousPdfPages({
				root: options.pdfContainer.value,
				placeholders,
				preRenderedPlaceholders: Array.from(preRenderIndices)
					.map((idx) => placeholders[idx])
					.filter((el): el is HTMLElement => Boolean(el)),
				renderedPlaceholders,
				isStale: () => renderId !== currentRenderId,
				renderPage: (pageNum, targetEl, onRenderTask) => renderPage(pageNum, targetEl, false, onRenderTask),
				onEvict: (el) => {
					options.unmountAnnotationOverlay(el)
					releaseChildCanvases(el)
				},
			})
		} else if (isDoubleLayout) {
			const isTwoPageSpread = pagesToRender.length === 2
			const slotPairs = pagesToRender.map((item) => createDoublePageSlot(item, {
				doubleSlotW,
				isTwoPageSpread,
				isCustomZoom: options.zoomMode.value === 'custom',
			}))
			const hasAnyUncached = pagesToRender.some((item) =>
				!item.isNextFile && !tryGetCachedPageEntry(pdf, filePath, item.pageNum),
			)
			const cancelPreview = hasAnyUncached
				? scheduleLowResJumpPreview(() => buildThumbPreviewSlots(pagesToRender, (item, canvas) => {
					const pair = createDoublePageSlot(item, {
						doubleSlotW,
						isTwoPageSpread,
						isCustomZoom: options.zoomMode.value === 'custom',
					})
					pair.placeholder.replaceChildren(canvas)
					return pair.slot
				}))
				: () => {}
			try {
				await Promise.all(
					pagesToRender.map((item, idx) => renderPage(item.pageNum, slotPairs[idx].placeholder, Boolean(item.isNextFile), undefined, true)),
				)
			} finally {
				cancelPreview()
			}
			if (renderId !== currentRenderId || !options.pdfContainer.value || !options.pdfStage.value) {
				return
			}
			swapStageContent(slotPairs.map((pair) => pair.slot), pendingCommits)
		} else {
			const newPlaceholders = pagesToRender.map((item) => createPagePlaceholder(item))
			const hasAnyUncached = pagesToRender.some((item) =>
				!item.isNextFile && !tryGetCachedPageEntry(pdf, filePath, item.pageNum),
			)
			const cancelPreview = hasAnyUncached
				? scheduleLowResJumpPreview(() => buildThumbPreviewSlots(pagesToRender, (item, canvas) => {
					const el = createPagePlaceholder(item)
					el.replaceChildren(canvas)
					return el
				}))
				: () => {}
			try {
				await Promise.all(
					pagesToRender.map((item, idx) => renderPage(item.pageNum, newPlaceholders[idx], Boolean(item.isNextFile), undefined, true)),
				)
			} finally {
				cancelPreview()
			}
			if (renderId !== currentRenderId || !options.pdfContainer.value || !options.pdfStage.value) {
				return
			}
			swapStageContent(newPlaceholders, pendingCommits)
		}

		for (const leftover of preloadedPages.values()) {
			cleanupPdfJsPage(leftover)
		}
		preloadedPages.clear()

		// Background idle preloading of adjacent pages (+1, +2, -1 in single; next/prev spreads in double)
		const isStillCurrent = () => renderId === currentRenderId && options.loadedPdf.value === pdf
		const notifyIdleAfterPreload = () => {
			if (!isStillCurrent() || !options.onIdleAfterPreload) return
			options.onIdleAfterPreload({
				pdf,
				filePath,
				orderedPages: ordered,
				currentPage: options.currentPage.value,
				isStale: () => !isStillCurrent(),
			})
		}

		if (isPagedLayout) {
			const preloadTargets = computeAdjacentPagesToPreload({
				layout: options.pageLayout.value,
				currentPage: options.currentPage.value,
				doubleSpread: options.doubleSpread.value,
				doublePageTurnMode: options.doublePageTurnMode.value,
				effectiveDoubleTotalPages: options.effectiveDoubleTotalPages.value,
				orderedPages: ordered,
				activePages: pagesToRender,
				canInterleaveWithNext: options.canInterleaveWithNext.value,
				hasNextFile: Boolean(nextFilePath),
				nextTargetPage: options.getNextTargetPage(),
			})

			let targetIdx = 0
			const scheduleNextPreloadStep = () => {
				if (!isStillCurrent()) return
				if (targetIdx >= preloadTargets.length) {
					notifyIdleAfterPreload()
					return
				}
				const target = preloadTargets[targetIdx++]
				idlePrefetchCancel = scheduleIdleTask(() => {
					idlePrefetchCancel = null
					void (async () => {
						if (!isStillCurrent()) return
						try {
							let targetPdf = pdf
							let resolvedPageNum = target.pageNum
							let cachePath = filePath
							let targetFileId = fileId
							if (target.isNextFile) {
								const nextPdf = await getNextPdfDocument()
								if (!nextPdf || !isStillCurrent()) return
								targetPdf = nextPdf
								const nextOrdered = parsePageOrder(options.getNextPageOrder(), nextPdf.numPages)
								const idx = Math.min(Math.max(1, target.pageNum), nextOrdered.length) - 1
								resolvedPageNum = nextOrdered[idx] || 1
								cachePath = nextFilePath || ''
								targetFileId = nextFileId
							}
							if (!cachePath) {
								scheduleNextPreloadStep()
								return
							}
							if (!tryGetCachedPageEntry(targetPdf, cachePath, resolvedPageNum)) {
								await renderPageToCacheEntry(
									targetPdf,
									cachePath,
									resolvedPageNum,
									targetFileId,
									true,
									(task) => {
										activePreloadRenderTask = task
									},
								)
							}
						} catch {
							// Best-effort background preload
						} finally {
							activePreloadRenderTask = null
						}
						scheduleNextPreloadStep()
					})()
				}, { idleTimeout: 600, fallbackDelay: 120 })
			}

			scheduleNextPreloadStep()
		} else {
			idlePrefetchCancel = scheduleIdleTask(() => {
				idlePrefetchCancel = null
				notifyIdleAfterPreload()
			}, { idleTimeout: 600, fallbackDelay: 150 })
		}
	}

	return {
		cleanupObserver,
		cancelIdleCropPrefetch,
		getRenderedFilePath,
		clearRenderedStages,
		renderPageThumbnail,
		renderCurrentView,
		renderedPageCache,
	}
}
