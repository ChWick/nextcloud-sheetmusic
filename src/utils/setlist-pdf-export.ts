/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { PDFDocument, rgb, StandardFonts } from 'pdf-lib'
import type { SetlistItem, Song } from '../types/song'
import {
	A4_HEIGHT,
	A4_WIDTH,
	formatSongCredit,
	formatSongKeys,
	sanitizePdfFilename,
	toWinAnsiSafe,
	triggerPdfDownload,
	truncatePdfText,
} from './pdf-export-helpers'
import {
	computeConcertTiming,
	computeSetlistTiming,
	formatStageDuration,
	type SetlistBreak,
	type SetlistConcertPlan,
} from './setlist-timing'

export interface SetlistPdfExportInput {
	title: string
	items: SetlistItem[]
	songsById: Map<number, Song>
	breaks?: SetlistBreak[]
	plan?: SetlistConcertPlan
	generatedAt?: Date
}

/**
 * Build a clean, printable A4 setlist program PDF using pdf-lib.
 *
 * @param input Setlist metadata, items, songs, breaks, and concert timing plan
 */
export async function buildSetlistPdfBytes(input: SetlistPdfExportInput): Promise<Uint8Array> {
	const pdfDoc = await PDFDocument.create()
	const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica)
	const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold)

	const PAGE_W = A4_WIDTH
	const PAGE_H = A4_HEIGHT
	const MARGIN_X = 44
	const MARGIN_TOP = 48
	const MARGIN_BOTTOM = 44
	const ROW_H = 22

	const breaks = input.breaks ?? []
	const plan: SetlistConcertPlan = input.plan ?? { targetMinutes: null, moderationSeconds: 0 }
	const timing = computeSetlistTiming(input.items, breaks)
	const concert = computeConcertTiming(timing.songSeconds, timing.breakSeconds, input.items.length, plan, breaks.length)
	const breakByIndex = new Map(breaks.map((b) => [b.afterIndex, b]))

	const safeTitle = toWinAnsiSafe(input.title || 'Setlist')
	pdfDoc.setTitle(safeTitle)
	pdfDoc.setCreator('Nextcloud Sheet Music')

	let page = pdfDoc.addPage([PAGE_W, PAGE_H])
	let y = PAGE_H - MARGIN_TOP

	const drawHeader = (isContinuation: boolean) => {
		page.drawText(
			truncatePdfText(isContinuation ? `${safeTitle} (cont.)` : safeTitle, 64),
			{ x: MARGIN_X, y, size: isContinuation ? 14 : 18, font: fontBold, color: rgb(0.08, 0.1, 0.14) },
		)
		y -= isContinuation ? 20 : 22

		if (!isContinuation) {
			const dateStr = (input.generatedAt ?? new Date()).toLocaleDateString()
			const summaryParts = [
				`${input.items.length} pieces`,
				`Total: ${formatStageDuration(concert.totalSeconds)}`,
			]
			if (concert.moderationTotalSeconds > 0) {
				summaryParts.push(`incl. ${plan.moderationSeconds}s moderation/piece`)
			}
			if (concert.targetSeconds !== null) {
				summaryParts.push(`Target: ${formatStageDuration(concert.targetSeconds)}`)
				if (concert.isOvertime) {
					summaryParts.push(`OVERTIME +${formatStageDuration(concert.overtimeSeconds)}`)
				}
			}
			summaryParts.push(dateStr)

			page.drawText(toWinAnsiSafe(summaryParts.join('  |  ')), {
				x: MARGIN_X,
				y,
				size: 9.5,
				font: fontRegular,
				color: concert.isOvertime ? rgb(0.7, 0.2, 0.1) : rgb(0.35, 0.38, 0.44),
			})
			y -= 20
		}

		// Column header bar
		page.drawRectangle({
			x: MARGIN_X,
			y: y - 5,
			width: PAGE_W - MARGIN_X * 2,
			height: 18,
			color: rgb(0.93, 0.94, 0.96),
		})
		const cols = [
			{ label: '#', x: MARGIN_X + 6 },
			{ label: 'Title', x: MARGIN_X + 30 },
			{ label: 'Composer / Arranger', x: MARGIN_X + 245 },
			{ label: 'Key', x: MARGIN_X + 410 },
			{ label: 'Duration', x: PAGE_W - MARGIN_X - 48 },
		]
		for (const col of cols) {
			page.drawText(col.label, {
				x: col.x,
				y,
				size: 9,
				font: fontBold,
				color: rgb(0.2, 0.23, 0.28),
			})
		}
		y -= 22
	}

	const ensureSpace = (needed: number) => {
		if (y - needed < MARGIN_BOTTOM) {
			page = pdfDoc.addPage([PAGE_W, PAGE_H])
			y = PAGE_H - MARGIN_TOP
			drawHeader(true)
		}
	}

	drawHeader(false)

	input.items.forEach((item, idx) => {
		ensureSpace(ROW_H + 8)
		const song = input.songsById.get(item.songId)
		const baseTitle = item.title || song?.title || `Song #${item.songId}`
		const titleText = item.bookmarkName ? `${baseTitle} - ${item.bookmarkName}` : baseTitle
		const credit = formatSongCredit(song)
		const keyText = formatSongKeys(song)
		const durationText = item.duration && item.duration > 0 ? formatStageDuration(item.duration) : '-'

		if (idx % 2 === 1) {
			page.drawRectangle({
				x: MARGIN_X,
				y: y - 5,
				width: PAGE_W - MARGIN_X * 2,
				height: ROW_H - 2,
				color: rgb(0.975, 0.98, 0.99),
			})
		}

		page.drawText(`${idx + 1}`, { x: MARGIN_X + 6, y, size: 9.5, font: fontBold, color: rgb(0.3, 0.34, 0.4) })
		page.drawText(truncatePdfText(toWinAnsiSafe(titleText), 40), { x: MARGIN_X + 30, y, size: 10, font: fontRegular, color: rgb(0.08, 0.1, 0.14) })
		page.drawText(truncatePdfText(toWinAnsiSafe(credit || '-'), 30), { x: MARGIN_X + 245, y, size: 9, font: fontRegular, color: rgb(0.3, 0.34, 0.4) })
		page.drawText(truncatePdfText(toWinAnsiSafe(keyText || '-'), 12), { x: MARGIN_X + 410, y, size: 9, font: fontRegular, color: rgb(0.3, 0.34, 0.4) })
		page.drawText(durationText, { x: PAGE_W - MARGIN_X - 44, y, size: 9.5, font: fontRegular, color: rgb(0.15, 0.18, 0.22) })

		const metaParts: string[] = []
		if (song?.publisher) metaParts.push(`Pub: ${song.publisher}`)
		if (song?.proId) metaParts.push(`PRO/GEMA: ${song.proId}`)
		if (metaParts.length > 0) {
			y -= 12
			page.drawText(truncatePdfText(toWinAnsiSafe(metaParts.join('  |  ')), 85), {
				x: MARGIN_X + 30,
				y,
				size: 7.5,
				font: fontRegular,
				color: rgb(0.45, 0.48, 0.54),
			})
		}

		y -= ROW_H

		const brk = breakByIndex.get(idx)
		if (brk) {
			ensureSpace(ROW_H)
			page.drawRectangle({
				x: MARGIN_X,
				y: y - 5,
				width: PAGE_W - MARGIN_X * 2,
				height: 18,
				color: rgb(0.95, 0.92, 0.84),
			})
			page.drawText(
				toWinAnsiSafe(`--- ${brk.label} (${brk.durationMinutes} min) ---`),
				{ x: MARGIN_X + 30, y, size: 9, font: fontBold, color: rgb(0.45, 0.32, 0.08) },
			)
			y -= ROW_H
		}
	})

	return pdfDoc.save()
}

/**
 * Generate and download a printable setlist PDF in the browser.
 *
 * @param input Setlist export input
 */
export async function downloadSetlistPdf(input: SetlistPdfExportInput): Promise<void> {
	const bytes = await buildSetlistPdfBytes(input)
	triggerPdfDownload(bytes, sanitizePdfFilename(input.title, 'setlist'))
}
