/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { PDFDocument } from 'pdf-lib'
import type { AnnotationLayer, SheetAnnotation } from '../types/annotation'
import type { SetlistItem, Song } from '../types/song'
import type { MusicFontId } from './musicFont'
import {
	type EmbeddedFontSet,
	embedStandardFontSet,
	flattenAnnotationsOnPage,
	type FlattenAnnotationsOptions,
	parseCssColorToRgb,
	selectAnnotationsForExport,
} from './pdf-annotation-renderer'
import {
	drawCoverPage,
	drawMissingPdfPlaceholderPage,
	drawPageNumberFooter,
	drawTableOfContentsPages,
	estimateTocPageCount,
	formatSongMetaLines,
	resolvePageIndices,
	type TocRow,
} from './pdf-booklet-layout'
import {
	formatSongCredit,
	formatSongKeys,
	sanitizePdfFilename,
	toWinAnsiSafe,
	triggerPdfDownload,
	triggerPdfPrint,
} from './pdf-export-helpers'
import {
	computeConcertTiming,
	computeSetlistTiming,
	formatStageDuration,
	type SetlistBreak,
	type SetlistConcertPlan,
} from './setlist-timing'

export {
	flattenAnnotationsOnPage,
	type FlattenAnnotationsOptions,
	parseCssColorToRgb,
	sanitizePdfFilename,
	selectAnnotationsForExport,
	toWinAnsiSafe,
	triggerPdfDownload,
	triggerPdfPrint,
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

/**
 * Build a combined setlist booklet PDF with optional cover page, table of contents
 * (with accurate starting page numbers), and selected annotation layers flattened in.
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

	if (includeToc && preliminaryRows.length > 0) {
		drawTableOfContentsPages(outDoc, fonts, input.title || 'Setlist Booklet', preliminaryRows, summaryLine)
	}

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
