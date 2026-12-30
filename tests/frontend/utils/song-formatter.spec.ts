import { describe, expect, it } from 'vitest'
import type { Song } from '../../../src/types/song'
import { buildClusterSongMap, formatArrangers, formatArtists, formatBookmarkLabel, formatBooks, formatBookWithNumber, formatWorks, formatComposers, formatTags, formatDateTimestamp, formatGenres, formatInstruments, formatKeys, formatLocaleDateTime, formatSignatures, formatVersionLabels, formatYears, getEffectiveBooks, getSongFamily, getSongNumberForBook, getSongTypeBadge, sortSongs } from '../../../src/utils/song-formatter'

describe('song-formatter utilities', () => {
	const sampleSong: Song = {
		id: 1,
		title: 'Symphony No. 5',
		composers: [{ id: 1, name: 'Beethoven' }, { id: 2, name: 'Mozart' }],
		books: [{ id: 10, title: 'Real Book Vol 1' }],
		works: [{ id: 100, name: 'Classical' }],
		artists: [{ id: 50, name: 'Vienna Philharmonic' }],
		genres: [{ id: 7, name: 'Symphonic' }],
		keys: [{ id: 3, name: 'C Minor' }],
		tags: [{ id: 4, name: 'Orchestra' }],
		years: [{ id: 8, name: '1808', year: 1808 }],
		signatures: [{ id: 9, name: '2/4' }],
		versionLabels: [{ id: 11, name: 'Sheet Music', type: 'Sheet Music' }],
		voices: [{ id: 12, name: 'Piano' }],
		arrangers: [{ id: 13, name: 'Liszt' }],
	}

	const emptySong: Song = {
		id: 2,
		title: 'Untitled',
	}

	it('formats composers correctly', () => {
		expect(formatComposers(sampleSong)).toBe('Beethoven, Mozart')
		expect(formatComposers(emptySong)).toBe('—')
		expect(formatComposers(emptySong, '')).toBe('')
	})

	it('formats books correctly', () => {
		expect(formatBooks(sampleSong)).toBe('Real Book Vol 1')
		expect(formatBooks(emptySong)).toBe('—')
	})

	it('formats works correctly', () => {
		expect(formatWorks(sampleSong)).toBe('Classical')
		expect(formatWorks(emptySong)).toBe('—')
	})

	it('formats artists correctly', () => {
		expect(formatArtists(sampleSong)).toBe('Vienna Philharmonic')
		expect(formatArtists(emptySong)).toBe('—')
	})

	it('formats genres correctly', () => {
		expect(formatGenres(sampleSong)).toBe('Symphonic')
		expect(formatGenres(emptySong)).toBe('—')
	})

	it('formats keys correctly', () => {
		expect(formatKeys(sampleSong)).toBe('C Minor')
		expect(formatKeys(emptySong)).toBe('—')
	})

	it('formats custom groups correctly', () => {
		expect(formatTags(sampleSong)).toBe('Orchestra')
		expect(formatTags(emptySong)).toBe('—')
	})

	it('formats years correctly', () => {
		expect(formatYears(sampleSong)).toBe('1808')
		expect(formatYears(emptySong)).toBe('—')
	})

	it('formats time signatures correctly', () => {
		expect(formatSignatures(sampleSong)).toBe('2/4')
		expect(formatSignatures(emptySong)).toBe('—')
	})

	it('formats source types correctly', () => {
		expect(formatVersionLabels(sampleSong)).toBe('Sheet Music')
		expect(formatVersionLabels(emptySong)).toBe('—')
	})

	it('formats instruments correctly', () => {
		expect(formatInstruments(sampleSong)).toBe('Piano')
		expect(formatInstruments(emptySong)).toBe('—')
	})

	it('formats arrangers correctly', () => {
		expect(formatArrangers(sampleSong)).toBe('Liszt')
		expect(formatArrangers(emptySong)).toBe('—')
	})

	it('sorts songs by instrument, arranger, and opus', () => {
		const songs: Song[] = [
			{ id: 1, title: 'Song 1', voices: [{ id: 1, name: 'Violin' }], arrangers: [{ id: 1, name: 'Zappa' }], opus: 'Op. 20' },
			{ id: 2, title: 'Song 2', voices: [{ id: 2, name: 'Cello' }], arrangers: [{ id: 2, name: 'Adams' }], opus: 'Op. 5' },
		]

		const sortedByInst = sortSongs(songs, 'instrument', 'asc')
		expect(sortedByInst[0].id).toBe(2) // Cello before Violin

		const sortedByArr = sortSongs(songs, 'arranger', 'asc')
		expect(sortedByArr[0].id).toBe(2) // Adams before Zappa

		const sortedByOpus = sortSongs(songs, 'opus', 'asc')
		expect(sortedByOpus[0].id).toBe(2) // Op. 5 before Op. 20 with numeric sort
	})

	it('sorts songs by title ascending and descending', () => {
		const songs: Song[] = [
			{ id: 1, title: 'B Song' },
			{ id: 2, title: 'A Song' },
			{ id: 3, title: 'C Song' },
		]

		const asc = sortSongs(songs, 'title', 'asc')
		expect(asc.map(s => s.title)).toEqual(['A Song', 'B Song', 'C Song'])

		const desc = sortSongs(songs, 'title', 'desc')
		expect(desc.map(s => s.title)).toEqual(['C Song', 'B Song', 'A Song'])
	})

	it('sorts songs by composer', () => {
		const songs: Song[] = [
			{ id: 1, title: 'Song 1', composers: [{ id: 1, name: 'Mozart' }] },
			{ id: 2, title: 'Song 2', composers: [{ id: 2, name: 'Bach' }] },
		]

		const sorted = sortSongs(songs, 'composer', 'asc')
		expect(sorted[0].id).toBe(2) // Bach comes before Mozart
	})

	it('sorts songs by lastModified and dateCreated', () => {
		const songs: Song[] = [
			{ id: 1, title: 'Song 1', lastModified: 2000, dateCreated: 100 },
			{ id: 2, title: 'Song 2', lastModified: 1000, dateCreated: 300 },
			{ id: 3, title: 'Song 3', lastModified: 3000, dateCreated: 200 },
		]

		const sortedByModAsc = sortSongs(songs, 'lastModified', 'asc')
		expect(sortedByModAsc.map(s => s.id)).toEqual([2, 1, 3])

		const sortedByModDesc = sortSongs(songs, 'lastModified', 'desc')
		expect(sortedByModDesc.map(s => s.id)).toEqual([3, 1, 2])

		const sortedByCreatedAsc = sortSongs(songs, 'dateCreated', 'asc')
		expect(sortedByCreatedAsc.map(s => s.id)).toEqual([1, 3, 2])
	})

	it('formats date timestamps in both seconds and milliseconds without falling back to 1970', () => {
		const unixSeconds = 1761687800 // 2025-10-28 in seconds
		const unixMs = 1761687800000 // 2025-10-28 in milliseconds

		const formattedSeconds = formatDateTimestamp(unixSeconds)
		const formattedMs = formatDateTimestamp(unixMs)

		expect(formattedSeconds).toContain('2025')
		expect(formattedSeconds).not.toContain('1970')
		expect(formattedMs).toContain('2025')
		expect(formattedSeconds).toBe(formattedMs)
		expect(formatDateTimestamp(null)).toBe('—')
		expect(formatDateTimestamp(0)).toBe('—')
	})

	it('formats bookmark labels for single pages and page ranges', () => {
		expect(formatBookmarkLabel({ name: 'Intro', pageNum: 1 })).toBe('Intro (p. 1)')
		expect(formatBookmarkLabel({ name: 'Chorus', pageNum: 2, endPage: 2 })).toBe('Chorus (p. 2)')
		expect(formatBookmarkLabel({ name: 'Bridge', pageNum: 3, endPage: 5 })).toBe('Bridge (pp. 3–5)')
	})

	it('formats locale date strings from unix seconds with empty fallback', () => {
		expect(formatLocaleDateTime(0)).toBe('')
		expect(formatLocaleDateTime(null)).toBe('')
		expect(formatLocaleDateTime(1761687800)).toContain('2025')
	})

	it('formats books with per-book song numbers and inherits cluster book numbers', () => {
		const hymn: Song = {
			id: 10,
			title: 'Lobe den Herren',
			clusterIds: ['cluster-lobe'],
			books: [
				{ id: 1, title: 'Gotteslob CH', songNumber: '201' },
				{ id: 2, title: 'Gotteslob DE', songNumber: '540' },
			],
		}
		const prelude: Song = {
			id: 11,
			title: 'Lobe den Herren - Choralvorspiel Bach',
			clusterIds: ['cluster-lobe'],
			books: [{ id: 3, title: 'Schuebler-Choraele', songNumber: '6' }],
		}
		const byId = new Map<number, Song>([[hymn.id, hymn], [prelude.id, prelude]])

		expect(formatBookWithNumber({ id: 1, title: 'Gotteslob CH', songNumber: '201' })).toBe('Gotteslob CH (201)')
		expect(formatBooks(hymn)).toBe('Gotteslob CH (201), Gotteslob DE (540)')

		const effective = getEffectiveBooks(prelude, byId)
		expect(effective.map(b => b.id)).toEqual([3, 1, 2])
		expect(getSongNumberForBook(prelude, 1, byId)).toBe('201')
		expect(getSongNumberForBook(prelude, 2, byId)).toBe('540')
		expect(getSongNumberForBook(prelude, 3, byId)).toBe('6')

		const clusterFromHymn = getSongFamily(hymn, [hymn, prelude])
		expect(clusterFromHymn.others.map(s => s.id)).toEqual([11])
		expect(clusterFromHymn.all.map(s => s.id)).toEqual([10, 11])

		const clusterFromPrelude = getSongFamily(prelude, [hymn, prelude])
		expect(clusterFromPrelude.others.map(s => s.id)).toEqual([10])
		expect(clusterFromPrelude.all.map(s => s.id)).toEqual([10, 11])
	})

	it('sorts songs by specific book number when activeBookId is provided', () => {
		const songs: Song[] = [
			{ id: 1, title: 'Song A', books: [{ id: 1, title: 'CH', songNumber: '201' }, { id: 2, title: 'DE', songNumber: '12' }] },
			{ id: 2, title: 'Song B', books: [{ id: 1, title: 'CH', songNumber: '9' }, { id: 2, title: 'DE', songNumber: '540' }] },
		]
		expect(sortSongs(songs, 'songNumber', 'asc', 1).map(s => s.id)).toEqual([2, 1])
		expect(sortSongs(songs, 'songNumber', 'asc', 2).map(s => s.id)).toEqual([1, 2])
	})

	it('returns all members of shared clusters (including multi-cluster medleys)', () => {
		const a: Song = { id: 1, title: 'A', clusterIds: ['c1'], books: [{ id: 10, title: 'GL', songNumber: '201' }] }
		const b: Song = { id: 2, title: 'B', clusterIds: ['c1'] }
		const medley: Song = { id: 3, title: 'C Medley', clusterIds: ['c1', 'c2'] }
		const d: Song = { id: 4, title: 'D', clusterIds: ['c2'] }
		const all = [a, b, medley, d]
		const byId = new Map(all.map(s => [s.id, s]))

		expect(getSongFamily(a, all).all.map(s => s.id)).toEqual([1, 2, 3])
		expect(getSongFamily(medley, all).all.map(s => s.id)).toEqual([1, 2, 3, 4])
		expect(getSongFamily(d, all).all.map(s => s.id)).toEqual([3, 4])
		expect(getSongNumberForBook(medley, 10, byId)).toBe('201')
	})

	it('resolves song type badge with Source Type -> Work -> Genre precedence', () => {
		expect(getSongTypeBadge({
			id: 1,
			title: 'A',
			versionLabels: [{ id: 1, name: 'Orgelchoral', type: 'Orgelchoral' }],
			works: [{ id: 2, name: 'Advent' }],
			genres: [{ id: 3, name: 'Sacred' }],
		})).toBe('Orgelchoral')

		expect(getSongTypeBadge({
			id: 2,
			title: 'B',
			tags: [{ id: 2, name: 'Advent' }],
			genres: [{ id: 3, name: 'Sacred' }],
		})).toBe('Advent')

		expect(getSongTypeBadge({
			id: 3,
			title: 'C',
			genres: [{ id: 3, name: 'Sacred' }],
		})).toBe('Sacred')

		expect(getSongTypeBadge({ id: 4, title: 'D' })).toBe('')
	})

	it('resolves effective books via buildClusterSongMap in O(N) without duplicates and sorts by songNumber', () => {
		const a: Song = { id: 1, title: 'A', clusterIds: ['c1'], books: [{ id: 10, title: 'Hymnal', songNumber: '20' }] }
		const b: Song = { id: 2, title: 'B', clusterIds: ['c1', 'c2'], books: [{ id: 10, title: 'Hymnal', songNumber: '20' }] }
		const c: Song = { id: 3, title: 'C', clusterIds: ['c2'], books: [{ id: 11, title: 'Chorale', songNumber: '5' }] }
		const clusterMap = buildClusterSongMap([a, b, c])

		const bBooks = getEffectiveBooks(b, undefined, clusterMap)
		expect(bBooks.map(bk => bk.id)).toEqual([10, 11])

		const sorted = sortSongs([a, c], 'songNumber', 'asc')
		expect(sorted.map(s => s.id)).toEqual([3, 1])
	})

	it('sorts songs naturally by work name and per-song partNumber (No. 1, No. 2, No. 10) and puts songs without a work last', () => {
		const songs: Song[] = [
			{ id: 1, title: 'Standalone Song' },
			{ id: 2, title: 'Rast', works: [{ id: 10, name: 'Winterreise', partNumber: 'No. 10' }] },
			{ id: 3, title: 'Die Wetterfahne', works: [{ id: 10, name: 'Winterreise', partNumber: 'No. 2' }] },
			{ id: 4, title: 'Gute Nacht', works: [{ id: 10, name: 'Winterreise', partNumber: 'No. 1' }] },
			{ id: 5, title: 'Unnumbered Piece', works: [{ id: 10, name: 'Winterreise' }] },
			{ id: 6, title: 'Der Vogelfänger', works: [{ id: 11, name: 'Die Zauberflöte', partNumber: 'Act I, No. 2' }] },
		]

		expect(sortSongs(songs, 'work', 'asc').map((s) => s.id)).toEqual([6, 4, 3, 2, 5, 1])
		expect(sortSongs(songs, 'work', 'desc').map((s) => s.id)).toEqual([2, 3, 4, 5, 6, 1])
	})

	it('sorts by opus and catalogNumber using effective values inherited from works', () => {
		const songs: Song[] = [
			{ id: 1, title: 'No Opus' },
			{ id: 2, title: 'Winterreise No. 1', works: [{ id: 10, name: 'Winterreise', opus: 'Op. 89', catalogNumber: 'D. 911' }] },
			{ id: 3, title: 'Müllerin No. 1', works: [{ id: 11, name: 'Die schöne Müllerin', opus: 'Op. 25', catalogNumber: 'D. 795' }] },
		]

		expect(sortSongs(songs, 'opus', 'asc').map((s) => s.id)).toEqual([3, 2, 1])
		expect(sortSongs(songs, 'catalogNumber', 'asc').map((s) => s.id)).toEqual([3, 2, 1])
	})
})
