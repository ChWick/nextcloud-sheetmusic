import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
	createCommandFromPreset,
	resetMidiPresetsCacheForTests,
	useMidiPresets,
} from '../../../src/composables/useMidiPresets'
import type { MidiCommand } from '../../../src/types/song'

const mockOcsGet = vi.fn()
const mockOcsPut = vi.fn()

vi.mock('../../../src/api/ocs', () => ({
	ocsGet: (...args: unknown[]) => mockOcsGet(...args),
	ocsPut: (...args: unknown[]) => mockOcsPut(...args),
}))

describe('useMidiPresets', () => {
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

	it('saves, updates by label, converts to command, and deletes presets with server + localStorage sync', async () => {
		const { presets, savePresetFromCommand, deletePreset } = useMidiPresets()

		const rhodes: MidiCommand = {
			id: 'c1',
			label: 'Nord Rhodes',
			type: 'pc',
			channel: 2,
			data1: 12,
			bankMsb: 1,
			bankLsb: 3,
			trigger: 'on_load',
		}

		const saved = await savePresetFromCommand(rhodes)
		expect(presets.value).toHaveLength(1)
		expect(saved.label).toBe('Nord Rhodes')
		expect(saved.bankMsb).toBe(1)
		expect(saved.bankLsb).toBe(3)
		expect(mockOcsPut).toHaveBeenCalledWith('/api/midi-presets', { presets: [saved] })

		// Saving again with same label (case-insensitive) updates instead of duplicating
		const updated = await savePresetFromCommand({ ...rhodes, label: 'nord rhodes', data1: 15 })
		expect(presets.value).toHaveLength(1)
		expect(updated.id).toBe(saved.id)
		expect(updated.data1).toBe(15)

		// Convert preset into a fresh song command
		const cmd = createCommandFromPreset(updated, 'on_page')
		expect(cmd.id).not.toBe(updated.id)
		expect(cmd.trigger).toBe('on_page')
		expect(cmd.data1).toBe(15)
		expect(cmd.bankMsb).toBe(1)

		// Delete preset
		await deletePreset(updated.id)
		expect(presets.value).toHaveLength(0)
	})
})
