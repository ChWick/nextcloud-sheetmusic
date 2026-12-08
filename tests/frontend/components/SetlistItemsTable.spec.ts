import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import SetlistItemsTable from '../../../src/components/setlists/SetlistItemsTable.vue'
import type { SetlistItem } from '../../../src/types/song'

const items: SetlistItem[] = [
	{ id: 101, setlistId: 10, songId: 1, songTitle: 'Prelude', position: 0 },
	{ id: 102, setlistId: 10, songId: 2, songTitle: 'Fugue', position: 1 },
	{ id: 103, setlistId: 10, songId: 3, songTitle: 'Finale', position: 2 },
]

describe('SetlistItemsTable drag-and-drop reordering', () => {
	it('renders draggable rows with drag handles and emits move on drag-and-drop', async () => {
		const wrapper = mount(SetlistItemsTable, {
			props: {
				items,
				isLoading: false,
				canWrite: true,
			},
		})

		const rows = wrapper.findAll('[data-test="setlist-item-row"]')
		expect(rows).toHaveLength(3)
		expect(rows[0].attributes('draggable')).toBe('true')
		expect(wrapper.findAll('[data-test="setlist-item-drag-handle"]')).toHaveLength(3)
		expect(rows[0].findAll('td')[0].find('[data-test="setlist-item-drag-handle"]').exists()).toBe(true)
		expect(rows[0].findAll('td')[1].text().trim()).toBe('1')

		await rows[0].trigger('dragstart')
		await rows[2].trigger('dragover', { clientY: 10 })
		await rows[2].trigger('drop')

		expect(wrapper.emitted('move')).toEqual([[0, 2]])
	})

	it('disables drag-and-drop when canWrite is false', () => {
		const wrapper = mount(SetlistItemsTable, {
			props: {
				items,
				isLoading: false,
				canWrite: false,
			},
		})

		const rows = wrapper.findAll('[data-test="setlist-item-row"]')
		expect(rows[0].attributes('draggable')).toBe('false')
		expect(wrapper.findAll('[data-test="setlist-item-drag-handle"]')).toHaveLength(0)
		// Play from this song remains available for read-only users
		expect(wrapper.findAll('[data-test="setlist-item-play-btn"]')).toHaveLength(3)
	})

	it('emits play-from with item and index when clicking Play from this song', async () => {
		const wrapper = mount(SetlistItemsTable, {
			props: {
				items,
				isLoading: false,
				canWrite: true,
			},
		})

		const playBtns = wrapper.findAll('[data-test="setlist-item-play-btn"]')
		expect(playBtns).toHaveLength(3)
		await playBtns[1].trigger('click')

		expect(wrapper.emitted('play-from')).toEqual([[items[1], 1]])
	})
})
