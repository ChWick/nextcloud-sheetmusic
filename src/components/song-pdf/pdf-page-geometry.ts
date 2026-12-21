/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { PDFName, type PDFPage } from 'pdf-lib'
import { computeCropBoxForRotation, type CropBox, type PageCrop } from './crop-types'
import type { ImageBuffer } from './scan-types'

export interface PageSize {
	width: number
	height: number
}

/**
 * Returns the effective visible bounding box of a pdf-lib page in unrotated PDF user space.
 *
 * Per PDF specification (ISO 32000-1 §14.11.2), the visible region of a page is the
 * intersection of its CropBox (defaulting to MediaBox if omitted) and its MediaBox.
 * Unlike `page.getSize()` — which always returns the full MediaBox and ignores crops —
 * this matches the region rendered by pdf.js viewports.
 */
export function getVisiblePageBox(page: PDFPage): CropBox {
	const media = page.getMediaBox()
	const crop = page.getCropBox()

	if (!crop) {
		return {
			x: media.x,
			y: media.y,
			width: media.width,
			height: media.height,
		}
	}

	const x1 = Math.max(media.x, crop.x)
	const y1 = Math.max(media.y, crop.y)
	const x2 = Math.min(media.x + media.width, crop.x + crop.width)
	const y2 = Math.min(media.y + media.height, crop.y + crop.height)

	const width = x2 - x1
	const height = y2 - y1

	if (width > 0 && height > 0) {
		return { x: x1, y: y1, width, height }
	}

	return {
		x: media.x,
		y: media.y,
		width: media.width,
		height: media.height,
	}
}

/**
 * Returns the visible width and height of a pdf-lib page in unrotated PDF user space
 * (respecting CropBox ∩ MediaBox).
 */
export function getVisiblePageSize(page: PDFPage): PageSize {
	const box = getVisiblePageBox(page)
	return { width: box.width, height: box.height }
}

/**
 * Applies a normalized screen-space PageCrop to a pdf-lib page relative to its current
 * visible page box and net rotation angle (0, 90, 180, 270 degrees).
 *
 * Updates both MediaBox and CropBox (plus TrimBox/BleedBox/ArtBox if present) so that
 * every PDF viewer, printer, and downstream tool sees the exact cropped page dimensions
 * while preserving vector content losslessly.
 */
export function applyCropToPdfPage(
	page: PDFPage,
	crop: PageCrop,
	rotationDegrees = 0,
): CropBox {
	const visible = getVisiblePageBox(page)
	const box = computeCropBoxForRotation(
		visible.x,
		visible.y,
		visible.width,
		visible.height,
		crop,
		rotationDegrees,
	)
	page.setMediaBox(box.x, box.y, box.width, box.height)
	page.setCropBox(box.x, box.y, box.width, box.height)
	if (page.node.get(PDFName.of('TrimBox'))) {
		page.setTrimBox(box.x, box.y, box.width, box.height)
	}
	if (page.node.get(PDFName.of('BleedBox'))) {
		page.setBleedBox(box.x, box.y, box.width, box.height)
	}
	if (page.node.get(PDFName.of('ArtBox'))) {
		page.setArtBox(box.x, box.y, box.width, box.height)
	}
	return box
}

/**
 * Physically crops an ImageBuffer to the given normalized screen-space PageCrop,
 * discarding all pixels outside the crop region.
 */
export function cropImageBuffer(img: ImageBuffer, crop: PageCrop): ImageBuffer {
	const sx = Math.max(0, Math.min(img.width - 1, Math.round(crop.left * img.width)))
	const sy = Math.max(0, Math.min(img.height - 1, Math.round(crop.top * img.height)))
	const sw = Math.max(1, Math.min(img.width - sx, Math.round(crop.width * img.width)))
	const sh = Math.max(1, Math.min(img.height - sy, Math.round(crop.height * img.height)))

	if (sx === 0 && sy === 0 && sw === img.width && sh === img.height) {
		return img
	}

	const ch = img.channels
	const out = new Uint8ClampedArray(sw * sh * ch)
	const srcRowStride = img.width * ch
	const dstRowStride = sw * ch

	for (let row = 0; row < sh; row++) {
		const srcStart = (sy + row) * srcRowStride + sx * ch
		out.set(img.data.subarray(srcStart, srcStart + dstRowStride), row * dstRowStride)
	}

	return {
		width: sw,
		height: sh,
		channels: ch,
		data: out,
	}
}

/**
 * Computes pixel render dimensions and pdf.js viewport for rendering a page at a target scale.
 * Falls back cleanly when a mocked or non-standard pdf.js viewport ignores the scale parameter.
 */
export function computePdfJsRenderViewport(
	pdfjsPage: any,
	scale: number,
	rotation = 0,
	fallbackSize?: PageSize,
): { viewport: any; width: number; height: number } {
	const unscaled = pdfjsPage.getViewport({ scale: 1.0, rotation })
	const viewport = pdfjsPage.getViewport({ scale, rotation })
	const vpScaled = Math.abs(viewport.width - unscaled.width * scale) < 2

	const baseW = (fallbackSize && fallbackSize.width > 0) ? fallbackSize.width : Math.max(1, unscaled.width)
	const baseH = (fallbackSize && fallbackSize.height > 0) ? fallbackSize.height : Math.max(1, unscaled.height)

	const width = vpScaled
		? Math.max(1, Math.round(viewport.width))
		: Math.max(1, Math.round(baseW * scale))
	const height = vpScaled
		? Math.max(1, Math.round(viewport.height))
		: Math.max(1, Math.round(baseH * scale))

	return { viewport, width, height }
}
