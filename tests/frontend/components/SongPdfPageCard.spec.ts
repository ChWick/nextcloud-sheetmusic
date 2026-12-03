import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import SongPdfPageCard from '../../../src/components/song-pdf/SongPdfPageCard.vue'

describe('SongPdfPageCard range & overlay presentation', () => {
	it('renders floating Start/End range bar, bookmark name pill, and floating page badge in bookmarks mode without footer', () => {
		const wrapper = mount(SongPdfPageCard, {
			props: {
				pageNum: 2,
				totalPages: 6,
				activeMode: 'bookmarks',
				isSelected: true,
				rangeRole: 'start',
				pageBookmarks: [{ id: 'bm-1', name: 'II. Andante Cantabile', index: 1 }],
			},
		})

		expect(wrapper.find('[data-test="page-range-bar-2"]').text()).toContain('Start')
		expect(wrapper.find('[data-test="card-page-num-overlay"]').text()).toContain('p. 2')
		expect(wrapper.text()).toContain('II. Andante Cantabile')
		expect(wrapper.findComponent({ name: 'SongPdfCardActions' }).exists()).toBe(false)
	})

	it('renders card footer with actions in rotate mode', () => {
		const wrapper = mount(SongPdfPageCard, {
			props: {
				pageNum: 1,
				totalPages: 4,
				activeMode: 'rotate',
			},
		})

		expect(wrapper.find('[data-test="card-page-num-overlay"]').exists()).toBe(false)
		expect(wrapper.findComponent({ name: 'SongPdfCardActions' }).exists()).toBe(true)
	})
})
