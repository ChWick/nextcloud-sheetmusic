import { beforeEach, describe, expect, it, vi } from 'vitest'
import axios from '@nextcloud/axios'
import { useSongFormState, type SongEntityCatalogs } from '../../../src/components/song-editor/useSongFormState'
import type { Song } from '../../../src/types/song'

vi.mock('@nextcloud/axios', () => ({
	default: {
		post: vi.fn(),
	},
}))

vi.mock('@nextcloud/router', () => ({
	generateOcsUrl: vi.fn((path: string) => `/ocs/v2.php${path}`),
}))

function emptyCatalogs(): SongEntityCatalogs {
	return {
		composers: [{ id: 1, name: 'W. A. Mozart' }],
		books: [{ id: 10, title: 'Mozart Arias', publisher: 'Bärenreiter' }],
		works: [{ id: 20, name: 'Die Zauberflöte', catalogNumber: 'K. 620', composerIds: [1] }],
		artists: [],
		genres: [],
		keys: [],
		tags: [],
		years: [],
		signatures: [],
		versionLabels: [],
		voices: [],
		arrangers: [],
	}
}

describe('useSongFormState', () => {
	beforeEach(() => {
		vi.clearAllMocks()
	})

	it('hydrates from a song, creates missing tagged entities on buildSavePayload, and resolves bookNumbers/workNumbers', async () => {
		const catalogs = emptyCatalogs()
		const song: Song = {
			id: 5,
			title: 'Der Vogelfänger bin ich ja',
			composers: [{ id: 1, name: 'W. A. Mozart' }],
			books: [{ id: 10, title: 'Mozart Arias', songNumber: '42' }],
			works: [{ id: 20, name: 'Die Zauberflöte', partNumber: 'No. 2' }],
			stars: 4,
			difficulty: 2,
			duration: 150,
			tempos: [{ id: 1, tempo: 112 }],
			notes: [{ id: 9, note: 'Allegretto', title: 'Tempo note' }],
			bookmarks: [{ id: 3, name: 'Verse 2', pageNum: 2, endPage: null }],
			files: [],
		}

		const form = useSongFormState({
			getLibraryId: () => 7,
			getCatalogs: () => catalogs,
		})
		form.hydrateFromSong(song)

		expect(form.title.value).toBe('Der Vogelfänger bin ich ja')
		expect(form.bookNumbers.value).toEqual({ 10: '42' })
		expect(form.workNumbers.value).toEqual({ 20: 'No. 2' })
		expect(form.tempo.value).toBe(112)

		// Add a brand-new book tag with a book number
		form.selectedBooks.value = [...form.selectedBooks.value, { title: 'New Songbook' }]
		form.bookNumbers.value = { ...form.bookNumbers.value, 'title:New Songbook': '105' }

		vi.mocked(axios.post).mockResolvedValueOnce({
			data: { ocs: { data: { id: 99, title: 'New Songbook' } } },
		})

		const entityIds = await form.resolveEntityIds()
		const { payload } = form.assembleSavePayload(entityIds, { includeAudioFiles: true })
		expect(axios.post).toHaveBeenCalledWith(
			'/ocs/v2.php/apps/sheetmusic/api/books',
			{ libraryId: 7, title: 'New Songbook' },
		)
		expect(entityIds.bookIds).toEqual([10, 99])
		expect(payload.bookNumbers).toEqual({ 10: '42', 99: '105' })
		expect(payload.workNumbers).toEqual({ 20: 'No. 2' })
		expect(payload.songNumber).toBe('42')
		expect(payload.stars).toBe(4)
		expect(payload.tempos).toEqual([112])
	})

	it('resets song-specific fields for next piece in the same work with incremented part number', () => {
		const catalogs = emptyCatalogs()
		const form = useSongFormState({
			getLibraryId: () => 7,
			getCatalogs: () => catalogs,
		})
		form.title.value = 'Gute Nacht'
		form.stars.value = 5
		form.tempo.value = 96

		form.resetForNextInWork(
			catalogs.works[0],
			'Act I, No. 2',
			[1],
			catalogs.composers,
		)

		expect(form.title.value).toBe('')
		expect(form.stars.value).toBeNull()
		expect(form.tempo.value).toBe(0)
		expect(form.selectedWorks.value).toEqual([catalogs.works[0]])
		expect(form.workNumbers.value).toEqual({ 20: 'Act I, No. 3' })
		expect(form.selectedComposers.value).toEqual([catalogs.composers[0]])
	})
})
