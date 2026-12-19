/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import {
	degrees,
	LineCapStyle,
	PDFDocument,
	type PDFFont,
	type PDFPage,
	rgb,
	type RGB,
	StandardFonts,
} from 'pdf-lib'
import type { AnnotationLayer, SheetAnnotation } from '../types/annotation'
import type { SetlistItem, Song } from '../types/song'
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
import { getMusicFontFamily, type MusicFontId } from './musicFont'
import { getStampDefinition } from './musicSymbols'
import { buildCustomStampPreviewSrc, extractCustomStampFromAnnotation, normalizeStampRotation } from './customStamps'
import {
	A4_HEIGHT,
	A4_WIDTH,
	formatSongCredit,
	formatSongKeys,
	sanitizePdfFilename,
	toWinAnsiSafe,
	triggerPdfDownload,
	triggerPdfPrint,
	truncatePdfText,
} from './pdf-export-helpers'
import {
	computeConcertTiming,
	computeSetlistTiming,
	formatStageDuration,
	type SetlistBreak,
	type SetlistConcertPlan,
} from './setlist-timing'

export { sanitizePdfFilename, toWinAnsiSafe, triggerPdfDownload, triggerPdfPrint }

interface EmbeddedFontSet {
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

export interface AnnotatedSongPdfInput {
	title: string
	pdfBytes: Uint8Array
	song?: Song | null
	annotations?: SheetAnnotation[]
	layers?: AnnotationLayer[]
	selectedLayerIds?: Set<number> | null
	includeAnnotations?: boolean
	includeCoverPage?: boolean
	includePageNumbers?: boolean
	includeLinks?: boolean
	musicFont?: MusicFontId
	/** Optional 1-based inclusive start page (e.g. for bookmark export). */
	startPage?: number | null
	/** Optional 1-based inclusive end page (e.g. for bookmark export). */
	endPage?: number | null
	subtitle?: string
	generatedAt?: Date
}

export interface BookletSongEntry {
	item: SetlistItem
	song?: Song | null
	/** Raw PDF bytes for this entry, or null if no PDF is available (inserts a placeholder page). */
	pdfBytes: Uint8Array | null
	annotations?: SheetAnnotation[]
	layers?: AnnotationLayer[]
	/** Optional 1-based inclusive start page (from bookmark). */
	startPage?: number | null
	/** Optional 1-based inclusive end page (from bookmark). */
	endPage?: number | null
	musicFont?: MusicFontId
}

export interface SetlistBookletPdfInput {
	title: string
	subtitle?: string
	entries: BookletSongEntry[]
	breaks?: SetlistBreak[]
	plan?: SetlistConcertPlan
	includeCoverPage?: boolean
	includeTableOfContents?: boolean
	includeAnnotations?: boolean
	selectedLayerIds?: Set<number> | null
	includePageNumbers?: boolean
	includeLinks?: boolean
	generatedAt?: Date
	onProgress?: (progress: { current: number; total: number; label: string }) => void
}

export interface SetlistBookletBuildResult {
	bytes: Uint8Array
	totalPages: number
	includedSongs: number
	missingPdfSongs: number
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

async function embedStandardFontSet(pdfDoc: PDFDocument): Promise<EmbeddedFontSet> {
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

	// Build a layer list where only selectedLayerIds are visible so we reuse canonical ordering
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

/**
 * Rasterize a SMuFL stamp glyph to a transparent PNG in browser environments so
 * music symbols (dynamics, fermatas, bowings, fingerings) appear faithfully in PDFs.
 * Returns null in headless/non-canvas environments so callers fall back to text.
 *
 * @param symbol SMuFL Unicode glyph
 * @param colorCss CSS ink color
 * @param fontSizePx Target font size in points/pixels
 * @param musicFont Music font identifier
 */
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
		const binary = atob(base64)
		const bytes = new Uint8Array(binary.length)
		for (let i = 0; i < binary.length; i++) {
			bytes[i] = binary.charCodeAt(i)
		}
		return {
			pngBytes: bytes,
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
 *
 * @param pdfDoc Target PDF document
 * @param page Target PDF page
 * @param annotations Annotations for this page
 * @param options Layer filtering and rendering options
 * @param fontSet Optional pre-embedded font set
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

		// 1. Freehand drawings, freehand highlights, and path-based shapes (line, arrow, hairpin, slur, bracket)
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

		// 2. Rectangular highlight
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

		// 3. Shape: Ellipse or Rectangle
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

		// 5. Text annotation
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

		// 6. Stamp annotation (Custom user stamp or SMuFL symbol)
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
						// pdf-lib rotates counter-clockwise around (x, y) bottom-left; SVG rotates clockwise around center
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
				// Clean WinAnsi fallback with stamp name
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

			// Clean WinAnsi fallback (e.g. "f", "p", "fermata")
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

		// 7. Navigation jump link (optional)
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

function drawPageNumberFooter(page: PDFPage, pageNum: number, totalPages: number, font: PDFFont): void {
	const box = page.getCropBox() || page.getMediaBox()
	const label = `${pageNum} / ${totalPages}`
	const fontSize = 9
	const textW = font.widthOfTextAtSize(label, fontSize)
	page.drawText(label, {
		x: box.x + (box.width - textW) / 2,
		y: box.y + 14,
		size: fontSize,
		font,
		color: rgb(0.4, 0.43, 0.48),
	})
}

function drawCoverPage(
	pdfDoc: PDFDocument,
	fonts: EmbeddedFontSet,
	opts: {
		title: string
		subtitle?: string
		metaLines: string[]
		generatedAt?: Date
	},
): PDFPage {
	const page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT])
	const marginX = 56
	const centerX = A4_WIDTH / 2

	// Subtle top accent rule
	page.drawRectangle({
		x: marginX,
		y: A4_HEIGHT - 120,
		width: A4_WIDTH - marginX * 2,
		height: 3,
		color: rgb(0.12, 0.42, 0.72),
	})

	const safeTitle = toWinAnsiSafe(opts.title || 'Sheet Music')
	const titleSize = safeTitle.length > 36 ? 24 : 30
	const titleW = fonts.sansBold.widthOfTextAtSize(truncatePdfText(safeTitle, 52), titleSize)
	page.drawText(truncatePdfText(safeTitle, 52), {
		x: Math.max(marginX, centerX - titleW / 2),
		y: A4_HEIGHT * 0.62,
		size: titleSize,
		font: fonts.sansBold,
		color: rgb(0.08, 0.1, 0.14),
	})

	let y = A4_HEIGHT * 0.62 - 34
	if (opts.subtitle) {
		const safeSub = truncatePdfText(toWinAnsiSafe(opts.subtitle), 72)
		const subW = fonts.sans.widthOfTextAtSize(safeSub, 14)
		page.drawText(safeSub, {
			x: Math.max(marginX, centerX - subW / 2),
			y,
			size: 14,
			font: fonts.sans,
			color: rgb(0.32, 0.36, 0.42),
		})
		y -= 32
	}

	// Decorative divider
	page.drawRectangle({
		x: centerX - 60,
		y: y - 4,
		width: 120,
		height: 1.5,
		color: rgb(0.75, 0.78, 0.82),
	})
	y -= 34

	for (const line of opts.metaLines) {
		const safeLine = truncatePdfText(toWinAnsiSafe(line), 80)
		if (!safeLine) continue
		const w = fonts.sans.widthOfTextAtSize(safeLine, 11.5)
		page.drawText(safeLine, {
			x: Math.max(marginX, centerX - w / 2),
			y,
			size: 11.5,
			font: fonts.sans,
			color: rgb(0.25, 0.28, 0.34),
		})
		y -= 20
	}

	const dateStr = toWinAnsiSafe((opts.generatedAt ?? new Date()).toLocaleDateString())
	const footerText = `Nextcloud Sheet Music  |  ${dateStr}`
	const footerW = fonts.sans.widthOfTextAtSize(footerText, 9.5)
	page.drawText(footerText, {
		x: Math.max(marginX, centerX - footerW / 2),
		y: 52,
		size: 9.5,
		font: fonts.sans,
		color: rgb(0.45, 0.48, 0.54),
	})

	return page
}

function formatSongMetaLines(song?: Song | null): string[] {
	if (!song) return []
	const lines: string[] = []
	const composers = (song.composers ?? []).map((c) => c.name).filter(Boolean).join(', ')
	const arrangers = (song.arrangers ?? []).map((a) => a.name).filter(Boolean).join(', ')
	if (composers) lines.push(`Composer: ${composers}`)
	if (arrangers) lines.push(`Arranger: ${arrangers}`)
	const keys = (song.keys ?? []).map((k) => k.name).filter(Boolean).join(', ')
	const sigs = (song.signatures ?? []).map((s) => s.name).filter(Boolean).join(', ')
	const detailParts: string[] = []
	if (keys) detailParts.push(`Key: ${keys}`)
	if (sigs) detailParts.push(`Time: ${sigs}`)
	if (song.tempo) detailParts.push(`Tempo: ${song.tempo} BPM`)
	if (detailParts.length > 0) lines.push(detailParts.join('   |   '))
	if (song.publisher) lines.push(`Publisher: ${song.publisher}`)
	return lines
}

function resolvePageIndices(pageCount: number, startPage?: number | null, endPage?: number | null): number[] {
	if (pageCount <= 0) return []
	const startIdx = Math.max(0, Math.min(pageCount - 1, (startPage && startPage > 0 ? startPage - 1 : 0)))
	const endIdx = Math.max(startIdx, Math.min(pageCount - 1, (endPage && endPage > 0 ? endPage - 1 : pageCount - 1)))
	const indices: number[] = []
	for (let i = startIdx; i <= endIdx; i++) {
		indices.push(i)
	}
	return indices
}

async function appendAndFlattenCopiedPages(
	outDoc: PDFDocument,
	srcDoc: PDFDocument,
	pageIndices: number[],
	fonts: EmbeddedFontSet,
	includeAnnotations: boolean,
	annotations: SheetAnnotation[] | undefined,
	flattenOptions: FlattenAnnotationsOptions,
): Promise<void> {
	const copiedPages = await outDoc.copyPages(srcDoc, pageIndices)
	const shouldFlatten = includeAnnotations && (annotations?.length ?? 0) > 0
	const annotationsByPage = new Map<number, SheetAnnotation[]>()
	if (shouldFlatten && annotations) {
		for (const ann of annotations) {
			const list = annotationsByPage.get(ann.pageNumber) ?? []
			list.push(ann)
			annotationsByPage.set(ann.pageNumber, list)
		}
	}

	for (let i = 0; i < copiedPages.length; i++) {
		const page = copiedPages[i]
		const origPageIndex = pageIndices[i]
		outDoc.addPage(page)

		if (shouldFlatten) {
			const pageAnns = annotationsByPage.get(origPageIndex)
			if (pageAnns && pageAnns.length > 0) {
				await flattenAnnotationsOnPage(outDoc, page, pageAnns, flattenOptions, fonts)
			}
		}
	}
}

/**
 * Build a single-song PDF with selected annotation layers flattened in,
 * plus optional cover page and page numbers.
 *
 * @param input Song PDF export parameters
 */
export async function buildAnnotatedSongPdfBytes(input: AnnotatedSongPdfInput): Promise<Uint8Array> {
	const srcDoc = await PDFDocument.load(input.pdfBytes, { ignoreEncryption: true })
	const outDoc = await PDFDocument.create()
	const fonts = await embedStandardFontSet(outDoc)

	const safeTitle = toWinAnsiSafe(input.title || input.song?.title || 'Sheet Music')
	outDoc.setTitle(safeTitle)
	outDoc.setCreator('Nextcloud Sheet Music')

	const coverOffset = input.includeCoverPage ? 1 : 0
	if (input.includeCoverPage) {
		drawCoverPage(outDoc, fonts, {
			title: input.title || input.song?.title || 'Sheet Music',
			subtitle: input.subtitle,
			metaLines: formatSongMetaLines(input.song),
			generatedAt: input.generatedAt,
		})
	}

	const pageIndices = resolvePageIndices(srcDoc.getPageCount(), input.startPage, input.endPage)
	await appendAndFlattenCopiedPages(
		outDoc,
		srcDoc,
		pageIndices,
		fonts,
		input.includeAnnotations !== false,
		input.annotations,
		{
			selectedLayerIds: input.selectedLayerIds,
			layers: input.layers,
			musicFont: input.musicFont,
			includeLinks: input.includeLinks,
		},
	)

	if (input.includePageNumbers) {
		const allPages = outDoc.getPages()
		const total = allPages.length
		for (let i = coverOffset; i < total; i++) {
			drawPageNumberFooter(allPages[i], i + 1, total, fonts.sans)
		}
	}

	return outDoc.save()
}

interface TocRow {
	index: number
	title: string
	credit: string
	key: string
	startPageNum: number
	pageCount: number
	missingPdf: boolean
	breakAfter?: SetlistBreak
}

function estimateTocPageCount(rows: TocRow[]): number {
	const FIRST_PAGE_CAPACITY = 26
	const CONT_PAGE_CAPACITY = 29
	let totalSlots = 0
	for (const row of rows) {
		totalSlots += 1
		if (row.breakAfter) totalSlots += 1
	}
	if (totalSlots <= FIRST_PAGE_CAPACITY) return 1
	return 1 + Math.ceil((totalSlots - FIRST_PAGE_CAPACITY) / CONT_PAGE_CAPACITY)
}

function drawTableOfContentsPages(
	pdfDoc: PDFDocument,
	fonts: EmbeddedFontSet,
	title: string,
	rows: TocRow[],
	summaryLine: string,
): number {
	const marginX = 44
	const marginTop = 48
	const marginBottom = 44
	const rowH = 22
	let pagesCreated = 0

	let page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT])
	pagesCreated++
	let y = A4_HEIGHT - marginTop

	const drawHeader = (isContinuation: boolean) => {
		page.drawText(
			truncatePdfText(toWinAnsiSafe(isContinuation ? `${title} - Table of Contents (cont.)` : 'Table of Contents'), 64),
			{ x: marginX, y, size: isContinuation ? 14 : 18, font: fonts.sansBold, color: rgb(0.08, 0.1, 0.14) },
		)
		y -= 20

		if (!isContinuation && summaryLine) {
			page.drawText(truncatePdfText(toWinAnsiSafe(summaryLine), 92), {
				x: marginX,
				y,
				size: 9.5,
				font: fonts.sans,
				color: rgb(0.35, 0.38, 0.44),
			})
			y -= 20
		}

		page.drawRectangle({
			x: marginX,
			y: y - 5,
			width: A4_WIDTH - marginX * 2,
			height: 18,
			color: rgb(0.93, 0.94, 0.96),
		})
		const cols = [
			{ label: '#', x: marginX + 6 },
			{ label: 'Title', x: marginX + 30 },
			{ label: 'Composer / Arranger', x: marginX + 255 },
			{ label: 'Key', x: marginX + 415 },
			{ label: 'Page', x: A4_WIDTH - marginX - 36 },
		]
		for (const col of cols) {
			page.drawText(col.label, {
				x: col.x,
				y,
				size: 9,
				font: fonts.sansBold,
				color: rgb(0.2, 0.23, 0.28),
			})
		}
		y -= 22
	}

	const ensureSpace = (needed: number) => {
		if (y - needed < marginBottom) {
			page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT])
			pagesCreated++
			y = A4_HEIGHT - marginTop
			drawHeader(true)
		}
	}

	drawHeader(false)

	for (const row of rows) {
		ensureSpace(rowH + 4)

		if (row.index % 2 === 1) {
			page.drawRectangle({
				x: marginX,
				y: y - 5,
				width: A4_WIDTH - marginX * 2,
				height: rowH - 2,
				color: rgb(0.975, 0.98, 0.99),
			})
		}

		page.drawText(`${row.index + 1}`, {
			x: marginX + 6,
			y,
			size: 9.5,
			font: fonts.sansBold,
			color: rgb(0.3, 0.34, 0.4),
		})
		const titleSuffix = row.missingPdf ? ' (no PDF)' : ''
		page.drawText(truncatePdfText(toWinAnsiSafe(`${row.title}${titleSuffix}`), 42), {
			x: marginX + 30,
			y,
			size: 10,
			font: fonts.sans,
			color: row.missingPdf ? rgb(0.55, 0.35, 0.15) : rgb(0.08, 0.1, 0.14),
		})
		page.drawText(truncatePdfText(toWinAnsiSafe(row.credit || '-'), 28), {
			x: marginX + 255,
			y,
			size: 9,
			font: fonts.sans,
			color: rgb(0.3, 0.34, 0.4),
		})
		page.drawText(truncatePdfText(toWinAnsiSafe(row.key || '-'), 10), {
			x: marginX + 415,
			y,
			size: 9,
			font: fonts.sans,
			color: rgb(0.3, 0.34, 0.4),
		})
		page.drawText(`p. ${row.startPageNum}`, {
			x: A4_WIDTH - marginX - 36,
			y,
			size: 9.5,
			font: fonts.sansBold,
			color: rgb(0.12, 0.38, 0.68),
		})

		y -= rowH

		if (row.breakAfter) {
			ensureSpace(rowH)
			page.drawRectangle({
				x: marginX,
				y: y - 5,
				width: A4_WIDTH - marginX * 2,
				height: 18,
				color: rgb(0.95, 0.92, 0.84),
			})
			page.drawText(
				toWinAnsiSafe(`--- ${row.breakAfter.label} (${row.breakAfter.durationMinutes} min) ---`),
				{ x: marginX + 30, y, size: 9, font: fonts.sansBold, color: rgb(0.45, 0.32, 0.08) },
			)
			y -= rowH
		}
	}

	return pagesCreated
}

function drawMissingPdfPlaceholderPage(
	pdfDoc: PDFDocument,
	fonts: EmbeddedFontSet,
	index: number,
	title: string,
): PDFPage {
	const page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT])
	const safeTitle = truncatePdfText(toWinAnsiSafe(`${index + 1}. ${title}`), 60)
	const titleW = fonts.sansBold.widthOfTextAtSize(safeTitle, 18)
	page.drawText(safeTitle, {
		x: Math.max(48, (A4_WIDTH - titleW) / 2),
		y: A4_HEIGHT * 0.56,
		size: 18,
		font: fonts.sansBold,
		color: rgb(0.15, 0.18, 0.22),
	})
	const note = 'No PDF score attached for this piece.'
	const noteW = fonts.sansItalic.widthOfTextAtSize(note, 12)
	page.drawText(note, {
		x: Math.max(48, (A4_WIDTH - noteW) / 2),
		y: A4_HEIGHT * 0.56 - 28,
		size: 12,
		font: fonts.sansItalic,
		color: rgb(0.45, 0.48, 0.54),
	})
	return page
}

/**
 * Build a combined setlist booklet PDF with optional cover page, table of contents
 * (with accurate starting page numbers), and selected annotation layers flattened in.
 *
 * @param input Setlist booklet export parameters
 */
export async function buildSetlistBookletPdfBytes(
	input: SetlistBookletPdfInput,
): Promise<SetlistBookletBuildResult> {
	const outDoc = await PDFDocument.create()
	const fonts = await embedStandardFontSet(outDoc)

	const safeTitle = toWinAnsiSafe(input.title || 'Setlist Booklet')
	outDoc.setTitle(safeTitle)
	outDoc.setCreator('Nextcloud Sheet Music')

	const breaks = input.breaks ?? []
	const plan: SetlistConcertPlan = input.plan ?? { targetMinutes: null, moderationSeconds: 0 }
	const items = input.entries.map((e) => e.item)
	const timing = computeSetlistTiming(items, breaks)
	const concert = computeConcertTiming(timing.songSeconds, timing.breakSeconds, items.length, plan, breaks.length)
	const breakByIndex = new Map(breaks.map((b) => [b.afterIndex, b]))

	const includeCover = input.includeCoverPage !== false
	const includeToc = input.includeTableOfContents !== false
	const includeAnnotations = input.includeAnnotations !== false

	// Step 1: Load all source PDFs upfront so we know exact page counts for the TOC
	const loadedEntries: Array<{
		entry: BookletSongEntry
		srcDoc: PDFDocument | null
		pageIndices: number[]
	}> = []

	let includedSongs = 0
	let missingPdfSongs = 0

	for (let i = 0; i < input.entries.length; i++) {
		const entry = input.entries[i]
		const label = entry.item.title || entry.song?.title || `Song #${entry.item.songId}`
		input.onProgress?.({ current: i + 1, total: Math.max(1, input.entries.length), label })

		if (entry.pdfBytes && entry.pdfBytes.byteLength > 0) {
			try {
				const srcDoc = await PDFDocument.load(entry.pdfBytes, { ignoreEncryption: true })
				const pageIndices = resolvePageIndices(srcDoc.getPageCount(), entry.startPage, entry.endPage)
				if (pageIndices.length > 0) {
					loadedEntries.push({ entry, srcDoc, pageIndices })
					includedSongs++
					continue
				}
			} catch {
				// Fall through to placeholder
			}
		}
		loadedEntries.push({ entry, srcDoc: null, pageIndices: [] })
		missingPdfSongs++
	}

	// Step 2: Compute TOC rows and accurate starting page numbers
	const preliminaryRows: TocRow[] = loadedEntries.map(({ entry, srcDoc, pageIndices }, idx) => {
		const baseTitle = entry.item.title || entry.song?.title || `Song #${entry.item.songId}`
		const fullTitle = entry.item.bookmarkName ? `${baseTitle} - ${entry.item.bookmarkName}` : baseTitle
		const credit = formatSongCredit(entry.song)
		const key = formatSongKeys(entry.song)
		return {
			index: idx,
			title: fullTitle,
			credit,
			key,
			startPageNum: 1,
			pageCount: srcDoc ? pageIndices.length : 1,
			missingPdf: !srcDoc,
			breakAfter: breakByIndex.get(idx),
		}
	})

	const coverPages = includeCover ? 1 : 0
	const tocPagesEstimate = includeToc && preliminaryRows.length > 0 ? estimateTocPageCount(preliminaryRows) : 0
	let runningPage = coverPages + tocPagesEstimate + 1
	for (const row of preliminaryRows) {
		row.startPageNum = runningPage
		runningPage += row.pageCount
	}

	// Step 3: Draw cover page
	const summaryParts = [
		`${input.entries.length} pieces`,
		`Total: ${formatStageDuration(concert.totalSeconds)}`,
	]
	if (breaks.length > 0) {
		summaryParts.push(`${breaks.length} break${breaks.length === 1 ? '' : 's'}`)
	}
	const summaryLine = summaryParts.join('  |  ')

	if (includeCover) {
		drawCoverPage(outDoc, fonts, {
			title: input.title || 'Setlist Booklet',
			subtitle: input.subtitle,
			metaLines: [summaryLine],
			generatedAt: input.generatedAt,
		})
	}

	// Step 4: Draw Table of Contents
	if (includeToc && preliminaryRows.length > 0) {
		drawTableOfContentsPages(outDoc, fonts, input.title || 'Setlist Booklet', preliminaryRows, summaryLine)
	}

	// Step 5: Append each song's pages and flatten annotations
	for (let i = 0; i < loadedEntries.length; i++) {
		const { entry, srcDoc, pageIndices } = loadedEntries[i]
		const title = entry.item.title || entry.song?.title || `Song #${entry.item.songId}`

		if (!srcDoc || pageIndices.length === 0) {
			drawMissingPdfPlaceholderPage(outDoc, fonts, i, title)
			continue
		}

		await appendAndFlattenCopiedPages(
			outDoc,
			srcDoc,
			pageIndices,
			fonts,
			includeAnnotations,
			entry.annotations,
			{
				selectedLayerIds: input.selectedLayerIds,
				layers: entry.layers,
				musicFont: entry.musicFont,
				includeLinks: input.includeLinks,
			},
		)
	}

	// Step 6: Optional page numbers on all pages after the cover page
	const allPages = outDoc.getPages()
	const totalPages = allPages.length
	if (input.includePageNumbers) {
		for (let i = coverPages; i < totalPages; i++) {
			drawPageNumberFooter(allPages[i], i + 1, totalPages, fonts.sans)
		}
	}

	const bytes = await outDoc.save()
	return {
		bytes,
		totalPages,
		includedSongs,
		missingPdfSongs,
	}
}
