import { nextTick, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import type { Song } from '../../../src/types/song'

const updateSongAudioPageTurnCuesMock = vi.fn()

vi.mock('../../../src/api/songFiles', () => ({
	updateSongAudioPageTurnCues: (...args: unknown[]) => updateSongAudioPageTurnCuesMock(...args),
}))

import { useAudioPageTurnSync } from '../../../src/composables/useAudioPageTurnSync'

function makeSong(cues?: Song['audioPageTurnCues']): Song {
	return {
		id: 42,
		title: 'Sync Test',
		files: [],
		audioPageTurnCues: cues,
	} as unknown as Song
}

describe('useAudioPageTurnSync', () => {
	it('auto-turns pages when playback crosses cue timestamps and on seek back', async () => {
		const song = ref<Song>(makeSong({
			'99': [
				{ time: 10, page: 2 },
				{ time: 30, page: 3 },
			],
		}))
		const sourceKey = ref('99')
		const currentTime = ref(0)
		const isPlaying = ref(false)
		const currentPage = ref(1)
		const goToPage = vi.fn((p: number) => {
			currentPage.value = p
		})

		useAudioPageTurnSync({
			song: () => song.value,
			libraryId: () => 1,
			canWrite: () => true,
			sourceKey: () => sourceKey.value,
			currentTime: () => currentTime.value,
			isPlaying: () => isPlaying.value,
			currentPage: () => currentPage.value,
			totalPages: () => 5,
			goToPage,
		})

		isPlaying.value = true
		await nextTick()
		expect(goToPage).not.toHaveBeenCalled()

		currentTime.value = 10.1
		await nextTick()
		expect(goToPage).toHaveBeenCalledWith(2)

		currentTime.value = 30.2
		await nextTick()
		expect(goToPage).toHaveBeenCalledWith(3)

		// Seeking back to first cue flips back to page 2
		currentTime.value = 12.0
		await nextTick()
		expect(goToPage).toHaveBeenLastCalledWith(2)

		// Looping / seeking before the first cue (0:10 -> p. 2) returns to page 1
		currentTime.value = 2.0
		await nextTick()
		expect(goToPage).toHaveBeenLastCalledWith(1)
	})

	it('records manual page turns while recording mode is active and persists to backend', async () => {
		updateSongAudioPageTurnCuesMock.mockResolvedValueOnce({ songs: [] })
		const song = ref<Song>(makeSong({}))
		const sourceKey = ref('99')
		const currentTime = ref(15.4)
		const isPlaying = ref(true)
		const currentPage = ref(1)
		const onLibraryUpdated = vi.fn()

		const sync = useAudioPageTurnSync({
			song: () => song.value,
			libraryId: () => 7,
			canWrite: () => true,
			sourceKey: () => sourceKey.value,
			currentTime: () => currentTime.value,
			isPlaying: () => isPlaying.value,
			currentPage: () => currentPage.value,
			totalPages: () => 4,
			goToPage: vi.fn(),
			onLibraryUpdated,
		})

		sync.toggleRecording()
		expect(sync.isRecording.value).toBe(true)

		currentPage.value = 2
		await nextTick()
		await Promise.resolve()

		expect(sync.cues.value).toEqual([{ time: 15.4, page: 2 }])
		expect(updateSongAudioPageTurnCuesMock).toHaveBeenCalledWith(7, 42, {
			'99': [{ time: 15.4, page: 2 }],
		})
		expect(onLibraryUpdated).toHaveBeenCalled()
	})

	it('advances pages over a simulated playback clock, loops back on A-B wrap, and respects disable toggle', async () => {
		vi.useFakeTimers()
		try {
			const song = ref<Song>(makeSong({
				'99': [
					{ time: 0.5, page: 2 },
					{ time: 1.5, page: 3 },
					{ time: 2.5, page: 4 },
				],
			}))
			const sourceKey = ref('99')
			const currentTime = ref(0)
			const isPlaying = ref(true)
			const currentPage = ref(1)
			const goToPage = vi.fn((p: number) => {
				currentPage.value = p
			})

			const sync = useAudioPageTurnSync({
				song: () => song.value,
				libraryId: () => 1,
				canWrite: () => true,
				sourceKey: () => sourceKey.value,
				currentTime: () => currentTime.value,
				isPlaying: () => isPlaying.value,
				currentPage: () => currentPage.value,
				totalPages: () => 5,
				goToPage,
			})

			// Drive a 100ms fake playback clock from 0s to 2.0s
			const timer = setInterval(() => {
				currentTime.value = Math.round((currentTime.value + 0.1) * 10) / 10
			}, 100)

			for (let step = 0; step < 20; step++) {
				vi.advanceTimersByTime(100)
				await nextTick()
			}
			expect(currentPage.value).toBe(3)
			expect(goToPage).toHaveBeenCalledWith(2)
			expect(goToPage).toHaveBeenCalledWith(3)

			// Simulate A-B loop wrap back to 0.6s -> turns back to page 2
			currentTime.value = 0.6
			await nextTick()
			expect(currentPage.value).toBe(2)

			// Disable sync -> crossing 2.5s no longer turns pages
			sync.toggleEnabled()
			expect(sync.enabled.value).toBe(false)
			currentTime.value = 2.8
			await nextTick()
			expect(currentPage.value).toBe(2)

			clearInterval(timer)
		} finally {
			vi.useRealTimers()
		}
	})
})
