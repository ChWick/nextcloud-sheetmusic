import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { Bookmark, SongFile, Voice } from '../../../../src/types/song'
import SongBookmarksCard from '../../../../src/components/song-viewer/SongBookmarksCard.vue'

const voices: Voice[] = [
	{ id: 1, name: 'Soprano' },
]

const scoreFiles: SongFile[] = [
	{ id: 10, path: '/Songs/Demo/soprano.pdf', type: 1, voiceIds: [1] } as SongFile,
]

const bookmarks: Bookmark[] = [
	{
		id: 5,
		name: 'Chorus',
		pageNum: 2,
		endPage: 3,
		filePages: { 10: { pageNum: 2, endPage: 3 } },
	} as unknown as Bookmark,
]

describe('SongBookmarksCard', () => {
	it('shows empty state when no bookmarks exist and emits edit', async () => {
		const wrapper = mount(SongBookmarksCard, {
			props: {
				bookmarks: [],
				playableScoreFiles: scoreFiles,
				voices,
				libraryId: 1,
				canWrite: true,
			},
		})

		expect(wrapper.text()).toContain('No bookmarks defined yet.')
		await wrapper.find('[data-test="hub-bookmarks-edit-button"]').trigger('click')
		expect(wrapper.emitted('edit')).toHaveLength(1)
	})

	it('renders bookmark rows and emits add-to-setlist', async () => {
		const wrapper = mount(SongBookmarksCard, {
			props: {
				bookmarks,
				playableScoreFiles: scoreFiles,
				voices,
				libraryId: 1,
				canWrite: true,
			},
		})

		expect(wrapper.find('[data-test="hub-bookmark-row-5"]').exists()).toBe(true)
		expect(wrapper.text()).toContain('Chorus')

		await wrapper.find('[data-test="hub-bookmark-add-setlist-5"]').trigger('click')
		expect(wrapper.emitted('add-to-setlist')).toEqual([[bookmarks[0]]])
	})

	it('hides card when there are no bookmarks and canWrite is false', () => {
		const wrapper = mount(SongBookmarksCard, {
			props: {
				bookmarks: [],
				playableScoreFiles: scoreFiles,
				voices,
				libraryId: 1,
				canWrite: false,
			},
		})

		expect(wrapper.find('[data-test="hub-bookmarks-card"]').exists()).toBe(false)
	})
})
