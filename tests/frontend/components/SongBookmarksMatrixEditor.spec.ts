import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SongBookmarksMatrixEditor from '../../../src/components/song-editor/SongBookmarksMatrixEditor.vue'
import type { SongFile, Voice } from '../../../src/types/song'

describe('SongBookmarksMatrixEditor.vue', () => {
	const voices: Voice[] = [
		{ id: 1, name: 'Violin 1' },
		{ id: 2, name: 'Cello' },
	]
	const scoreFiles: SongFile[] = [
		{ id: 101, path: '/Songs/Mozart/Violin 1.pdf', category: 'score', pageCount: 9, voiceIds: [1] },
		{ id: 102, path: '/Songs/Mozart/Cello.pdf', category: 'score', pageCount: 6, voiceIds: [2] },
	]

	it('renders empty state and emits a new global bookmark on Add Bookmark click', async () => {
		const wrapper = mount(SongBookmarksMatrixEditor, {
			props: { bookmarks: [], scoreFiles, voices },
		})

		expect(wrapper.find('[data-test="bookmarks-empty-state"]').exists()).toBe(true)
		await wrapper.find('[data-test="add-bookmark-button"]').trigger('click')

		const emitted = wrapper.emitted('update:bookmarks')
		expect(emitted?.[0]?.[0]).toEqual([{ name: '', pageNum: 1, endPage: null, filePages: {} }])
	})

	it('displays all parts simultaneously, highlights unmapped parts, and maps/unmaps inline', async () => {
		const wrapper = mount(SongBookmarksMatrixEditor, {
			props: {
				bookmarks: [
					{
						id: 10,
						name: 'II. Romanze',
						pageNum: 4,
						endPage: 5,
						filePages: {
							'101': { pageNum: 4, endPage: 5 },
						},
					},
				],
				scoreFiles,
				voices,
			},
		})

		expect(wrapper.find('[data-test="bookmark-coverage-0"]').text()).toBe('1/2 mapped')
		expect(wrapper.find('[data-test="bookmark-file-row-0-101"]').text()).toContain('Violin 1')
		expect(wrapper.find('[data-test="bookmark-file-row-0-102"]').text()).toContain('Cello')
		expect(wrapper.find('[data-test="bookmark-unmapped-pill-0-101"]').exists()).toBe(false)
		expect(wrapper.find('[data-test="bookmark-unmapped-pill-0-102"]').text()).toBe('Unmapped')

		// Map Cello start page to 3
		await wrapper.find('[data-test="bookmark-start-0-102"]').setValue('3')
		const afterMap = wrapper.emitted('update:bookmarks')?.[0]?.[0] as any[]
		expect(afterMap[0].filePages['102']).toEqual({ pageNum: 3, endPage: null })

		// Unmap Violin 1 via clear button
		await wrapper.find('[data-test="bookmark-unmap-0-101"]').trigger('click')
		const afterUnmap = wrapper.emitted('update:bookmarks')?.[1]?.[0] as any[]
		expect(afterUnmap[0].filePages['101']).toBeUndefined()
	})

	it('supports renaming and deleting a global bookmark', async () => {
		const wrapper = mount(SongBookmarksMatrixEditor, {
			props: {
				bookmarks: [{ id: 10, name: 'Old', pageNum: 1, filePages: {} }],
				scoreFiles,
				voices,
			},
		})

		await wrapper.find('[data-test="bookmark-name-input-0"]').setValue('I. Allegro')
		expect((wrapper.emitted('update:bookmarks')?.[0]?.[0] as any[])[0].name).toBe('I. Allegro')

		await wrapper.find('[data-test="delete-bookmark-btn-0"]').trigger('click')
		expect(wrapper.emitted('update:bookmarks')?.[1]?.[0]).toEqual([])
	})
})
