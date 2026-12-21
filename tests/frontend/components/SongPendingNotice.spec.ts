import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import SongPendingNotice from '../../../src/components/song-editor/SongPendingNotice.vue'
import type { PendingAddition, SongFile } from '../../../src/types/song'

describe('SongPendingNotice (real @nextcloud/vue mount)', () => {
	const mockPendingDelete: SongFile[] = [
		{ id: 10, path: '/files/OldFile.pdf' },
	]

	const mockRemoveFn = vi.fn()
	const mockPendingAddition: PendingAddition[] = [
		{
			key: 'upload-1',
			name: 'NewUpload.pdf',
			hint: 'Upload from this computer',
			remove: mockRemoveFn,
		},
	]

	it('renders nothing when there are no pending deletes or additions', () => {
		const wrapper = mount(SongPendingNotice, {
			props: {
				pendingDeleteFiles: [],
				pendingAdditions: [],
				saveActionLabel: 'Save and Close',
			},
		})

		expect(wrapper.html()).toBe('<!--v-if-->')
	})

	it('renders pending deletion warning and handles real NcButton restore click', async () => {
		const wrapper = mount(SongPendingNotice, {
			props: {
				pendingDeleteFiles: mockPendingDelete,
				pendingAdditions: [],
				saveActionLabel: 'Save and Close',
			},
		})

		expect(wrapper.text()).toContain('OldFile.pdf')
		expect(wrapper.text()).toContain('1 file(s) marked for removal')

		await wrapper.find('button').trigger('click')

		expect(wrapper.emitted('restoreDelete')).toBeTruthy()
		expect(wrapper.emitted('restoreDelete')![0]).toEqual([mockPendingDelete[0]])
	})

	it('renders pending additions notice and handles real NcButton remove click', async () => {
		const wrapper = mount(SongPendingNotice, {
			props: {
				pendingDeleteFiles: [],
				pendingAdditions: mockPendingAddition,
				saveActionLabel: 'Create song',
			},
		})

		expect(wrapper.text()).toContain('NewUpload.pdf')
		expect(wrapper.text()).toContain('Upload from this computer')

		await wrapper.find('button').trigger('click')

		expect(wrapper.emitted('removeAddition')).toBeTruthy()
	})
})
