import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import SongReferenceLinksCard from '../../../../src/components/song-viewer/SongReferenceLinksCard.vue'
import type { Song } from '../../../../src/types/song'

const sampleSong = {
	id: 42,
	title: 'Moonlight Sonata',
	files: [],
	referenceAudioLinks: [
		{
			id: 'ref-1',
			url: 'https://imslp.org/wiki/Piano_Sonata_No.14',
			provider: 'imslp',
			comment: 'IMSLP Work Page',
		},
	],
} as unknown as Song

describe('SongReferenceLinksCard.vue', () => {
	it('renders Record Take next to Add Link in Other Resources when canWrite is true and emits record-take', async () => {
		const wrapper = mount(SongReferenceLinksCard, {
			props: {
				song: sampleSong,
				libraryId: 3,
				canWrite: true,
			},
		})

		const recordBtn = wrapper.find('[data-test="song-hub-record-button"]')
		const addLinkBtn = wrapper.find('[data-test="reference-audio-add-toggle"]')
		expect(recordBtn.exists()).toBe(true)
		expect(addLinkBtn.exists()).toBe(true)

		await recordBtn.trigger('click')
		expect(wrapper.emitted('record-take')).toHaveLength(1)
	})

	it('hides Record Take and Add Link when canWrite is false', () => {
		const wrapper = mount(SongReferenceLinksCard, {
			props: {
				song: sampleSong,
				libraryId: 3,
				canWrite: false,
			},
		})

		expect(wrapper.find('[data-test="song-hub-record-button"]').exists()).toBe(false)
		expect(wrapper.find('[data-test="reference-audio-add-toggle"]').exists()).toBe(false)
		expect(wrapper.findAll('[data-test="reference-audio-row"]')).toHaveLength(1)
	})
})
