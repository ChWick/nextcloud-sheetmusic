import { describe, expect, it } from 'vitest'
import { buildSongSavePayload } from '../../../src/utils/song-payload'
import type { Song } from '../../../src/types/song'

function makeFullSong(): Song {
	return {
		id: 42,
		title: 'Ave Maria',
		sortTitle: 'Ave Maria',
		stars: 5,
		difficulty: 3,
		duration: 240,
		keywords: 'sacred, choir',
		custom: 'c1',
		custom2: 'c2',
		opus: 'Op. 52',
		catalogNumber: 'D. 839',
		songNumber: '12',
		publisher: 'Breitkopf',
		proId: 'GEMA-123',
		medleyContents: 'Part A / Part B',
		composers: [{ id: 1, name: 'Schubert' }],
		books: [{ id: 2, title: 'Choral Book', songNumber: '12' }],
		works: [{ id: 3, name: 'Ellens Gesänge' }],
		artists: [{ id: 4, name: 'Choir' }],
		genres: [{ id: 5, name: 'Classical' }],
		keys: [{ id: 6, name: 'Bb' }],
		tags: [{ id: 7, name: 'Concert' }],
		years: [{ id: 8, name: '1825' }],
		signatures: [{ id: 9, name: '4/4' }],
		versionLabels: [{ id: 10, name: 'SATB' }],
		voices: [{ id: 11, name: 'Soprano' }],
		arrangers: [{ id: 12, name: 'Arranger' }],
		notes: [{ id: 100, title: 'Intro', note: 'Slowly' }],
		tempos: [{ id: 200, tempo: 72 }, { id: 201, tempo: 0 }],
		bookmarks: [{ id: 300, name: 'Verse 1', pageNum: 1 }],
		audioFiles: [{ id: 400, title: 'Demo', file: '/demo.mp3' }],
		referenceAudioLinks: [{ url: 'https://example.com/audio', label: 'Ref' }],
		externalIds: { imslp: 'Ave_Maria' },
		midiCommands: [{ id: 'm1', label: 'Patch 1', type: 'pc', channel: 1, program: 0 }],
		files: [],
	} as unknown as Song
}

describe('buildSongSavePayload', () => {
	it('preserves all song metadata, relations, and structured fields', () => {
		const song = makeFullSong()
		const payload = buildSongSavePayload(7, song)

		expect(payload).toEqual({
			libraryId: 7,
			title: 'Ave Maria',
			sortTitle: 'Ave Maria',
			composerIds: [1],
			bookIds: [2],
			workIds: [3],
			artistIds: [4],
			genreIds: [5],
			keyIds: [6],
			tagIds: [7],
			yearIds: [8],
			signatureIds: [9],
			versionLabelIds: [10],
			instrumentIds: [11],
			arrangerIds: [12],
			bookNumbers: { '2': '12' },
			opus: 'Op. 52',
			catalogNumber: 'D. 839',
			songNumber: '12',
			stars: 5,
			difficulty: 3,
			duration: 240,
			keywords: 'sacred, choir',
			publisher: 'Breitkopf',
			proId: 'GEMA-123',
			medleyContents: 'Part A / Part B',
			custom: 'c1',
			custom2: 'c2',
			notes: [{ id: 100, note: 'Slowly', title: 'Intro' }],
			tempos: [72],
			bookmarks: [{ id: 300, name: 'Verse 1', pageNum: 1 }],
			audioFiles: [{ id: 400, title: 'Demo', file: '/demo.mp3' }],
			referenceAudioLinks: [{ url: 'https://example.com/audio', label: 'Ref' }],
			externalIds: { imslp: 'Ave_Maria' },
			midiCommands: [{ id: 'm1', label: 'Patch 1', type: 'pc', channel: 1, program: 0 }],
		})
	})

	it('normalizes zero/missing numeric fields to null and applies overrides without dropping other fields', () => {
		const song = makeFullSong()
		song.stars = 0
		song.difficulty = null as any
		song.duration = undefined

		const payload = buildSongSavePayload(7, song, {
			referenceAudioLinks: [{ url: 'https://example.com/new', label: 'Updated' }],
		})

		expect(payload.stars).toBeNull()
		expect(payload.difficulty).toBeNull()
		expect(payload.duration).toBeNull()
		expect(payload.referenceAudioLinks).toEqual([{ url: 'https://example.com/new', label: 'Updated' }])
		expect(payload.tempos).toEqual([72])
		expect(payload.publisher).toBe('Breitkopf')
		expect(payload.midiCommands).toHaveLength(1)
	})

	it('includes workNumbers when any linked work carries a partNumber', () => {
		const song = makeFullSong()
		song.works = [{ id: 3, name: 'Ellens Gesänge', partNumber: 'No. 6' }]
		const payload = buildSongSavePayload(7, song)
		expect(payload.workNumbers).toEqual({ 3: 'No. 6' })
	})
})
