import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
	compareMusicalKeys,
	formatKeyAccidentals,
	formatMusicalKey,
	getKeySearchTokens,
	getKeyStaffPositions,
	getKeyTonicNoteForPitchPipe,
	getKeysForSignature,
	parseMusicalKey,
	setKeyNotation,
	transposeMusicalKey,
} from '../../../src/utils/musical-key'

vi.mock('@nextcloud/l10n', () => ({
	translate: (_app: string, text: string) => text,
}))

describe('musical-key engine', () => {
	beforeEach(() => {
		setKeyNotation('english')
	})

	it('parses English, German, church modes, accidental shorthand, and freeform custom keys', () => {
		expect(parseMusicalKey('Eb')).toEqual({ accidentals: -3, mode: 'major', customLabel: '', canonicalName: 'Eb' })
		expect(parseMusicalKey('F#m')).toEqual({ accidentals: 3, mode: 'minor', customLabel: '', canonicalName: 'F#m' })
		expect(parseMusicalKey('G Dorian')).toEqual({ accidentals: -1, mode: 'dorian', customLabel: '', canonicalName: 'G Dorian' })
		expect(parseMusicalKey('E Phrygian')).toEqual({ accidentals: 0, mode: 'phrygian', customLabel: '', canonicalName: 'E Phrygian' })
		expect(parseMusicalKey('B-Dur')).toEqual({ accidentals: -2, mode: 'major', customLabel: '', canonicalName: 'Bb' })
		expect(parseMusicalKey('h-Moll')).toEqual({ accidentals: 2, mode: 'minor', customLabel: '', canonicalName: 'Bm' })
		expect(parseMusicalKey('fis-Moll')).toEqual({ accidentals: 3, mode: 'minor', customLabel: '', canonicalName: 'F#m' })
		expect(parseMusicalKey('d-Dorisch')).toEqual({ accidentals: 0, mode: 'dorian', customLabel: '', canonicalName: 'D Dorian' })
		expect(parseMusicalKey('3b minor')).toEqual({ accidentals: -3, mode: 'minor', customLabel: '', canonicalName: 'Cm' })
		expect(parseMusicalKey('Atonal')).toEqual({ accidentals: null, mode: '', customLabel: 'Atonal', canonicalName: 'Atonal' })
	})

	it('formats keys in english, english_full, and german notations', () => {
		expect(formatMusicalKey('Bb', 'english')).toBe('B♭')
		expect(formatMusicalKey('Bb', 'english_full')).toBe('B♭ major')
		expect(formatMusicalKey('Bb', 'german')).toBe('B-Dur')

		expect(formatMusicalKey('Bm', 'english')).toBe('Bm')
		expect(formatMusicalKey('Bm', 'german')).toBe('h-Moll')

		expect(formatMusicalKey('F#m', 'english')).toBe('F♯m')
		expect(formatMusicalKey('F#m', 'english_full')).toBe('F♯ minor')
		expect(formatMusicalKey('F#m', 'german')).toBe('fis-Moll')

		expect(formatMusicalKey('G Dorian', 'english')).toBe('G Dorian')
		expect(formatMusicalKey('G Dorian', 'german')).toBe('g-Dorisch')

		expect(formatKeyAccidentals(0)).toBe('0♮')
		expect(formatKeyAccidentals(3)).toBe('3♯')
		expect(formatKeyAccidentals(-2)).toBe('2♭')
	})

	it('computes all 7 modes for any key signature', () => {
		const oneFlat = getKeysForSignature(-1, 'english')
		expect(oneFlat.map((k) => k.canonicalName)).toEqual([
			'F',
			'Dm',
			'G Dorian',
			'A Phrygian',
			'Bb Lydian',
			'C Mixolydian',
			'E Locrian',
		])
	})

	it('sorts keys by Circle of Fifths, transposes accurately, and provides Pitch Pipe notes and staff positions', () => {
		const keys = ['Bb', 'Atonal', 'D', 'Am', 'C', 'F', 'G']
		keys.sort(compareMusicalKeys)
		expect(keys).toEqual(['C', 'Am', 'G', 'D', 'F', 'Bb', 'Atonal'])

		expect(transposeMusicalKey('Eb', 2)?.canonicalName).toBe('F')
		expect(transposeMusicalKey('D Dorian', -2)?.canonicalName).toBe('C Dorian')
		expect(transposeMusicalKey('F#m', 1)?.canonicalName).toBe('Gm')

		expect(getKeyTonicNoteForPitchPipe('Eb')).toBe('D#')
		expect(getKeyTonicNoteForPitchPipe('D Dorian')).toBe('D')
		expect(getKeyTonicNoteForPitchPipe('Atonal')).toBeNull()

		expect(getKeyStaffPositions(3)).toHaveLength(3)
		expect(getKeyStaffPositions(-2)).toHaveLength(2)
		expect(getKeyStaffPositions(0)).toEqual([])

		const tokens = getKeySearchTokens('G Dorian')
		expect(tokens).toContain('1b')
		expect(tokens).toContain('dorian')
		expect(tokens).toContain('g-Dorisch')
	})

	it('sorts songs by Circle of Fifths and matches structured key tokens in smart search', async () => {
		const { sortSongs } = await import('../../../src/utils/song-formatter')
		const { matchesSmartSongSearch, tokenizeSmartSearch } = await import('../../../src/utils/song-search')

		const songs = [
			{ id: 1, title: 'Piece in Bb', keys: [{ id: 1, name: 'Bb', accidentals: -2, mode: 'major' as const }], files: [] },
			{ id: 2, title: 'Piece in D', keys: [{ id: 2, name: 'D', accidentals: 2, mode: 'major' as const }], files: [] },
			{ id: 3, title: 'Piece in G Dorian', keys: [{ id: 3, name: 'G Dorian', accidentals: -1, mode: 'dorian' as const }], files: [] },
			{ id: 4, title: 'Piece in C', keys: [{ id: 4, name: 'C', accidentals: 0, mode: 'major' as const }], files: [] },
		]

		const sorted = sortSongs(songs as any, 'key', 'asc')
		expect(sorted.map((s) => s.title)).toEqual([
			'Piece in C',
			'Piece in D',
			'Piece in G Dorian',
			'Piece in Bb',
		])

		expect(matchesSmartSongSearch(songs[2] as any, tokenizeSmartSearch('dorian'))).toBe(true)
		expect(matchesSmartSongSearch(songs[2] as any, tokenizeSmartSearch('1b'))).toBe(true)
		expect(matchesSmartSongSearch(songs[0] as any, tokenizeSmartSearch('b-dur'))).toBe(true)
		expect(matchesSmartSongSearch(songs[3] as any, tokenizeSmartSearch('dorian'))).toBe(false)
	})
})
