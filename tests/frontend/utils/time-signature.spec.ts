import { describe, expect, it } from 'vitest'
import { extractSongTimeSignature } from '../../../src/utils/music-tools'
import { formatSignatures, sortSongs } from '../../../src/utils/song-formatter'
import { matchesSmartSongSearch, tokenizeSmartSearch } from '../../../src/utils/song-search'
import {
	compareTimeSignatures,
	describeTimeSignature,
	formatTimeSignature,
	formatTimeSignatureBadge,
	getTimeSignatureDisplayGroups,
	getTimeSignatureSearchTokens,
	parseTimeSignatureStructured,
} from '../../../src/utils/time-signature'

describe('time-signature engine', () => {
	it('parses standard fractions, common/cut symbols, additive meters, and free time', () => {
		expect(parseTimeSignatureStructured('6/8')).toEqual({
			numerator: 6, denominator: 8, symbol: '', customLabel: '', canonicalName: '6/8',
		})
		expect(parseTimeSignatureStructured('Common time')).toEqual({
			numerator: 4, denominator: 4, symbol: 'common', customLabel: '', canonicalName: 'C',
		})
		expect(parseTimeSignatureStructured('Alla breve')).toEqual({
			numerator: 2, denominator: 2, symbol: 'cut', customLabel: '', canonicalName: '¢',
		})
		expect(parseTimeSignatureStructured('3+2+2/8')).toEqual({
			numerator: 7, denominator: 8, symbol: '', customLabel: '3+2+2/8', canonicalName: '3+2+2/8',
		})
		expect(parseTimeSignatureStructured('3+2/8')).toEqual({
			numerator: 5, denominator: 8, symbol: '', customLabel: '3+2/8', canonicalName: '3+2/8',
		})
		expect(parseTimeSignatureStructured('3/2+2/2')).toEqual({
			numerator: 5, denominator: 2, symbol: '', customLabel: '3/2 + 2/2', canonicalName: '3/2 + 2/2',
		})
		expect(parseTimeSignatureStructured('3/4 + 6/8')).toEqual({
			numerator: null, denominator: null, symbol: '', customLabel: '3/4 + 6/8', canonicalName: '3/4 + 6/8',
		})
		expect(parseTimeSignatureStructured('Free')).toEqual({
			numerator: null, denominator: null, symbol: 'free', customLabel: '', canonicalName: 'Free',
		})
		expect(parseTimeSignatureStructured('Senza misura')).toEqual({
			numerator: null, denominator: null, symbol: 'free', customLabel: 'Senza misura', canonicalName: 'Senza misura',
		})
	})

	it('formats labels, meter badges, musical sort order, search tokens, and metronome specs', () => {
		expect(formatTimeSignature({ symbol: 'common' })).toBe('C')
		expect(formatTimeSignatureBadge({ symbol: 'common' })).toBe('Common (4/4)')
		expect(formatTimeSignature({ symbol: 'cut' })).toBe('¢')
		expect(formatTimeSignatureBadge({ symbol: 'cut' })).toBe('Alla breve (2/2)')
		expect(formatTimeSignatureBadge('6/8')).toBe('Compound')
		expect(formatTimeSignatureBadge('7/8')).toBe('Odd meter')
		expect(formatTimeSignatureBadge('3+2+2/8')).toBe('Additive')
		expect(formatTimeSignatureBadge('3+2/8')).toBe('Additive')
		expect(formatTimeSignatureBadge('3/2 + 2/2')).toBe('Combined')
		expect(formatTimeSignatureBadge('3/4 + 6/8')).toBe('Combined')
		expect(describeTimeSignature('3/4 + 6/8')).toBe('Combined meter')
		expect(formatTimeSignatureBadge('Free')).toBe('Free time')

		expect(getTimeSignatureDisplayGroups('3+2/8')).toEqual([
			{ kind: 'fraction', numeratorParts: ['3', '2'], denominator: '8' },
		])
		expect(getTimeSignatureDisplayGroups('3/2 + 2/2')).toEqual([
			{ kind: 'fraction', numeratorParts: ['3'], denominator: '2' },
			{ kind: 'fraction', numeratorParts: ['2'], denominator: '2' },
		])
		expect(getTimeSignatureDisplayGroups('Free')).toEqual([])

		const combinedTokens = getTimeSignatureSearchTokens('3/2 + 2/2')
		expect(combinedTokens).toContain('combined')
		expect(combinedTokens).toContain('3/2')
		expect(combinedTokens).toContain('2/2')

		const sigs = ['Free', '12/8', '3/4', '6/8', '2/2', '4/4', '¢', '2/4']
		sigs.sort(compareTimeSignatures)
		expect(sigs).toEqual(['2/4', '3/4', '4/4', '2/2', '¢', '6/8', '12/8', 'Free'])

		const cutTokens = getTimeSignatureSearchTokens({ symbol: 'cut' })
		expect(cutTokens).toContain('alla breve')
		expect(cutTokens).toContain('2/2')

		expect(extractSongTimeSignature({
			id: 1,
			title: 'Cut Time Song',
			signatures: [{ id: 1, name: '¢', numerator: 2, denominator: 2, symbol: 'cut' }],
		})).toEqual({ beats: 2, unit: 2, label: '2/2' })
	})

	it('integrates musical sorting, formatting, and smart search on songs', () => {
		const songs = [
			{ id: 1, title: 'Jig', signatures: [{ id: 1, name: '6/8', numerator: 6, denominator: 8 }] },
			{ id: 2, title: 'Waltz', signatures: [{ id: 2, name: '3/4', numerator: 3, denominator: 4 }] },
			{ id: 3, title: 'March', signatures: [{ id: 3, name: '¢', numerator: 2, denominator: 2, symbol: 'cut' as const }] },
		]
		expect(sortSongs(songs, 'signature', 'asc').map((s) => s.title)).toEqual(['Waltz', 'March', 'Jig'])
		expect(formatSignatures(songs[2])).toBe('¢')
		expect(matchesSmartSongSearch(songs[1], tokenizeSmartSearch('waltz'))).toBe(true)
		expect(matchesSmartSongSearch(songs[2], tokenizeSmartSearch('alla breve'))).toBe(true)
		expect(matchesSmartSongSearch(songs[0], tokenizeSmartSearch('compound'))).toBe(true)
	})
})
