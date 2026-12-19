import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SongMidiCommandsCard from '../../../../src/components/song-viewer/SongMidiCommandsCard.vue'
import type { Song } from '../../../../src/types/song'

const mockApiPost = vi.fn()

vi.mock('../../../../src/api/client', () => ({
	apiPost: (...args: unknown[]) => mockApiPost(...args),
}))

describe('SongMidiCommandsCard', () => {
	beforeEach(() => {
		mockApiPost.mockReset()
	})

	const baseSong = {
		id: 5,
		title: 'Symphony No. 5',
		midiCommands: [],
		files: [],
		voices: [],
	} as unknown as Song

	it('hides card when empty and read-only, shows empty state with Edit when writable', () => {
		const readOnly = mount(SongMidiCommandsCard, {
			props: { song: baseSong, libraryId: 1, canWrite: false },
		})
		expect(readOnly.find('[data-test="hub-midi-card"]').exists()).toBe(false)

		const writable = mount(SongMidiCommandsCard, {
			props: { song: baseSong, libraryId: 1, canWrite: true },
		})
		expect(writable.find('[data-test="hub-midi-card"]').exists()).toBe(true)
		expect(writable.find('[data-test="song-hub-midi-edit-button"]').exists()).toBe(true)
		expect(writable.text()).toContain('No hardware MIDI commands configured yet.')
	})

	it('edits MIDI commands inline, persists via API, and emits updated library data', async () => {
		const updatedPayload = { songs: [{ ...baseSong, midiCommands: [{ id: 'm1', label: 'Patch 1', type: 'pc', channel: 1, data1: 0, trigger: 'on_load' }] }] }
		mockApiPost.mockResolvedValue({ data: { ocs: { data: updatedPayload } } })

		const wrapper = mount(SongMidiCommandsCard, {
			props: { song: baseSong, libraryId: 1, canWrite: true },
		})

		await wrapper.find('[data-test="song-hub-midi-edit-button"]').trigger('click')
		expect(wrapper.find('[data-test="song-midi-commands-editor"]').exists()).toBe(true)

		await wrapper.find('[data-test="add-midi-command-btn"]').trigger('click')
		await wrapper.find('[data-test="midi-command-label-0"]').setValue('Patch 1')
		await wrapper.find('[data-test="song-hub-midi-save-button"]').trigger('click')
		await flushPromises()

		expect(mockApiPost).toHaveBeenCalledTimes(1)
		const [url, body, opts] = mockApiPost.mock.calls[0]
		expect(url).toBe('/api/songs/{id}')
		expect(opts).toEqual({ pathParams: { id: 5 } })
		expect(body.midiCommands).toHaveLength(1)
		expect(body.midiCommands[0].label).toBe('Patch 1')
		expect(wrapper.emitted('updated')?.[0]?.[0]).toEqual(updatedPayload)
		expect(wrapper.find('[data-test="song-midi-commands-editor"]').exists()).toBe(false)
	})
})
