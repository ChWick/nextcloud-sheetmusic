import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import MidiTrackMixerList from '../../../src/components/file-preview/MidiTrackMixerList.vue'
import type { MidiTrackChannelState } from '../../../src/utils/midi-player-engine'

const channels: MidiTrackChannelState[] = [
	{
		id: 'midi-track-0',
		trackIndex: 0,
		name: 'Soprano',
		instrumentName: 'Choir Aahs',
		midiChannel: 1,
		isPercussion: false,
		noteCount: 42,
		matchedVoiceId: null,
		volume: 1.0,
		muted: false,
		solo: false,
	},
	{
		id: 'midi-track-1',
		trackIndex: 1,
		name: 'Bass',
		instrumentName: 'Acoustic Bass',
		midiChannel: 2,
		isPercussion: false,
		noteCount: 28,
		matchedVoiceId: null,
		volume: 0.8,
		muted: true,
		solo: false,
	},
]

describe('MidiTrackMixerList', () => {
	it('renders track rows and emits mute, solo, and volume events', async () => {
		const wrapper = mount(MidiTrackMixerList, {
			props: { channels },
		})

		expect(wrapper.findAll('[data-test="midi-track-row"]')).toHaveLength(2)
		expect(wrapper.text()).toContain('Soprano')
		expect(wrapper.text()).toContain('Choir Aahs')

		await wrapper.findAll('[data-test="midi-track-mute"]')[0].trigger('click')
		expect(wrapper.emitted('toggleMute')).toEqual([['midi-track-0']])

		await wrapper.findAll('[data-test="midi-track-solo"]')[1].trigger('click')
		expect(wrapper.emitted('toggleSolo')).toEqual([['midi-track-1']])

		const slider = wrapper.findAll('[data-test="midi-track-volume"]')[0]
		await slider.setValue('1.25')
		expect(wrapper.emitted('changeVolume')?.[0]).toEqual(['midi-track-0', 1.25])
	})

	it('renders nothing when channels list is empty', () => {
		const wrapper = mount(MidiTrackMixerList, {
			props: { channels: [] },
		})
		expect(wrapper.find('[data-test="midi-tracks-section"]').exists()).toBe(false)
	})
})
