import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { SongFile } from '../../../../src/types/song'
import SongBookmarksSidebar from '../../../../src/components/song-viewer/SongBookmarksSidebar.vue'
import type { DraftBookmark } from '../../../../src/components/song-viewer/useSongBookmarksEditor'

const activeFile = { id: 10, path: '/Songs/Demo/score.pdf', type: 1 } as SongFile

const sampleBookmarks: DraftBookmark[] = [
	{
		localId: 'bm-1',
		name: 'Intro',
		pageNum: 1,
		endPage: 2,
		filePages: {
			10: { pageNum: 1, endPage: 2 },
		},
	},
	{
		localId: 'bm-2',
		name: 'Chorus',
		pageNum: 3,
		endPage: null,
		filePages: {},
	},
]

describe('SongBookmarksSidebar', () => {
	it('renders empty state when there are no bookmarks and emits add-bookmark', async () => {
		const wrapper = mount(SongBookmarksSidebar, {
			props: {
				draftBookmarks: [],
				selectedBookmarkIndex: -1,
				activeFile,
				totalPages: 6,
				pdfFilesCount: 1,
				canWrite: true,
				getBookmarkCoverageCount: () => 0,
			},
		})

		expect(wrapper.find('[data-test="bm-dialog-empty"]').exists()).toBe(true)
		await wrapper.find('[data-test="bm-dialog-add"]').trigger('click')
		expect(wrapper.emitted('add-bookmark')).toHaveLength(1)
	})

	it('renders mapped and unmapped bookmarks and emits edit events', async () => {
		const wrapper = mount(SongBookmarksSidebar, {
			props: {
				draftBookmarks: sampleBookmarks,
				selectedBookmarkIndex: 0,
				activeFile,
				totalPages: 6,
				pdfFilesCount: 2,
				canWrite: true,
				getBookmarkCoverageCount: (bm) => Object.keys(bm.filePages).length,
			},
		})

		expect(wrapper.find('[data-test="bm-dialog-start-0"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="bm-dialog-unmapped-1"]').exists()).toBe(true)
		expect(wrapper.text()).toContain('1/2 voices mapped')

		await wrapper.find('[data-test="bm-dialog-bookmark-1"]').trigger('click')
		expect(wrapper.emitted('select-bookmark')).toEqual([[1]])

		const nameInput = wrapper.find('[data-test="bm-dialog-name-0"]')
		await nameInput.setValue('Verse 1')
		expect(wrapper.emitted('update-name')).toEqual([[0, 'Verse 1']])

		await wrapper.find('[data-test="bm-dialog-unmap-0"]').trigger('click')
		expect(wrapper.emitted('unmap-bookmark')).toEqual([[0]])

		await wrapper.find('[data-test="bm-dialog-delete-1"]').trigger('click')
		expect(wrapper.emitted('delete-bookmark')).toEqual([[1]])
	})
})
