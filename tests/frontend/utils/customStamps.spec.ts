import { PDFDocument } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import type { CustomStamp, SheetAnnotation } from '../../../src/types/annotation'
import { buildAnnotatedSongPdfBytes } from '../../../src/utils/annotated-pdf-export'
import { getStampInkBounds } from '../../../src/utils/annotation'
import { createDefaultToolStyle, mergeAnnotationStyleIntoToolStyle } from '../../../src/utils/annotationToolStyle'
import { buildAnnotationDraft } from '../../../src/utils/annotationTransform'
import {
	buildCustomStampPreviewSrc,
	buildDrawingStampSvg,
	buildStampFromDrawingAnnotation,
	buildTextBadgeStampSvg,
	exportCustomStampPackJson,
	extractCustomStampFromAnnotation,
	extractSvgAspectRatio,
	getCustomStampCategories,
	isCustomStampAnnotation,
	normalizeStampRotation,
	parseCustomStampPackJson,
	sanitizeSvgMarkup,
} from '../../../src/utils/customStamps'

describe('customStamps utilities', () => {
	it('sanitizes dangerous SVG tags, attributes, and URLs', () => {
		const dirty = `<?xml version="1.0"?><svg viewBox="0 0 24 24" onclick="alert(1)"><script>alert(2)</script><foreignObject><div>x</div></foreignObject><a href="javascript:alert(3)"><path d="M1 1 L23 23"/></a></svg>`
		const clean = sanitizeSvgMarkup(dirty)
		expect(clean).toContain('<svg')
		expect(clean).toContain('<path d="M1 1 L23 23"/>')
		expect(clean).not.toContain('<script')
		expect(clean).not.toContain('onclick')
		expect(clean).not.toContain('foreignObject')
		expect(clean).not.toContain('javascript:')
	})

	it('extracts SVG aspect ratio from viewBox or width/height', () => {
		expect(extractSvgAspectRatio('<svg viewBox="0 0 200 100"></svg>')).toBe(2)
		expect(extractSvgAspectRatio('<svg width="40" height="80"></svg>')).toBe(0.5)
		expect(extractSvgAspectRatio('<svg></svg>')).toBe(1)
	})

	it('builds tinted and untinted data URLs for SVG and raster stamps', () => {
		const svgStamp: CustomStamp = {
			id: 's1',
			name: 'Check',
			category: 'General',
			kind: 'svg',
			content: '<svg viewBox="0 0 24 24"><path stroke="currentColor" d="M2 12 L10 20 L22 4"/></svg>',
			aspectRatio: 1,
			tintable: true,
		}
		const tinted = buildCustomStampPreviewSrc(svgStamp, '#1565c0')
		expect(tinted.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true)
		expect(decodeURIComponent(tinted)).toContain('#1565c0')
		expect(decodeURIComponent(tinted)).not.toContain('currentColor')

		const rasterStamp: CustomStamp = {
			id: 's2',
			name: 'Badge',
			category: 'General',
			kind: 'image',
			content: 'data:image/png;base64,iVBORw0KGgo=',
			aspectRatio: 1,
			tintable: false,
		}
		expect(buildCustomStampPreviewSrc(rasterStamp, '#ff0000')).toBe('data:image/png;base64,iVBORw0KGgo=')
	})

	it('converts freehand drawing strokes to tightly cropped SVG', () => {
		const res = buildDrawingStampSvg(
			[[{ x: 20, y: 30 }, { x: 80, y: 30 }, { x: 80, y: 60 }]],
			{ strokeWidth: 4, tintable: true },
		)
		expect(res).not.toBeNull()
		expect(res!.svg).toContain('stroke="currentColor"')
		expect(res!.svg).toContain('<path ')
		expect(res!.aspectRatio).toBeGreaterThan(1)
	})

	it('builds self-contained custom stamp annotations, computes ink bounds, and syncs tool style', () => {
		const stamp: CustomStamp = {
			id: 'custom-1',
			name: 'Breath Mark',
			category: 'Articulation',
			kind: 'svg',
			content: '<svg viewBox="0 0 40 20"><path d="M5 10 L35 10" stroke="currentColor"/></svg>',
			aspectRatio: 2,
			tintable: true,
		}
		const style = { ...createDefaultToolStyle(), customStamp: stamp, stampSize: 50, color: '#1e88e5' }
		const draft = buildAnnotationDraft('stamp', style, 0, { x: 0.5, y: 0.5 }, { x: 0.5, y: 0.5 }, [])
		expect(draft).not.toBeNull()
		expect(draft!.data.customStampId).toBe('custom-1')
		expect(draft!.data.customStampAspectRatio).toBe(2)

		const ann: SheetAnnotation = {
			uuid: 'u-1',
			songId: 1,
			fileId: 2,
			...draft!,
		}
		expect(isCustomStampAnnotation(ann)).toBe(true)
		expect(extractCustomStampFromAnnotation(ann)?.name).toBe('Breath Mark')

		const bounds = getStampInkBounds(ann, 1414, 1)
		expect(bounds.width).toBeGreaterThan(bounds.height)

		const merged = mergeAnnotationStyleIntoToolStyle(createDefaultToolStyle(), ann)
		expect(merged.customStamp?.id).toBe('custom-1')
		expect(merged.stampSize).toBe(50)
	})

	it('lists sorted unique categories and exports custom stamp annotations into PDFs', async () => {
		const cats = getCustomStampCategories([
			{ id: '1', name: 'A', category: 'Strings', kind: 'svg', content: '<svg/>', aspectRatio: 1, tintable: true },
			{ id: '2', name: 'B', category: 'Choir', kind: 'svg', content: '<svg/>', aspectRatio: 1, tintable: true },
			{ id: '3', name: 'C', category: 'Strings', kind: 'svg', content: '<svg/>', aspectRatio: 1, tintable: true },
		])
		expect(cats).toEqual(['Choir', 'Strings'])

		// 1x1 transparent PNG
		const png1x1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
		const pdfDoc = await PDFDocument.create()
		pdfDoc.addPage([595, 842])
		const srcBytes = await pdfDoc.save()

		const outBytes = await buildAnnotatedSongPdfBytes({
			pdfBytes: srcBytes,
			annotations: [
				{
					uuid: 'custom-png',
					songId: 1,
					fileId: 1,
					pageNumber: 0,
					type: 'stamp',
					x: 0.5,
					y: 0.5,
					width: 0,
					height: 0,
					style: { color: '#000000', fontSize: 40, opacity: 1 },
					data: {
						customStampId: 'png-1',
						customStampName: 'Star PNG',
						customStampKind: 'image',
						customStampContent: png1x1,
						customStampAspectRatio: 1,
						customStampTintable: false,
					},
				},
			],
		})

		expect(outBytes.byteLength).toBeGreaterThan(srcBytes.byteLength)
	})

	it('builds text badge SVGs with frames and escapes XML characters', () => {
		const rounded = buildTextBadgeStampSvg({ text: 'SOLO & A', frame: 'rounded', bold: true, tintable: true })
		expect(rounded).not.toBeNull()
		expect(rounded!.svg).toContain('SOLO &amp; A')
		expect(rounded!.svg).toContain('<rect ')
		expect(rounded!.svg).toContain('currentColor')

		const circle = buildTextBadgeStampSvg({ text: 'A', frame: 'circle' })
		expect(circle).not.toBeNull()
		expect(circle!.svg).toContain('<circle ')
		expect(circle!.aspectRatio).toBe(1)

		expect(buildTextBadgeStampSvg({ text: '   ' })).toBeNull()
	})

	it('converts a freehand drawing annotation into a custom stamp SVG', () => {
		const drawing: SheetAnnotation = {
			uuid: 'd-1',
			songId: 1,
			fileId: 1,
			pageNumber: 0,
			type: 'drawing',
			x: 0.1,
			y: 0.1,
			width: 0.2,
			height: 0.1,
			style: { stroke: '#e53935', strokeWidth: 3 },
			data: {
				points: [{ x: 0.1, y: 0.1 }, { x: 0.2, y: 0.2 }, { x: 0.3, y: 0.1 }],
			},
		}
		const converted = buildStampFromDrawingAnnotation(drawing)
		expect(converted).not.toBeNull()
		expect(converted!.svg).toContain('<svg ')
		expect(converted!.svg).toContain('stroke="currentColor"')
	})

	it('exports and imports JSON stamp packs with sanitization and normalizes rotation', async () => {
		const packJson = exportCustomStampPackJson([
			{
				id: 's1',
				name: 'VAMP',
				category: 'Cues',
				kind: 'svg',
				content: '<svg viewBox="0 0 40 20"><text>VAMP</text></svg>',
				aspectRatio: 2,
				tintable: true,
			},
		])
		const imported = parseCustomStampPackJson(packJson)
		expect(imported).toHaveLength(1)
		expect(imported[0]).toMatchObject({ name: 'VAMP', category: 'Cues', kind: 'svg', tintable: true })
		expect(() => parseCustomStampPackJson('not-json')).toThrow()

		expect(normalizeStampRotation(0)).toBe(0)
		expect(normalizeStampRotation(195)).toBe(-165)
		expect(normalizeStampRotation(-195)).toBe(165)
		expect(normalizeStampRotation(360)).toBe(0)

		// Rotated custom stamp PDF export
		const png1x1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
		const pdfDoc = await PDFDocument.create()
		pdfDoc.addPage([595, 842])
		const srcBytes = await pdfDoc.save()
		const rotatedOut = await buildAnnotatedSongPdfBytes({
			pdfBytes: srcBytes,
			annotations: [{
				uuid: 'rot-1',
				songId: 1,
				fileId: 1,
				pageNumber: 0,
				type: 'stamp',
				x: 0.5,
				y: 0.5,
				width: 0,
				height: 0,
				style: { color: '#000000', fontSize: 40, opacity: 1 },
				data: {
					customStampId: 'png-rot',
					customStampName: 'Rotated PNG',
					customStampKind: 'image',
					customStampContent: png1x1,
					customStampAspectRatio: 1,
					customStampTintable: false,
					rotation: 45,
				},
			}],
		})
		expect(rotatedOut.byteLength).toBeGreaterThan(srcBytes.byteLength)
	})
})
