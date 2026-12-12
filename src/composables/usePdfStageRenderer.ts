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
	type DoublePageTurnMode,
	getDoubleSpreadForPage,
} from '../utils/page-turn'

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
}

export function usePdfStageRenderer(options: PdfStageRendererOptions) {
	let currentRenderId = 0
	let renderedFilePath = ''
	let intersectionObserver: IntersectionObserver | null = null
	let idlePrefetchCancel: (() => void) | null = null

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
	}

	function getRenderedFilePath(): string {
		return renderedFilePath
	}

	function clearRenderedStages() {
		renderedFilePath = ''
		cleanupObserver()
		options.unmountAnnotationOverlays()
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

		let scale = 1.25
		let docRefFitScale = 1.0
		const preloadedPages = new Map<number, any>()
		let refPage: any = null
		let refPageNum = 1
		try {
			refPageNum = (isDoubleLayout && !tightCrop)
				? (ordered[0] || 1)
				: (pagesToRender[0]?.pageNum || ordered[0] || 1)
			refPage = await pdf.getPage(refPageNum)
			const pageRotation = getEffectivePageRotation(refPage, options.rotation.value)
			const unscaledViewport = refPage.getViewport({ scale: 1.0, rotation: pageRotation })
			const refCrop = tightCrop
				? await resolvePageCropBox(refPage, pageRotation, filePath, refPageNum, fileId)
				: FULL_PAGE_CROP
			const refW = unscaledViewport.width * (refCrop.right - refCrop.left)
			const refH = unscaledViewport.height * (refCrop.bottom - refCrop.top)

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
					const nextOrdered = parsePageOrder(options.getNextPageOrder(), nextPdf.numPages)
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

				const pageRotation = getEffectivePageRotation(page, options.rotation.value)
				const unscaledViewport = page.getViewport({ scale: 1.0, rotation: pageRotation })
				const cachePath = isNextFile ? (nextFilePath || '') : filePath
				const targetFileId = isNextFile ? nextFileId : fileId
				const cropBox: NormalizedCropBox = tightCrop
					? await resolvePageCropBox(page, pageRotation, cachePath, resolvedPageNum, targetFileId)
					: FULL_PAGE_CROP
				if (renderId !== currentRenderId) return

				const cropped = isCropped(cropBox)
				const cropW = cropBox.right - cropBox.left
				const cropH = cropBox.bottom - cropBox.top
				const effUnscaledW = unscaledViewport.width * cropW
				const effUnscaledH = unscaledViewport.height * cropH

				let pageScale = options.effectiveScale.value
				if (isDoubleLayout) {
					pageScale = computeDoublePageScale({
						unscaledWidth: effUnscaledW,
						unscaledHeight: effUnscaledH,
						doubleSlotW,
						containerH,
						zoomMode: options.zoomMode.value,
						effectiveScale: options.effectiveScale.value,
						docRefFitScale,
					})
				} else if (cropped && (options.zoomMode.value === 'fit-width' || options.zoomMode.value === 'fit-page')) {
					pageScale = computeFitScale(effUnscaledW, effUnscaledH, targetW, containerH, options.zoomMode.value)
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
					maxDpr: options.pageLayout.value === 'continuous' ? 2 : undefined,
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
						options.mountAnnotationOverlay(placeholder, resolvedPageNum, viewport.width, viewport.height, cropped ? cropBox : undefined)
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
			if (!options.pdfStage.value) return
			cleanupObserver()
			options.unmountAnnotationOverlays()
			releaseChildCanvases(options.pdfStage.value)
			onBeforeSwap?.()
			applyStageLayoutStyles(options.pdfStage.value, {
				gap: nextStageGap,
				isDoubleTwoPage: isDoubleLayout && children.length === 2,
				isCustomZoom: options.zoomMode.value === 'custom',
			})
			options.pdfStage.value.replaceChildren(...children)
			renderedFilePath = filePath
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
			await Promise.all(
				pagesToRender.map((item, idx) => renderPage(item.pageNum, slotPairs[idx].placeholder, Boolean(item.isNextFile))),
			)
			if (renderId !== currentRenderId || !options.pdfContainer.value || !options.pdfStage.value) {
				return
			}
			swapStageContent(slotPairs.map((pair) => pair.slot))
		} else {
			const newPlaceholders = pagesToRender.map((item) => createPagePlaceholder(item))
			await Promise.all(
				pagesToRender.map((item, idx) => renderPage(item.pageNum, newPlaceholders[idx], Boolean(item.isNextFile))),
			)
			if (renderId !== currentRenderId || !options.pdfContainer.value || !options.pdfStage.value) {
				return
			}
			swapStageContent(newPlaceholders)
		}

		for (const leftover of preloadedPages.values()) {
			cleanupPdfJsPage(leftover)
		}
		preloadedPages.clear()

		if (tightCrop && options.pageLayout.value !== 'continuous') {
			const activeNums = new Set(pagesToRender.filter((p) => !p.isNextFile).map((p) => p.pageNum))
			const lastActiveIdx = ordered.findIndex((n) => n === pagesToRender[pagesToRender.length - 1]?.pageNum)
			const upcoming = (lastActiveIdx >= 0 ? ordered.slice(lastActiveIdx + 1, lastActiveIdx + 3) : [])
				.filter((n) => !activeNums.has(n))
			if (upcoming.length > 0) {
				const runPrefetch = () => {
					idlePrefetchCancel = null
					void (async () => {
						for (const nextPageNum of upcoming) {
							if (renderId !== currentRenderId || options.loadedPdf.value !== pdf) return
							let p: any = null
							try {
								p = await pdf.getPage(nextPageNum)
								if (renderId !== currentRenderId) return
								const rot = getEffectivePageRotation(p, options.rotation.value)
								const key = buildCropCacheKey(filePath, nextPageNum, rot)
								if (!getCachedPdfPageCropBox(key)) {
									await resolvePageCropBox(p, rot, filePath, nextPageNum, fileId)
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

	return {
		cleanupObserver,
		cancelIdleCropPrefetch,
		getRenderedFilePath,
		clearRenderedStages,
		renderPageThumbnail,
		renderCurrentView,
	}
}
