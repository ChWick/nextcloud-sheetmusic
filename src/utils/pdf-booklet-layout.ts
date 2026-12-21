/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { type PDFDocument, type PDFFont, type PDFPage, rgb } from 'pdf-lib'
import type { Song } from '../types/song'
import type { EmbeddedFontSet } from './pdf-annotation-renderer'
import { A4_HEIGHT, A4_WIDTH, toWinAnsiSafe, truncatePdfText } from './pdf-export-helpers'
import type { SetlistBreak } from './setlist-timing'

export interface TocRow {
	index: number
	title: string
	credit: string
	key: string
	startPageNum: number
	pageCount: number
	missingPdf: boolean
	breakAfter?: SetlistBreak
}

export function drawPageNumberFooter(page: PDFPage, pageNum: number, totalPages: number, font: PDFFont): void {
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

export function drawCoverPage(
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

export function formatSongMetaLines(song?: Song | null): string[] {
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

export function resolvePageIndices(pageCount: number, startPage?: number | null, endPage?: number | null): number[] {
	if (pageCount <= 0) return []
	const startIdx = Math.max(0, Math.min(pageCount - 1, (startPage && startPage > 0 ? startPage - 1 : 0)))
	const endIdx = Math.max(startIdx, Math.min(pageCount - 1, (endPage && endPage > 0 ? endPage - 1 : pageCount - 1)))
	const indices: number[] = []
	for (let i = startIdx; i <= endIdx; i++) {
		indices.push(i)
	}
	return indices
}

export function estimateTocPageCount(rows: TocRow[]): number {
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

export function drawTableOfContentsPages(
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

export function drawMissingPdfPlaceholderPage(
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
