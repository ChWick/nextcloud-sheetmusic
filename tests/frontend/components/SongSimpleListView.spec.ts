import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import SongSimpleListView from '../../../src/components/songs/SongSimpleListView.vue'
import SongInlineEditableCell from '../../../src/components/songs/SongInlineEditableCell.vue'
import { setTouchPrimaryForTest } from '../../../src/utils/touch-device'
import type { Song } from '../../../src/types/song'

vi.mock('@nextcloud/l10n', () => ({
	translate: (_app: string, text: string) => text,
	getLanguage: () => 'en',
	isRTL: () => false,
}))

describe('SongSimpleListView.vue', () => {
	const songs: Song[] = [
		{
			id: 1,
			title: 'List Song Title',
			composers: [{ id: 10, name: 'Chopin' }],
			books: [{ id: 100, title: 'Nocturnes' }],
		},
	]

	it('renders list items with song metadata and action buttons', () => {
		const wrapper = mount(SongSimpleListView, {
			props: { songs },
		})

		expect(wrapper.text()).toContain('List Song Title')
		expect(wrapper.text()).toContain('Chopin')
		expect(wrapper.text()).toContain('Nocturnes')
	})

	it('emits view-song and edit-song events', async () => {
		const wrapper = mount(SongSimpleListView, {
			props: { songs },
		})

		// Row click does nothing outside selection mode
		const row = wrapper.find('li')
		await row.trigger('click')
		expect(wrapper.emitted('view-song')).toBeUndefined()

		// Preview button emits preview-song; Open button emits view-song
		await wrapper.find('[data-test="song-row-preview-button"]').trigger('click')
		expect(wrapper.emitted('preview-song')?.[0]).toEqual([songs[0]])

		await wrapper.find('[data-test="song-row-open-button"]').trigger('click')
		expect(wrapper.emitted('view-song')?.[0]).toEqual([songs[0]])
	})

	it('emits filter-entity when metadata chip is clicked and applies active class', async () => {
		const isFilteredMock = vi.fn((type: string, id: number) => type === 'composers' && id === 10)
		const wrapper = mount(SongSimpleListView, {
			props: { songs, isFiltered: isFilteredMock },
		})

		const chopinBtn = wrapper.findAll('button').find((btn) => btn.text() === 'Chopin')
		expect(chopinBtn?.classes().some((c) => c.includes('activeChip'))).toBe(true)

		await chopinBtn?.trigger('click')
		expect(wrapper.emitted('filter-entity')?.[0]).toEqual(['composers', { id: 10, name: 'Chopin' }])
	})

	it('skips mounting SongInlineEditableCell on touch-primary devices', () => {
		setTouchPrimaryForTest(true)
		try {
			const wrapper = mount(SongSimpleListView, {
				props: { songs },
			})
			expect(wrapper.findAllComponents(SongInlineEditableCell)).toHaveLength(0)
			expect(wrapper.text()).toContain('List Song Title')
		} finally {
			setTouchPrimaryForTest(false)
		}
	})
})
