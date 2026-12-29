import { describe, expect, it, vi } from 'vitest'
import {
	formatWorkBadge,
	formatWorkOptionLabel,
	formatWorkWithPart,
	getEffectiveSongCatalogNumber,
	getEffectiveSongOpus,
	getSongWorkNumbers,
	hasWorkMetadata,
	incrementWorkPartNumber,
	matchesWorkOptionSearch,
} from '../../../src/utils/work-meta'
import type { Composer, Song, Work } from '../../../src/types/song'

vi.mock('@nextcloud/l10n', () => ({
	translate: (_app: string, text: string) => text,
}))

describe('work-meta utilities', () => {
	const mozart: Composer = { id: 1, name: 'W. A. Mozart' }
	const schubert: Composer = { id: 2, name: 'Franz Schubert' }
	const composersById = new Map<number, Composer>([
		[1, mozart],
		[2, schubert],
	])

	it('formats work badges with type, composers, opus, and catalog number', () => {
		const work: Work = {
			id: 10,
			name: 'Die Zauberflöte',
			workType: 'opera',
			catalogNumber: 'K. 620',
			composerIds: [1],
		}
		expect(formatWorkBadge(work, composersById)).toBe('Opera · W. A. Mozart · K. 620')

		const cycle: Work = {
			id: 11,
			name: 'Winterreise',
			workType: 'song_cycle',
			opus: 'Op. 89',
			catalogNumber: 'D. 911',
			composerIds: [2],
		}
		expect(formatWorkBadge(cycle, composersById)).toBe('Song Cycle · Franz Schubert · Op. 89 · D. 911')
	})

	it('formats disambiguated option labels and matches searches across composer, opus, catalog, and altTitles', () => {
		const work: Work = {
			id: 10,
			name: 'Die Zauberflöte',
			catalogNumber: 'K. 620',
			altTitles: 'The Magic Flute',
			composerIds: [1],
		}
		expect(formatWorkOptionLabel(work, composersById)).toBe('Die Zauberflöte (W. A. Mozart, K. 620)')
		expect(matchesWorkOptionSearch(work, 'mozart', composersById)).toBe(true)
		expect(matchesWorkOptionSearch(work, 'K. 620', composersById)).toBe(true)
		expect(matchesWorkOptionSearch(work, 'Magic Flute', composersById)).toBe(true)
		expect(matchesWorkOptionSearch(work, 'Schubert', composersById)).toBe(false)

		const cycle: Work = {
			id: 11,
			name: 'Winterreise',
			opus: 'Op. 89',
			catalogNumber: 'D. 911',
			composerIds: [2],
		}
		expect(formatWorkOptionLabel(cycle, composersById)).toBe('Winterreise (Franz Schubert, Op. 89, D. 911)')

		const plainWork: Work = { id: 12, name: 'Moulin Rouge!' }
		expect(formatWorkOptionLabel(plainWork, composersById)).toBe('Moulin Rouge!')
	})

	it('formats work with per-song part number and extracts workNumbers map', () => {
		const work: Work = { id: 10, name: 'Die Zauberflöte', partNumber: 'Act II, No. 14' }
		expect(formatWorkWithPart(work)).toBe('Die Zauberflöte (Act II, No. 14)')
		expect(formatWorkWithPart({ id: 11, name: 'Carmen' })).toBe('Carmen')

		const song = { id: 1, title: 'Der Hölle Rache', works: [work] } as Song
		expect(getSongWorkNumbers(song)).toEqual({ 10: 'Act II, No. 14' })
	})

	it('resolves effective opus and catalog number falling back to parent work', () => {
		const songFromWork = {
			id: 1,
			title: 'Gute Nacht',
			opus: '',
			catalogNumber: '',
			works: [{ id: 11, name: 'Winterreise', opus: 'Op. 89', catalogNumber: 'D. 911' }],
		} as Song
		expect(getEffectiveSongOpus(songFromWork)).toBe('Op. 89')
		expect(getEffectiveSongCatalogNumber(songFromWork)).toBe('D. 911')

		const songWithOverride = {
			id: 2,
			title: 'An die Musik',
			opus: '',
			catalogNumber: 'D. 547',
			works: [{ id: 12, name: '4 Lieder', opus: 'Op. 88' }],
		} as Song
		expect(getEffectiveSongOpus(songWithOverride)).toBe('Op. 88')
		expect(getEffectiveSongCatalogNumber(songWithOverride)).toBe('D. 547')
	})

	it('detects work metadata presence and increments part numbers for multi-song entry', () => {
		expect(hasWorkMetadata({ id: 1, name: 'Plain' })).toBe(false)
		expect(hasWorkMetadata({ id: 1, name: 'Opera', composerIds: [1] })).toBe(true)
		expect(hasWorkMetadata({ id: 1, name: 'Cycle', opus: 'Op. 89' })).toBe(true)

		expect(incrementWorkPartNumber('No. 1')).toBe('No. 2')
		expect(incrementWorkPartNumber('Act II, No. 14')).toBe('Act II, No. 15')
		expect(incrementWorkPartNumber('01')).toBe('02')
		expect(incrementWorkPartNumber('Overture')).toBe('')
		expect(incrementWorkPartNumber('')).toBe('')
	})
})
