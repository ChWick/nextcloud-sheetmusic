import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import VoiceMixerPopover from '../../../src/components/player/VoiceMixerPopover.vue'
import { encodeMidiCommandBytes, filterApplicableMidiCommands, parseIncomingMidiTrigger } from '../../../src/utils/web-midi'
import { resolveMidiTriggerAction, validateStageInputMapping } from '../../../src/utils/stage-input-mapping'
import type { MidiCommand } from '../../../src/types/song'

describe('VoiceMixerPopover & Hardware Web MIDI helpers', () => {
	it('renders Play-Along mute, L/R karaoke pan presets, and per-track M/S controls', async () => {
		const wrapper = mount(VoiceMixerPopover, {
			props: {
				sources: [
					{ key: 'stems', label: 'Multi-Stem Mix (2)', kind: 'stems' },
					{ key: '2', label: 'backing.mp3', kind: 'audio' },
				],
				selectedSourceKey: 'stems',
				engineKind: 'audio',
				channels: [
					{ id: 'stem-1', label: 'soprano.mp3', voiceIds: [1], volume: 1.0, muted: false, solo: false },
					{ id: 'stem-2', label: 'alto.mp3', voiceIds: [2], volume: 0.8, muted: false, solo: false },
				],
				stereoBalance: 0,
				activeVoiceId: 2,
				activeVoiceName: 'Alto',
				playAlongMuteMyVoice: false,
				voices: [{ id: 1, name: 'Soprano' }, { id: 2, name: 'Alto' }],
				canWrite: true,
			},
		})

		await wrapper.find('[data-test="mixer-play-along-mute"]').trigger('click')
		expect(wrapper.emitted('togglePlayAlongMuteMyVoice')).toHaveLength(1)

		await wrapper.find('[data-test="mixer-pan-left"]').trigger('click')
		expect(wrapper.emitted('update:stereoBalance')?.[0]).toEqual([-1])

		await wrapper.find('[data-test="mixer-mute-stem-1"]').trigger('click')
		expect(wrapper.emitted('toggleChannelMute')?.[0]).toEqual(['stem-1'])

		await wrapper.find('[data-test="mixer-solo-stem-2"]').trigger('click')
		expect(wrapper.emitted('toggleChannelSolo')?.[0]).toEqual(['stem-2'])

		await wrapper.find('[data-test="mixer-source-select"]').setValue('2')
		expect(wrapper.emitted('selectSource')?.[0]).toEqual(['2'])
	})

	it('parses incoming MIDI trigger packets and resolves stage actions', () => {
		expect(parseIncomingMidiTrigger([0xb0, 64, 127])).toBe('cc:1:64')
		expect(parseIncomingMidiTrigger([0xb0, 64, 0])).toBeNull() // CC release ignored
		expect(parseIncomingMidiTrigger([0x92, 60, 90])).toBe('note:3:60')
		expect(parseIncomingMidiTrigger([0xc1, 12])).toBe('pc:2:12')

		const mapping = validateStageInputMapping({
			midiNextTrigger: 'cc:1:64',
			midiPlaybackTrigger: 'note:3:60',
		})
		expect(resolveMidiTriggerAction('cc:1:64', mapping)).toBe('next-page')
		expect(resolveMidiTriggerAction('note:3:60', mapping)).toBe('toggle-playback')
	})

	it('encodes outgoing Song MidiCommands and filters by Global vs Voice/File scope', () => {
		const commands: MidiCommand[] = [
			{ id: 'c1', label: 'Global Patch', type: 'pc', channel: 1, data1: 5, bankMsb: 0, bankLsb: 32, trigger: 'on_load' },
			{ id: 'c2', label: 'Alto Synth', type: 'cc', channel: 2, data1: 7, data2: 100, trigger: 'on_load', voiceId: 2 },
			{ id: 'c3', label: 'Manual Cue', type: 'note', channel: 1, data1: 60, data2: 127, trigger: 'manual' },
		]

		expect(encodeMidiCommandBytes(commands[0])).toEqual([[0xb0, 0x00, 0], [0xb0, 0x20, 32], [0xc0, 5]])
		expect(encodeMidiCommandBytes(commands[1])).toEqual([[0xb1, 7, 100]])

		expect(filterApplicableMidiCommands(commands, 2, null, 'on_load').map((c) => c.id)).toEqual(['c1', 'c2'])
		expect(filterApplicableMidiCommands(commands, 1, null, 'on_load').map((c) => c.id)).toEqual(['c1'])
		expect(filterApplicableMidiCommands(commands, 1, null, 'manual').map((c) => c.id)).toEqual(['c3'])
	})
})
