import { defineComponent } from 'vue'
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MidiCommand } from '../../../src/types/song'
import { useWebMidi } from '../../../src/composables/useWebMidi'

interface MockMidiInput {
	id: string
	name: string
	onmidimessage: ((ev: { data: Uint8Array }) => void) | null
}

interface MockMidiOutput {
	id: string
	name: string
	send: ReturnType<typeof vi.fn>
}

function installMockMidiAccess() {
	const input1: MockMidiInput = { id: 'in-1', name: 'Virtual Pedal', onmidimessage: null }
	const output1: MockMidiOutput = { id: 'out-1', name: 'Virtual Synth', send: vi.fn() }
	const output2: MockMidiOutput = { id: 'out-2', name: 'Virtual Rig', send: vi.fn() }

	const inputs = new Map<string, MockMidiInput>([[input1.id, input1]])
	const outputs = new Map<string, MockMidiOutput>([
		[output1.id, output1],
		[output2.id, output2],
	])

	const access = {
		inputs,
		outputs,
		onstatechange: null as (() => void) | null,
	}

	const requestMIDIAccess = vi.fn(async () => access)
	Object.defineProperty(navigator, 'requestMIDIAccess', {
		configurable: true,
		writable: true,
		value: requestMIDIAccess,
	})

	return {
		access,
		input1,
		output1,
		output2,
		requestMIDIAccess,
		emitIncoming(bytes: number[]) {
			input1.onmidimessage?.({ data: new Uint8Array(bytes) })
		},
	}
}

describe('useWebMidi', () => {
	afterEach(() => {
		// @ts-expect-error test cleanup
		delete navigator.requestMIDIAccess
	})

	it('connects, discovers ports, supports MIDI learn, and dispatches incoming triggers', async () => {
		const mock = installMockMidiAccess()
		const onTrigger = vi.fn()
		let midi!: ReturnType<typeof useWebMidi>

		const Host = defineComponent({
			setup() {
				midi = useWebMidi({ onTrigger })
				return () => null
			},
		})
		const wrapper = mount(Host)

		expect(midi.isSupported.value).toBe(true)
		expect(await midi.connect()).toBe(true)
		expect(midi.isConnected.value).toBe(true)
		expect(midi.inputPorts.value).toEqual([{ id: 'in-1', name: 'Virtual Pedal' }])
		expect(midi.outputPorts.value).toEqual([
			{ id: 'out-1', name: 'Virtual Synth' },
			{ id: 'out-2', name: 'Virtual Rig' },
		])

		// MIDI Learn captures the next trigger without firing onTrigger
		const onLearned = vi.fn()
		midi.startLearn('midiNextTrigger', onLearned)
		expect(midi.learningSlot.value).toBe('midiNextTrigger')
		mock.emitIncoming([0xb0, 64, 127])
		expect(onLearned).toHaveBeenCalledWith('cc:1:64')
		expect(midi.learningSlot.value).toBeNull()
		expect(onTrigger).not.toHaveBeenCalled()

		// Subsequent incoming messages fire onTrigger
		mock.emitIncoming([0xc0, 3])
		expect(onTrigger).toHaveBeenCalledWith('pc:1:3')

		wrapper.unmount()
		expect(mock.input1.onmidimessage).toBeNull()
	})

	it('routes outgoing commands to all outputs or a selected output port and filters page-turn commands', async () => {
		const mock = installMockMidiAccess()
		let midi!: ReturnType<typeof useWebMidi>

		const Host = defineComponent({
			setup() {
				midi = useWebMidi()
				return () => null
			},
		})
		const wrapper = mount(Host)
		await midi.connect()

		const commands: MidiCommand[] = [
			{ id: 'load', label: 'Load', type: 'pc', channel: 1, data1: 5, bankMsb: 0, bankLsb: 2, trigger: 'on_load' },
			{ id: 'page-2', label: 'Solo', type: 'cc', channel: 1, data1: 7, data2: 120, trigger: 'on_page', pageNum: 2 },
			{ id: 'page-any', label: 'Step', type: 'note', channel: 1, data1: 60, data2: 100, trigger: 'on_page', pageNum: null },
		]

		// Default: sends to all output ports
		expect(midi.sendSongLoadCommands(commands)).toBe(1)
		expect(mock.output1.send).toHaveBeenCalledWith([0xb0, 0x00, 0])
		expect(mock.output1.send).toHaveBeenCalledWith([0xb0, 0x20, 2])
		expect(mock.output1.send).toHaveBeenCalledWith([0xc0, 5])
		expect(mock.output2.send).toHaveBeenCalledWith([0xc0, 5])

		// Restrict to output2 only
		mock.output1.send.mockClear()
		mock.output2.send.mockClear()
		midi.selectedOutputId.value = 'out-2'

		expect(midi.sendPageTurnCommands(commands, 2)).toBe(2)
		expect(mock.output1.send).not.toHaveBeenCalled()
		expect(mock.output2.send).toHaveBeenCalledWith([0xb0, 7, 120])
		expect(mock.output2.send).toHaveBeenCalledWith([0x90, 60, 100])

		// Page 3 only fires the page-any command
		mock.output2.send.mockClear()
		expect(midi.sendPageTurnCommands(commands, 3)).toBe(1)
		expect(mock.output2.send).toHaveBeenCalledTimes(1)
		expect(mock.output2.send).toHaveBeenCalledWith([0x90, 60, 100])

		wrapper.unmount()
	})

	it('learns full Bank MSB + Bank LSB + Program Change sequences via startLearnCommand', async () => {
		const mock = installMockMidiAccess()
		let midi!: ReturnType<typeof useWebMidi>

		const Host = defineComponent({
			setup() {
				midi = useWebMidi()
				return () => null
			},
		})
		const wrapper = mount(Host)
		await midi.connect()

		const onLearned = vi.fn()
		midi.startLearnCommand('cmd-1', onLearned)
		expect(midi.learningSlot.value).toBe('cmd-1')

		// Send Bank MSB (CC 0 = 1), Bank LSB (CC 32 = 3), then Program Change 12 on Ch 2
		mock.emitIncoming([0xb1, 0x00, 1])
		expect(onLearned).not.toHaveBeenCalled()
		mock.emitIncoming([0xb1, 0x20, 3])
		expect(onLearned).not.toHaveBeenCalled()
		mock.emitIncoming([0xc1, 12])

		expect(onLearned).toHaveBeenCalledWith({
			type: 'pc',
			channel: 2,
			data1: 12,
			bankMsb: 1,
			bankLsb: 3,
		})
		expect(midi.learningSlot.value).toBeNull()

		wrapper.unmount()
	})
})
