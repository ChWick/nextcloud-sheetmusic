import { beforeEach, describe, expect, it } from 'vitest'
import {
	resetActiveVoicePreferenceForTests,
	resolveOrderedSongScoreFiles,
	resolveSongPlaybackFiles,
	resolveSongScoreFile,
	resolveSongSupplementalFiles,
	useActiveVoicePreference,
} from '../../../src/composables/useActiveVoicePreference'
import type { Song } from '../../../src/types/song'

describe('useActiveVoicePreference & voice resolution', () => {
	beforeEach(() => {
		window.localStorage.clear()
		resetActiveVoicePreferenceForTests()
	})

	const choirSong: Song = {
		id: 1,
		title: 'Ave Verum',
		files: [
			{ id: 10, path: '/Songs/Ave Verum/full-score.pdf', category: 'score', voiceIds: [] },
			{ id: 11, path: '/Songs/Ave Verum/soprano-alto.pdf', category: 'score', voiceIds: [1, 2] },
			{ id: 12, path: '/Songs/Ave Verum/alto.pdf', category: 'score', voiceIds: [2] },
			{ id: 13, path: '/Songs/Ave Verum/tenor-lyrics.txt', category: 'supplemental', voiceIds: [3] },
			{ id: 14, path: '/Songs/Ave Verum/alto-stem.mp3', category: 'audio', audioRole: 'stem', voiceIds: [2] },
			{ id: 15, path: '/Songs/Ave Verum/soprano-stem.mp3', category: 'audio', audioRole: 'stem', voiceIds: [1] },
			{ id: 16, path: '/Songs/Ave Verum/karaoke.mp3', category: 'audio', audioRole: 'backing', voiceIds: [] },
			{ id: 17, path: '/Songs/Ave Verum/choir.mid', category: 'audio', audioRole: 'midi', voiceIds: [] },
		],
	}

	it('prefers explicit preferredFileId, then exact single-voice, then multi-voice, then global', () => {
		expect(resolveSongScoreFile(choirSong, 2, 10)?.id).toBe(10)
		expect(resolveSongScoreFile(choirSong, 2)?.id).toBe(12) // exact [Alto] over [Soprano, Alto]
		expect(resolveSongScoreFile(choirSong, 1)?.id).toBe(11) // multi-voice [Soprano, Alto]
		expect(resolveSongScoreFile(choirSong, 99)?.id).toBe(10) // Global fallback
		expect(resolveSongScoreFile(choirSong, null)?.id).toBe(10)
	})

	it('orders score files by active voice affinity', () => {
		const ordered = resolveOrderedSongScoreFiles(choirSong, 2)
		expect(ordered.map((f) => f.id)).toEqual([12, 11, 10])
	})

	it('classifies stems, backing, MIDI, and voice practice playback tracks', () => {
		const resolved = resolveSongPlaybackFiles(choirSong, 2)
		expect(resolved.stemFiles.map((f) => f.id)).toEqual([14, 15])
		expect(resolved.backingFiles.map((f) => f.id)).toEqual([16])
		expect(resolved.midiFiles.map((f) => f.id)).toEqual([17])
		expect(resolved.voicePracticeFiles.map((f) => f.id)).toEqual([14])
		expect(resolved.defaultSource).toBe('stems')
	})

	it('filters supplemental files to Global + activeVoiceId', () => {
		expect(resolveSongSupplementalFiles(choirSong, 2)).toEqual([])
		expect(resolveSongSupplementalFiles(choirSong, 3).map((f) => f.id)).toEqual([13])
	})

	it('persists My Voice preference per library in localStorage', () => {
		const { activeVoiceId, setActiveVoiceId } = useActiveVoicePreference(() => 42)
		expect(activeVoiceId.value).toBeNull()
		setActiveVoiceId(2)
		expect(activeVoiceId.value).toBe(2)
		expect(window.localStorage.getItem('sheetmusic:active-voice:v1:42')).toBe('2')

		resetActiveVoicePreferenceForTests()
		const reloaded = useActiveVoicePreference(() => 42)
		expect(reloaded.activeVoiceId.value).toBe(2)
	})
})
