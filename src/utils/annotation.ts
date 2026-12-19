/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { NormalizedPoint, SheetAnnotation } from '../types/annotation'
import {
	generateArrowPath,
	generateBracketPath,
	generateHairpinPath,
	generateSlurPath,
	getShapeHeightHandle,
} from './annotationShapes'
import { getStampDefinition } from './musicSymbols'
import { isCustomStampAnnotation } from './customStamps'

export const VIEWBOX_WIDTH = 1000
export const DEFAULT_VIEWBOX_HEIGHT = 1414.21 // A4 portrait aspect ratio (sqrt(2) * 1000)

/**
 * Resolve the effective CSS `mix-blend-mode` for an annotation.
 * Highlighters always render behind notation: `multiply` on light scores
 * (so black staves/notes remain crisp) and `screen` on inverted night scores
 * (so light staves/notes remain crisp over dark backgrounds), even when the
 * stored highlight style persisted `blendMode: 'multiply'`.
 *
 * @param item Annotation type and style
 * @param nightMode Whether night score inversion mode is active
 */
export function resolveAnnotationBlendMode(
	item: Pick<SheetAnnotation, 'type' | 'style'>,
	nightMode = false,
): string {
	const explicit = item.style?.blendMode
	if (item.type === 'highlight') {
		if (!explicit || explicit === 'multiply' || explicit === 'screen') {
			return nightMode ? 'screen' : 'multiply'
		}
		return explicit
	}
	return explicit || 'normal'
}

/**
 * Compute isotropic SVG viewBox height for a page given its width and height.
 * Keeping X and Y in 1:1 physical aspect ratio prevents stretching of circles,
 * stroke widths, arrowheads, hairpins, and music font glyphs.
 */
export function getViewBoxHeight(pageWidth?: number | null, pageHeight?: number | null): number {
	if (pageWidth && pageHeight && pageWidth > 0 && pageHeight > 0) {
		return Math.round(((VIEWBOX_WIDTH * pageHeight) / pageWidth) * 100) / 100
	}
	return DEFAULT_VIEWBOX_HEIGHT
}

export function normToSvg(pt: NormalizedPoint, vbHeight: number = VIEWBOX_WIDTH): { x: number; y: number } {
	return {
		x: pt.x * VIEWBOX_WIDTH,
		y: pt.y * vbHeight,
	}
}

export function svgToNorm(pt: { x: number; y: number }, vbHeight: number = VIEWBOX_WIDTH): NormalizedPoint {
	return {
		x: pt.x / VIEWBOX_WIDTH,
		y: pt.y / (vbHeight || VIEWBOX_WIDTH),
	}
}

/**
 * Generate an SVG path with optional quadratic Bezier midpoint curve smoothing.
 */
export function generateSmoothSvgPath(
	points: NormalizedPoint[],
	smooth = true,
	vbHeight: number = VIEWBOX_WIDTH,
): string {
	if (!points || points.length === 0) {
		return ''
	}

	const filtered: NormalizedPoint[] = []
	for (const pt of points) {
		const last = filtered[filtered.length - 1]
		if (!last || Math.abs(last.x - pt.x) > 0.0001 || Math.abs(last.y - pt.y) > 0.0001) {
			filtered.push(pt)
		}
	}

	const count = filtered.length
	if (count === 0) return ''

	const sx0 = (filtered[0].x * VIEWBOX_WIDTH).toFixed(1)
	const sy0 = (filtered[0].y * vbHeight).toFixed(1)

	if (count === 1) {
		return `M ${sx0} ${sy0}`
	}
	if (count === 2 || !smooth) {
		let d = `M ${sx0} ${sy0}`
		for (let i = 1; i < count; i++) {
			d += ` L ${(filtered[i].x * VIEWBOX_WIDTH).toFixed(1)} ${(filtered[i].y * vbHeight).toFixed(1)}`
		}
		return d
	}

	let d = `M ${sx0} ${sy0}`
	for (let i = 1; i < count - 1; i++) {
		const cx = (filtered[i].x * VIEWBOX_WIDTH).toFixed(1)
		const cy = (filtered[i].y * vbHeight).toFixed(1)
		const endX = (((filtered[i].x + filtered[i + 1].x) / 2) * VIEWBOX_WIDTH).toFixed(1)
		const endY = (((filtered[i].y + filtered[i + 1].y) / 2) * vbHeight).toFixed(1)
		d += ` Q ${cx} ${cy}, ${endX} ${endY}`
	}
	const lastX = (filtered[count - 1].x * VIEWBOX_WIDTH).toFixed(1)
	const lastY = (filtered[count - 1].y * vbHeight).toFixed(1)
	d += ` L ${lastX} ${lastY}`

	return d
}

export {
	generatePressureStrokePath,
	getAnnotationPressurePath,
	hasPressurePoints,
} from './annotationPressure'

/**
 * Determine the stroke-dasharray for an annotation.
 * Dashes scale proportionally with stroke width.
 */
export function getAnnotationDashArray(item: SheetAnnotation): string | undefined {
	const sw = Number(item.style?.strokeWidth) || 2.5
	const lineStyle = item.style?.lineStyle

	if (lineStyle === 'dashed') {
		const dash = Math.max(6, Math.round(sw * 2.5))
		const gap = Math.max(4, Math.round(sw * 1.5))
		return `${dash}, ${gap}`
	}

	if (lineStyle === 'dotted') {
		const gap = Math.max(8, Math.round(sw * 2.2))
		return `1, ${gap}`
	}

	return undefined
}

export {
	generateArrowPath,
	generateBracketPath,
	generateHairpinPath,
	generateSlurPath,
	getShapeHeightHandle,
}

/**
 * Compute the SVG path `d` attribute for path-based annotations.
 */
export function getAnnotationPath(item: SheetAnnotation, vbHeight: number = VIEWBOX_WIDTH): string {
	const points = item.data?.points
	const shapeType = item.data?.shapeType

	if (item.type === 'shape') {
		if ((shapeType === 'crescendo' || shapeType === 'decrescendo') && points && points.length >= 2) {
			return generateHairpinPath(
				points[0],
				points[1],
				shapeType === 'decrescendo',
				item.data?.aperture,
				vbHeight,
			)
		}
		if (shapeType === 'arrow' && points && points.length >= 2) {
			return generateArrowPath(points[0], points[1], item.style?.strokeWidth, vbHeight)
		}
		if (shapeType === 'slur' && points && points.length >= 2) {
			return generateSlurPath(points[0], points[1], item.data?.curvature, vbHeight)
		}
		if (shapeType === 'bracket' && points && points.length >= 2) {
			return generateBracketPath(points[0], points[1], vbHeight, item.data?.aperture)
		}
		if (shapeType === 'line' && points && points.length >= 2) {
			return generateSmoothSvgPath(points, false, vbHeight)
		}
	}

	const isSmooth = item.type !== 'shape' && item.data?.smooth !== false

	const strokes = item.data?.strokes
	if (Array.isArray(strokes) && strokes.length > 0) {
		return strokes
			.map((s) => generateSmoothSvgPath(s, isSmooth, vbHeight))
			.filter(Boolean)
			.join(' ')
	}

	if (points && points.length > 0) {
		return generateSmoothSvgPath(points, isSmooth, vbHeight)
	}

	if (item.data?.path) {
		return item.data.path
	}

	if (item.type === 'shape' && (item.width || item.height)) {
		return `M ${(item.x * VIEWBOX_WIDTH).toFixed(1)} ${(item.y * vbHeight).toFixed(1)} L ${((item.x + item.width) * VIEWBOX_WIDTH).toFixed(1)} ${((item.y + item.height) * vbHeight).toFixed(1)}`
	}

	return ''
}

/**
 * Determine whether a shape annotation should be rendered as a <path> (vs <rect> or <ellipse>).
 */
export function isPathShape(item: SheetAnnotation): boolean {
	if (item.type !== 'shape') return false
	const shapeType = item.data?.shapeType
	if (shapeType === 'rect' || shapeType === 'ellipse') return false
	if (shapeType === 'line' || shapeType === 'arrow' || shapeType === 'crescendo' || shapeType === 'decrescendo' || shapeType === 'slur' || shapeType === 'bracket') {
		return true
	}
	return Boolean(item.data?.path || (item.data?.points && item.data.points.length > 0))
}

/**
 * Map font family names to safe CSS font stacks.
 */
export function getAnnotationFontFamily(family?: string | null): string {
	if (!family || family === 'sans-serif') {
		return 'sans-serif'
	}
	if (family === 'serif') {
		return 'serif'
	}
	if (family === 'monospace') {
		return 'monospace'
	}
	return family
}

/**
 * Get the SMuFL display symbol for a stamp annotation.
 */
export function getAnnotationDisplaySymbol(item: SheetAnnotation): string {
	return (item.data?.symbol || '').trim()
}

/**
 * Compute the effective SVG font-size for a stamp annotation.
 * In SMuFL (Bravura), all glyphs — including fingerings (U+ED10..ED15), organ pedals,
 * string bowings, dynamics, and notes — are engraved at unified proportional scale.
 */
export function getStampRenderFontSize(item: SheetAnnotation): number {
	return Number(item.style?.fontSize) || 40
}

export interface StampInkBounds {
	x: number
	y: number
	width: number
	height: number
}

/**
 * Compute a tight SVG bounding rectangle around a stamp's actual glyph ink plus a small
 * zoom-independent margin, used 1-to-1 for both the clickable/touchable hit target and
 * the selection border.
 */
export function getStampInkBounds(
	item: SheetAnnotation,
	vbHeight: number = VIEWBOX_WIDTH,
	uiScale = 1,
): StampInkBounds {
	const cx = (item.x + (item.width || 0) / 2) * VIEWBOX_WIDTH
	const cy = (item.y + (item.height || 0) / 2) * vbHeight
	const fontSize = getStampRenderFontSize(item)
	const pad = 1.5 * Math.max(0.1, uiScale)
	const round1 = (v: number) => Math.round(v * 10) / 10

	if (isCustomStampAnnotation(item)) {
		const ratio = Math.max(
			0.1,
			Math.min(10, Number(item.data?.customStampAspectRatio) || 1),
		)
		const baseSize = fontSize * 0.9
		const inkW = ratio >= 1 ? baseSize * Math.min(ratio, 3) : baseSize * ratio
		const inkH = ratio >= 1 ? baseSize : baseSize / Math.max(ratio, 1 / 3)
		return {
			x: round1(cx - inkW / 2 - pad),
			y: round1(cy - inkH / 2 - pad),
			width: round1(inkW + pad * 2),
			height: round1(inkH + pad * 2),
		}
	}

	const def = getStampDefinition(getAnnotationDisplaySymbol(item))
	const inkCx = def?.canvasOffset ? cx + (def.canvasOffset.ox - def.inkOffset.ox) * fontSize : cx
	const inkCy = def?.canvasOffset ? cy + (def.canvasOffset.oy - def.inkOffset.oy) * fontSize : cy
	const inkW = (def?.inkSize.w ?? 0.4) * fontSize
	const inkH = (def?.inkSize.h ?? 0.4) * fontSize
	return {
		x: round1(inkCx - inkW / 2 - pad),
		y: round1(inkCy - inkH / 2 - pad),
		width: round1(inkW + pad * 2),
		height: round1(inkH + pad * 2),
	}
}

/**
 * Compute exact SVG <text> (x, y) and dominant-baseline so the glyph's ink
 * bounding box (or notehead anchor via canvasOffset) is centered at the stamp's target center.
 */
export function getStampRenderPosition(
	item: SheetAnnotation,
	vbHeight: number = VIEWBOX_WIDTH,
): { x: number; y: number; dominantBaseline: 'alphabetic' | 'central' } {
	const cx = (item.x + (item.width || 0) / 2) * VIEWBOX_WIDTH
	const cy = (item.y + (item.height || 0) / 2) * vbHeight
	const fontSize = getStampRenderFontSize(item)
	const sym = getAnnotationDisplaySymbol(item)
	const def = getStampDefinition(sym)
	const offset = def?.canvasOffset ?? def?.inkOffset

	if (offset) {
		return {
			x: Math.round((cx + offset.ox * fontSize) * 10) / 10,
			y: Math.round((cy + offset.oy * fontSize) * 10) / 10,
			dominantBaseline: 'alphabetic',
		}
	}

	return {
		x: Math.round(cx * 10) / 10,
		y: Math.round(cy * 10) / 10,
		dominantBaseline: 'central',
	}
}

export interface TextAnnotationLayout {
	x: number
	y: number
	boxX: number
	boxY: number
	boxWidth: number
	boxHeight: number
	fontSize: number
	lineHeight: number
	fontFamily: string
	textAnchor: 'start' | 'middle' | 'end'
	lines: string[]
}

/**
 * Compute isotropic SVG text layout for a text annotation.
 */
export function getAnnotationTextLayout(
	ann: SheetAnnotation,
	vbHeight: number = VIEWBOX_WIDTH,
): TextAnnotationLayout {
	const boxX = ann.x * VIEWBOX_WIDTH
	const boxY = ann.y * vbHeight
	const boxWidth = Math.max(20, (ann.width || 0.15) * VIEWBOX_WIDTH)
	const boxHeight = Math.max(16, (ann.height || 0.04) * vbHeight)
	const fontSize = Number(ann.style?.fontSize) || 22
	const lineHeight = fontSize * 1.25
	const textAlign = ann.style?.textAlign || 'left'

	const padX = Math.min(8, boxWidth * 0.04)
	let x = boxX + padX
	let textAnchor: 'start' | 'middle' | 'end' = 'start'
	if (textAlign === 'center') {
		x = boxX + boxWidth / 2
		textAnchor = 'middle'
	} else if (textAlign === 'right') {
		x = boxX + boxWidth - padX
		textAnchor = 'end'
	}

	const rawText = ann.data?.text ?? ''
	const lines = rawText.split('\n')

	return {
		x: Math.round(x * 10) / 10,
		y: Math.round((boxY + fontSize * 0.92) * 10) / 10,
		boxX,
		boxY,
		boxWidth,
		boxHeight,
		fontSize,
		lineHeight,
		fontFamily: getAnnotationFontFamily(ann.style?.fontFamily),
		textAnchor,
		lines,
	}
}

/**
 * Compute a normalized [0..1] bounding box from a list of points.
 */
export function computeBoundingBoxFromPoints(
	points: NormalizedPoint[],
	padding = 0.005,
): { x: number; y: number; width: number; height: number } {
	if (!points || points.length === 0) {
		return { x: 0, y: 0, width: 0, height: 0 }
	}
	let minX = 1
	let minY = 1
	let maxX = 0
	let maxY = 0
	for (const pt of points) {
		if (pt.x < minX) minX = pt.x
		if (pt.y < minY) minY = pt.y
		if (pt.x > maxX) maxX = pt.x
		if (pt.y > maxY) maxY = pt.y
	}
	const x = Math.max(0, minX - padding)
	const y = Math.max(0, minY - padding)
	const right = Math.min(1, maxX + padding)
	const bottom = Math.min(1, maxY + padding)
	return {
		x: Math.round(x * 10000) / 10000,
		y: Math.round(y * 10000) / 10000,
		width: Math.round(Math.max(0.005, right - x) * 10000) / 10000,
		height: Math.round(Math.max(0.005, bottom - y) * 10000) / 10000,
	}
}

function shiftPoint(pt: NormalizedPoint, dx: number, dy: number): NormalizedPoint {
	return {
		x: Math.round((pt.x + dx) * 10000) / 10000,
		y: Math.round((pt.y + dy) * 10000) / 10000,
		...(typeof pt.p === 'number' ? { p: pt.p } : {}),
	}
}

/**
 * Translate an annotation by (dx, dy) in normalized [0..1] coordinates.
 */
export function translateAnnotation(
	ann: SheetAnnotation,
	dx: number,
	dy: number,
): SheetAnnotation {
	const next: SheetAnnotation = {
		...ann,
		x: Math.round((ann.x + dx) * 10000) / 10000,
		y: Math.round((ann.y + dy) * 10000) / 10000,
		style: { ...ann.style },
		data: { ...ann.data },
	}
	if (Array.isArray(ann.data?.points)) {
		next.data.points = ann.data.points.map((pt) => shiftPoint(pt, dx, dy))
	}
	if (Array.isArray(ann.data?.strokes)) {
		next.data.strokes = ann.data.strokes.map((stroke) => stroke.map((pt) => shiftPoint(pt, dx, dy)))
	}
	return next
}

export interface ViewBoxRect {
	x: number
	y: number
	width: number
	height: number
}

/**
 * Compute an annotation's bounding box in SVG viewBox coordinates.
 */
export function getAnnotationViewBoxBounds(
	ann: SheetAnnotation,
	vbHeight: number = VIEWBOX_WIDTH,
	uiScale = 1,
): ViewBoxRect {
	if (ann.type === 'stamp') {
		return getStampInkBounds(ann, vbHeight, uiScale)
	}
	const x = ann.x * VIEWBOX_WIDTH
	const y = ann.y * vbHeight
	const width = ann.width * VIEWBOX_WIDTH
	const height = ann.height * vbHeight
	if (width > 0 || height > 0) {
		return {
			x,
			y,
			width: Math.max(4, width),
			height: Math.max(4, height),
		}
	}
	// Fallback for 2-point shapes or strokes with zero stored width/height
	const pts: NormalizedPoint[] = []
	if (Array.isArray(ann.data?.points)) pts.push(...ann.data.points)
	if (Array.isArray(ann.data?.strokes)) {
		for (const s of ann.data.strokes) pts.push(...s)
	}
	if (pts.length > 0) {
		let minX = Infinity
		let minY = Infinity
		let maxX = -Infinity
		let maxY = -Infinity
		for (const pt of pts) {
			const sx = pt.x * VIEWBOX_WIDTH
			const sy = pt.y * vbHeight
			if (sx < minX) minX = sx
			if (sy < minY) minY = sy
			if (sx > maxX) maxX = sx
			if (sy > maxY) maxY = sy
		}
		return {
			x: minX,
			y: minY,
			width: Math.max(4, maxX - minX),
			height: Math.max(4, maxY - minY),
		}
	}
	return { x, y, width: 4, height: 4 }
}

/**
 * Return UUIDs of all annotations whose bounding box intersects a normalized marquee rectangle.
 */
export function findAnnotationsInBox(
	annotations: SheetAnnotation[],
	boxNorm: { x: number; y: number; width: number; height: number },
	vbHeight: number = VIEWBOX_WIDTH,
	uiScale = 1,
): string[] {
	const bx1 = boxNorm.x * VIEWBOX_WIDTH
	const by1 = boxNorm.y * vbHeight
	const bx2 = (boxNorm.x + boxNorm.width) * VIEWBOX_WIDTH
	const by2 = (boxNorm.y + boxNorm.height) * vbHeight

	const result: string[] = []
	for (const ann of annotations) {
		if (ann.deletedAt) continue
		const bounds = getAnnotationViewBoxBounds(ann, vbHeight, uiScale)
		const ax1 = bounds.x
		const ay1 = bounds.y
		const ax2 = bounds.x + bounds.width
		const ay2 = bounds.y + bounds.height
		if (ax1 <= bx2 && ax2 >= bx1 && ay1 <= by2 && ay2 >= by1) {
			result.push(ann.uuid)
		}
	}
	return result
}
