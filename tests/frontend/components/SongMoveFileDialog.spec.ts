import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SongMoveFileDialog from '../../../src/components/song-viewer/SongMoveFileDialog.vue'
import type { Song, SongFile } from '../../../src/types/song'

const { reassignSongFileMock, ocsPostMock, showSuccessMock, showErrorMock } = vi.hoisted(() => ({
	reassignSongFileMock: vi.fn(),
	ocsPostMock: vi.fn(),
	showSuccessMock: vi.fn(),
	showErrorMock: vi.fn(),
}))

vi.mock('../../../src/api/songFiles', () => ({
	reassignSongFile: reassignSongFileMock,
}))

vi.mock('../../../src/api/ocs', () => ({
	ocsPost: ocsPostMock,
}))

vi.mock('@nextcloud/dialogs', () => ({
	showSuccess: showSuccessMock,
	showError: showErrorMock,
}))

const mountOpts = {
	global: {
		stubs: { teleport: true },
	},
}

describe('SongMoveFileDialog (with real @nextcloud/vue controls)', () => {
	const currentSong: Song = { id: 10, title: 'Lobe den Herren' }
	const otherSong: Song = { id: 20, title: 'Ein feste Burg' }
	const file: SongFile = { id: 99, path: '/Songs/Lobe/bach-bwv650.pdf', category: 'score' }

	beforeEach(() => {
		reassignSongFileMock.mockReset()
		ocsPostMock.mockReset()
		showSuccessMock.mockReset()
		showErrorMock.mockReset()
		reassignSongFileMock.mockResolvedValue({ songs: [], createdSongId: 30 })
		ocsPostMock.mockResolvedValue({ songs: [] })
	})

	it('moves a file to an existing song', async () => {
		const wrapper = mount(SongMoveFileDialog, {
			props: {
				file: null,
				currentSong,
				allSongs: [currentSong, otherSong],
				libraryId: 5,
			},
			...mountOpts,
		})

		await wrapper.setProps({ file })

		const select = wrapper.findComponent({ name: 'NcSelect' })
		expect(select.exists()).toBe(true)
		select.vm.$emit('update:modelValue', {
			id: 20,
			title: 'Ein feste Burg',
			label: 'Ein feste Burg',
		})
		await flushPromises()

		await wrapper.find('[data-test="confirm-move-file-btn"]').trigger('click')
		await flushPromises()

		expect(reassignSongFileMock).toHaveBeenCalledWith(5, 10, 99, { targetSongId: 20 })
		expect(ocsPostMock).not.toHaveBeenCalled()
		expect(wrapper.emitted('moved')).toBeTruthy()
		expect(wrapper.emitted('close')).toBeTruthy()
	})

	it('splits a file into a new song and links it into the current song group when checked', async () => {
		const wrapper = mount(SongMoveFileDialog, {
			props: {
				file: null,
				currentSong,
				allSongs: [currentSong, otherSong],
				libraryId: 5,
			},
			...mountOpts,
		})

		await wrapper.setProps({ file })
		await wrapper.find('[data-test="move-file-mode-new"]').trigger('click')
		const titleInput = wrapper.find('[data-test="move-file-new-title-input"]')
		await titleInput.setValue('Lobe den Herren – Bach')
		await wrapper.find('[data-test="confirm-move-file-btn"]').trigger('click')
		await flushPromises()

		expect(reassignSongFileMock).toHaveBeenCalledWith(5, 10, 99, {
			newSongTitle: 'Lobe den Herren – Bach',
		})
		expect(ocsPostMock).toHaveBeenCalledWith('/api/songs/10/relations', {
			libraryId: 5,
			relatedSongId: 30,
		})
		expect(wrapper.emitted('moved')).toBeTruthy()
		expect(wrapper.emitted('close')).toBeTruthy()
	})

	it('splits a file into a new song without grouping when checkbox is unchecked', async () => {
		const wrapper = mount(SongMoveFileDialog, {
			props: {
				file: null,
				currentSong,
				allSongs: [currentSong, otherSong],
				libraryId: 5,
			},
			...mountOpts,
		})

		await wrapper.setProps({ file })
		await wrapper.find('[data-test="move-file-mode-new"]').trigger('click')
		await wrapper.find('[data-test="move-file-group-with-current"]').setValue(false)
		await wrapper.find('[data-test="confirm-move-file-btn"]').trigger('click')
		await flushPromises()

		expect(reassignSongFileMock).toHaveBeenCalledWith(5, 10, 99, {
			newSongTitle: 'bach-bwv650',
		})
		expect(ocsPostMock).not.toHaveBeenCalled()
		expect(wrapper.emitted('moved')).toBeTruthy()
	})
})
