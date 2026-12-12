import { ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { buildVersionedScorePath, useScorePlayerPlaylist } from '../../../src/composables/useScorePlayerPlaylist'
import type { SetlistItem, Song } from '../../../src/types/song'

describe('useScorePlayerPlaylist', () => {
	const songs: Song[] = [
		{
			id: 1,
			title: 'Song One',
			files: [
				{ id: 10, path: '/Music/one-soprano.pdf', pageCount: 4, voiceIds: [1] },
				{ id: 11, path: '/Music/one-alto.pdf', pageCount: 4, voiceIds: [2] },
			],
			bookmarks: [
				{ id: 100, name: 'Chorus', pageNum: 2, endPage: 3 },
			],
		} as unknown as Song,
		{
			id: 2,
			title: 'Song Two',
			files: [
				{ id: 20, path: '/Music/two.pdf', pageCount: 2 },
			],
		} as unknown as Song,
	]

	const items: SetlistItem[] = [
		{ id: 1, songId: 1, songTitle: 'Song One', sortOrder: 0, bookmarkId: 100 },
		{ id: 2, songId: 2, songTitle: 'Song Two', sortOrder: 1 },
	]

	it('resolves current/next songs, file overrides, bookmark bounds, and strip items', () => {
		const currentIndex = ref(0)
		const activeVoiceId = ref<number | null>(null)
		const startAtEnd = ref(false)
		const skipFirstPageOnNextSong = ref(false)
		const jumpTargetPage = ref<number | null>(null)

		const playlist = useScorePlayerPlaylist({
			getItems: () => items,
			getSongs: () => songs,
			getVoices: () => [{ id: 1, name: 'Soprano' }, { id: 2, name: 'Alto' }],
			getSetlistId: () => 5,
			getSetlistFiles: () => [],
			getPreferredFileId: () => undefined,
			currentIndex,
			activeVoiceId,
			startAtEnd,
			skipFirstPageOnNextSong,
			jumpTargetPage,
		})

		expect(playlist.isSingleSongMode.value).toBe(false)
		expect(playlist.currentSongTitle.value).toBe('Song One')
		expect(playlist.hasPrevSong.value).toBe(false)
		expect(playlist.hasNextSong.value).toBe(true)
		expect(playlist.nextSong.value?.id).toBe(2)
		expect(playlist.currentFile.value?.id).toBe(10)
		expect(playlist.setlistStripSongs.value).toHaveLength(2)

		// Manual file override switches active file and resets jumpTargetPage to 1
		playlist.selectScoreFileForCurrentSong(11)
		expect(playlist.currentFile.value?.id).toBe(11)
		expect(jumpTargetPage.value).toBe(1)
		expect(playlist.currentTargetPage.value).toBe(1)

		// Advancing to next song updates prev/next flags
		currentIndex.value = 1
		expect(playlist.currentSongTitle.value).toBe('Song Two')
		expect(playlist.hasPrevSong.value).toBe(true)
		expect(playlist.hasNextSong.value).toBe(false)
		expect(playlist.nextSong.value).toBeNull()
	})

	it('invokes preloadSongAnnotations for adjacent songs and handles empty versioned paths', () => {
		expect(buildVersionedScorePath(null)).toBe('')

		const preloadAnnotations = vi.fn()
		const playlist = useScorePlayerPlaylist({
			getItems: () => items,
			getSongs: () => songs,
			getVoices: () => [],
			getSetlistId: () => 5,
			getSetlistFiles: () => [],
			getPreferredFileId: () => undefined,
			currentIndex: ref(0),
			activeVoiceId: ref(null),
			startAtEnd: ref(false),
			skipFirstPageOnNextSong: ref(false),
			jumpTargetPage: ref(null),
		})

		playlist.preloadAdjacentSongs(preloadAnnotations)
		expect(preloadAnnotations).toHaveBeenCalledWith(songs[1], songs[1].files![0], expect.any(Set))
	})
})
