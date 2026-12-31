import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SongViewHeaderButtons from '../../../src/components/songs/SongViewHeaderButtons.vue'
import type { Song } from '../../../src/types/song'

const mountOptions = {
	global: {
		stubs: {
			NcPopover: { template: '<div><slot /></div>' },
		},
	},
}

const mockSong: Song = {
	id: 1,
	title: 'Test Song',
	files: [{ id: 10, path: 'test.pdf' }],
}

describe('SongViewHeaderButtons.vue', () => {
	it('renders edit action buttons when isEditInUrl is true and openSong is provided', async () => {
		const wrapper = mount(SongViewHeaderButtons, {
			...mountOptions,
			props: {
				isEditInUrl: true,
				openSong: mockSong,
				standaloneCreate: false,
				isModifyPdfInUrl: false,
			},
		})

		const buttons = wrapper.findAllComponents({ name: 'NcButton' })
		expect(buttons.length).toBe(2) // Save without closing, Save and close

		await buttons[0].trigger('click')
		expect(wrapper.emitted('saveEdit')?.[0]).toEqual([false])

		await buttons[1].trigger('click')
		expect(wrapper.emitted('saveEdit')?.[1]).toEqual([true])

		const actionsMenu = wrapper.findComponent({ name: 'NcActions' })
		expect(actionsMenu.exists()).toBe(true)

		const actionButtons = wrapper.findAllComponents({ name: 'NcActionButton' })
		expect(actionButtons.length).toBe(2) // History, Delete

		await actionButtons[0].find('button').trigger('click')
		expect(wrapper.emitted('openHistory')).toBeTruthy()

		expect(actionButtons[1].classes()).toContain('sheetmusic-destructive-action')
		await actionButtons[1].find('button').trigger('click')
		expect(wrapper.emitted('deleteEdit')).toBeTruthy()
	})

	it('renders create action buttons when standaloneCreate is true', () => {
		const wrapper = mount(SongViewHeaderButtons, {
			props: {
				isEditInUrl: false,
				openSong: null,
				standaloneCreate: true,
				isModifyPdfInUrl: false,
			},
		})

		const buttons = wrapper.findAllComponents({ name: 'NcButton' })
		expect(buttons.length).toBe(2) // Cancel, Create

		buttons[0].trigger('click')
		expect(wrapper.emitted('cancelCreate')).toBeTruthy()

		buttons[1].trigger('click')
		expect(wrapper.emitted('saveCreate')).toBeTruthy()
	})

	it('renders song-level view buttons when viewing a song', async () => {
		const wrapper = mount(SongViewHeaderButtons, {
			...mountOptions,
			props: {
				isEditInUrl: false,
				openSong: mockSong,
				standaloneCreate: false,
				isModifyPdfInUrl: false,
			},
		})

		const buttons = wrapper.findAllComponents({ name: 'NcButton' })
		// Edit button moved to the Metadata card
		expect(buttons.length).toBe(0)

		const actionsMenu = wrapper.findComponent({ name: 'NcActions' })
		expect(actionsMenu.exists()).toBe(true)

		const actionButtons = wrapper.findAllComponents({ name: 'NcActionButton' })
		// Export / Print PDF, Add to setlist, History, Duplicate, Delete
		expect(actionButtons.length).toBe(5)

		await actionButtons[0].find('button').trigger('click')
		expect(wrapper.emitted('exportPdf')).toBeTruthy()

		await actionButtons[1].find('button').trigger('click')
		expect(wrapper.emitted('addToSetlist')).toBeTruthy()

		await actionButtons[2].find('button').trigger('click')
		expect(wrapper.emitted('openHistory')).toBeTruthy()

		await actionButtons[3].find('button').trigger('click')
		expect(wrapper.emitted('duplicate')).toBeTruthy()

		expect(actionButtons[4].classes()).toContain('sheetmusic-destructive-action')
		await actionButtons[4].find('button').trigger('click')
		expect(wrapper.emitted('deleteView')).toBeTruthy()
	})

	it('allows read-only users to export PDF when song has a PDF, and hides menu if no PDF', async () => {
		const readOnlyWithPdf = mount(SongViewHeaderButtons, {
			...mountOptions,
			props: {
				isEditInUrl: false,
				openSong: mockSong,
				standaloneCreate: false,
				isModifyPdfInUrl: false,
				canWrite: false,
			},
		})

		const exportAction = readOnlyWithPdf.find('[data-test="song-export-pdf-action"]')
		expect(exportAction.exists()).toBe(true)
		const exportBtn = exportAction.element.tagName === 'BUTTON' ? exportAction : exportAction.find('button')
		await exportBtn.trigger('click')
		expect(readOnlyWithPdf.emitted('exportPdf')).toBeTruthy()

		const readOnlyWithoutPdf = mount(SongViewHeaderButtons, {
			props: {
				isEditInUrl: false,
				openSong: { id: 2, title: 'No PDF', files: [{ id: 11, path: 'audio.mp3' }] } as Song,
				standaloneCreate: false,
				isModifyPdfInUrl: false,
				canWrite: false,
			},
		})
		expect(readOnlyWithoutPdf.findComponent({ name: 'NcActions' }).exists()).toBe(false)
	})
})
