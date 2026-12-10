/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest'
import {
	autoDetectCatalogMapping,
	buildSetlistProgramRows,
	buildSpreadsheetBytes,
	parseCatalogSpreadsheet,
	parseDurationToSeconds,
} from '../../../src/utils/catalog-spreadsheet'
import { formatVoiceVariantBadge } from '../../../src/utils/voice-variant'
import type { SetlistItem, Song } from '../../../src/types/song'

describe('catalog spreadsheet import/export and voice variant formatting', () => {
	it('round-trips a GEMA program spreadsheet through xlsx build and parse', async () => {
		const items: SetlistItem[] = [
			{ id: 1, songId: 10, title: 'Lobe den Herren', duration: 180, position: 0 },
		]
		const songsById = new Map<number, Song>([
			[10, {
				id: 10,
				title: 'Lobe den Herren',
				composers: [{ id: 1, name: 'J. S. Bach' }],
				arrangers: [{ id: 2, name: 'M. Reger' }],
				keys: [{ id: 3, name: 'G Major' }],
				books: [{ id: 5, title: 'Gotteslob', songNumber: '392' }],
				publisher: 'Carus',
				proId: 'GEMA-39200',
			} as Song],
		])

		const rows = buildSetlistProgramRows(items, songsById, 5)
		expect(rows[0]['Binder Slot']).toBe('392')
		expect(rows[0].Publisher).toBe('Carus')
		expect(rows[0]['PRO / GEMA ID']).toBe('GEMA-39200')

		const bytes = await buildSpreadsheetBytes(rows, 'Concert', 'xlsx')
		expect(bytes.byteLength).toBeGreaterThan(200)

		const parsed = await parseCatalogSpreadsheet(bytes)
		expect(parsed.rows).toHaveLength(1)
		expect(parsed.rows[0].Title).toBe('Lobe den Herren')

		const mapping = autoDetectCatalogMapping(parsed.headers)
		expect(mapping.title).toBe('Title')
		expect(mapping.composer).toBe('Composer')
		expect(mapping.publisher).toBe('Publisher')
		expect(mapping.proId).toBe('PRO / GEMA ID')
	})

	it('parses MM:SS, H:MM:SS, and raw seconds durations', () => {
		expect(parseDurationToSeconds('3:45')).toBe(225)
		expect(parseDurationToSeconds('1:02:10')).toBe(3730)
		expect(parseDurationToSeconds('180')).toBe(180)
		expect(parseDurationToSeconds('')).toBeNull()
	})

	it('formats structured voice variants concisely', () => {
		expect(formatVoiceVariantBadge({ id: 1, name: 'Tenorhorn', clef: 'G', transposition: 'Bb', role: 'part' })).toBe('Bb · Treble')
		expect(formatVoiceVariantBadge({ id: 2, name: 'Conductor', clef: '', transposition: '', role: 'full_score' })).toBe('Full Score')
		expect(formatVoiceVariantBadge({ id: 3, name: 'Violin 1' })).toBe('')
	})
})
