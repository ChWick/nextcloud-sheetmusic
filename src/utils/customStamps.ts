/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { CustomStamp, CustomStampKind, SheetAnnotation } from '../types/annotation'

export const DEFAULT_CUSTOM_STAMP_CATEGORY = 'General'
export const MAX_CUSTOM_STAMP_BYTES = 262144 // 256 KB
const RASTER_DATA_URL_RE = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=\s]+$/

export interface DrawingStrokePoint {
	x: number
	y: number
}

export function isValidRasterImageDataUrl(raw: string): boolean {
	return RASTER_DATA_URL_RE.test(raw.trim())
}

export function sanitizeSvgMarkup(raw: string): string {
	const trimmed = raw.trim()
	if (!/<svg\b/i.test(trimmed)) return ''

	const clean = trimmed
		.replace(/<\?xml[\s\S]*?\?>/gi, '')
		.replace(/<!DOCTYPE[\s\S]*?>/gi, '')
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<\s*(script|foreignObject|iframe|object|embed|style|link|meta)\b[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
		.replace(/<\s*(script|foreignObject|iframe|object|embed|link|meta)\b[^>]*\/?\s*>/gi, '')
		.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
		.replace(
			/\s+(?:xlink:)?href\s*=\s*(?:"\s*(?:javascript:|data:\s*text\/html|https?:\/\/|\/\/)[^"]*"|'\s*(?:javascript:|data:\s*text\/html|https?:\/\/|\/\/)[^']*')/gi,
			'',
		)
		.trim()

	if (!/^<svg\b[\s\S]*<\/svg>$/i.test(clean)) return ''
	return clean
}

export function extractSvgAspectRatio(svgMarkup: string): number {
	const vbMatch = svgMarkup.match(/\bviewBox\s*=\s*["']\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s*["']/i)
	if (vbMatch) {
		const w = parseFloat(vbMatch[3])
		const h = parseFloat(vbMatch[4])
		if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
			return Math.round(Math.max(0.1, Math.min(10, w / h)) * 10000) / 10000
		}
	}
	const wMatch = svgMarkup.match(/\bwidth\s*=\s*["']\s*([\d.]+)/i)
	const hMatch = svgMarkup.match(/\bheight\s*=\s*["']\s*([\d.]+)/i)
	if (wMatch && hMatch) {
		const w = parseFloat(wMatch[1])
		const h = parseFloat(hMatch[1])
		if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
			return Math.round(Math.max(0.1, Math.min(10, w / h)) * 10000) / 10000
		}
	}
	return 1
}

function ensureSvgXmlns(svg: string): string {
	if (/\bxmlns\s*=/i.test(svg)) return svg
	return svg.replace(/^<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"')
}

function sanitizeCssColor(color: string): string {
	const trimmed = color.trim()
	if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) return trimmed
	if (/^rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+(?:\s*,\s*[\d.]+)?\s*\)$/.test(trimmed)) return trimmed
	if (/^[a-zA-Z]{3,20}$/.test(trimmed)) return trimmed
	return '#000000'
}

/**
 * Resolve a custom stamp into a safe data URL for `<img src>` or SVG `<image href>`.
 * Using an image data URL isolates SVG markup from the host document DOM and ensures
 * consistent rendering and color tinting across browsers and night mode.
 */
export function buildCustomStampPreviewSrc(
	stamp: Pick<CustomStamp, 'kind' | 'content' | 'tintable'>,
	color?: string,
): string {
	if (!stamp?.content) return ''
	if (stamp.kind === 'image') {
		const trimmed = stamp.content.trim()
		return isValidRasterImageDataUrl(trimmed) ? trimmed.replace(/\s+/g, '') : ''
	}

	let svg = sanitizeSvgMarkup(stamp.content)
	if (!svg) return ''
	svg = ensureSvgXmlns(svg)

	if (stamp.tintable && color) {
		const safeColor = sanitizeCssColor(color)
		if (/currentColor/i.test(svg)) {
			svg = svg.replace(/currentColor/gi, safeColor)
		} else {
			// Replace non-none fill/stroke values with the requested tint color
			svg = svg
				.replace(/\b(fill|stroke)\s*=\s*(["'])(?!none\b|transparent\b|url\()[^"']+\2/gi, `$1="${safeColor}"`)
			if (!/\b(?:fill|stroke)\s*=/i.test(svg)) {
				svg = svg.replace(/^<svg\b/i, `<svg fill="${safeColor}"`)
			}
		}
	} else if (/currentColor/i.test(svg)) {
		const safeColor = sanitizeCssColor(color || '#000000')
		svg = svg.replace(/currentColor/gi, safeColor)
	}

	return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

/**
 * Convert freehand strokes drawn in the custom stamp creator canvas into a tightly
 * cropped, scalable SVG string and its aspect ratio.
 */
export function buildDrawingStampSvg(
	strokes: DrawingStrokePoint[][],
	options: {
		strokeWidth?: number
		color?: string
		tintable?: boolean
	} = {},
): { svg: string; aspectRatio: number } | null {
	const nonEmpty = strokes.filter((s) => s.length > 0)
	if (nonEmpty.length === 0) return null

	const strokeWidth = Math.max(1, Math.min(24, Number(options.strokeWidth) || 5))
	const tintable = options.tintable !== false
	const strokeAttr = tintable ? 'currentColor' : sanitizeCssColor(options.color || '#000000')

	let minX = Infinity
	let minY = Infinity
	let maxX = -Infinity
	let maxY = -Infinity

	for (const stroke of nonEmpty) {
		for (const pt of stroke) {
			if (pt.x < minX) minX = pt.x
			if (pt.y < minY) minY = pt.y
			if (pt.x > maxX) maxX = pt.x
			if (pt.y > maxY) maxY = pt.y
		}
	}

	if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null

	const pad = strokeWidth * 1.2 + 4
	const rawW = Math.max(8, maxX - minX)
	const rawH = Math.max(8, maxY - minY)
	const vbX = Math.round((minX - pad) * 10) / 10
	const vbY = Math.round((minY - pad) * 10) / 10
	const vbW = Math.round((rawW + pad * 2) * 10) / 10
	const vbH = Math.round((rawH + pad * 2) * 10) / 10
	const aspectRatio = Math.round(Math.max(0.1, Math.min(10, vbW / vbH)) * 10000) / 10000

	const round1 = (v: number) => Math.round(v * 10) / 10
	const pathEls: string[] = []
	for (const stroke of nonEmpty) {
		if (stroke.length === 1) {
			const p = stroke[0]
			pathEls.push(
				`<circle cx="${round1(p.x)}" cy="${round1(p.y)}" r="${round1(strokeWidth / 2)}" fill="${strokeAttr}"/>`,
			)
			continue
		}
		let d = `M ${round1(stroke[0].x)} ${round1(stroke[0].y)}`
		if (stroke.length === 2) {
			d += ` L ${round1(stroke[1].x)} ${round1(stroke[1].y)}`
		} else {
			for (let i = 1; i < stroke.length - 1; i++) {
				const midX = (stroke[i].x + stroke[i + 1].x) / 2
				const midY = (stroke[i].y + stroke[i + 1].y) / 2
				d += ` Q ${round1(stroke[i].x)} ${round1(stroke[i].y)} ${round1(midX)} ${round1(midY)}`
			}
			const last = stroke[stroke.length - 1]
			d += ` L ${round1(last.x)} ${round1(last.y)}`
		}
		pathEls.push(
			`<path d="${d}" fill="none" stroke="${strokeAttr}" stroke-width="${round1(strokeWidth)}" stroke-linecap="round" stroke-linejoin="round"/>`,
		)
	}

	const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vbX} ${vbY} ${vbW} ${vbH}">${pathEls.join('')}</svg>`
	return { svg, aspectRatio }
}

/**
 * Normalize an uploaded image or SVG file into a custom stamp payload.
 * Raster images are downscaled to fit within `maxDimension` px to keep DB storage fast.
 */
export async function normalizeImageFileToCustomStamp(
	file: File,
	maxDimension = 320,
): Promise<{ kind: CustomStampKind; content: string; aspectRatio: number; tintable: boolean }> {
	const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)
	if (isSvg) {
		const rawText = await file.text()
		const clean = sanitizeSvgMarkup(rawText)
		if (!clean) {
			throw new Error('Invalid SVG file')
		}
		if (clean.length > MAX_CUSTOM_STAMP_BYTES) {
			throw new Error('SVG file is too large (max 256 KB)')
		}
		const aspectRatio = extractSvgAspectRatio(clean)
		const tintable = /currentColor/i.test(clean)
		return { kind: 'svg', content: clean, aspectRatio, tintable }
	}

	const dataUrl = await new Promise<string>((resolve, reject) => {
		const reader = new FileReader()
		reader.onload = () => resolve(String(reader.result || ''))
		reader.onerror = () => reject(new Error('Failed to read image file'))
		reader.readAsDataURL(file)
	})

	if (!isValidRasterImageDataUrl(dataUrl)) {
		throw new Error('Unsupported image format (use PNG, JPEG, WebP, or SVG)')
	}

	// Attempt canvas downscaling when running in a browser with 2D canvas
	if (typeof document !== 'undefined' && typeof Image !== 'undefined') {
		try {
			const img = await new Promise<HTMLImageElement>((resolve, reject) => {
				const el = new Image()
				el.onload = () => resolve(el)
				el.onerror = () => reject(new Error('Failed to decode image'))
				el.src = dataUrl
			})
			const naturalW = img.naturalWidth || img.width || 1
			const naturalH = img.naturalHeight || img.height || 1
			const aspectRatio = Math.round(Math.max(0.1, Math.min(10, naturalW / naturalH)) * 10000) / 10000

			const scale = Math.min(1, maxDimension / Math.max(naturalW, naturalH))
			const targetW = Math.max(1, Math.round(naturalW * scale))
			const targetH = Math.max(1, Math.round(naturalH * scale))
			const canvas = document.createElement('canvas')
			canvas.width = targetW
			canvas.height = targetH
			const ctx = canvas.getContext('2d')
			if (ctx) {
				ctx.drawImage(img, 0, 0, targetW, targetH)
				let out = canvas.toDataURL('image/png')
				if (out.length > MAX_CUSTOM_STAMP_BYTES) {
					out = canvas.toDataURL('image/jpeg', 0.85)
				}
				if (out.length > MAX_CUSTOM_STAMP_BYTES) {
					throw new Error('Image is too large even after resizing (max 256 KB)')
				}
				return { kind: 'image', content: out, aspectRatio, tintable: false }
			}
		} catch (err) {
			if (err instanceof Error && err.message.includes('too large')) throw err
		}
	}

	if (dataUrl.length > MAX_CUSTOM_STAMP_BYTES) {
		throw new Error('Image is too large (max 256 KB)')
	}
	return { kind: 'image', content: dataUrl, aspectRatio: 1, tintable: false }
}

export function getCustomStampCategories(stamps: CustomStamp[]): string[] {
	const set = new Set<string>()
	for (const s of stamps) {
		const cat = (s.category || DEFAULT_CUSTOM_STAMP_CATEGORY).trim() || DEFAULT_CUSTOM_STAMP_CATEGORY
		set.add(cat)
	}
	return Array.from(set).sort((a, b) => a.localeCompare(b))
}

export function isCustomStampAnnotation(item: SheetAnnotation): boolean {
	return item.type === 'stamp' && typeof item.data?.customStampContent === 'string' && item.data.customStampContent.length > 0
}

export function extractCustomStampFromAnnotation(item: SheetAnnotation): CustomStamp | null {
	if (!isCustomStampAnnotation(item)) return null
	const kind = item.data.customStampKind
	const validKind: CustomStampKind = kind === 'image' || kind === 'drawing' ? kind : 'svg'
	return {
		id: item.data.customStampId || `custom-${item.uuid}`,
		name: item.data.customStampName || 'Custom Stamp',
		category: DEFAULT_CUSTOM_STAMP_CATEGORY,
		kind: validKind,
		content: item.data.customStampContent || '',
		aspectRatio: typeof item.data.customStampAspectRatio === 'number' && item.data.customStampAspectRatio > 0
			? item.data.customStampAspectRatio
			: 1,
		tintable: Boolean(item.data.customStampTintable),
	}
}

export type TextBadgeFrame = 'none' | 'box' | 'rounded' | 'circle'

function escapeXmlText(text: string): string {
	return text
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&apos;')
}

/**
 * Generate a crisp, scalable SVG badge/text stamp (e.g. SOLO, VAMP, A, Capo 3).
 *
 * @param options Badge text, frame style, typography, and tinting options
 * @param options.text Badge label text
 * @param options.frame Border/frame style
 * @param options.bold Whether to render bold text
 * @param options.italic Whether to render italic text
 * @param options.tintable Whether the SVG uses currentColor
 * @param options.color Fixed ink color when not tintable
 */
export function buildTextBadgeStampSvg(options: {
	text: string
	frame?: TextBadgeFrame
	bold?: boolean
	italic?: boolean
	tintable?: boolean
	color?: string
}): { svg: string; aspectRatio: number } | null {
	const text = options.text.trim()
	if (!text) return null

	const frame: TextBadgeFrame = options.frame ?? 'rounded'
	const bold = options.bold !== false
	const italic = Boolean(options.italic)
	const tintable = options.tintable !== false
	const ink = tintable ? 'currentColor' : sanitizeCssColor(options.color || '#000000')

	const fontSize = 28
	const charFactor = bold ? 0.66 : 0.6
	const textW = Math.max(fontSize * 0.7, text.length * fontSize * charFactor)
	const padX = frame === 'none' ? 8 : 16
	const padY = frame === 'none' ? 6 : 12

	let vbW: number
	let vbH: number
	let frameEl = ''

	if (frame === 'circle') {
		const diameter = Math.ceil(Math.max(textW + padX * 1.6, fontSize + padY * 2))
		vbW = diameter
		vbH = diameter
		const r = (diameter / 2) - 2.5
		frameEl = `<circle cx="${diameter / 2}" cy="${diameter / 2}" r="${r.toFixed(1)}" fill="none" stroke="${ink}" stroke-width="3"/>`
	} else {
		vbW = Math.ceil(textW + padX * 2)
		vbH = Math.ceil(fontSize + padY * 2)
		if (frame === 'box' || frame === 'rounded') {
			const rx = frame === 'rounded' ? 10 : 2
			frameEl = `<rect x="2" y="2" width="${vbW - 4}" height="${vbH - 4}" rx="${rx}" fill="none" stroke="${ink}" stroke-width="3"/>`
		}
	}

	const weightAttr = bold ? ' font-weight="700"' : ''
	const styleAttr = italic ? ' font-style="italic"' : ''
	const textEl = `<text x="${(vbW / 2).toFixed(1)}" y="${(vbH / 2).toFixed(1)}" fill="${ink}" font-family="sans-serif" font-size="${fontSize}"${weightAttr}${styleAttr} text-anchor="middle" dominant-baseline="central">${escapeXmlText(text)}</text>`
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vbW} ${vbH}">${frameEl}${textEl}</svg>`
	const aspectRatio = Math.round(Math.max(0.1, Math.min(10, vbW / vbH)) * 10000) / 10000

	return { svg, aspectRatio }
}

/**
 * Convert an existing placed freehand drawing annotation into a reusable custom stamp SVG.
 *
 * @param ann Freehand drawing annotation
 * @param vbHeight Reference SVG viewBox height (default A4 1414.21)
 */
export function buildStampFromDrawingAnnotation(
	ann: SheetAnnotation,
	vbHeight = 1414.21,
): { svg: string; aspectRatio: number } | null {
	if (ann.type !== 'drawing') return null
	const rawStrokes: DrawingStrokePoint[][] = []
	if (Array.isArray(ann.data?.strokes) && ann.data.strokes.length > 0) {
		for (const stroke of ann.data.strokes) {
			if (Array.isArray(stroke) && stroke.length > 0) {
				rawStrokes.push(stroke.map((p) => ({ x: p.x * 1000, y: p.y * vbHeight })))
			}
		}
	} else if (Array.isArray(ann.data?.points) && ann.data.points.length > 0) {
		rawStrokes.push(ann.data.points.map((p) => ({ x: p.x * 1000, y: p.y * vbHeight })))
	}
	if (rawStrokes.length === 0) return null

	return buildDrawingStampSvg(rawStrokes, {
		strokeWidth: Math.max(2, Math.min(16, Number(ann.style?.strokeWidth) || 3)),
		color: ann.style?.stroke || '#000000',
		tintable: true,
	})
}

/**
 * Strip near-white background pixels from a raster image data URL, returning a transparent PNG.
 *
 * @param dataUrl Source raster image data URL
 * @param threshold Luminance threshold [0..255] above which pixels become transparent (default 235)
 */
export async function removeLightBackgroundFromImageDataUrl(
	dataUrl: string,
	threshold = 235,
): Promise<string> {
	if (!isValidRasterImageDataUrl(dataUrl)) return dataUrl
	if (typeof document === 'undefined' || typeof Image === 'undefined') return dataUrl

	const img = await new Promise<HTMLImageElement>((resolve, reject) => {
		const el = new Image()
		el.onload = () => resolve(el)
		el.onerror = () => reject(new Error('Failed to decode image'))
		el.src = dataUrl
	})
	const w = img.naturalWidth || img.width || 1
	const h = img.naturalHeight || img.height || 1
	const canvas = document.createElement('canvas')
	canvas.width = w
	canvas.height = h
	const ctx = canvas.getContext('2d')
	if (!ctx) return dataUrl

	ctx.drawImage(img, 0, 0, w, h)
	const imgData = ctx.getImageData(0, 0, w, h)
	const data = imgData.data
	const featherStart = Math.max(0, threshold - 25)

	for (let i = 0; i < data.length; i += 4) {
		const a = data[i + 3]
		if (a === 0) continue
		const r = data[i]
		const g = data[i + 1]
		const b = data[i + 2]
		const lum = 0.299 * r + 0.587 * g + 0.114 * b
		const maxChannelDiff = Math.max(Math.abs(r - g), Math.abs(g - b), Math.abs(r - b))
		if (lum >= threshold && maxChannelDiff < 28) {
			data[i + 3] = 0
		} else if (lum > featherStart && maxChannelDiff < 28) {
			const ratio = (threshold - lum) / (threshold - featherStart)
			data[i + 3] = Math.round(a * Math.max(0, Math.min(1, ratio)))
		}
	}

	ctx.putImageData(imgData, 0, 0)
	const out = canvas.toDataURL('image/png')
	return out.length <= MAX_CUSTOM_STAMP_BYTES ? out : dataUrl
}

export interface CustomStampPack {
	version: 1
	app: 'nextcloud-sheetmusic'
	exportedAt: string
	stamps: CustomStamp[]
}

/**
 * Serialize custom stamps to a portable JSON stamp pack.
 *
 * @param stamps Custom stamps to export
 */
export function exportCustomStampPackJson(stamps: CustomStamp[]): string {
	const pack: CustomStampPack = {
		version: 1,
		app: 'nextcloud-sheetmusic',
		exportedAt: new Date().toISOString(),
		stamps: stamps.map((s) => ({
			id: s.id,
			name: s.name,
			category: s.category || DEFAULT_CUSTOM_STAMP_CATEGORY,
			kind: s.kind,
			content: s.content,
			aspectRatio: s.aspectRatio,
			tintable: s.tintable,
		})),
	}
	return JSON.stringify(pack, null, 2)
}

/**
 * Parse and sanitize an imported JSON stamp pack.
 *
 * @param rawJson Raw JSON text from an imported stamp pack file
 */
export function parseCustomStampPackJson(rawJson: string): CustomStamp[] {
	let parsed: unknown
	try {
		parsed = JSON.parse(rawJson)
	} catch {
		throw new Error('Invalid JSON stamp pack file')
	}

	const rawList = Array.isArray(parsed)
		? parsed
		: (parsed && typeof parsed === 'object' && Array.isArray((parsed as { stamps?: unknown }).stamps))
			? (parsed as { stamps: unknown[] }).stamps
			: null

	if (!rawList) {
		throw new Error('Stamp pack must contain a "stamps" array')
	}

	const result: CustomStamp[] = []
	for (let i = 0; i < rawList.length; i++) {
		const item = rawList[i]
		if (!item || typeof item !== 'object') continue
		const rec = item as Record<string, unknown>
		const kind = rec.kind === 'image' || rec.kind === 'drawing' ? rec.kind : rec.kind === 'svg' ? 'svg' : null
		if (!kind || typeof rec.content !== 'string') continue

		const content = kind === 'image'
			? (isValidRasterImageDataUrl(rec.content) ? rec.content.trim().replace(/\s+/g, '') : '')
			: sanitizeSvgMarkup(rec.content)
		if (!content || content.length > MAX_CUSTOM_STAMP_BYTES) continue

		const name = typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim().slice(0, 255) : `Imported Stamp ${result.length + 1}`
		const category = typeof rec.category === 'string' && rec.category.trim()
			? rec.category.trim().slice(0, 64)
			: DEFAULT_CUSTOM_STAMP_CATEGORY
		const aspectRatio = typeof rec.aspectRatio === 'number' && Number.isFinite(rec.aspectRatio) && rec.aspectRatio > 0
			? Math.round(Math.max(0.1, Math.min(10, rec.aspectRatio)) * 10000) / 10000
			: (kind === 'image' ? 1 : extractSvgAspectRatio(content))

		result.push({
			id: `stamp-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
			name,
			category,
			kind,
			content,
			aspectRatio,
			tintable: kind !== 'image' && Boolean(rec.tintable),
		})
	}

	return result
}

/**
 * Normalize a stamp rotation angle in degrees into (-180, 180].
 *
 * @param deg Raw angle in degrees
 */
export function normalizeStampRotation(deg?: number | null): number {
	if (typeof deg !== 'number' || !Number.isFinite(deg)) return 0
	let normalized = Math.round(deg) % 360
	if (normalized > 180) normalized -= 360
	if (normalized <= -180) normalized += 360
	return normalized === 0 ? 0 : normalized
}
