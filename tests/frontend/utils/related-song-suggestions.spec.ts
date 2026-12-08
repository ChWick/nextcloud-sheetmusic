import { describe, expect, it } from 'vitest'
import type { Song } from '../../../src/types/song'
import { normalizeBaseTitle, suggestRelatedSongs } from '../../../src/utils/related-song-suggestions'

describe('related-song-suggestions', () => {
	it('normalizes base titles by stripping arrangement suffixes, keys, and catalog numbers', () => {
		expect(normalizeBaseTitle('Lobe den Herren – Choralvorspiel (Bach)')).toBe('lobe den herren')
		expect(normalizeBaseTitle('Lobe den Herren (G-Dur)')).toBe('lobe den herren')
		expect(normalizeBaseTitle("Ein' feste Burg ist unser Gott – Orgelchoral (Pachelbel)")).toBe('ein feste burg ist unser gott')
		expect(normalizeBaseTitle('Wachet auf, ruft uns die Stimme, BWV 645')).toBe('wachet auf ruft uns die stimme')
	})

	it('suggests child and parent relations from matching base title and book numbers', () => {
		const hymn: Song = {
			id: 1,
			title: 'Lobe den Herren',
			books: [
				{ id: 10, title: 'Schweizerisches Gotteslob', songNumber: '201' },
				{ id: 11, title: 'Deutsches Gotteslob', songNumber: '392' },
			],
		}
		const bachPrelude: Song = {
			id: 2,
			title: 'Lobe den Herren – Choralvorspiel (Bach)',
			composers: [{ id: 1, name: 'Johann Sebastian Bach' }],
			catalogNumber: 'BWV 650',
			collections: [{ id: 20, name: 'Choralvorspiele' }],
		}
		const unrelated: Song = {
			id: 3,
			title: 'The Entertainer',
			composers: [{ id: 2, name: 'Scott Joplin' }],
		}

		const fromHymn = suggestRelatedSongs(hymn, [hymn, bachPrelude, unrelated])
		expect(fromHymn).toHaveLength(1)
		expect(fromHymn[0].song.id).toBe(2)
		expect(fromHymn[0].relation).toBe('child')

		const fromPrelude = suggestRelatedSongs(bachPrelude, [hymn, bachPrelude, unrelated])
		expect(fromPrelude).toHaveLength(1)
		expect(fromPrelude[0].song.id).toBe(1)
		expect(fromPrelude[0].relation).toBe('parent')
	})

	it('suggests sibling relation when viewing a song that already has a parent', () => {
		const parent: Song = {
			id: 10,
			title: "Ein' feste Burg ist unser Gott",
			books: [{ id: 1, title: 'EG', songNumber: '362' }],
		}
		const bachChild: Song = {
			id: 11,
			title: "Ein' feste Burg ist unser Gott – Choralvorspiel (Bach)",
			parentSongId: 10,
			catalogNumber: 'BWV 720',
		}
		const unlinkedPachelbel: Song = {
			id: 12,
			title: "Ein' feste Burg ist unser Gott – Orgelchoral (Pachelbel)",
			composers: [{ id: 3, name: 'Johann Pachelbel' }],
		}

		const suggestions = suggestRelatedSongs(bachChild, [parent, bachChild, unlinkedPachelbel])
		expect(suggestions).toHaveLength(1)
		expect(suggestions[0].song.id).toBe(12)
		expect(suggestions[0].relation).toBe('sibling')
	})

	it('matches songs sharing the same book and song number even with different titles', () => {
		const songA: Song = {
			id: 20,
			title: 'Lobe den Herren',
			books: [{ id: 1, title: 'Gotteslob CH', songNumber: '201' }],
		}
		const songB: Song = {
			id: 21,
			title: 'Kommst du nun, Jesu, vom Himmel herunter (BWV 650)',
			catalogNumber: 'BWV 650',
			books: [{ id: 1, title: 'Gotteslob CH', songNumber: '201' }],
		}

		const suggestions = suggestRelatedSongs(songA, [songA, songB])
		expect(suggestions).toHaveLength(1)
		expect(suggestions[0].song.id).toBe(21)
		expect(suggestions[0].reason).toContain('Gotteslob CH (201)')
	})

	it('ignores short or generic titles with fewer than 3 words when no book or catalog matches', () => {
		const adagio1: Song = { id: 30, title: 'Adagio' }
		const adagio2: Song = { id: 31, title: 'Adagio in G Minor' }
		const finale1: Song = { id: 32, title: 'Finale' }
		const finale2: Song = { id: 33, title: 'Finale (Piano)' }
		const agnus1: Song = { id: 34, title: 'Agnus Dei' }
		const agnus2: Song = { id: 35, title: 'Agnus Dei (Choir)' }

		expect(suggestRelatedSongs(adagio1, [adagio1, adagio2])).toEqual([])
		expect(suggestRelatedSongs(finale1, [finale1, finale2])).toEqual([])
		expect(suggestRelatedSongs(agnus1, [agnus1, agnus2])).toEqual([])
	})
})
