/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { degrees, type PDFDocument } from 'pdf-lib'
import { translate as t } from '@nextcloud/l10n'
import { cleanupPdfJsPage, releaseCanvas } from '../../utils/pdfjs'
import { isCropEffective, type PageCrop } from './crop-types'
import { applyCropToPdfPage, computePdfJsRenderViewport, cropImageBuffer, getVisiblePageSize } from './pdf-page-geometry'
import { executeRotatePage } from './pdf-rotate-engine'
import type { CompressionOp, ScanOperation } from './scan-types'
import { applyPipeline, createImageBuffer, imageDataToImageBuffer } from './scan-enhance-engine'
import { executeEnhancePage, inspectRasterScanPage, isImageBufferGrayscale, pageHasVectorOrTextOperators, resolvePageRenderScale } from './pdf-enhance-engine'

export interface ApplyPdfPageEditsOptions {
	pdfDoc: PDFDocument
	activePdfDoc: any | null
	totalPages: number
	pageRotations: number[]
	pageRotateCropToOriginal: Record<number, boolean>
	pageCrops: Record<number, PageCrop>
	pageEnhancements: Record<number, ScanOperation[]>
	deletedPages: Set<number>
	isPageEnhanced: (pageNum: number) => boolean
	yieldToBrowser: () => Promise<void>
	onProgress: (percent: number, text: string, current: number, total: number, shouldYield: boolean) => Promise<void>
}

export interface ApplyPdfPageEditsResult {
	modifiedRotations: boolean
	modifiedCrops: boolean
	modifiedDeletions: boolean
	modifiedEnhancements: boolean
	activeTotal: number
}

/**
 * Applies queued scan enhancements, rotations, crops, and page deletions to a loaded pdf-lib document.
 */
export async function applyPdfPageEdits(options: ApplyPdfPageEditsOptions): Promise<ApplyPdfPageEditsResult> {
	const {
		pdfDoc,
		activePdfDoc,
		totalPages,
		pageRotations,
		pageRotateCropToOriginal,
		pageCrops,
		pageEnhancements,
		deletedPages,
		isPageEnhanced,
		yieldToBrowser,
		onProgress,
	} = options

	const activeTotal = Math.max(1, totalPages - deletedPages.size)
	const pages = pdfDoc.getPages()

	let modifiedRotations = false
	let modifiedCrops = false
	let modifiedEnhancements = false
	let processedCount = 0

	for (let i = 0; i < pages.length; i++) {
		const pageNum = i + 1
		if (deletedPages.has(pageNum)) {
			continue
		}

		processedCount++
		const pageIsEnhanced = Boolean(isPageEnhanced(pageNum) && activePdfDoc)
		const startPct = 5 + ((processedCount - 1) / activeTotal) * 75
		const endPct = 5 + (processedCount / activeTotal) * 75

		await onProgress(
			startPct,
			pageIsEnhanced
				? t('sheetmusic', 'Enhancing page {current} of {total}…', { current: processedCount, total: activeTotal }, { escape: false })
				: t('sheetmusic', 'Processing page {current} of {total}…', { current: processedCount, total: activeTotal }, { escape: false }),
			processedCount,
			activeTotal,
			pageIsEnhanced,
		)

		// Calculate net rotation & crop upfront so raster baking can physically crop & rotate in one pass
		const rotDelta = pageRotations[i] ?? 0
		const crop = pageCrops[pageNum]
		const hasCrop = isCropEffective(crop)

		const origPage = pdfDoc.getPage(i)
		const currentAngle = origPage.getRotation()?.angle ?? 0
		const netAngle = ((currentAngle + rotDelta) % 360 + 360) % 360
		const isMultipleOf90 = Math.abs(netAngle % 90) < 0.001 || Math.abs((netAngle % 90) - 90) < 0.001
		const rounded90 = Math.round(netAngle / 90) * 90 % 360

		const scanInfo = inspectRasterScanPage(origPage)
		const shouldBakeRasterCropOrRotate = Boolean(
			!pageIsEnhanced &&
			activePdfDoc &&
			isMultipleOf90 &&
			(hasCrop || rotDelta !== 0) &&
			scanInfo.isRasterOnly,
		)

		let bakedCropAndRotationInRaster = false

		// 1. Raster pipeline:
		//    - Always runs when scan enhancements are configured for the page
		//    - Also runs for pure raster scan pages being cropped/rotated (90° multiples) so cropped-out pixels are truly discarded
		//    - For vector pages (or OCR pages with fonts), preserves vector content and applies hard MediaBox+CropBox below
		if ((pageIsEnhanced || shouldBakeRasterCropOrRotate) && activePdfDoc) {
			let pageToRender: any = null
			let enhanceCanvas: HTMLCanvasElement | null = null
			try {
				pageToRender = await activePdfDoc.getPage(pageNum)

				// Double-check operator list for hybrid pages (image + vector paths without fonts):
				// never rasterize vector graphics on a plain crop/rotate.
				if (!pageIsEnhanced && await pageHasVectorOrTextOperators(pageToRender)) {
					pageToRender = null
				}

				if (pageToRender) {
					const visibleSize = getVisiblePageSize(origPage)
					const scale = await resolvePageRenderScale(pageToRender, origPage)

					// When net rotation is a multiple of 90°, render upright at rounded90 so screen-space crop
					// and 90° rotation can be baked directly into the bitmap with /Rotate = 0.
					const renderRot = isMultipleOf90 ? rounded90 : 0
					const isPerpendicular = isMultipleOf90 && (rounded90 === 90 || rounded90 === 270)
					const dispW = isPerpendicular ? visibleSize.height : visibleSize.width
					const dispH = isPerpendicular ? visibleSize.width : visibleSize.height

					const { viewport: vp, width: targetW, height: targetH } = computePdfJsRenderViewport(
						pageToRender,
						scale,
						renderRot,
						{ width: dispW, height: dispH },
					)
					enhanceCanvas = document.createElement('canvas')
					enhanceCanvas.width = targetW
					enhanceCanvas.height = targetH
					const ctx = enhanceCanvas.getContext('2d')
					let rawBuffer: any = null
					if (ctx) {
						ctx.fillStyle = '#ffffff'
						ctx.fillRect(0, 0, enhanceCanvas.width, enhanceCanvas.height)
						await pageToRender.render({
							canvasContext: ctx,
							viewport: vp,
							background: 'rgb(255, 255, 255)',
						}).promise
						const imgData = ctx.getImageData(0, 0, enhanceCanvas.width, enhanceCanvas.height)
						rawBuffer = imageDataToImageBuffer(imgData)
					} else if (pageIsEnhanced) {
						// Headless / test environment fallback when 2D canvas context is unavailable
						rawBuffer = createImageBuffer(targetW, targetH, 4)
						rawBuffer.data.fill(255)
					}

					if (rawBuffer) {
						let workingBuffer = rawBuffer
						let targetPageW = dispW
						let targetPageH = dispH

						if (isMultipleOf90 && hasCrop && crop) {
							workingBuffer = cropImageBuffer(rawBuffer, crop)
							targetPageW = Math.max(1, dispW * crop.width)
							targetPageH = Math.max(1, dispH * crop.height)
						}

						if (pageIsEnhanced) {
							await yieldToBrowser()
							const enhancedBuffer = applyPipeline(workingBuffer, pageEnhancements[pageNum], {
								skipJpegSimulation: true,
							})
							await yieldToBrowser()
							await executeEnhancePage(pdfDoc, {
								pageIndex: i,
								enhancedImageBuffer: enhancedBuffer,
								operations: pageEnhancements[pageNum],
								targetSize: isMultipleOf90 ? { width: targetPageW, height: targetPageH } : visibleSize,
								targetRotation: isMultipleOf90 ? 0 : currentAngle,
							})
							modifiedEnhancements = true
						} else {
							// Pure raster scan crop/rotate: preserve JPEG compression when original scan was JPEG
							const autoCompression: CompressionOp | undefined = scanInfo.preferJpeg
								? {
									id: 'raster-crop-jpeg',
									type: 'compression',
									format: 'jpeg',
									quality: 90,
									colorMode: (scanInfo.isGrayscale || isImageBufferGrayscale(workingBuffer)) ? 'grayscale' : 'color',
									enabled: true,
								}
								: undefined
							await yieldToBrowser()
							await executeEnhancePage(pdfDoc, {
								pageIndex: i,
								enhancedImageBuffer: workingBuffer,
								compression: autoCompression,
								targetSize: { width: targetPageW, height: targetPageH },
								targetRotation: 0,
							})
						}

						if (isMultipleOf90) {
							bakedCropAndRotationInRaster = true
							if (rotDelta !== 0) {
								modifiedRotations = true
							}
							if (hasCrop) {
								modifiedCrops = true
							}
						}
					}
				}
			} catch (enhErr) {
				console.warn(`Could not enhance page ${pageNum}`, enhErr)
			} finally {
				releaseCanvas(enhanceCanvas)
				cleanupPdfJsPage(pageToRender)
			}
		}

		// 2. Apply rotation & crop for vector pages, arbitrary angles, or headless fallback
		if (!bakedCropAndRotationInRaster) {
			const page = pdfDoc.getPage(i)

			if (!isMultipleOf90) {
				const cropToOriginal = pageRotateCropToOriginal[pageNum] ?? false
				await executeRotatePage(pdfDoc, {
					pageIndex: i,
					angleDegrees: rotDelta,
					crop: hasCrop ? crop : undefined,
					cropToOriginalSize: cropToOriginal,
				})
				modifiedRotations = true
				if (hasCrop) {
					modifiedCrops = true
				}
			} else {
				if (rotDelta !== 0) {
					page.setRotation(degrees(rounded90))
					modifiedRotations = true
				}

				if (hasCrop && crop) {
					applyCropToPdfPage(page, crop, rounded90)
					modifiedCrops = true
				}
			}
		}

		await onProgress(
			endPct,
			pageIsEnhanced
				? t('sheetmusic', 'Enhanced page {current} of {total}', { current: processedCount, total: activeTotal }, { escape: false })
				: t('sheetmusic', 'Processed page {current} of {total}', { current: processedCount, total: activeTotal }, { escape: false }),
			processedCount,
			activeTotal,
			false,
		)
	}

	// 4. Remove deleted pages in descending order to avoid index shifts
	let modifiedDeletions = false
	if (deletedPages.size > 0) {
		const indicesToDelete = Array.from(deletedPages)
			.map((p) => p - 1)
			.sort((a, b) => b - a)

		for (const idx of indicesToDelete) {
			if (idx >= 0 && idx < pdfDoc.getPageCount()) {
				pdfDoc.removePage(idx)
				modifiedDeletions = true
			}
		}
	}

	return {
		modifiedRotations,
		modifiedCrops,
		modifiedDeletions,
		modifiedEnhancements,
		activeTotal,
	}
}

/**
 * Formats the localized success notification message describing which PDF edits were saved.
 */
export function formatPdfSaveSuccessMessage(
	songTitle: string,
	flags: {
		modifiedRotations: boolean
		modifiedCrops: boolean
		modifiedDeletions: boolean
		modifiedEnhancements: boolean
		hasAnyJoin: boolean
		hasAnyPlace?: boolean
	},
): string {
	const { modifiedRotations, modifiedCrops, modifiedDeletions, modifiedEnhancements, hasAnyJoin, hasAnyPlace = false } = flags
	const hasMultipleTypes = [modifiedRotations, modifiedCrops, modifiedDeletions, modifiedEnhancements, hasAnyJoin, hasAnyPlace].filter(Boolean).length > 1
	if (hasMultipleTypes || hasAnyJoin || hasAnyPlace) {
		return t('sheetmusic', 'PDF changes saved successfully for "{title}".', { title: songTitle }, { escape: false })
	}
	if (modifiedEnhancements) {
		return t('sheetmusic', 'Enhanced scan PDF saved successfully for "{title}".', { title: songTitle }, { escape: false })
	}
	if (modifiedDeletions) {
		return t('sheetmusic', 'Pages deleted and PDF saved successfully for "{title}".', { title: songTitle }, { escape: false })
	}
	if (modifiedRotations) {
		return t('sheetmusic', 'Rotated PDF saved successfully for "{title}".', { title: songTitle }, { escape: false })
	}
	return t('sheetmusic', 'Cropped PDF saved successfully for "{title}".', { title: songTitle }, { escape: false })
}
