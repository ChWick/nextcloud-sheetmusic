import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, reactive, watchEffect } from 'vue'
import { isMobileViewport, noneEntryOf, resetFilterBarState, UNASSIGNED_ID, useSongFilters } from '../../../src/composables/useSongFilters'
import type { Song } from '../../../src/types/song'

const mockRoute = reactive({ query: {} as Record<string, any> })
const mockRouter = { push: vi.fn() }

vi.mock('vue-router', () => ({
	useRoute: () => mockRoute,
	useRouter: () => mockRouter,
}))

describe('useSongFilters composable with unassigned matching', () => {
	beforeEach(() => {
		vi.resetAllMocks()
		mockRoute.query = {}
	})

	const testSongs: Song[] = [
		{
			id: 1,
			title: 'Song with Mozart in Jazz Work',
			composers: [{ id: 10, name: 'Mozart' }],
			works: [{ id: 100, name: 'Jazz' }],
		},
		{
			id: 2,
			title: 'Song without Composer in Jazz Work',
			composers: [],
			works: [{ id: 100, name: 'Jazz' }],
		},
		{
			id: 3,
			title: 'Song with Bach without Work',
			composers: [{ id: 20, name: 'Bach' }],
			works: [],
		},
	]

	const options = () => ({
		composers: [{ id: 10, name: 'Mozart' }, { id: 20, name: 'Bach' }],
		books: [],
		works: [{ id: 100, name: 'Jazz' }],
		artists: [],
	})

	it('returns noneEntryOf correctly for all entity types', () => {
		expect(noneEntryOf('composers')).toEqual({ id: UNASSIGNED_ID, name: '(No composer)' })
		expect(noneEntryOf('books')).toEqual({ id: UNASSIGNED_ID, title: '(No book)' })
		expect(noneEntryOf('works')).toEqual({ id: UNASSIGNED_ID, name: '(No work)' })
		expect(noneEntryOf('artists')).toEqual({ id: UNASSIGNED_ID, name: '(No artist)' })
		expect(noneEntryOf('versionlabels')).toEqual({ id: UNASSIGNED_ID, name: '(No version label)', type: '(No version label)' })
		expect(noneEntryOf('voices')).toEqual({ id: UNASSIGNED_ID, name: '(No voice)' })
		expect(noneEntryOf('arrangers')).toEqual({ id: UNASSIGNED_ID, name: '(No arranger)' })
	})

	it('filters songs without composer in specific collection', () => {
		mockRoute.query = { composers: '-1', works: '100' }

		const { filterSongs } = useSongFilters(options)
		const result = filterSongs(testSongs)

		expect(result).toHaveLength(1)
		expect(result[0].id).toBe(2)
		expect(result[0].title).toBe('Song without Composer in Jazz Work')
	})

	it('filters songs with Mozart or without composer', () => {
		mockRoute.query = { composers: '10,-1' }

		const { filterSongs } = useSongFilters(options)
		const result = filterSongs(testSongs)

		expect(result.map((s) => s.id)).toEqual([1, 2])
	})

	it('resolves -1 in selectedComposers getter', () => {
		mockRoute.query = { composers: '-1' }

		const { selectedComposers } = useSongFilters(options)
		expect(selectedComposers.value).toEqual([{ id: UNASSIGNED_ID, name: '(No composer)' }])
	})

	it('updates query with -1 when setting unassigned filter', () => {
		const { selectedComposers } = useSongFilters(options)
		selectedComposers.value = [{ id: UNASSIGNED_ID, name: '(No composer)' }]

		expect(mockRouter.push).toHaveBeenCalledWith({
			query: { composers: '-1' },
		})
	})

	it('checks if an entity is filtered using isFiltered', () => {
		mockRoute.query = { composers: '10,20', books: '5' }

		const { isFiltered } = useSongFilters(options)

		expect(isFiltered('composers', 10)).toBe(true)
		expect(isFiltered('composers', 20)).toBe(true)
		expect(isFiltered('composers', 30)).toBe(false)
		expect(isFiltered('books', 5)).toBe(true)
		expect(isFiltered('books', 10)).toBe(false)
		expect(isFiltered('artists', 1)).toBe(false)
	})

	it('toggles filter correctly adding and removing entity ids', () => {
		mockRoute.query = { composers: '10' }

		const { toggleFilter } = useSongFilters(options)

		// Toggle adding Bach (id: 20)
		toggleFilter('composers', { id: 20, name: 'Bach' })
		expect(mockRouter.push).toHaveBeenLastCalledWith({
			query: { composers: '10,20' },
		})

		// Toggle removing Mozart (id: 10)
		toggleFilter('composers', { id: 10, name: 'Mozart' })
		expect(mockRouter.push).toHaveBeenLastCalledWith({
			query: {},
		})
	})

	it('filters songs without files', () => {
		const songsWithAndWithoutFiles: Song[] = [
			{ id: 1, title: 'Song with file', files: [{ id: 1, path: 'song1.pdf' }] },
			{ id: 2, title: 'Song with empty files array', files: [] },
			{ id: 3, title: 'Song without files property' },
		]

		mockRoute.query = { withoutFiles: '1' }
		const { filterSongs, withoutFiles, hasActiveFilters } = useSongFilters(options)

		expect(withoutFiles.value).toBe(true)
		expect(hasActiveFilters.value).toBe(true)

		const result = filterSongs(songsWithAndWithoutFiles)
		expect(result.map(s => s.id)).toEqual([2, 3])
	})

	it('updates query when setting withoutFiles filter', () => {
		const { withoutFiles } = useSongFilters(options)
		withoutFiles.value = true

		expect(mockRouter.push).toHaveBeenCalledWith({
			query: { withoutFiles: '1' },
		})
	})

	it('clears withoutFiles when clearFilters is called', () => {
		mockRoute.query = { withoutFiles: '1', composers: '10' }
		const { clearFilters } = useSongFilters(options)

		clearFilters()
		expect(mockRouter.push).toHaveBeenCalledWith({
			query: {},
		})
	})

	it('filters songs by title with diacritic/accent insensitivity in both directions', () => {
		const songsWithAccents: Song[] = [
			{ id: 1, title: 'Sonata by Pierre' },
			{ id: 2, title: 'Prélude by Frédéric' },
			{ id: 3, title: 'Joshua by Händel' },
		]

		// Query has accent, target has no accent: "Piérre" -> matches "Pierre"
		mockRoute.query = { search: 'Piérre' }
		const { filterSongs: filter1 } = useSongFilters(options)
		expect(filter1(songsWithAccents).map(s => s.id)).toEqual([1])

		// Query has no accent, target has accent: "prelude" -> matches "Prélude"
		mockRoute.query = { search: 'prelude' }
		const { filterSongs: filter2 } = useSongFilters(options)
		expect(filter2(songsWithAccents).map(s => s.id)).toEqual([2])

		// Query has no umlaut, target has umlaut: "handel" -> matches "Händel"
		mockRoute.query = { search: 'handel' }
		const { filterSongs: filter3 } = useSongFilters(options)
		expect(filter3(songsWithAccents).map(s => s.id)).toEqual([3])
	})

	it('filters songs with OR for multiple selections within the same entity type and AND across different entity types and title', () => {
		const songs: Song[] = [
			{
				id: 1,
				title: 'Adagio in G minor',
				composers: [{ id: 10, name: 'J.S. Bach' }],
				genres: [{ id: 100, name: 'Classical' }],
			},
			{
				id: 2,
				title: 'Adagio in E major',
				composers: [{ id: 20, name: 'W.A. Mozart' }],
				genres: [{ id: 100, name: 'Classical' }],
			},
			{
				id: 3,
				title: 'Allegro',
				composers: [{ id: 10, name: 'J.S. Bach' }],
				genres: [{ id: 100, name: 'Classical' }],
			},
			{
				id: 4,
				title: 'Adagio in C minor',
				composers: [{ id: 30, name: 'L.v. Beethoven' }],
				genres: [{ id: 100, name: 'Classical' }],
			},
			{
				id: 5,
				title: 'Adagio in D major',
				composers: [{ id: 20, name: 'W.A. Mozart' }],
				genres: [{ id: 200, name: 'Jazz' }],
			},
		]

		// Filter: Title="Adagio" AND Composer=("J.S. Bach" OR "W.A. Mozart")
		mockRoute.query = { title: 'Adagio', composers: '10,20' }
		const { filterSongs: filterOR } = useSongFilters(options)
		const res1 = filterOR(songs)
		// Should include both Bach's Adagio and Mozart's Adagios (ids: 1, 2, 5), but exclude Allegro (id 3) and Beethoven's Adagio (id 4)
		expect(res1.map(s => s.id)).toEqual([1, 2, 5])

		// Add different entity type: Genre="Classical" (id 100)
		// Should AND with the previous filters: Adagios of Bach OR Mozart, AND Classical
		mockRoute.query = { title: 'Adagio', composers: '10,20', genres: '100' }
		const { filterSongs: filterAND } = useSongFilters(options)
		const res2 = filterAND(songs)
		expect(res2.map(s => s.id)).toEqual([1, 2])
	})

	describe('filterBarVisible responsive defaults', () => {
		it('detects mobile viewport correctly', () => {
			window.innerWidth = 500
			expect(isMobileViewport()).toBe(true)

			window.innerWidth = 768
			expect(isMobileViewport()).toBe(true)

			window.innerWidth = 769
			expect(isMobileViewport()).toBe(false)

			window.innerWidth = 1200
			expect(isMobileViewport()).toBe(false)
		})

		it('defaults to closed (false) in mobile view and can be toggled', () => {
			resetFilterBarState({ isMobile: true })
			const { filterBarVisible, toggleFilterBar } = useSongFilters(options)

			expect(filterBarVisible.value).toBe(false)

			toggleFilterBar()
			expect(filterBarVisible.value).toBe(true)

			toggleFilterBar()
			expect(filterBarVisible.value).toBe(false)
		})

		it('defaults to open (true) in desktop view and can be toggled', () => {
			resetFilterBarState({ isMobile: false })
			const { filterBarVisible, toggleFilterBar } = useSongFilters(options)

			expect(filterBarVisible.value).toBe(true)

			toggleFilterBar()
			expect(filterBarVisible.value).toBe(false)

			toggleFilterBar()
			expect(filterBarVisible.value).toBe(true)
		})
	})

	describe('sublibrary filtering', () => {
		const mockSublibraries = [
			{
				id: 1,
				libraryId: 1,
				name: 'Organ Repertoire',
				slug: 'organ',
				filters: { instrument: ['Orgel'] },
			},
			{
				id: 2,
				libraryId: 1,
				name: 'Bach Repertoire',
				slug: 'bach',
				filters: { composer: ['Bach'] },
			},
		]

		const subOptions = () => ({
			...options(),
			sublibraries: mockSublibraries,
		})

		const subSongs = [
			{
				id: 1,
				title: 'Toccata in D minor',
				voices: [{ id: 1, name: 'Orgel' }],
				composers: [{ id: 20, name: 'Bach' }],
			},
			{
				id: 2,
				title: 'Klavier Concerto',
				voices: [{ id: 2, name: 'Klavier' }],
				composers: [{ id: 20, name: 'Bach' }],
			},
			{
				id: 3,
				title: 'Trumpet Voluntary',
				voices: [{ id: 3, name: 'Trompete' }],
				composers: [{ id: 30, name: 'Clarke' }],
			},
		] as unknown as Song[]

		it('resolves selectedSublibraries from slug in query', () => {
			mockRoute.query = { sublibraries: 'organ' }
			const { selectedSublibraries, hasActiveFilters } = useSongFilters(subOptions)

			expect(selectedSublibraries.value).toHaveLength(1)
			expect(selectedSublibraries.value[0].name).toBe('Organ Repertoire')
			expect(hasActiveFilters.value).toBe(true)
		})

		it('filters songs by sub-library filter rules', () => {
			mockRoute.query = { sublibraries: 'organ' }
			const { filterSongs } = useSongFilters(subOptions)

			const filtered = filterSongs(subSongs)
			expect(filtered.map(s => s.id)).toEqual([1])
		})

		it('filters songs matching any of multiple selected sub-libraries (OR logic)', () => {
			mockRoute.query = { sublibraries: 'organ,bach' }
			const { filterSongs } = useSongFilters(subOptions)

			const filtered = filterSongs(subSongs)
			expect(filtered.map(s => s.id)).toEqual([1, 2])
		})

		it('clears sublibraries query parameter on clearFilters', () => {
			mockRoute.query = { sublibraries: 'organ', title: 'test' }
			const { clearFilters } = useSongFilters(subOptions)

			clearFilters()
			expect(mockRouter.push).toHaveBeenCalledWith({ query: {} })
		})
	})

	describe('reference stability and search indexing', () => {
		it('keeps unchanged selected entity arrays referentially stable across unrelated query updates', () => {
			const stableComposers = [{ id: 1, name: 'Bach' }, { id: 2, name: 'Mozart' }]
			const stableBooks = [{ id: 10, title: 'Classics Vol 1' }]
			const stableOpts = () => ({
				composers: stableComposers,
				books: stableBooks,
				works: [],
				artists: [],
				genres: [],
				keys: [],
			})

			mockRoute.query = { books: '10' }
			const { selectedBooks, selectedComposers } = useSongFilters(stableOpts)
			const initialBooks = selectedBooks.value
			expect(initialBooks).toEqual([stableBooks[0]])

			// Mutate only composers in the URL query
			mockRoute.query = { books: '10', composers: '1' }
			expect(selectedComposers.value).toEqual([stableComposers[0]])
			expect(selectedBooks.value).toBe(initialBooks)
		})

		it('reuses cached search index accurately across repeated filterSongs calls', () => {
			const librarySongs = [
				{ id: 1, title: 'Für Elise', catalogNumber: 'WoO 59', books: [{ id: 10, title: 'Piano Book', songNumber: '12' }] },
				{ id: 2, title: 'Moonlight Sonata', catalogNumber: 'Op. 27', books: [{ id: 11, title: 'Sonatas', songNumber: '3' }] },
			] as any[]
			const { filterSongs } = useSongFilters(options)

			mockRoute.query = { title: 'fur elise' }
			expect(filterSongs(librarySongs).map(s => s.id)).toEqual([1])

			mockRoute.query = { title: 'piano book 12' }
			expect(filterSongs(librarySongs).map(s => s.id)).toEqual([1])

			mockRoute.query = { title: 'op. 27' }
			expect(filterSongs(librarySongs).map(s => s.id)).toEqual([2])
		})

		it('resolves clustered effective books when combining composer and book/title filters', () => {
			const clusteredSongs = [
				{
					id: 1,
					title: 'Chorale Setting A',
					composers: [{ id: 1, name: 'Bach' }],
					books: [{ id: 10, title: 'Hymnal', songNumber: '42' }],
					clusterIds: ['cluster-1'],
				},
				{
					id: 2,
					title: 'Chorale Setting B',
					composers: [{ id: 1, name: 'Bach' }],
					books: [],
					clusterIds: ['cluster-1'],
				},
				{
					id: 3,
					title: 'Unrelated Piece',
					composers: [{ id: 2, name: 'Mozart' }],
					books: [],
					clusterIds: ['cluster-2'],
				},
			] as any[]
			const { filterSongs } = useSongFilters(options)

			mockRoute.query = { composers: '1', books: '10' }
			expect(filterSongs(clusteredSongs).map(s => s.id)).toEqual([1, 2])

			mockRoute.query = { composers: '1', title: 'hymnal 42' }
			expect(filterSongs(clusteredSongs).map(s => s.id)).toEqual([1, 2])
		})

		it('handles nullish setter payloads without throwing', () => {
			mockRoute.query = { composers: '1', sublibraries: 'organ' }
			const { selectedComposers, selectedSublibraries } = useSongFilters(options)

			expect(() => {
				selectedComposers.value = null as any
			}).not.toThrow()
			expect(mockRouter.push).toHaveBeenLastCalledWith({ query: { sublibraries: 'organ' } })

			expect(() => {
				selectedSublibraries.value = undefined as any
			}).not.toThrow()
			expect(mockRouter.push).toHaveBeenLastCalledWith({ query: { composers: '1' } })
		})

		it('isolates isFiltered reactive tracking per entity type when adding a second filter', async () => {
			mockRoute.query = { composers: '1' }
			const { isFiltered } = useSongFilters(options)

			let composerEffectRuns = 0
			let composerActive = false
			const stop = watchEffect(() => {
				composerEffectRuns += 1
				composerActive = isFiltered('composers', 1)
			})

			expect(composerEffectRuns).toBe(1)
			expect(composerActive).toBe(true)

			// Adding an unrelated second filter (voices) must NOT re-trigger the composer chip effect
			mockRoute.query = { composers: '1', voices: '5' }
			await nextTick()
			expect(composerEffectRuns).toBe(1)
			expect(composerActive).toBe(true)

			// Changing composers itself DOES re-trigger the composer chip effect
			mockRoute.query = { composers: '2', voices: '5' }
			await nextTick()
			expect(composerEffectRuns).toBe(2)
			expect(composerActive).toBe(false)

			stop()
		})

		it('performs smart multi-field search across composer, title, key, voice, book, and catalog number', () => {
			const smartSongs: Song[] = [
				{
					id: 1,
					title: 'Präludium in C-Dur',
					composers: [{ id: 10, name: 'Johann Sebastian Bach' }],
					keys: [{ id: 1, name: 'C major' }],
					voices: [{ id: 2, name: 'Piano' }],
					catalogNumber: 'BWV 846',
				},
				{
					id: 2,
					title: 'Präludium in G-Dur',
					composers: [{ id: 10, name: 'Johann Sebastian Bach' }],
					keys: [{ id: 3, name: 'G major' }],
					voices: [{ id: 2, name: 'Piano' }],
					catalogNumber: 'BWV 860',
				},
				{
					id: 3,
					title: 'Toccata in d-Moll',
					composers: [{ id: 10, name: 'Johann Sebastian Bach' }],
					voices: [{ id: 4, name: 'Orgel' }],
					catalogNumber: 'BWV 565',
				},
			]

			const { filterSongs } = useSongFilters(options)

			mockRoute.query = { title: 'Bach Präludium in C' }
			expect(filterSongs(smartSongs).map(s => s.id)).toEqual([1])

			mockRoute.query = { title: 'bach orgel 565' }
			expect(filterSongs(smartSongs).map(s => s.id)).toEqual([3])

			mockRoute.query = { title: 'piano g major' }
			expect(filterSongs(smartSongs).map(s => s.id)).toEqual([2])
		})

		it('matches composer filter and text search with OR across song and work metadata', () => {
			const mozart = { id: 10, name: 'Wolfgang Amadeus Mozart' }
			const salieri = { id: 20, name: 'Antonio Salieri' }
			const figaroWork = {
				id: 100,
				name: 'Le nozze di Figaro',
				catalogNumber: 'K. 492',
				altTitles: 'The Marriage of Figaro',
				composerIds: [10],
			}
			const workOptions = () => ({
				...options(),
				composers: [mozart, salieri],
				works: [figaroWork],
			})
			const workSongs: Song[] = [
				{
					id: 1,
					title: 'Voi che sapete',
					composers: [mozart],
					works: [figaroWork],
				},
				{
					id: 2,
					title: 'Insertion Aria',
					composers: [salieri],
					works: [figaroWork],
				},
				{
					id: 3,
					title: 'Der Vogelfänger bin ich ja',
					composers: [],
					works: [{ id: 101, name: 'Die Zauberflöte', composerIds: [10] }],
				},
			]

			const { filterSongs } = useSongFilters(workOptions)

			// Filtering by Composer=Mozart returns ALL songs of Mozart's works (including Salieri's insertion aria and missing-composer aria)
			mockRoute.query = { composers: '10' }
			expect(filterSongs(workSongs).map(s => s.id)).toEqual([1, 2, 3])

			// Filtering by Composer=Salieri returns Salieri's insertion aria
			mockRoute.query = { composers: '20' }
			expect(filterSongs(workSongs).map(s => s.id)).toEqual([2])

			// Filtering by (No composer) still finds songs missing a composer on the song itself
			mockRoute.query = { composers: String(UNASSIGNED_ID) }
			expect(filterSongs(workSongs).map(s => s.id)).toEqual([3])

			// Text search by work composer OR work catalog number finds both songs of Figaro
			mockRoute.query = { title: 'Mozart K. 492' }
			expect(filterSongs(workSongs).map(s => s.id)).toEqual([1, 2])
		})
	})
})
