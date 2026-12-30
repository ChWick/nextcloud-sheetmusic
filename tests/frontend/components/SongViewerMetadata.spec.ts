import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import SongViewerMetadata from '../../../src/components/song-viewer/SongViewerMetadata.vue'
import type { Song } from '../../../src/types/song'

vi.mock('@nextcloud/l10n', () => ({
	translate: (_app: string, text: string, vars?: Record<string, string>) =>
		vars ? text.replace(/\{(\w+)\}/g, (_m, k) => vars[k] ?? '') : text,
	getLanguage: () => 'en',
	isRTL: () => false,
}))

describe('SongViewerMetadata.vue', () => {
	const song: Song = {
		id: 42,
		title: 'Gute Nacht',
		composers: [{ id: 1, name: 'Franz Schubert' }],
		works: [{
			id: 10,
			name: 'Winterreise',
			workType: 'song_cycle',
			opus: 'Op. 89',
			catalogNumber: 'D. 911',
			partNumber: 'No. 1',
		}],
		books: [{
			id: 20,
			title: 'Schubert Lieder Band 1',
			songNumber: '12',
			publisher: 'Edition Peters',
			edition: 'High Voice',
		}],
		tags: [{ id: 30, name: 'Recital' }],
		opus: '',
		catalogNumber: '',
		publisher: '',
	}

	it('renders clickable filter chips with Work & Book detail badges and inherited scalars', async () => {
		const wrapper = mount(SongViewerMetadata, {
			props: { song },
		})

		const workChip = wrapper.find('[data-test="meta-chip-works-10"]')
		expect(workChip.exists()).toBe(true)
		expect(workChip.text()).toContain('Winterreise (No. 1)')
		expect(wrapper.find('[data-test="meta-badge-works-10"]').text()).toBe('Song Cycle · Op. 89 · D. 911')

		const bookChip = wrapper.find('[data-test="meta-chip-books-20"]')
		expect(bookChip.exists()).toBe(true)
		expect(bookChip.text()).toContain('Schubert Lieder Band 1 (12)')
		expect(wrapper.find('[data-test="meta-badge-books-20"]').text()).toBe('Edition Peters · High Voice')

		// Clicking chips emits filter-entity with entityType and entityId
		await workChip.trigger('click')
		await wrapper.find('[data-test="meta-chip-composers-1"]').trigger('click')
		await wrapper.find('[data-test="meta-chip-tags-30"]').trigger('click')

		expect(wrapper.emitted('filter-entity')).toEqual([
			['works', 10],
			['composers', 1],
			['tags', 30],
		])

		// Inherited scalar values (Opus, Catalog No., Publisher) are shown
		expect(wrapper.text()).toContain('Op. 89')
		expect(wrapper.text()).toContain('D. 911')
		expect(wrapper.text()).toContain('Edition Peters')
	})

	it('renders formatted main & secondary keys with accidental badges and a play-tonic button', () => {
		const keyedSong: Song = {
			...song,
			keys: [
				{ id: 40, name: 'Dm', accidentals: -1, mode: 'minor', isPrimary: true },
				{ id: 41, name: 'D', accidentals: 2, mode: 'major', isPrimary: false },
			],
		}
		const wrapper = mount(SongViewerMetadata, {
			props: { song: keyedSong },
		})

		expect(wrapper.find('[data-test="meta-chip-keys-40"]').text()).toContain('Dm')
		expect(wrapper.find('[data-test="meta-badge-keys-40"]').text()).toBe('1♭')
		expect(wrapper.find('[data-test="meta-chip-keys-41"]').text()).toContain('D')
		expect(wrapper.find('[data-test="meta-badge-keys-41"]').text()).toBe('2♯ · secondary')
		expect(wrapper.find('[data-test="play-key-tonic-btn"]').exists()).toBe(true)
	})
})
