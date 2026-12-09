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

const stubs = {
	NcDialog: {
		props: ['name', 'size'],
		emits: ['close'],
		template: '<div class="nc-dialog"><slot /><div class="actions"><slot name="actions" /></div></div>',
	},
	NcButton: {
		props: ['disabled', 'variant'],
		emits: ['click'],
		template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
	},
	NcCheckboxRadioSwitch: {
		props: ['modelValue', 'value', 'type', 'name', 'disabled'],
		emits: ['update:modelValue'],
		template: '<label><input :type="type || \'checkbox\'" :name="name" :checked="type === \'radio\' ? modelValue === value : Boolean(modelValue)" @change="$emit(\'update:modelValue\', type === \'radio\' ? value : $event.target.checked)" /><slot /></label>',
	},
	NcSelect: {
		props: ['modelValue', 'options', 'inputLabel'],
		emits: ['update:modelValue'],
		template: '<div class="nc-select-stub" />',
	},
	NcTextField: {
		props: ['modelValue', 'label', 'disabled'],
		emits: ['update:modelValue'],
		template: '<input :aria-label="label" :value="modelValue" :disabled="disabled" @input="$emit(\'update:modelValue\', $event.target.value)" />',
	},
}

describe('SongMoveFileDialog', () => {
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
			global: { stubs },
		})

		await wrapper.setProps({ file })

		wrapper.findComponent(stubs.NcSelect).vm.$emit('update:modelValue', {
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
			global: { stubs },
		})

		await wrapper.setProps({ file })
		await wrapper.find('[data-test="move-file-mode-new"]').trigger('click')
		await wrapper.find('[data-test="move-file-new-title-input"]').setValue('Lobe den Herren – Bach')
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
})
