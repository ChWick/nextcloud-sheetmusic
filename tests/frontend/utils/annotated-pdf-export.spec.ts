/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it, vi } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import type { AnnotationLayer, SheetAnnotation } from '../../../src/types/annotation'
import type { SetlistItem, Song } from '../../../src/types/song'
import {
	buildAnnotatedSongPdfBytes,
	buildSetlistBookletPdfBytes,
	flattenAnnotationsOnPage,
	parseCssColorToRgb,
	sanitizePdfFilename,
	selectAnnotationsForExport,
} from '../../../src/utils/annotated-pdf-export'

async function createSamplePdf(pageCount: number, size: [number, number] = [595.28, 841.89]): Promise<Uint8Array> {
	const doc = await PDFDocument.create()
	for (let i = 0; i < pageCount; i++) {
		doc.addPage(size)
	}
	return doc.save()
}

function makeAnnotation(overrides: Partial<SheetAnnotation>): SheetAnnotation {
	return {
		uuid: `ann-${Math.random().toString(36).slice(2)}`,
		songId: 1,
		fileId: 10,
		pageNumber: 0,
		layerIndex: 0,
		type: 'drawing',
		x: 0.1,
		y: 0.1,
		width: 0.2,
		height: 0.1,
		style: { stroke: '#e53935', strokeWidth: 3, opacity: 1 },
		data: {
			points: [
				{ x: 0.1, y: 0.1 },
				{ x: 0.2, y: 0.15 },
				{ x: 0.3, y: 0.2 },
			],
		},
		...overrides,
	}
}

function makeSong(id: number, title: string): Song {
	return {
		id,
		title,
		composers: [{ id: 1, name: 'L. van Beethoven' }],
		arrangers: [{ id: 2, name: 'A. Arranger' }],
		keys: [{ id: 1, name: 'C minor' }],
		signatures: [{ id: 1, name: '2/4' }],
		files: [],
		bookmarks: [],
	} as unknown as Song
}

describe('annotated-pdf-export utilities', () => {
	it('parses CSS hex and rgb/rgba colors safely', () => {
		const red = parseCssColorToRgb('#ff0000')
		expect(red.red).toBeCloseTo(1, 2)
		expect(red.green).toBeCloseTo(0, 2)
		expect(red.blue).toBeCloseTo(0, 2)

		const shortHex = parseCssColorToRgb('#0f0')
		expect(shortHex.green).toBeCloseTo(1, 2)

		const rgbaColor = parseCssColorToRgb('rgba(51, 102, 153, 0.5)')
		expect(rgbaColor.red).toBeCloseTo(0.2, 2)
		expect(rgbaColor.green).toBeCloseTo(0.4, 2)
		expect(rgbaColor.blue).toBeCloseTo(0.6, 2)
	})

	it('sanitizes PDF filenames cleanly', () => {
		expect(sanitizePdfFilename('Symphony No. 5 (Op. 67)')).toBe('symphony-no-5-op-67.pdf')
		expect(sanitizePdfFilename('   ', 'fallback')).toBe('fallback.pdf')
	})

	it('filters and orders annotations by selected layers', () => {
		const layers: AnnotationLayer[] = [
			{ id: 0, name: 'Default', visible: true, order: 0 },
			{ id: 1, name: 'Bowings', visible: true, order: 1 },
			{ id: 2, name: 'Conductor', visible: false, order: 2 },
		]
		const a0 = makeAnnotation({ uuid: 'a0', layerIndex: 0, data: { layerIds: [0] } })
		const a1 = makeAnnotation({ uuid: 'a1', layerIndex: 1, data: { layerIds: [1] } })
		const a2 = makeAnnotation({ uuid: 'a2', layerIndex: 2, data: { layerIds: [2] } })
		const deleted = makeAnnotation({ uuid: 'del', layerIndex: 0, deletedAt: 12345 })

		expect(selectAnnotationsForExport([a0, a1, a2, deleted], null, layers).map((a) => a.uuid)).toEqual(['a0', 'a1', 'a2'])
		expect(selectAnnotationsForExport([a0, a1, a2, deleted], new Set(), layers)).toEqual([])
		expect(selectAnnotationsForExport([a2, a0, a1, deleted], new Set([0, 2]), layers).map((a) => a.uuid)).toEqual(['a0', 'a2'])
	})

	it('flattens all annotation types onto a PDF page without error', async () => {
		const doc = await PDFDocument.create()
		const page = doc.addPage([595.28, 841.89])

		const annotations: SheetAnnotation[] = [
			makeAnnotation({ type: 'drawing' }),
			makeAnnotation({
				type: 'drawing',
				data: {
					points: [
						{ x: 0.1, y: 0.2, p: 0.3 },
						{ x: 0.2, y: 0.25, p: 0.8 },
						{ x: 0.3, y: 0.22, p: 0.5 },
					],
				},
			}),
			makeAnnotation({
				type: 'highlight',
				style: { stroke: '#ffeb3b', opacity: 0.35, strokeWidth: 16 },
				data: { points: [{ x: 0.1, y: 0.3 }, { x: 0.5, y: 0.3 }] },
			}),
			makeAnnotation({
				type: 'highlight',
				x: 0.1,
				y: 0.35,
				width: 0.3,
				height: 0.04,
				style: { stroke: '#ffeb3b', opacity: 0.4 },
				data: { rect: true },
			}),
			makeAnnotation({
				type: 'shape',
				x: 0.2,
				y: 0.4,
				width: 0.2,
				height: 0.1,
				style: { stroke: '#1976d2', fill: '#bbdefb', strokeWidth: 2, lineStyle: 'dashed' },
				data: { shapeType: 'rect' },
			}),
			makeAnnotation({
				type: 'shape',
				x: 0.5,
				y: 0.4,
				width: 0.15,
				height: 0.08,
				style: { stroke: '#2e7d32', strokeWidth: 2 },
				data: { shapeType: 'ellipse' },
			}),
			makeAnnotation({
				type: 'shape',
				style: { stroke: '#000000', strokeWidth: 2 },
				data: { shapeType: 'crescendo', points: [{ x: 0.1, y: 0.55 }, { x: 0.4, y: 0.55 }] },
			}),
			makeAnnotation({
				type: 'shape',
				style: { stroke: '#000000', strokeWidth: 2 },
				data: { shapeType: 'arrow', points: [{ x: 0.5, y: 0.55 }, { x: 0.7, y: 0.55 }] },
			}),
			makeAnnotation({
				type: 'text',
				x: 0.1,
				y: 0.65,
				width: 0.35,
				height: 0.06,
				style: { color: '#111111', backgroundColor: '#fffde7', borderColor: '#fbc02d', fontSize: 18, fontWeight: 'bold', textAlign: 'center' },
				data: { text: 'Watch conductor!\nRitardando' },
			}),
			makeAnnotation({
				type: 'stamp',
				x: 0.6,
				y: 0.65,
				width: 0.05,
				height: 0.05,
				style: { color: '#000000', fontSize: 36 },
				data: { symbol: '\uE522' }, // SMuFL forte
			}),
			makeAnnotation({
				type: 'link',
				x: 0.75,
				y: 0.75,
				width: 0.1,
				height: 0.05,
				style: { color: '#0052cc', fontSize: 12 },
				data: { targetPage: 0, label: 'D.S.', linkStyle: 'circle' },
			}),
		]

		// Links excluded by default -> 10 annotations drawn
		const countDefault = await flattenAnnotationsOnPage(doc, page, annotations)
		expect(countDefault).toBe(10)

		// Links included when requested -> 11 annotations drawn
		const countWithLinks = await flattenAnnotationsOnPage(doc, page, annotations, { includeLinks: true })
		expect(countWithLinks).toBe(11)

		const bytes = await doc.save()
		const reloaded = await PDFDocument.load(bytes)
		expect(reloaded.getPageCount()).toBe(1)
	})

	it('builds an annotated single-song PDF with cover page, bookmark range, and page numbers', async () => {
		const srcPdf = await createSamplePdf(4)
		const song = makeSong(5, 'Symphony No. 5')
		const anns: SheetAnnotation[] = [
			makeAnnotation({ pageNumber: 1, layerIndex: 0, data: { layerIds: [0], points: [{ x: 0.1, y: 0.1 }, { x: 0.8, y: 0.8 }] } }),
			makeAnnotation({ pageNumber: 1, layerIndex: 1, data: { layerIds: [1], points: [{ x: 0.2, y: 0.2 }, { x: 0.9, y: 0.2 }] } }),
		]

		const bytesWithCover = await buildAnnotatedSongPdfBytes({
			title: song.title,
			subtitle: 'Violin I',
			pdfBytes: srcPdf,
			song,
			annotations: anns,
			selectedLayerIds: new Set([0]),
			includeAnnotations: true,
			includeCoverPage: true,
			includePageNumbers: true,
			startPage: 2,
			endPage: 3,
		})

		const loaded = await PDFDocument.load(bytesWithCover)
		// 1 cover page + 2 sliced pages (pages 2..3) = 3 pages
		expect(loaded.getPageCount()).toBe(3)
		expect(loaded.getTitle()).toBe('Symphony No. 5')

		const bytesNoCover = await buildAnnotatedSongPdfBytes({
			title: song.title,
			pdfBytes: srcPdf,
			song,
			annotations: anns,
			includeAnnotations: false,
			includeCoverPage: false,
		})
		const loadedNoCover = await PDFDocument.load(bytesNoCover)
		expect(loadedNoCover.getPageCount()).toBe(4)
	})

	it('builds a combined setlist booklet PDF with cover, TOC, bookmark slice, and missing-PDF placeholder', async () => {
		const pdfA = await createSamplePdf(2)
		const pdfB = await createSamplePdf(3)
		const progressSpy = vi.fn()

		const songA = makeSong(1, 'Overture')
		const songB = makeSong(2, 'Second Movement')
		const songC = makeSong(3, 'Encore (No PDF)')

		const items: SetlistItem[] = [
			{ id: 101, setlistId: 1, songId: 1, sortOrder: 0, title: 'Overture', duration: 240 } as SetlistItem,
			{ id: 102, setlistId: 1, songId: 2, sortOrder: 1, title: 'Second Movement', bookmarkName: 'Adagio', duration: 300 } as SetlistItem,
			{ id: 103, setlistId: 1, songId: 3, sortOrder: 2, title: 'Encore (No PDF)', duration: 180 } as SetlistItem,
		]

		const result = await buildSetlistBookletPdfBytes({
			title: 'Spring Concert 2026',
			subtitle: 'Strings Section',
			entries: [
				{
					item: items[0],
					song: songA,
					pdfBytes: pdfA,
					annotations: [makeAnnotation({ songId: 1, pageNumber: 0 })],
				},
				{
					item: items[1],
					song: songB,
					pdfBytes: pdfB,
					startPage: 2,
					endPage: 3, // 2 pages
				},
				{
					item: items[2],
					song: songC,
					pdfBytes: null, // 1 placeholder page
				},
			],
			breaks: [{ id: 'b1', afterIndex: 0, label: 'Intermission', durationMinutes: 15 }],
			includeCoverPage: true,
			includeTableOfContents: true,
			includeAnnotations: true,
			selectedLayerIds: new Set([0]),
			includePageNumbers: true,
			onProgress: progressSpy,
		})

		expect(result.includedSongs).toBe(2)
		expect(result.missingPdfSongs).toBe(1)
		// 1 cover + 1 TOC + 2 (songA) + 2 (songB slice) + 1 (placeholder) = 7 pages
		expect(result.totalPages).toBe(7)
		expect(progressSpy).toHaveBeenCalledTimes(3)

		const loaded = await PDFDocument.load(result.bytes)
		expect(loaded.getPageCount()).toBe(7)
		expect(loaded.getTitle()).toBe('Spring Concert 2026')

		// Without cover and TOC: 2 + 2 + 1 = 5 pages
		const bareResult = await buildSetlistBookletPdfBytes({
			title: 'Bare Booklet',
			entries: [
				{ item: items[0], song: songA, pdfBytes: pdfA },
				{ item: items[1], song: songB, pdfBytes: pdfB, startPage: 2, endPage: 3 },
				{ item: items[2], song: songC, pdfBytes: null },
			],
			includeCoverPage: false,
			includeTableOfContents: false,
			includeAnnotations: false,
		})
		expect(bareResult.totalPages).toBe(5)
	})
})
