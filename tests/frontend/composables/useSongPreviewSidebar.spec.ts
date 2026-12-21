import { ref } from 'vue'
import { describe, expect, it } from 'vitest'
import { useSongPreviewSidebar } from '../../../src/composables/useSongPreviewSidebar'
import type { Song } from '../../../src/types/song'

const sampleSong: Song = {
	id: 10,
	title: 'Beethoven Symphony 5',
	lastModified: 1700000000,
	files: [
		{ id: 1, path: '/Noten/FullScore.pdf', category: 'score' },
		{ id: 2, path: '/Noten/Violin.pdf', category: 'score', voiceIds: [7] },
		{ id: 3, path: '/Noten/Quartet.mid', category: 'audio' },
	],
	bookmarks: [
		{ id: 101, songId: 10, name: 'I. Allegro', pageNum: 1 },
		{
			id: 102,
			songId: 10,
			name: 'II. Andante',
			pageNum: 4,
			filePages: { '2': { pageNum: 5 } },
		},
	],
} as Song

describe('useSongPreviewSidebar', () => {
	it('prefers active voice score file when opening preview and resolves bookmark page & subname', () => {
		const activeVoiceId = ref<number | null>(7)
		const state = useSongPreviewSidebar({ activeVoiceId: () => activeVoiceId.value })

		state.openPreview(sampleSong, { bookmarkId: 102 })

		expect(state.previewSong.value?.id).toBe(10)
		expect(state.previewFile.value?.id).toBe(2)
		expect(state.previewFileUrl.value).toBe('/Noten/Violin.pdf?v=2%401700000000')
		expect(state.previewTargetPage.value).toBe(5)
		expect(state.previewSubname.value).toBe('Beethoven Symphony 5 · II. Andante')
	})

	it('allows switching to another file and falls back to fallbackPage when bookmark is absent', () => {
		const state = useSongPreviewSidebar()

		state.openPreview(sampleSong, { fallbackPage: 3 })
		expect(state.previewFile.value?.id).toBe(1)
		expect(state.previewTargetPage.value).toBe(3)
		expect(state.previewSubname.value).toBe('Beethoven Symphony 5')

		state.selectPreviewFile(3)
		expect(state.previewFile.value?.id).toBe(3)

		state.closePreview()
		expect(state.previewSong.value).toBeNull()
		expect(state.previewFile.value).toBeNull()
		expect(state.previewFileUrl.value).toBe('')
		expect(state.previewTargetPage.value).toBeUndefined()
	})
})
