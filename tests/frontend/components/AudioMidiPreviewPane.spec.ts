import { Midi } from '@tonejs/midi'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import AudioMidiPreviewPane from '../../../src/components/file-preview/AudioMidiPreviewPane.vue'

function buildTestMidiBytes(): Uint8Array {
	const midi = new Midi()
	midi.header.setTempo(108)
	const soprano = midi.addTrack()
	soprano.name = 'Soprano'
	soprano.addNote({ midi: 60, time: 0, duration: 0.5 })
	soprano.addNote({ midi: 64, time: 0.5, duration: 0.5 })
	const bass = midi.addTrack()
	bass.name = 'Bass'
	bass.addNote({ midi: 48, time: 0, duration: 1.0 })
	return new Uint8Array(midi.toArray())
}

describe('AudioMidiPreviewPane', () => {
	it('renders MIDI metadata, tracks, mute/solo controls, and speed presets', async () => {
		const bytes = buildTestMidiBytes()
		const wrapper = mount(AudioMidiPreviewPane, {
			props: {
				kind: 'midi',
				filePath: '/dav/Quartet.mid',
				fileName: 'Quartet.mid',
				binaryData: bytes,
				fileSizeBytes: bytes.byteLength,
			},
		})

		expect(wrapper.get('[data-test="audio-midi-preview-pane"]').attributes('data-kind')).toBe('midi')
		expect(wrapper.get('[data-test="midi-bpm-badge"]').text()).toContain('108 BPM')
		expect(wrapper.findAll('[data-test="midi-track-row"]')).toHaveLength(2)
		expect(wrapper.text()).toContain('Soprano')
		expect(wrapper.text()).toContain('Bass')

		// Mute first track
		const firstMuteBtn = wrapper.findAll('[data-test="midi-track-mute"]')[0]
		expect(firstMuteBtn.attributes('aria-pressed')).toBe('false')
		await firstMuteBtn.trigger('click')
		expect(firstMuteBtn.attributes('aria-pressed')).toBe('true')

		// Solo second track
		const secondSoloBtn = wrapper.findAll('[data-test="midi-track-solo"]')[1]
		await secondSoloBtn.trigger('click')
		expect(secondSoloBtn.attributes('aria-pressed')).toBe('true')

		// Change speed to 75%
		const speedBtn = wrapper.get('[data-test="audio-midi-speed-0.75"]')
		await speedBtn.trigger('click')
		expect(speedBtn.attributes('aria-pressed')).toBe('true')
		expect(wrapper.get('[data-test="midi-bpm-badge"]').text()).toContain('81 BPM')

		// Download link points to filePath
		const downloadLink = wrapper.get('[data-test="audio-midi-download-btn"]')
		expect(downloadLink.attributes('href')).toBe('/dav/Quartet.mid')
		expect(downloadLink.attributes('download')).toBe('Quartet.mid')

		wrapper.unmount()
	})

	it('shows an error notice for invalid MIDI bytes', () => {
		const wrapper = mount(AudioMidiPreviewPane, {
			props: {
				kind: 'midi',
				filePath: '/dav/Broken.mid',
				fileName: 'Broken.mid',
				binaryData: new Uint8Array([1, 2, 3, 4]),
			},
		})

		expect(wrapper.find('[data-test="audio-midi-error"]').exists()).toBe(true)
		wrapper.unmount()
	})

	it('renders audio controls with stereo balance toggle and emits openExternal', async () => {
		const wrapper = mount(AudioMidiPreviewPane, {
			props: {
				kind: 'audio',
				filePath: '/dav/BackingTrack.mp3',
				fileName: 'BackingTrack.mp3',
				showExternalButton: true,
			},
		})

		expect(wrapper.get('[data-test="audio-midi-preview-pane"]').attributes('data-kind')).toBe('audio')
		expect(wrapper.text()).toContain('MP3')
		expect(wrapper.find('[data-test="midi-tracks-section"]').exists()).toBe(false)

		const stereoBtn = wrapper.get('[data-test="audio-midi-stereo-btn"]')
		expect(stereoBtn.text()).toContain('L+R')
		await stereoBtn.trigger('click')
		expect(stereoBtn.text()).toContain('L')
		await stereoBtn.trigger('click')
		expect(stereoBtn.text()).toContain('R')
		await stereoBtn.trigger('click')
		expect(stereoBtn.text()).toContain('L+R')

		await wrapper.get('[data-test="audio-midi-external-btn"]').trigger('click')
		expect(wrapper.emitted('openExternal')).toHaveLength(1)

		wrapper.unmount()
	})
})
