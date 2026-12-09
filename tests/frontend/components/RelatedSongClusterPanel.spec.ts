import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import RelatedSongClusterPanel from '../../../src/components/song-viewer/RelatedSongClusterPanel.vue'
import type { Song } from '../../../src/types/song'

const { ocsDeleteMock, executeInlineSongUpdateMock, showSuccessMock, showErrorMock } = vi.hoisted(() => ({
	ocsDeleteMock: vi.fn(),
	executeInlineSongUpdateMock: vi.fn(),
	showSuccessMock: vi.fn(),
	showErrorMock: vi.fn(),
}))

vi.mock('../../../src/api/ocs', () => ({
	ocsDelete: ocsDeleteMock,
}))

vi.mock('../../../src/components/songs/song-inline-update', () => ({
	executeInlineSongUpdate: executeInlineSongUpdateMock,
}))

vi.mock('@nextcloud/dialogs', () => ({
	showSuccess: showSuccessMock,
	showError: showErrorMock,
}))

const stubs = {
	NcButton: {
		props: ['disabled', 'variant'],
		emits: ['click'],
		template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
	},
	NcSelect: {
		props: ['modelValue', 'options', 'inputLabel'],
		emits: ['update:modelValue'],
		template: '<div class="nc-select-stub" />',
	},
}

describe('RelatedSongClusterPanel', () => {
	beforeEach(() => {
		ocsDeleteMock.mockReset()
		executeInlineSongUpdateMock.mockReset()
		showSuccessMock.mockReset()
		showErrorMock.mockReset()
		ocsDeleteMock.mockResolvedValue({ songs: [] })
		executeInlineSongUpdateMock.mockImplementation(async (_libId, _song, _updates, _libData, onUpdated) => {
			onUpdated({ songs: [] })
		})
	})

	it('lists cluster members and unlinks the related song from the shared cluster', async () => {
		const currentSong: Song = {
			id: 10,
			title: 'Lobe den Herren',
			clusterIds: ['c-lobe'],
			sourceTypes: [{ id: 1, name: 'Melodie', type: 'Melodie' }],
		}
		const relatedSong: Song = {
			id: 11,
			title: 'Lobe den Herren – Bach',
			clusterIds: ['c-lobe'],
			sourceTypes: [{ id: 2, name: 'Choralvorspiel', type: 'Choralvorspiel' }],
		}
		const peerSong: Song = {
			id: 12,
			title: 'Lobe den Herren – Pachelbel',
			clusterIds: ['c-lobe'],
			sourceTypes: [{ id: 3, name: 'Orgelchoral', type: 'Orgelchoral' }],
		}

		const wrapper = mount(RelatedSongClusterPanel, {
			props: {
				currentSong,
				relatedSong,
				allSongs: [currentSong, relatedSong, peerSong],
				libraryId: 3,
				canWrite: true,
			},
			global: { stubs },
		})

		expect(wrapper.find('[data-test="cluster-panel-group-c-lobe"]').text()).toContain('Lobe den Herren – Pachelbel')

		await wrapper.find('[data-test="cluster-panel-unlink-btn"]').trigger('click')
		await flushPromises()

		expect(ocsDeleteMock).toHaveBeenCalledWith('/api/songs/10/relations/11', {
			params: { libraryId: 3 },
		})
		expect(wrapper.emitted('updated')).toBeTruthy()
		expect(wrapper.emitted('unlinked')).toBeTruthy()
	})

	it('updates source types via executeInlineSongUpdate when changed and saved', async () => {
		const currentSong: Song = { id: 10, title: 'Lobe den Herren', clusterIds: ['c-lobe'] }
		const relatedSong: Song = {
			id: 11,
			title: 'Lobe den Herren – Bach',
			clusterIds: ['c-lobe'],
			sourceTypes: [{ id: 2, name: 'Choralvorspiel', type: 'Choralvorspiel' }],
		}

		const wrapper = mount(RelatedSongClusterPanel, {
			props: {
				currentSong,
				relatedSong,
				allSongs: [currentSong, relatedSong],
				libraryId: 3,
				libraryData: { songs: [currentSong, relatedSong] },
				canWrite: true,
			},
			global: { stubs },
		})

		expect(wrapper.find('[data-test="cluster-panel-save-source-type-btn"]').exists()).toBe(false)

		wrapper.findComponent(stubs.NcSelect).vm.$emit('update:modelValue', [{ name: 'Orgelchoral' }])
		await flushPromises()

		const saveBtn = wrapper.find('[data-test="cluster-panel-save-source-type-btn"]')
		expect(saveBtn.exists()).toBe(true)
		await saveBtn.trigger('click')
		await flushPromises()

		expect(executeInlineSongUpdateMock).toHaveBeenCalledTimes(1)
		expect(executeInlineSongUpdateMock.mock.calls[0][2]).toEqual({ sourceTypes: [{ name: 'Orgelchoral' }] })
		expect(wrapper.emitted('updated')).toBeTruthy()
	})
})
