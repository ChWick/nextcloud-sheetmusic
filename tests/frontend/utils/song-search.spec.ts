import { describe, expect, it } from 'vitest'
import type { Song } from '../../../src/types/song'
import {
	buildSongSearchableText,
	getSongSearchIndex,
	matchesSearchToken,
	matchesSmartSongSearch,
	normalizeSmartSearchText,
	tokenizeSmartSearch,
} from '../../../src/utils/song-search'

describe('song-search utility', () => {
	describe('normalizeSmartSearchText', () => {
		it('normalizes diacritics, German ß, ligatures, and Unicode musical accidentals', () => {
			expect(normalizeSmartSearchText('Strauß')).toBe('strauss')
			expect(normalizeSmartSearchText('Große Fuge')).toBe('grosse fuge')
			expect(normalizeSmartSearchText('César Franck')).toBe('cesar franck')
			expect(normalizeSmartSearchText('Œuvre & Æther')).toBe('oeuvre & aether')
			expect(normalizeSmartSearchText('F♯ minor / B♭ major / C♮')).toBe('f# minor / bb major / c')
		})
	})

	describe('tokenizeSmartSearch', () => {
		it('splits whitespace-separated words and normalizes diacritics, umlaut variants, and case', () => {
			expect(tokenizeSmartSearch('Bach Präludium in C')).toEqual([
				{ variants: ['bach'] },
				{ variants: ['praludium', 'praeludium'] },
				{ variants: ['in'] },
				{ variants: ['c'] },
			])
			expect(tokenizeSmartSearch('  Händel   BWV 846  ')).toEqual([
				{ variants: ['handel', 'haendel'] },
				{ variants: ['bwv'] },
				{ variants: ['846'] },
			])
		})

		it('preserves quoted phrases as single tokens and strips stray unclosed quotes', () => {
			expect(tokenizeSmartSearch('"in c" Bach')).toEqual([
				{ variants: ['in c'] },
				{ variants: ['bach'] },
			])
			expect(tokenizeSmartSearch('"Präludium in C"')).toEqual([
				{ variants: ['praludium in c', 'praeludium in c'] },
			])
			// Mid-typing unclosed quote should still yield clean tokens
			expect(tokenizeSmartSearch('"in c')).toEqual([
				{ variants: ['in'] },
				{ variants: ['c'] },
			])
		})

		it('parses field-scoped prefixes (unquoted and quoted) and ignores empty values or unknown prefixes', () => {
			expect(tokenizeSmartSearch('composer:bach book:"real book" key:c')).toEqual([
				{ field: 'composers', variants: ['bach'] },
				{ field: 'books', variants: ['real book'] },
				{ field: 'keys', variants: ['c'] },
			])

			// Empty value mid-typing (e.g. "composer:") is ignored
			expect(tokenizeSmartSearch('composer: bach')).toEqual([
				{ variants: ['bach'] },
			])

			// Unknown prefix (e.g. "12:30") stays an unscoped token
			expect(tokenizeSmartSearch('12:30')).toEqual([
				{ variants: ['12:30'] },
			])
		})

		it('deduplicates repeated tokens while keeping distinct scopes separate', () => {
			expect(tokenizeSmartSearch('Bach bach BACH')).toEqual([{ variants: ['bach'] }])
			expect(tokenizeSmartSearch('composer:bach title:bach')).toEqual([
				{ field: 'composers', variants: ['bach'] },
				{ field: 'title', variants: ['bach'] },
			])
		})

		it('returns empty array for empty or whitespace queries', () => {
			expect(tokenizeSmartSearch('')).toEqual([])
			expect(tokenizeSmartSearch('   ')).toEqual([])
			expect(tokenizeSmartSearch(null)).toEqual([])
			expect(tokenizeSmartSearch(undefined)).toEqual([])
		})
	})

	describe('matchesSearchToken', () => {
		it('requires word-start boundary for single-character tokens', () => {
			const gDurText = 'praludium in g-dur | johann sebastian bach | g major'
			const cDurText = 'praludium in c-dur | johann sebastian bach | c major'

			// Single letter "c" must NOT falsely match inside "bach"
			expect(matchesSearchToken(gDurText, 'c')).toBe(false)
			// Single letter "c" matches "c-dur" / "c major" at word start
			expect(matchesSearchToken(cDurText, 'c')).toBe(true)
			// Single letter at very start of string matches
			expect(matchesSearchToken('c-dur prelude', 'c')).toBe(true)
		})

		it('matches multi-character tokens anywhere inside words', () => {
			expect(matchesSearchToken('choralvorspiel | bach', 'vorspiel')).toBe(true)
			expect(matchesSearchToken('bwv846 | bach', '846')).toBe(true)
		})
	})

	describe('matchesSmartSongSearch', () => {
		const songs: Song[] = [
			{
				id: 1,
				title: 'Präludium in C-Dur',
				composers: [{ id: 1, name: 'Johann Sebastian Bach' }],
				books: [{ id: 10, title: 'Das Wohltemperierte Klavier', songNumber: '1' }],
				keys: [{ id: 2, name: 'C major' }],
				voices: [{ id: 3, name: 'Piano' }],
				catalogNumber: 'BWV 846',
				keywords: 'baroque prelude',
			},
			{
				id: 2,
				title: 'Präludium in G-Dur',
				composers: [{ id: 1, name: 'Johann Sebastian Bach' }],
				books: [{ id: 10, title: 'Das Wohltemperierte Klavier', songNumber: '15' }],
				keys: [{ id: 4, name: 'G major' }],
				voices: [{ id: 3, name: 'Piano' }],
				catalogNumber: 'BWV 860',
			},
			{
				id: 3,
				title: 'Toccata und Fuge in d-Moll',
				composers: [{ id: 1, name: 'Johann Sebastian Bach' }],
				voices: [{ id: 5, name: 'Orgel' }],
				catalogNumber: 'BWV 565',
				arrangers: [{ id: 6, name: 'Ferruccio Busoni' }],
				tags: [{ id: 7, name: 'Concert' }],
				opus: 'Op. 1',
				publisher: 'Breitkopf',
			},
			{
				id: 4,
				title: 'Große Fuge in B♭',
				composers: [{ id: 8, name: 'Ludwig van Beethoven' }],
				keys: [{ id: 9, name: 'F♯ minor' }],
				years: [{ id: 10, year: 1825, name: '' }],
				versionLabels: [{ id: 11, type: 'Urtext', name: '' }],
			},
			{
				id: 5,
				title: 'Praeludium über Bach',
				composers: [{ id: 12, name: 'Max Reger' }],
				keys: [{ id: 4, name: 'G major' }],
				voices: [{ id: 5, name: 'Orgel' }],
			},
		]

		it('matches "Bach Präludium in C" across composer and title without matching G-Dur', () => {
			const index = getSongSearchIndex(songs)
			const tokens = tokenizeSmartSearch('Bach Präludium in C')
			const matched = songs.filter((s) => matchesSmartSongSearch(s, tokens, index))
			expect(matched.map((s) => s.id)).toEqual([1])
		})

		it('matches German umlaut digraphs in both directions (ä <-> ae, ö <-> oe, ü <-> ue)', () => {
			const index = getSongSearchIndex(songs)

			// Digraph query "praeludium" matches umlaut title "Präludium" AND digraph title "Praeludium"
			expect(
				songs.filter((s) => matchesSmartSongSearch(s, tokenizeSmartSearch('praeludium'), index)).map((s) => s.id),
			).toEqual([1, 2, 5])

			// Umlaut query "Präludium" also matches digraph title "Praeludium über Bach"
			expect(
				songs.filter((s) => matchesSmartSongSearch(s, tokenizeSmartSearch('Präludium Reger'), index)).map((s) => s.id),
			).toEqual([5])

			// Digraph query "ueber" matches "über"
			expect(
				songs.filter((s) => matchesSmartSongSearch(s, tokenizeSmartSearch('ueber reger'), index)).map((s) => s.id),
			).toEqual([5])
		})

		it('supports field-scoped tokens like composer:, title:, key:, book:, voice:, cat:, no:, year:, version:', () => {
			const index = getSongSearchIndex(songs)

			// composer:bach must NOT match song 5 ("Praeludium über Bach" by Max Reger)
			expect(
				songs.filter((s) => matchesSmartSongSearch(s, tokenizeSmartSearch('composer:bach'), index)).map((s) => s.id),
			).toEqual([1, 2, 3])

			// title:bach matches only song 5
			expect(
				songs.filter((s) => matchesSmartSongSearch(s, tokenizeSmartSearch('title:bach'), index)).map((s) => s.id),
			).toEqual([5])

			// Combining field-scoped + unscoped tokens
			expect(
				songs.filter((s) => matchesSmartSongSearch(s, tokenizeSmartSearch('composer:bach praeludium key:c'), index)).map((s) => s.id),
			).toEqual([1])

			// Quoted field-scoped book + song number
			expect(
				songs.filter((s) => matchesSmartSongSearch(s, tokenizeSmartSearch('book:"wohltemperierte klavier" no:15'), index)).map((s) => s.id),
			).toEqual([2])

			// Voice / instrument / catalog / arranger / tag / year / version aliases
			expect(
				songs.filter((s) => matchesSmartSongSearch(s, tokenizeSmartSearch('instrument:orgel cat:565 arranger:busoni tag:concert'), index)).map((s) => s.id),
			).toEqual([3])

			expect(
				songs.filter((s) => matchesSmartSongSearch(s, tokenizeSmartSearch('year:1825 version:urtext key:f#'), index)).map((s) => s.id),
			).toEqual([4])
		})

		it('matches across composer, catalog number, voice, book, song number, arranger, tag, and scalar fields', () => {
			const index = getSongSearchIndex(songs)

			expect(
				songs.filter((s) => matchesSmartSongSearch(s, tokenizeSmartSearch('bach bwv 565'), index)).map((s) => s.id),
			).toEqual([3])

			expect(
				songs.filter((s) => matchesSmartSongSearch(s, tokenizeSmartSearch('orgel busoni concert'), index)).map((s) => s.id),
			).toEqual([3])

			expect(
				songs.filter((s) => matchesSmartSongSearch(s, tokenizeSmartSearch('wohltemperierte 15'), index)).map((s) => s.id),
			).toEqual([2])

			expect(
				songs.filter((s) => matchesSmartSongSearch(s, tokenizeSmartSearch('breitkopf bach'), index)).map((s) => s.id),
			).toEqual([3])

			expect(
				songs.filter((s) => matchesSmartSongSearch(s, tokenizeSmartSearch('baroque piano'), index)).map((s) => s.id),
			).toEqual([1])
		})

		it('matches German ß/ss, musical accidentals ♯/# and ♭/b, and year/versionLabel fallbacks', () => {
			const index = getSongSearchIndex(songs)

			expect(
				songs.filter((s) => matchesSmartSongSearch(s, tokenizeSmartSearch('grosse bb f# 1825 urtext'), index)).map((s) => s.id),
			).toEqual([4])
		})

		it('prevents quoted phrases from matching across field boundaries while allowing unquoted multi-field tokens', () => {
			const index = getSongSearchIndex(songs)

			// Quoted phrase spanning end of title ("dur") and start of composer ("johann") must NOT match
			expect(
				songs.filter((s) => matchesSmartSongSearch(s, tokenizeSmartSearch('"dur johann"'), index)),
			).toEqual([])

			// Unquoted tokens across title and composer DO match
			expect(
				songs.filter((s) => matchesSmartSongSearch(s, tokenizeSmartSearch('dur johann'), index)).map((s) => s.id),
			).toEqual([1, 2])
		})

		it('indexes inherited books for clustered songs via effectiveBooks', () => {
			const clusteredSongs: Song[] = [
				{
					id: 100,
					title: 'Choral (Melodie)',
					clusterIds: ['grp-1'],
					books: [{ id: 50, title: 'Gesangbuch', songNumber: '321' }],
				},
				{
					id: 101,
					title: 'Choral (Vorspiel)',
					clusterIds: ['grp-1'],
					books: [],
				},
			]

			const index = getSongSearchIndex(clusteredSongs)
			const tokens = tokenizeSmartSearch('book:gesangbuch no:321 vorspiel')
			expect(
				clusteredSongs.filter((s) => matchesSmartSongSearch(s, tokens, index)).map((s) => s.id),
			).toEqual([101])
		})

		it('lazily populates searchableText and fieldTexts only when text search is executed', () => {
			const localSongs: Song[] = [
				{ id: 1, title: 'Nocturne', composers: [{ id: 1, name: 'Chopin' }] },
			]
			const index = getSongSearchIndex(localSongs)
			expect(getSongSearchIndex(localSongs)).toBe(index)
			expect(index.get(1)?.searchableText).toBeUndefined()
			expect(index.get(1)?.fieldTexts).toBeUndefined()

			expect(matchesSmartSongSearch(localSongs[0], tokenizeSmartSearch('composer:chopin'), index)).toBe(true)
			expect(index.get(1)?.searchableText).toContain('chopin')
			expect(index.get(1)?.fieldTexts?.composers).toBe('chopin')
		})

		it('builds searchable text even without a prebuilt index', () => {
			const text = buildSongSearchableText(songs[0])
			expect(text).toContain('praludium in c-dur')
			expect(text).toContain('praeludium in c-dur')
			expect(text).toContain('johann sebastian bach')
			expect(text).toContain('bwv 846')
		})

		it('matches song OR work metadata (composer, opus, catalog number, alt titles, part number) and book metadata (publisher, edition, editor, isbn)', () => {
			const mozart = { id: 1, name: 'Wolfgang Amadeus Mozart' }
			const salieri = { id: 2, name: 'Antonio Salieri' }
			const schubert = { id: 3, name: 'Franz Schubert' }

			const figaroWork = {
				id: 10,
				name: 'Le nozze di Figaro',
				workType: 'opera' as const,
				catalogNumber: 'K. 492',
				altTitles: 'The Marriage of Figaro',
				composerIds: [1],
			}
			const winterreiseWork = {
				id: 11,
				name: 'Winterreise',
				workType: 'song_cycle' as const,
				opus: 'Op. 89',
				catalogNumber: 'D. 911',
				composerIds: [3],
			}
			const realBook = {
				id: 20,
				title: 'Real Book Vol. 1',
				publisher: 'Hal Leonard',
				edition: '6th Edition',
				editor: 'Hal Leonard Corp.',
				isbn: '978-0634060380',
			}

			const workSongs: Song[] = [
				{
					id: 101,
					title: 'Insertion Aria',
					composers: [salieri],
					works: [{ ...figaroWork, partNumber: 'Act II, No. 12' }],
					catalogNumber: 'Anh. 5',
				},
				{
					id: 102,
					title: 'Gute Nacht',
					composers: [schubert],
					works: [{ ...winterreiseWork, partNumber: 'No. 1' }],
				},
				{
					id: 103,
					title: 'Autumn Leaves',
					books: [{ id: 20, title: 'Real Book Vol. 1', songNumber: '36' }],
					publisher: 'Edition Peters',
				},
			]

			const index = getSongSearchIndex(workSongs, {
				composers: [mozart, salieri, schubert],
				works: [figaroWork, winterreiseWork],
				books: [realBook],
			})

			// OR on composer: finding by work's composer (Mozart) STILL finds Salieri's guest aria in Figaro
			expect(
				workSongs.filter((s) => matchesSmartSongSearch(s, tokenizeSmartSearch('composer:mozart'), index)).map((s) => s.id),
			).toEqual([101])
			// AND finding by the song's own composer (Salieri) also finds it
			expect(
				workSongs.filter((s) => matchesSmartSongSearch(s, tokenizeSmartSearch('composer:salieri'), index)).map((s) => s.id),
			).toEqual([101])

			// OR on catalogNumber: both work's K. 492 and song's Anh. 5 match
			expect(
				workSongs.filter((s) => matchesSmartSongSearch(s, tokenizeSmartSearch('cat:492'), index)).map((s) => s.id),
			).toEqual([101])
			expect(
				workSongs.filter((s) => matchesSmartSongSearch(s, tokenizeSmartSearch('cat:"anh. 5"'), index)).map((s) => s.id),
			).toEqual([101])

			// Work opus, altTitles, workType ("song cycle"), and partNumber
			expect(
				workSongs.filter((s) => matchesSmartSongSearch(s, tokenizeSmartSearch('opus:89 "song cycle"'), index)).map((s) => s.id),
			).toEqual([102])
			expect(
				workSongs.filter((s) => matchesSmartSongSearch(s, tokenizeSmartSearch('work:"marriage of figaro" no:12'), index)).map((s) => s.id),
			).toEqual([101])

			// OR on publisher (book's Hal Leonard OR song's Edition Peters) + book edition/ISBN
			expect(
				workSongs.filter((s) => matchesSmartSongSearch(s, tokenizeSmartSearch('publisher:"hal leonard"'), index)).map((s) => s.id),
			).toEqual([103])
			expect(
				workSongs.filter((s) => matchesSmartSongSearch(s, tokenizeSmartSearch('publisher:peters'), index)).map((s) => s.id),
			).toEqual([103])
			expect(
				workSongs.filter((s) => matchesSmartSongSearch(s, tokenizeSmartSearch('978-0634060380 "6th edition"'), index)).map((s) => s.id),
			).toEqual([103])
		})
	})
})
