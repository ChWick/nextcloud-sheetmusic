/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import {
	degrees,
	LineCapStyle,
	type PDFDocument,
	type PDFFont,
	type PDFPage,
	rgb,
	type RGB,
	StandardFonts,
} from 'pdf-lib'
import type { AnnotationLayer, SheetAnnotation } from '../types/annotation'
import {
	getAnnotationDashArray,
	getAnnotationDisplaySymbol,
	getAnnotationPath,
	getAnnotationPressurePath,
	getAnnotationTextLayout,
	getStampInkBounds,
	getStampRenderFontSize,
	getStampRenderPosition,
	getViewBoxHeight,
	hasPressurePoints,
	isPathShape,
	VIEWBOX_WIDTH,
} from './annotation'
import {
	createDefaultAnnotationLayers,
	filterAndSortAnnotationsForLayers,
	getAnnotationLayerIds,
} from './annotationLayers'
import { getLinkCircleGeometry, getLinkStyle, resolveLinkColors } from './annotationLinks'
import { buildCustomStampPreviewSrc, extractCustomStampFromAnnotation, normalizeStampRotation } from './customStamps'
import { getMusicFontFamily, type MusicFontId } from './musicFont'
import { getStampDefinition } from './musicSymbols'
import { toWinAnsiSafe, truncatePdfText } from './pdf-export-helpers'

export interface EmbeddedFontSet {
	sans: PDFFont
	sansBold: PDFFont
	sansItalic: PDFFont
	sansBoldItalic: PDFFont
	serif: PDFFont
	serifBold: PDFFont
	serifItalic: PDFFont
	serifBoldItalic: PDFFont
	mono: PDFFont
	monoBold: PDFFont
	monoItalic: PDFFont
	monoBoldItalic: PDFFont
}

export interface FlattenAnnotationsOptions {
	/** Selected layer IDs to include. Pass `null` to include all annotations regardless of layer. */
	selectedLayerIds?: Set<number> | null
	/** Known layer definitions for ordering (optional). */
	layers?: AnnotationLayer[]
	/** Music font for SMuFL stamp rasterization (default 'bravura'). */
	musicFont?: MusicFontId
	/** Whether to flatten interactive jump links onto the PDF (default false). */
	includeLinks?: boolean
}

/**
 * Parse a CSS hex or rgb()/rgba() color string into a pdf-lib RGB color.
 *
 * @param color CSS color string
 * @param fallback Fallback RGB color
 */
export function parseCssColorToRgb(color: string | undefined | null, fallback: RGB = rgb(0, 0, 0)): RGB {
	if (!color || color === 'transparent' || color === 'none') {
		return fallback
	}
	const trimmed = color.trim().toLowerCase()

	// Hex: #rgb, #rrggbb, #rrggbbaa
	if (trimmed.startsWith('#')) {
		const hex = trimmed.slice(1)
		if (hex.length === 3 || hex.length === 4) {
			const r = Number.parseInt(hex[0] + hex[0], 16)
			const g = Number.parseInt(hex[1] + hex[1], 16)
			const b = Number.parseInt(hex[2] + hex[2], 16)
			if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
				return rgb(r / 255, g / 255, b / 255)
			}
		} else if (hex.length === 6 || hex.length === 8) {
			const r = Number.parseInt(hex.slice(0, 2), 16)
			const g = Number.parseInt(hex.slice(2, 4), 16)
			const b = Number.parseInt(hex.slice(4, 6), 16)
			if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
				return rgb(r / 255, g / 255, b / 255)
			}
		}
	}

	// rgb(r, g, b) or rgba(r, g, b, a)
	const rgbMatch = trimmed.match(/^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)/)
	if (rgbMatch) {
		const r = Math.min(255, Math.max(0, Number(rgbMatch[1])))
		const g = Math.min(255, Math.max(0, Number(rgbMatch[2])))
		const b = Math.min(255, Math.max(0, Number(rgbMatch[3])))
		if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
			return rgb(r / 255, g / 255, b / 255)
		}
	}

	return fallback
}

export async function embedStandardFontSet(pdfDoc: PDFDocument): Promise<EmbeddedFontSet> {
	const [
		sans,
		sansBold,
		sansItalic,
		sansBoldItalic,
		serif,
		serifBold,
		serifItalic,
		serifBoldItalic,
		mono,
		monoBold,
		monoItalic,
		monoBoldItalic,
	] = await Promise.all([
		pdfDoc.embedFont(StandardFonts.Helvetica),
		pdfDoc.embedFont(StandardFonts.HelveticaBold),
		pdfDoc.embedFont(StandardFonts.HelveticaOblique),
		pdfDoc.embedFont(StandardFonts.HelveticaBoldOblique),
		pdfDoc.embedFont(StandardFonts.TimesRoman),
		pdfDoc.embedFont(StandardFonts.TimesRomanBold),
		pdfDoc.embedFont(StandardFonts.TimesRomanItalic),
		pdfDoc.embedFont(StandardFonts.TimesRomanBoldItalic),
		pdfDoc.embedFont(StandardFonts.Courier),
		pdfDoc.embedFont(StandardFonts.CourierBold),
		pdfDoc.embedFont(StandardFonts.CourierOblique),
		pdfDoc.embedFont(StandardFonts.CourierBoldOblique),
	])
	return {
		sans,
		sansBold,
		sansItalic,
		sansBoldItalic,
		serif,
		serifBold,
		serifItalic,
		serifBoldItalic,
		mono,
		monoBold,
		monoItalic,
		monoBoldItalic,
	}
}

function pickFont(
	fonts: EmbeddedFontSet,
	family?: string | null,
	weight?: string | null,
	style?: string | null,
): PDFFont {
	const isBold = weight === 'bold'
	const isItalic = style === 'italic'
	const fam = (family || 'sans-serif').toLowerCase()

	if (fam.includes('mono') || fam.includes('courier')) {
		if (isBold && isItalic) return fonts.monoBoldItalic
		if (isBold) return fonts.monoBold
		if (isItalic) return fonts.monoItalic
		return fonts.mono
	}
	if (fam.includes('serif') && !fam.includes('sans')) {
		if (isBold && isItalic) return fonts.serifBoldItalic
		if (isBold) return fonts.serifBold
		if (isItalic) return fonts.serifItalic
		return fonts.serif
	}
	if (isBold && isItalic) return fonts.sansBoldItalic
	if (isBold) return fonts.sansBold
	if (isItalic) return fonts.sansItalic
	return fonts.sans
}

/**
 * Filter annotations by selected layer IDs and sort them by layer stacking order.
 *
 * @param annotations All annotations on the page
 * @param selectedLayerIds Selected layer IDs, or null for all
 * @param layers Known layer definitions for ordering
 */
export function selectAnnotationsForExport(
	annotations: SheetAnnotation[],
	selectedLayerIds: Set<number> | null | undefined,
	layers?: AnnotationLayer[],
): SheetAnnotation[] {
	const active = annotations.filter((ann) => !ann.deletedAt)
	if (selectedLayerIds === null || selectedLayerIds === undefined) {
		return active
	}
	if (selectedLayerIds.size === 0) {
		return []
	}

	const baseLayers = layers && layers.length > 0 ? layers : createDefaultAnnotationLayers()
	const knownIds = new Set(baseLayers.map((l) => l.id))
	const exportLayers: AnnotationLayer[] = baseLayers.map((l) => ({
		...l,
		visible: selectedLayerIds.has(l.id),
	}))
	for (const id of selectedLayerIds) {
		if (!knownIds.has(id)) {
			exportLayers.push({
				id,
				name: `Layer ${id}`,
				visible: true,
				order: exportLayers.length,
			})
		}
	}

	return filterAndSortAnnotationsForLayers(active, exportLayers).filter((ann) =>
		getAnnotationLayerIds(ann).some((id) => selectedLayerIds.has(id)),
	)
}

function parseDashArray(dashStr: string | undefined, scale: number): number[] | undefined {
	if (!dashStr) return undefined
	const nums = dashStr
		.split(/[,\s]+/)
		.map((s) => Number(s.trim()) * scale)
		.filter((n) => Number.isFinite(n) && n > 0)
	return nums.length > 0 ? nums : undefined
}

async function rasterizeStampGlyphToPng(
	symbol: string,
	colorCss: string,
	fontSizePx: number,
	musicFont: MusicFontId,
): Promise<{ pngBytes: Uint8Array; widthPx: number; heightPx: number } | null> {
	if (typeof document === 'undefined' || typeof HTMLCanvasElement === 'undefined') {
		return null
	}
	try {
		const canvas = document.createElement('canvas')
		const ctx = canvas.getContext('2d')
		if (!ctx || typeof canvas.toDataURL !== 'function') {
			return null
		}
		const dpr = 3
		const sizePx = Math.max(16, Math.round(fontSizePx * dpr))
		const boxSize = Math.ceil(sizePx * 2.2)
		canvas.width = boxSize
		canvas.height = boxSize

		ctx.clearRect(0, 0, boxSize, boxSize)
		ctx.fillStyle = colorCss || '#000000'
		ctx.textAlign = 'center'
		ctx.textBaseline = 'middle'
		ctx.font = `${sizePx}px ${getMusicFontFamily(musicFont)}`
		ctx.fillText(symbol, boxSize / 2, boxSize / 2)

		const dataUrl = canvas.toDataURL('image/png')
		if (!dataUrl || !dataUrl.startsWith('data:image/png;base64,')) {
			return null
		}
		const base64 = dataUrl.slice('data:image/png;base64,'.length)
		return {
			pngBytes: decodeBase64ToBytes(base64),
			widthPx: boxSize / dpr,
			heightPx: boxSize / dpr,
		}
	} catch {
		return null
	}
}

function decodeBase64ToBytes(base64: string): Uint8Array {
	const binary = atob(base64)
	const bytes = new Uint8Array(binary.length)
	for (let i = 0; i < binary.length; i++) {
		bytes[i] = binary.charCodeAt(i)
	}
	return bytes
}

async function rasterizeDataUrlToPng(
	dataUrl: string,
	targetWidthPt: number,
	targetHeightPt: number,
): Promise<Uint8Array | null> {
	if (typeof document === 'undefined' || typeof Image === 'undefined') {
		return null
	}
	try {
		const img = await new Promise<HTMLImageElement>((resolve, reject) => {
			const el = new Image()
			el.onload = () => resolve(el)
			el.onerror = () => reject(new Error('Failed to load stamp image'))
			el.src = dataUrl
		})
		const dpr = 3
		const w = Math.max(16, Math.round(targetWidthPt * dpr))
		const h = Math.max(16, Math.round(targetHeightPt * dpr))
		const canvas = document.createElement('canvas')
		canvas.width = w
		canvas.height = h
		const ctx = canvas.getContext('2d')
		if (!ctx || typeof canvas.toDataURL !== 'function') return null
		ctx.clearRect(0, 0, w, h)
		ctx.drawImage(img, 0, 0, w, h)
		const pngUrl = canvas.toDataURL('image/png')
		if (!pngUrl.startsWith('data:image/png;base64,')) return null
		return decodeBase64ToBytes(pngUrl.slice('data:image/png;base64,'.length))
	} catch {
		return null
	}
}

/**
 * Flatten a list of annotations onto a single pdf-lib PDFPage.
 */
export async function flattenAnnotationsOnPage(
	pdfDoc: PDFDocument,
	page: PDFPage,
	annotations: SheetAnnotation[],
	options: FlattenAnnotationsOptions = {},
	fontSet?: EmbeddedFontSet,
): Promise<number> {
	const selected = selectAnnotationsForExport(
		annotations,
		options.selectedLayerIds,
		options.layers,
	)
	if (selected.length === 0) {
		return 0
	}

	const fonts = fontSet ?? await embedStandardFontSet(pdfDoc)
	const box = page.getCropBox() || page.getMediaBox()
	const pageW = box.width
	const pageH = box.height
	const originX = box.x
	const originY = box.y
	const vbHeight = getViewBoxHeight(pageW, pageH)
	const scale = pageW / VIEWBOX_WIDTH
	const topY = originY + pageH
	const musicFont = options.musicFont ?? 'bravura'

	let drawnCount = 0

	for (const item of selected) {
		const opacity = Math.min(1, Math.max(0.05, Number(item.style?.opacity ?? (item.type === 'highlight' ? 0.35 : 1))))

		const isPathItem = item.type === 'drawing'
			|| (item.type === 'highlight' && !item.data?.rect)
			|| isPathShape(item)

		if (isPathItem) {
			const colorCss = item.type === 'highlight'
				? (item.style?.stroke || '#ffeb3b')
				: (item.style?.stroke || '#e53935')
			const strokeRgb = parseCssColorToRgb(colorCss, rgb(0.9, 0.22, 0.21))

			if (hasPressurePoints(item)) {
				const pressurePath = getAnnotationPressurePath(item, vbHeight)
				if (pressurePath) {
					page.drawSvgPath(pressurePath, {
						x: originX,
						y: topY,
						scale,
						color: strokeRgb,
						opacity,
					})
					drawnCount++
				}
			} else {
				const pathD = getAnnotationPath(item, vbHeight)
				if (pathD) {
					const sw = (Number(item.style?.strokeWidth) || (item.type === 'highlight' ? 18 : 2.5)) * scale
					const dashArray = parseDashArray(getAnnotationDashArray(item), scale)
					page.drawSvgPath(pathD, {
						x: originX,
						y: topY,
						scale,
						borderColor: strokeRgb,
						borderWidth: Math.max(0.4, sw),
						borderOpacity: opacity,
						borderDashArray: dashArray,
						borderLineCap: LineCapStyle.Round,
					})
					drawnCount++
				}
			}
			continue
		}

		if (item.type === 'highlight' && item.data?.rect) {
			const fillRgb = parseCssColorToRgb(item.style?.stroke || '#ffeb3b', rgb(1, 0.92, 0.23))
			page.drawRectangle({
				x: originX + item.x * pageW,
				y: topY - (item.y + item.height) * pageH,
				width: Math.max(1, item.width * pageW),
				height: Math.max(1, item.height * pageH),
				color: fillRgb,
				opacity: Math.min(1, Math.max(0.05, Number(item.style?.opacity ?? 0.4))),
			})
			drawnCount++
			continue
		}

		if (item.type === 'shape') {
			const strokeRgb = parseCssColorToRgb(item.style?.stroke || '#e53935', rgb(0.9, 0.22, 0.21))
			const hasFill = Boolean(item.style?.fill && item.style.fill !== 'transparent' && item.style.fill !== 'none')
			const fillRgb = hasFill ? parseCssColorToRgb(item.style?.fill, strokeRgb) : undefined
			const sw = (Number(item.style?.strokeWidth) || 2.5) * scale
			const dashArray = parseDashArray(getAnnotationDashArray(item), scale)
			const sharedStyle = {
				borderColor: strokeRgb,
				borderWidth: Math.max(0.4, sw),
				borderOpacity: opacity,
				borderDashArray: dashArray,
				...(fillRgb ? { color: fillRgb, opacity } : {}),
			}

			if (item.data?.shapeType === 'ellipse') {
				page.drawEllipse({
					x: originX + (item.x + item.width / 2) * pageW,
					y: topY - (item.y + item.height / 2) * pageH,
					xScale: Math.max(1, (item.width / 2) * pageW),
					yScale: Math.max(1, (item.height / 2) * pageH),
					...sharedStyle,
				})
			} else {
				page.drawRectangle({
					x: originX + item.x * pageW,
					y: topY - (item.y + item.height) * pageH,
					width: Math.max(1, item.width * pageW),
					height: Math.max(1, item.height * pageH),
					...sharedStyle,
				})
			}
			drawnCount++
			continue
		}

		if (item.type === 'text' && item.data?.text) {
			const layout = getAnnotationTextLayout(item, vbHeight)
			const inkRgb = parseCssColorToRgb(item.style?.color || '#000000', rgb(0, 0, 0))
			const hasBg = Boolean(item.style?.backgroundColor && item.style.backgroundColor !== 'transparent')
			const hasBorder = Boolean(item.style?.borderColor && item.style.borderColor !== 'transparent')

			if (hasBg || hasBorder) {
				page.drawRectangle({
					x: originX + layout.boxX * scale,
					y: topY - (layout.boxY + layout.boxHeight) * scale,
					width: Math.max(1, layout.boxWidth * scale),
					height: Math.max(1, layout.boxHeight * scale),
					...(hasBg ? { color: parseCssColorToRgb(item.style?.backgroundColor, rgb(1, 1, 1)), opacity } : {}),
					...(hasBorder ? { borderColor: parseCssColorToRgb(item.style?.borderColor, rgb(0, 0, 0)), borderWidth: Math.max(0.5, 1.5 * scale), borderOpacity: opacity } : {}),
				})
			}

			const font = pickFont(fonts, item.style?.fontFamily, item.style?.fontWeight, item.style?.fontStyle)
			const fontSizePt = Math.max(5, layout.fontSize * scale)
			const lineHeightPt = layout.lineHeight * scale

			layout.lines.forEach((rawLine, lineIdx) => {
				const safeLine = toWinAnsiSafe(rawLine)
				if (!safeLine) return
				const lineWidth = font.widthOfTextAtSize(safeLine, fontSizePt)
				let drawX = originX + layout.x * scale
				if (layout.textAnchor === 'middle') {
					drawX -= lineWidth / 2
				} else if (layout.textAnchor === 'end') {
					drawX -= lineWidth
				}
				const drawY = topY - layout.y * scale - lineIdx * lineHeightPt
				page.drawText(safeLine, {
					x: drawX,
					y: drawY,
					size: fontSizePt,
					font,
					color: inkRgb,
					opacity,
				})
			})
			drawnCount++
			continue
		}

		if (item.type === 'stamp') {
			const colorCss = item.style?.color || '#000000'
			const inkRgb = parseCssColorToRgb(colorCss, rgb(0, 0, 0))
			const stampFontSizeSvg = getStampRenderFontSize(item)
			const fontSizePt = Math.max(8, stampFontSizeSvg * scale)
			const cx = originX + (item.x + (item.width || 0) / 2) * pageW
			const cy = topY - (item.y + (item.height || 0) / 2) * pageH

			const custom = extractCustomStampFromAnnotation(item)
			if (custom) {
				const bounds = getStampInkBounds(item, vbHeight, 1)
				const drawW = Math.max(8, (bounds.width - 3) * scale)
				const drawH = Math.max(8, (bounds.height - 3) * scale)
				const src = buildCustomStampPreviewSrc(custom, colorCss)
				let embedded = null
				try {
					if (src.startsWith('data:image/png;base64,')) {
						embedded = await pdfDoc.embedPng(decodeBase64ToBytes(src.slice('data:image/png;base64,'.length)))
					} else if (src.startsWith('data:image/jpeg;base64,') || src.startsWith('data:image/jpg;base64,')) {
						const comma = src.indexOf(',')
						embedded = await pdfDoc.embedJpg(decodeBase64ToBytes(src.slice(comma + 1)))
					} else if (src) {
						const pngBytes = await rasterizeDataUrlToPng(src, drawW, drawH)
						if (pngBytes) {
							embedded = await pdfDoc.embedPng(pngBytes)
						}
					}
				} catch {
					embedded = null
				}
				if (embedded) {
					const rotDeg = normalizeStampRotation(item.data?.rotation)
					if (rotDeg !== 0) {
						const rad = (-rotDeg * Math.PI) / 180
						const cos = Math.cos(rad)
						const sin = Math.sin(rad)
						const halfW = drawW / 2
						const halfH = drawH / 2
						const drawX = cx - (halfW * cos - halfH * sin)
						const drawY = cy - (halfW * sin + halfH * cos)
						page.drawImage(embedded, {
							x: drawX,
							y: drawY,
							width: drawW,
							height: drawH,
							rotate: degrees(-rotDeg),
							opacity,
						})
					} else {
						page.drawImage(embedded, {
							x: cx - drawW / 2,
							y: cy - drawH / 2,
							width: drawW,
							height: drawH,
							opacity,
						})
					}
					drawnCount++
					continue
				}
				const fallbackName = truncatePdfText(toWinAnsiSafe(custom.name) || 'Stamp', 16)
				const fallbackFont = fonts.sansBold
				const fallbackSize = Math.max(8, Math.min(20, fontSizePt * 0.45))
				const textW = fallbackFont.widthOfTextAtSize(fallbackName, fallbackSize)
				page.drawText(fallbackName, {
					x: cx - textW / 2,
					y: cy - fallbackSize * 0.35,
					size: fallbackSize,
					font: fallbackFont,
					color: inkRgb,
					opacity,
				})
				drawnCount++
				continue
			}

			const symbol = getAnnotationDisplaySymbol(item)
			if (!symbol) continue

			const raster = await rasterizeStampGlyphToPng(symbol, colorCss, fontSizePt, musicFont)
			if (raster) {
				try {
					const embedded = await pdfDoc.embedPng(raster.pngBytes)
					page.drawImage(embedded, {
						x: cx - raster.widthPx / 2,
						y: cy - raster.heightPx / 2,
						width: raster.widthPx,
						height: raster.heightPx,
						opacity,
					})
					drawnCount++
					continue
				} catch {
					// Fall through to text label fallback
				}
			}

			const def = getStampDefinition(symbol)
			const fallbackText = toWinAnsiSafe(def?.label || symbol) || '*'
			const shortText = truncatePdfText(fallbackText, 12)
			const pos = getStampRenderPosition(item, vbHeight)
			const fallbackFont = fonts.serifBoldItalic
			const fallbackSize = Math.max(8, Math.min(28, fontSizePt * 0.55))
			const textW = fallbackFont.widthOfTextAtSize(shortText, fallbackSize)
			page.drawText(shortText, {
				x: originX + pos.x * scale - textW / 2,
				y: topY - pos.y * scale - fallbackSize * 0.35,
				size: fallbackSize,
				font: fallbackFont,
				color: inkRgb,
				opacity,
			})
			drawnCount++
			continue
		}

		if (item.type === 'link' && options.includeLinks) {
			const linkColors = resolveLinkColors(item.style?.color || '#0052cc')
			const strokeRgb = parseCssColorToRgb(linkColors.stroke, rgb(0, 0.32, 0.8))
			const fillRgb = parseCssColorToRgb(linkColors.fill, rgb(0, 0.32, 0.8))
			const textRgb = parseCssColorToRgb(linkColors.text, rgb(0, 0.32, 0.8))

			if (getLinkStyle(item) === 'circle') {
				const circle = getLinkCircleGeometry(item, vbHeight)
				page.drawCircle({
					x: originX + circle.cx * scale,
					y: topY - circle.cy * scale,
					size: Math.max(4, circle.r * scale),
					color: fillRgb,
					opacity: 0.18,
					borderColor: strokeRgb,
					borderWidth: Math.max(0.8, 1.5 * scale),
					borderOpacity: 0.9,
				})
			} else {
				page.drawRectangle({
					x: originX + item.x * pageW,
					y: topY - (item.y + item.height) * pageH,
					width: Math.max(4, item.width * pageW),
					height: Math.max(4, item.height * pageH),
					color: fillRgb,
					opacity: 0.16,
					borderColor: strokeRgb,
					borderWidth: Math.max(0.8, 1.5 * scale),
					borderOpacity: 0.9,
				})
			}

			if (item.data?.label) {
				const safeLabel = toWinAnsiSafe(item.data.label)
				if (safeLabel) {
					const fontSizePt = Math.max(7, (Number(item.style?.fontSize) || 14) * scale)
					const textW = fonts.sansBold.widthOfTextAtSize(safeLabel, fontSizePt)
					page.drawText(safeLabel, {
						x: originX + (item.x + item.width / 2) * pageW - textW / 2,
						y: topY - (item.y + item.height / 2) * pageH - fontSizePt * 0.35,
						size: fontSizePt,
						font: fonts.sansBold,
						color: textRgb,
					})
				}
			}
			drawnCount++
		}
	}

	return drawnCount
}
