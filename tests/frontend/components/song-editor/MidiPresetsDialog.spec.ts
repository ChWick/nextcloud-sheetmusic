import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import MidiPresetsDialog from '../../../../src/components/song-editor/MidiPresetsDialog.vue'
import { resetMidiPresetsCacheForTests, useMidiPresets } from '../../../../src/composables/useMidiPresets'

const mockOcsGet = vi.fn()
const mockOcsPut = vi.fn()

vi.mock('../../../../src/api/ocs', () => ({
	ocsGet: (...args: unknown[]) => mockOcsGet(...args),
	ocsPut: (...args: unknown[]) => mockOcsPut(...args),
}))

describe('MidiPresetsDialog', () => {
	beforeEach(() => {
		window.localStorage.clear()
		resetMidiPresetsCacheForTests()
		mockOcsGet.mockReset()
		mockOcsPut.mockReset()
		mockOcsGet.mockResolvedValue({ presets: [] })
		mockOcsPut.mockImplementation(async (_url: string, body: { presets: unknown[] }) => ({
			presets: body.presets,
		}))
	})

	it('views, edits, and saves existing presets using SongMidiCommandCard in presetMode', async () => {
		const store = useMidiPresets()
		await store.savePresetFromCommand({
			id: 'c1',
			label: 'Rhodes Patch',
			type: 'pc',
			channel: 2,
			data1: 12,
			bankMsb: 1,
			bankLsb: 3,
			trigger: 'on_load',
		})

		const wrapper = mount(MidiPresetsDialog, {
			props: { open: true },
			global: { stubs: { teleport: true } },
		})

		expect(wrapper.find('[data-test="midi-presets-dialog"]').exists()).toBe(true)
		expect(wrapper.text()).toContain('Rhodes Patch')
		expect(wrapper.text()).toContain('Ch 2 · PC 12 (Bank 1/3)')

		// Expand preset row -> Trigger & Save-as-Preset are hidden in presetMode
		await wrapper.find('[data-test="midi-command-toggle-0"]').trigger('click')
		expect(wrapper.find('[data-test="midi-command-trigger-0"]').exists()).toBe(false)
		expect(wrapper.find('[data-test="midi-command-save-preset-0"]').exists()).toBe(false)

		// Rename and update program number, then save
		await wrapper.find('[data-test="midi-command-label-0"]').setValue('Nord Rhodes')
		await wrapper.find('[data-test="midi-command-data1-0"]').setValue('15')
		await wrapper.find('[data-test="midi-presets-save-btn"]').trigger('click')
		await flushPromises()

		expect(store.presets.value).toHaveLength(1)
		expect(store.presets.value[0]).toMatchObject({
			label: 'Nord Rhodes',
			channel: 2,
			data1: 15,
			bankMsb: 1,
			bankLsb: 3,
		})
		expect(wrapper.emitted('close')).toBeTruthy()
	})
})
