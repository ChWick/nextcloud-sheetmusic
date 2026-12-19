import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import SongMidiCommandsEditor from '../../../../src/components/song-editor/SongMidiCommandsEditor.vue'
import type { MidiCommand } from '../../../../src/types/song'

function installMockMidi() {
	const input = {
		id: 'in-1',
		name: 'Test Pedal',
		onmidimessage: null as ((ev: { data: Uint8Array }) => void) | null,
	}
	const output = {
		id: 'out-1',
		name: 'Test Synth',
		send: vi.fn(),
	}
	Object.defineProperty(navigator, 'requestMIDIAccess', {
		configurable: true,
		writable: true,
		value: vi.fn(async () => ({
			inputs: new Map([[input.id, input]]),
			outputs: new Map([[output.id, output]]),
			onstatechange: null,
		})),
	})
	return { input, output }
}

describe('SongMidiCommandsEditor', () => {
	afterEach(() => {
		// @ts-expect-error test cleanup
		delete navigator.requestMIDIAccess
	})

	it('renders existing commands collapsed as compact summaries and expands on toggle', async () => {
		const cmd: MidiCommand = {
			id: 'c1',
			label: 'Rhodes Patch',
			type: 'pc',
			channel: 2,
			data1: 12,
			bankMsb: 1,
			bankLsb: 3,
			trigger: 'on_load',
		}
		const wrapper = mount(SongMidiCommandsEditor, {
			props: { modelValue: [cmd] },
		})

		expect(wrapper.text()).toContain('Rhodes Patch')
		expect(wrapper.text()).toContain('Ch 2 · PC 12 (Bank 1/3)')
		expect(wrapper.find('[data-test="midi-command-label-0"]').exists()).toBe(false)

		await wrapper.find('[data-test="midi-command-toggle-0"]').trigger('click')
		expect(wrapper.find('[data-test="midi-command-label-0"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="midi-command-advanced-0"]').text()).toContain('Bank 1/3')
		expect(wrapper.find('[data-test="midi-command-msb-0"]').exists()).toBe(false)

		await wrapper.find('[data-test="midi-command-advanced-0"]').trigger('click')
		expect(wrapper.find('[data-test="midi-command-msb-0"]').exists()).toBe(true)
	})

	it('learns incoming MIDI Bank+PC sequence and sends Test MIDI packets', async () => {
		const { input, output } = installMockMidi()
		const cmd: MidiCommand = {
			id: 'c1',
			label: 'Lead',
			type: 'pc',
			channel: 1,
			data1: 0,
			trigger: 'on_load',
		}
		const wrapper = mount(SongMidiCommandsEditor, {
			props: { modelValue: [cmd] },
		})

		// Expand and click Learn
		await wrapper.find('[data-test="midi-command-toggle-0"]').trigger('click')
		await wrapper.find('[data-test="midi-command-learn-0"]').trigger('click')
		await flushPromises()

		input.onmidimessage?.({ data: new Uint8Array([0xb2, 0x00, 4]) })
		input.onmidimessage?.({ data: new Uint8Array([0xb2, 0x20, 7]) })
		input.onmidimessage?.({ data: new Uint8Array([0xc2, 19]) })

		const updates = wrapper.emitted('update:modelValue')
		expect(updates).toBeTruthy()
		const learned = (updates![0][0] as MidiCommand[])[0]
		expect(learned).toMatchObject({
			type: 'pc',
			channel: 3,
			data1: 19,
			bankMsb: 4,
			bankLsb: 7,
		})

		// Update prop to learned command and click Test
		await wrapper.setProps({ modelValue: [learned] })
		await wrapper.find('[data-test="midi-command-test-0"]').trigger('click')
		await flushPromises()

		expect(output.send).toHaveBeenCalledWith([0xb2, 0x00, 4])
		expect(output.send).toHaveBeenCalledWith([0xb2, 0x20, 7])
		expect(output.send).toHaveBeenCalledWith([0xc2, 19])
	})

	it('adds a new command auto-expanded and deletes commands cleanly', async () => {
		const wrapper = mount(SongMidiCommandsEditor, {
			props: { modelValue: [] },
		})

		expect(wrapper.text()).toContain('No hardware MIDI commands configured.')
		await wrapper.find('[data-test="add-midi-command-btn"]').trigger('click')
		const added = wrapper.emitted('update:modelValue')![0][0] as MidiCommand[]
		expect(added).toHaveLength(1)

		await wrapper.setProps({ modelValue: added })
		// Newly added command is auto-expanded
		expect(wrapper.find('[data-test="midi-command-label-0"]').exists()).toBe(true)

		await wrapper.find('[data-test="midi-command-delete-0"]').trigger('click')
		const afterDelete = wrapper.emitted('update:modelValue')![1][0] as MidiCommand[]
		expect(afterDelete).toHaveLength(0)
	})
})
