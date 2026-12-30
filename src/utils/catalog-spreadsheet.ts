/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { SetlistItem, Song } from '../types/song'
import { getEffectiveSongPublisher } from './book-meta'
import { sanitizeFileStem, triggerBlobDownload } from './browser-download'
import { formatMusicalKey } from './musical-key'
import { formatStageDuration } from './setlist-timing'
import { formatWorkWithPart, getEffectiveSongCatalogNumber, getEffectiveSongOpus } from './work-meta'

export interface ProgramExportRow {
	'#': number
	Title: string
	Work: string
	Composer: string
	Arranger: string
	Opus: string
	'Catalog No.': string
	Publisher: string
	'PRO / GEMA ID': string
	Key: string
	'Binder Slot'?: string
	Duration: string
	'Duration (s)': number | ''
}

export interface ParsedSpreadsheetCatalog {
	headers: string[]
	rows: Array<Record<string, string>>
}

export type CatalogImportField =
	| 'title'
	| 'composer'
	| 'arranger'
	| 'publisher'
	| 'proId'
	| 'medleyContents'
	| 'duration'
	| 'keywords'
	| 'opus'
	| 'catalogNumber'

export type CatalogColumnMapping = Record<CatalogImportField, string>

function joinNames(items?: Array<{ name?: string }>): string {
	return (items ?? []).map((i) => i.name?.trim()).filter(Boolean).join(', ')
}

function getBookSlotNumber(song: Song | undefined, bookId?: number | null): string {
	if (!song || !bookId) return ''
	const match = (song.books ?? []).find((b) => Number(b.id) === Number(bookId))
	return match?.songNumber?.trim() ?? ''
}

function joinWorks(song: Song | undefined): string {
	return (song?.works ?? []).map((w) => formatWorkWithPart(w)).filter(Boolean).join(', ')
}

/**
 * Build GEMA / concert-program rows for a setlist.
 *
 * @param items Ordered setlist items
 * @param songsById Lookup map of songs by ID
 * @param referenceBookId Optional binder/book ID for slot numbers
 */
export function buildSetlistProgramRows(
	items: SetlistItem[],
	songsById: Map<number, Song>,
	referenceBookId?: number | null,
): ProgramExportRow[] {
	return items.map((item, idx) => {
		const song = songsById.get(item.songId)
		const baseTitle = item.title || song?.title || `Song #${item.songId}`
		const title = item.bookmarkName ? `${baseTitle} — ${item.bookmarkName}` : baseTitle
		const dur = item.duration && item.duration > 0 ? Math.round(item.duration) : (song?.duration ?? 0)
		const row: ProgramExportRow = {
			'#': idx + 1,
			Title: title,
			Work: joinWorks(song),
			Composer: joinNames(song?.composers),
			Arranger: joinNames(song?.arrangers),
			Opus: getEffectiveSongOpus(song),
			'Catalog No.': getEffectiveSongCatalogNumber(song),
			Publisher: getEffectiveSongPublisher(song),
			'PRO / GEMA ID': song?.proId ?? '',
			Key: (song?.keys ?? []).map((k) => formatMusicalKey(k) || k.name).filter(Boolean).join(', '),
			Duration: dur > 0 ? formatStageDuration(dur) : '',
			'Duration (s)': dur > 0 ? dur : '',
		}
		if (referenceBookId) {
			row['Binder Slot'] = getBookSlotNumber(song, referenceBookId)
		}
		return row
	})
}

/**
 * Build spreadsheet export rows for a list of songs.
 *
 * @param songs Songs to export
 */
export function buildLibraryCatalogRows(songs: Song[]): ProgramExportRow[] {
	return songs.map((song, idx) => {
		const dur = song.duration && song.duration > 0 ? Math.round(song.duration) : 0
		return {
			'#': idx + 1,
			Title: song.title,
			Work: joinWorks(song),
			Composer: joinNames(song.composers),
			Arranger: joinNames(song.arrangers),
			Opus: getEffectiveSongOpus(song),
			'Catalog No.': getEffectiveSongCatalogNumber(song),
			Publisher: getEffectiveSongPublisher(song),
			'PRO / GEMA ID': song.proId ?? '',
			Key: (song.keys ?? []).map((k) => formatMusicalKey(k) || k.name).filter(Boolean).join(', '),
			Duration: dur > 0 ? formatStageDuration(dur) : '',
			'Duration (s)': dur > 0 ? dur : '',
		}
	})
}

/**
 * Serialize rows to XLSX or CSV bytes using the lazily imported `xlsx` library.
 *
 * @param rows Tabular export rows
 * @param sheetName Worksheet title
 * @param format Output format (`xlsx` or `csv`)
 */
export async function buildSpreadsheetBytes(
	rows: ProgramExportRow[],
	sheetName: string,
	format: 'xlsx' | 'csv' = 'xlsx',
): Promise<Uint8Array> {
	const XLSX = await import('xlsx')
	const ws = XLSX.utils.json_to_sheet(rows)
	if (format === 'csv') {
		const csv = XLSX.utils.sheet_to_csv(ws)
		return new TextEncoder().encode(csv)
	}
	const wb = XLSX.utils.book_new()
	XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31) || 'Program')
	const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer
	return new Uint8Array(out)
}

/**
 * Download a setlist concert / GEMA program spreadsheet as `.xlsx` or `.csv`.
 *
 * @param title Setlist name
 * @param items Setlist items
 * @param songsById Song map
 * @param format Export format
 * @param referenceBookId Optional binder book ID
 */
export async function downloadSetlistSpreadsheet(
	title: string,
	items: SetlistItem[],
	songsById: Map<number, Song>,
	format: 'xlsx' | 'csv' = 'xlsx',
	referenceBookId?: number | null,
): Promise<void> {
	const rows = buildSetlistProgramRows(items, songsById, referenceBookId)
	const bytes = await buildSpreadsheetBytes(rows, title || 'Setlist', format)
	const stem = sanitizeFileStem(title, 'setlist-program')
	const mime = format === 'csv'
		? 'text/csv;charset=utf-8'
		: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
	triggerBlobDownload(bytes, `${stem}.${format}`, mime)
}

/**
 * Download a library catalog spreadsheet as `.xlsx` or `.csv`.
 *
 * @param songs Filtered or full song list
 * @param label File name hint
 * @param format Export format
 */
export async function downloadLibrarySpreadsheet(
	songs: Song[],
	label: string,
	format: 'xlsx' | 'csv' = 'xlsx',
): Promise<void> {
	const rows = buildLibraryCatalogRows(songs)
	const bytes = await buildSpreadsheetBytes(rows, 'Catalog', format)
	const stem = sanitizeFileStem(label, 'sheetmusic-catalog')
	const mime = format === 'csv'
		? 'text/csv;charset=utf-8'
		: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
	triggerBlobDownload(bytes, `${stem}.${format}`, mime)
}

/**
 * Parse an uploaded `.xlsx`, `.ods`, or `.csv` buffer into headers and string rows.
 *
 * @param bytes File bytes
 */
export async function parseCatalogSpreadsheet(bytes: Uint8Array): Promise<ParsedSpreadsheetCatalog> {
	const XLSX = await import('xlsx')
	const wb = XLSX.read(bytes, { type: 'array' })
	const firstSheetName = wb.SheetNames[0]
	if (!firstSheetName) {
		return { headers: [], rows: [] }
	}
	const ws = wb.Sheets[firstSheetName]
	const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' })
	if (matrix.length === 0) {
		return { headers: [], rows: [] }
	}
	const rawHeaders = (matrix[0] ?? []).map((cell, idx) => String(cell ?? '').trim() || `Column ${idx + 1}`)
	const rows: Array<Record<string, string>> = []
	for (let r = 1; r < matrix.length; r++) {
		const cells = matrix[r] ?? []
		const record: Record<string, string> = {}
		let hasValue = false
		rawHeaders.forEach((header, idx) => {
			const val = String(cells[idx] ?? '').trim()
			if (val !== '') hasValue = true
			record[header] = val
		})
		if (hasValue) {
			rows.push(record)
		}
	}
	return { headers: rawHeaders, rows }
}

/**
 * Auto-detect reasonable default column mappings for English & German orchestra catalogs.
 *
 * @param headers Column headers from spreadsheet
 */
export function autoDetectCatalogMapping(headers: string[]): CatalogColumnMapping {
	const find = (pattern: RegExp): string =>
		headers.find((h) => pattern.test(h)) ?? ''

	return {
		title: find(/^(title|titel|song|piece|werk|stück|name)$/i) || headers[0] || '',
		composer: find(/^(composer|komponist|author|autor)$/i),
		arranger: find(/^(arranger|arrangeur|bearbeiter|arr\.?)$/i),
		publisher: find(/^(publisher|verlag|edition)$/i),
		proId: find(/(gema|pro|suisa|ascap|iswc)/i),
		medleyContents: find(/(medley|inhalt|contents)/i),
		duration: find(/(duration|dauer|length|länge|time|zeit)/i),
		keywords: find(/(keyword|tag|schlagwort|genre)/i),
		opus: find(/^opus$/i),
		catalogNumber: find(/(catalog|katalog|bwv|kv|werkverzeichnis)/i),
	}
}

/**
 * Parse a duration string like `3:45`, `01:02:10`, or `225` into seconds.
 *
 * @param raw Raw cell value
 */
export function parseDurationToSeconds(raw: string): number | null {
	const trimmed = raw.trim()
	if (!trimmed) return null
	if (/^\d+$/.test(trimmed)) {
		const secs = Number(trimmed)
		return secs > 0 ? secs : null
	}
	const parts = trimmed.split(':').map((p) => Number(p))
	if (parts.some((p) => !Number.isFinite(p) || p < 0)) return null
	if (parts.length === 2) {
		const total = parts[0] * 60 + parts[1]
		return total > 0 ? Math.round(total) : null
	}
	if (parts.length === 3) {
		const total = parts[0] * 3600 + parts[1] * 60 + parts[2]
		return total > 0 ? Math.round(total) : null
	}
	return null
}
