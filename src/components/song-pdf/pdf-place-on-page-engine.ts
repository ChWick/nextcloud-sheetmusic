/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { PDFDocument, degrees } from 'pdf-lib'
import type { PageCrop } from './crop-types'
import { computeCropBoxForRotation, isCropEffective } from './crop-types'
import { getVisiblePageBox } from './pdf-page-geometry'
import { calculateRotatedBoundingBox } from './pdf-rotate-engine'

export type PaperSizeId = 'a4' | 'letter' | 'legal' | 'a5'
export type PageOrientation = 'portrait' | 'landscape'
export type VerticalAlign = 'top' | 'center' | 'bottom'
export type HorizontalAlign = 'left' | 'center' | 'right'
export type PlaceScaleMode = 'fit' | 'original'

export interface PaperSizeSpec {
	id: PaperSizeId
	label: string
	/** Portrait width in PDF points (72 pt = 1 in) */
	widthPt: number
	/** Portrait height in PDF points (72 pt = 1 in) */
	heightPt: number
	/** Portrait dimensions formatted in mm or inches for display */
	metricLabel: string
}

export const PAPER_SIZES: Record<PaperSizeId, PaperSizeSpec> = {
	a4: {
		id: 'a4',
		label: 'A4',
		widthPt: 595.28,
		heightPt: 841.89,
		metricLabel: '210 × 297 mm',
	},
	letter: {
		id: 'letter',
		label: 'US Letter',
		widthPt: 612,
		heightPt: 792,
		metricLabel: '8.5 × 11 in',
	},
	legal: {
		id: 'legal',
		label: 'US Legal',
		widthPt: 612,
		heightPt: 1008,
		metricLabel: '8.5 × 14 in',
	},
	a5: {
		id: 'a5',
		label: 'A5',
		widthPt: 419.53,
		heightPt: 595.28,
		metricLabel: '148 × 210 mm',
	},
}

export const PAPER_SIZE_LIST: PaperSizeSpec[] = [
	PAPER_SIZES.a4,
	PAPER_SIZES.letter,
	PAPER_SIZES.legal,
	PAPER_SIZES.a5,
]

export interface PlacementOptions {
	verticalAlign?: VerticalAlign
	horizontalAlign?: HorizontalAlign
	margin?: number
	scaleMode?: PlaceScaleMode
	/** Scale multiplier in percent (25..150, default 100) */
	scalePercent?: number
}

export interface PlacementRect {
	/** Left offset in top-left UI space (pt) */
	x: number
	/** Top offset in top-left UI space (pt) */
	y: number
	/** Bottom offset in PDF bottom-left coordinate space (pt) */
	pdfY: number
	/** Drawn width in pt */
	width: number
	/** Drawn height in pt */
	height: number
	/** Applied scale factor relative to source content */
	scale: number
	/** Whether the drawn content exceeds the target page bounds */
	exceedsPage: boolean
}

export interface PlaceOnPageOptions extends PlacementOptions {
	/** 0-based page indices to place onto blank target pages */
	pageIndices: number[]
	paperSize?: PaperSizeId
	orientation?: PageOrientation
	/** Optional pending 1-based page crops to bake in */
	crops?: Record<number, PageCrop>
	/** Optional pending 0-based page rotation deltas (CW degrees) to bake in */
	rotations?: number[]
}

/**
 * Returns target page dimensions in PDF points for a paper size and orientation.
 */
export function getTargetPageDimensions(
	paperSize: PaperSizeId = 'a4',
	orientation: PageOrientation = 'portrait',
): { width: number; height: number } {
	const spec = PAPER_SIZES[paperSize] ?? PAPER_SIZES.a4
	if (orientation === 'landscape') {
		return { width: spec.heightPt, height: spec.widthPt }
	}
	return { width: spec.widthPt, height: spec.heightPt }
}

/**
 * Computes exact placement rectangle for a source page of (contentWidth × contentHeight)
 * onto a blank target page of (targetWidth × targetHeight).
 *
 * Shared between the live UI preview and the pdf-lib drawing engine so preview matches output 1:1.
 */
export function computePlacementRect(
	contentWidth: number,
	contentHeight: number,
	targetWidth: number,
	targetHeight: number,
	options: PlacementOptions = {},
): PlacementRect {
	const verticalAlign = options.verticalAlign ?? 'center'
	const horizontalAlign = options.horizontalAlign ?? 'center'
	const margin = Math.max(0, Math.min(options.margin ?? 0, Math.min(targetWidth, targetHeight) * 0.4))
	const scaleMode = options.scaleMode ?? 'fit'
	const scaleMultiplier = Math.max(0.1, Math.min(2.0, (options.scalePercent ?? 100) / 100))

	const safeContentW = Math.max(1, contentWidth)
	const safeContentH = Math.max(1, contentHeight)
	const availW = Math.max(1, targetWidth - margin * 2)
	const availH = Math.max(1, targetHeight - margin * 2)

	const baseScale = scaleMode === 'fit'
		? Math.min(availW / safeContentW, availH / safeContentH)
		: 1.0

	const scale = baseScale * scaleMultiplier
	const width = safeContentW * scale
	const height = safeContentH * scale

	let x: number
	if (horizontalAlign === 'left') {
		x = margin
	} else if (horizontalAlign === 'right') {
		x = targetWidth - margin - width
	} else {
		x = (targetWidth - width) / 2
	}

	let y: number
	if (verticalAlign === 'top') {
		y = margin
	} else if (verticalAlign === 'bottom') {
		y = targetHeight - margin - height
	} else {
		y = (targetHeight - height) / 2
	}

	const pdfY = targetHeight - y - height
	const exceedsPage = width > targetWidth + 0.5 || height > targetHeight + 0.5

	return {
		x,
		y,
		pdfY,
		width,
		height,
		scale,
		exceedsPage,
	}
}

/**
 * Places one or more pages of a PDFDocument onto blank target pages (e.g. A4 portrait),
 * baking any pending crops and rotations while preserving vector/raster content losslessly.
 */
export async function executePlaceOnPage(
	pdfDoc: PDFDocument,
	options: PlaceOnPageOptions,
): Promise<{ targetWidth: number; targetHeight: number; placedCount: number }> {
	const {
		pageIndices,
		paperSize = 'a4',
		orientation = 'portrait',
		verticalAlign = 'center',
		horizontalAlign = 'center',
		margin = 0,
		scaleMode = 'fit',
		scalePercent = 100,
		crops,
		rotations,
	} = options

	const pageCount = pdfDoc.getPageCount()
	const uniqueIndices = Array.from(new Set(pageIndices))
		.filter((idx) => Number.isInteger(idx) && idx >= 0 && idx < pageCount)
		.sort((a, b) => a - b)

	if (uniqueIndices.length === 0) {
		throw new Error('No valid page indices provided for placing onto a blank page.')
	}

	const { width: targetW, height: targetH } = getTargetPageDimensions(paperSize, orientation)

	for (const idx of uniqueIndices) {
		const page = pdfDoc.getPage(idx)

		// Ensure page has a content stream so pdf-lib embedPage does not fail on blank pages
		if (!page.node.Contents()) {
			page.drawRectangle({ x: 0, y: 0, width: 0, height: 0 })
		}

		const origBox = getVisiblePageBox(page)
		const currentAngle = page.getRotation()?.angle ?? 0
		const rotDelta = rotations?.[idx] ?? 0
		const netAngle = (((currentAngle + rotDelta) % 360) + 360) % 360

		const crop = crops?.[idx + 1]
		const bBox = isCropEffective(crop)
			? computeCropBoxForRotation(origBox.x, origBox.y, origBox.width, origBox.height, crop, netAngle)
			: origBox

		const embedBox = {
			left: bBox.x,
			bottom: bBox.y,
			right: bBox.x + bBox.width,
			top: bBox.y + bBox.height,
		}

		const emb = await pdfDoc.embedPage(page, embedBox)

		// Compute effective upright bounding box dimensions after net CW rotation
		const unscaledRotBox = calculateRotatedBoundingBox(emb.width, emb.height, netAngle)
		const placement = computePlacementRect(
			unscaledRotBox.bboxWidth,
			unscaledRotBox.bboxHeight,
			targetW,
			targetH,
			{
				verticalAlign,
				horizontalAlign,
				margin,
				scaleMode,
				scalePercent,
			},
		)

		const scaledW = emb.width * placement.scale
		const scaledH = emb.height * placement.scale
		const scaledRotBox = calculateRotatedBoundingBox(scaledW, scaledH, netAngle)

		const drawX = placement.x - scaledRotBox.minX
		const drawY = placement.pdfY - scaledRotBox.minY

		const newPage = pdfDoc.insertPage(idx, [targetW, targetH])
		newPage.drawPage(emb, {
			x: drawX,
			y: drawY,
			width: scaledW,
			height: scaledH,
			rotate: degrees(scaledRotBox.pdfAngle),
		})

		// Remove original page (shifted to idx + 1)
		pdfDoc.removePage(idx + 1)
	}

	return {
		targetWidth: targetW,
		targetHeight: targetH,
		placedCount: uniqueIndices.length,
	}
}
