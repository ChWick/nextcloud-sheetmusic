import type { PageCrop } from './crop-types'
import { computeCropBoxForRotation, isCropEffective } from './crop-types'
import { getVisiblePageBox } from './pdf-page-geometry'
import { calculateRotatedBoundingBox } from './pdf-rotate-engine'
import {
	getTargetPageDimensions,
	type PageOrientation,
	type PaperSizeId,
} from './pdf-place-on-page-engine'
import { PDFDocument, degrees } from 'pdf-lib'

export type JoinLayout = 'vertical' | 'horizontal'

/**
 * Normalized placement box on the target output page (0..1 fractions in top-left UI coordinates).
 */
export interface JoinPagePlacementBox {
	x: number
	y: number
	width: number
	height: number
}

export interface JoinFitInfo {
	fitsOnStandardPage: boolean
	contentWidth: number
	contentHeight: number
	standardWidth: number
	standardHeight: number
	widthPercentage: number
	heightPercentage: number
	requiredScale: number
}

export interface JoinPagesOptions {
	pageIdx1: number // 0-based index of page A
	pageIdx2: number // 0-based index of page B
	layout: JoinLayout
	fitToStandardPage?: boolean
	scaleToFit?: boolean
	gap?: number
	crop1?: PageCrop
	crop2?: PageCrop
	rotation1?: number
	rotation2?: number
	scale1?: number // relative scale of pageIdx1 (default 1.0)
	scale2?: number // relative scale of pageIdx2 (default 1.0)
	paperSize?: PaperSizeId
	orientation?: PageOrientation
	box1?: JoinPagePlacementBox
	box2?: JoinPagePlacementBox
}

/**
 * Computes initial 50/50 placement boxes for Page A and Page B inside a target page
 * of dimensions `targetDim`, preserving each source page's aspect ratio.
 */
export function computeInitialHalfPlacements(
	dimA: { width: number; height: number },
	dimB: { width: number; height: number },
	targetDim: { width: number; height: number },
	layout: JoinLayout = 'vertical',
	paddingFraction = 0.02,
): { boxA: JoinPagePlacementBox; boxB: JoinPagePlacementBox } {
	const tw = Math.max(1, targetDim.width)
	const th = Math.max(1, targetDim.height)
	const padX = Math.max(0, Math.min(0.15, paddingFraction))
	const padY = Math.max(0, Math.min(0.15, paddingFraction))

	function fitInRegion(
		src: { width: number; height: number },
		rx: number,
		ry: number,
		rw: number,
		rh: number,
	): JoinPagePlacementBox {
		const sw = Math.max(1, src.width)
		const sh = Math.max(1, src.height)
		const regionW = rw * tw
		const regionH = rh * th
		const scale = Math.min(regionW / sw, regionH / sh)
		const wNorm = (sw * scale) / tw
		const hNorm = (sh * scale) / th
		return {
			x: rx + (rw - wNorm) / 2,
			y: ry + (rh - hNorm) / 2,
			width: wNorm,
			height: hNorm,
		}
	}

	if (layout === 'vertical') {
		const halfH = 0.5
		const boxA = fitInRegion(dimA, padX, padY, 1 - padX * 2, halfH - padY * 1.5)
		const boxB = fitInRegion(dimB, padX, halfH + padY * 0.5, 1 - padX * 2, halfH - padY * 1.5)
		return { boxA, boxB }
	}

	const halfW = 0.5
	const boxA = fitInRegion(dimA, padX, padY, halfW - padX * 1.5, 1 - padY * 2)
	const boxB = fitInRegion(dimB, halfW + padX * 0.5, padY, halfW - padX * 1.5, 1 - padY * 2)
	return { boxA, boxB }
}

/**
 * Returns effective display dimensions (width, height) of a page given its original
 * media/crop box, optional crop fraction, and net rotation.
 */
export function getEffectivePageDimensions(
	origWidth: number,
	origHeight: number,
	crop?: PageCrop,
	rotation = 0,
): { width: number; height: number } {
	const rot = ((rotation % 360) + 360) % 360
	const isPerpendicular = rot === 90 || rot === 270

	let w = origWidth
	let h = origHeight

	if (crop && (crop.left > 0.005 || crop.top > 0.005 || crop.width < 0.995 || crop.height < 0.995)) {
		w = origWidth * crop.width
		h = origHeight * crop.height
	}

	if (isPerpendicular) {
		return { width: h, height: w }
	}

	return { width: w, height: h }
}

/**
 * Checks whether two pages (with their respective crops and rotations) can fit
 * onto a single standard target page in vertical or horizontal orientation.
 */
export function computeJoinFitInfo(
	dimA: { width: number; height: number },
	dimB: { width: number; height: number },
	stdDim: { width: number; height: number },
	layout: JoinLayout = 'vertical',
	gap = 12,
	scaleA = 1,
	scaleB = 1,
): JoinFitInfo {
	const stdW = stdDim.width || 595.28
	const stdH = stdDim.height || 841.89

	const wA = dimA.width * scaleA
	const hA = dimA.height * scaleA
	const wB = dimB.width * scaleB
	const hB = dimB.height * scaleB

	let contentWidth: number
	let contentHeight: number

	if (layout === 'vertical') {
		contentWidth = Math.max(wA, wB)
		contentHeight = hA + hB + gap
	} else {
		contentWidth = wA + wB + gap
		contentHeight = Math.max(hA, hB)
	}

	const fitsOnStandardPage = contentWidth <= stdW && contentHeight <= stdH
	const widthPercentage = Math.round((contentWidth / stdW) * 100)
	const heightPercentage = Math.round((contentHeight / stdH) * 100)

	const requiredScale = Math.min(
		1,
		(stdW - 16) / contentWidth,
		(stdH - 16) / contentHeight,
	)

	return {
		fitsOnStandardPage,
		contentWidth,
		contentHeight,
		standardWidth: stdW,
		standardHeight: stdH,
		widthPercentage,
		heightPercentage,
		requiredScale: Math.max(0.1, Math.min(1, requiredScale)),
	}
}

/**
 * Merges two pages into a single joined page inside a PDFDocument.
 * Inserts the joined page at pageIdx1, and removes both original pages.
 */
export async function executeJoinTwoPages(
	pdfDoc: PDFDocument,
	options: JoinPagesOptions,
): Promise<{ targetWidth: number; targetHeight: number }> {
	const {
		pageIdx1,
		pageIdx2,
		layout = 'vertical',
		fitToStandardPage = true,
		scaleToFit = true,
		gap = 12,
		crop1,
		crop2,
		rotation1 = 0,
		rotation2 = 0,
		scale1 = 1,
		scale2 = 1,
		paperSize,
		orientation,
		box1,
		box2,
	} = options

	const pageCount = pdfDoc.getPageCount()
	if (pageIdx1 < 0 || pageIdx1 >= pageCount || pageIdx2 < 0 || pageIdx2 >= pageCount || pageIdx1 === pageIdx2) {
		throw new Error('Invalid page indices for joining pages.')
	}

	// Always treat first page in document order as pageA for page removal/insertion index
	const isReversed = pageIdx1 > pageIdx2
	const idxA = isReversed ? pageIdx2 : pageIdx1
	const idxB = isReversed ? pageIdx1 : pageIdx2
	const cropA = isReversed ? crop2 : crop1
	const cropB = isReversed ? crop1 : crop2
	const rotA = isReversed ? rotation2 : rotation1
	const rotB = isReversed ? rotation1 : rotation2
	const sA = isReversed ? scale2 : scale1
	const sB = isReversed ? scale1 : scale2
	const boxA = isReversed ? box2 : box1
	const boxB = isReversed ? box1 : box2

	const pA = pdfDoc.getPage(idxA)
	const pB = pdfDoc.getPage(idxB)

	// Ensure pages have content streams so pdf-lib embedPages does not fail on blank pages
	if (!pA.node.Contents()) {
		pA.drawRectangle({ x: 0, y: 0, width: 0, height: 0 })
	}
	if (!pB.node.Contents()) {
		pB.drawRectangle({ x: 0, y: 0, width: 0, height: 0 })
	}

	// Standard reference dimension (explicit paper size if provided, otherwise page A's media box)
	const stdBox = pA.getMediaBox()
	const explicitTarget = paperSize ? getTargetPageDimensions(paperSize, orientation ?? 'portrait') : null
	const stdW = explicitTarget?.width ?? (stdBox.width || 595.28)
	const stdH = explicitTarget?.height ?? (stdBox.height || 841.89)

	// Compute bounding boxes for embedding
	const origBoxA = getVisiblePageBox(pA)
	const origBoxB = getVisiblePageBox(pB)

	const netAngleA = (((pA.getRotation()?.angle ?? 0) + rotA) % 360 + 360) % 360
	const netAngleB = (((pB.getRotation()?.angle ?? 0) + rotB) % 360 + 360) % 360

	const bBoxA = isCropEffective(cropA)
		? computeCropBoxForRotation(origBoxA.x, origBoxA.y, origBoxA.width, origBoxA.height, cropA, netAngleA)
		: origBoxA

	const bBoxB = isCropEffective(cropB)
		? computeCropBoxForRotation(origBoxB.x, origBoxB.y, origBoxB.width, origBoxB.height, cropB, netAngleB)
		: origBoxB

	const embedBoxA = {
		left: bBoxA.x,
		bottom: bBoxA.y,
		right: bBoxA.x + bBoxA.width,
		top: bBoxA.y + bBoxA.height,
	}
	const embedBoxB = {
		left: bBoxB.x,
		bottom: bBoxB.y,
		right: bBoxB.x + bBoxB.width,
		top: bBoxB.y + bBoxB.height,
	}

	const [embA, embB] = await pdfDoc.embedPages([pA, pB], [embedBoxA, embedBoxB])

	// Interactive free-placement mode: draw each page inside its normalized bounding box on target page
	if (boxA && boxB) {
		const targetW = stdW
		const targetH = stdH
		const newPage = pdfDoc.insertPage(idxA, [targetW, targetH])

		const drawInBox = (emb: typeof embA, box: JoinPagePlacementBox, netAngle: number) => {
			const boxW = Math.max(1, box.width * targetW)
			const boxH = Math.max(1, box.height * targetH)
			const boxX = box.x * targetW
			const boxPdfY = targetH - (box.y + box.height) * targetH

			const unscaledRot = calculateRotatedBoundingBox(emb.width, emb.height, netAngle)
			const fitScale = Math.min(boxW / Math.max(1, unscaledRot.bboxWidth), boxH / Math.max(1, unscaledRot.bboxHeight))
			const scaledW = emb.width * fitScale
			const scaledH = emb.height * fitScale
			const scaledRot = calculateRotatedBoundingBox(scaledW, scaledH, netAngle)

			// Center inside the bounding box if aspect ratios differ slightly
			const offsetX = (boxW - scaledRot.bboxWidth) / 2
			const offsetY = (boxH - scaledRot.bboxHeight) / 2

			newPage.drawPage(emb, {
				x: boxX + offsetX - scaledRot.minX,
				y: boxPdfY + offsetY - scaledRot.minY,
				width: scaledW,
				height: scaledH,
				rotate: degrees(scaledRot.pdfAngle),
			})
		}

		// Draw in user-selected order so Page B renders on top of Page A when overlapping
		if (isReversed) {
			drawInBox(embB, boxB, netAngleB)
			drawInBox(embA, boxA, netAngleA)
		} else {
			drawInBox(embA, boxA, netAngleA)
			drawInBox(embB, boxB, netAngleB)
		}

		const removeIdx1 = idxB + 1
		const removeIdx2 = idxA + 1
		pdfDoc.removePage(removeIdx1)
		pdfDoc.removePage(removeIdx2)

		return { targetWidth: targetW, targetHeight: targetH }
	}

	const wA = embA.width * sA
	const hA = embA.height * sA
	const wB = embB.width * sB
	const hB = embB.height * sB

	let targetW: number
	let targetH: number
	let scale = 1

	let aX = 0
	let aY = 0
	let bX = 0
	let bY = 0

	if (layout === 'vertical') {
		const naturalW = Math.max(wA, wB)
		const naturalH = hA + hB + gap

		if (fitToStandardPage) {
			targetW = stdW
			targetH = stdH
			if (scaleToFit && (naturalW > targetW || naturalH > targetH)) {
				scale = Math.min(1, (targetW - 16) / naturalW, (targetH - 16) / naturalH)
			}
		} else {
			targetW = naturalW + 16
			targetH = naturalH + 16
		}

		const scaledHA = hA * scale
		const scaledHB = hB * scale
		const scaledWA = wA * scale
		const scaledWB = wB * scale

		const totalContentH = scaledHA + scaledHB + gap
		const vMargin = Math.max(0, (targetH - totalContentH) / 2)

		// Page B is bottom
		bX = (targetW - scaledWB) / 2
		bY = vMargin

		// Page A is top
		aX = (targetW - scaledWA) / 2
		aY = bY + scaledHB + gap
	} else {
		// Horizontal: Page A on left, Page B on right
		const naturalW = wA + wB + gap
		const naturalH = Math.max(hA, hB)

		if (fitToStandardPage) {
			targetW = stdW
			targetH = stdH
			if (scaleToFit && (naturalW > targetW || naturalH > targetH)) {
				scale = Math.min(1, (targetW - 16) / naturalW, (targetH - 16) / naturalH)
			}
		} else {
			targetW = naturalW + 16
			targetH = naturalH + 16
		}

		const scaledWA = wA * scale
		const scaledWB = wB * scale
		const scaledHA = hA * scale
		const scaledHB = hB * scale

		const totalContentW = scaledWA + scaledWB + gap
		const hMargin = Math.max(0, (targetW - totalContentW) / 2)

		// Page A is left
		aX = hMargin
		aY = (targetH - scaledHA) / 2

		// Page B is right
		bX = aX + scaledWA + gap
		bY = (targetH - scaledHB) / 2
	}

	// Insert new combined page at idxA
	const newPage = pdfDoc.insertPage(idxA, [targetW, targetH])
	newPage.drawPage(embA, { x: aX, y: aY, width: wA * scale, height: hA * scale })
	newPage.drawPage(embB, { x: bX, y: bY, width: wB * scale, height: hB * scale })

	// Remove original two pages in descending order
	// Since newPage was inserted at idxA, original pA is now at idxA + 1, original pB is at idxB + 1
	const removeIdx1 = idxB + 1
	const removeIdx2 = idxA + 1
	pdfDoc.removePage(removeIdx1)
	pdfDoc.removePage(removeIdx2)

	return { targetWidth: targetW, targetHeight: targetH }
}

