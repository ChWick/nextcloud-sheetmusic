import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import BatchClusterSongsDialog from '../../../src/components/songs/BatchClusterSongsDialog.vue'
import type { Song } from '../../../src/types/song'

const { ocsPostMock, showSuccessMock, showErrorMock } = vi.hoisted(() => ({
	ocsPostMock: vi.fn(),
	showSuccessMock: vi.fn(),
	showErrorMock: vi.fn(),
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

describe('BatchClusterSongsDialog (with real @nextcloud/vue controls)', () => {
	beforeEach(() => {
		ocsPostMock.mockReset()
		showSuccessMock.mockReset()
		showErrorMock.mockReset()
		ocsPostMock.mockResolvedValue({ songs: [] })
	})

	it('creates a new group when selected songs have no existing groups', async () => {
		const s1: Song = { id: 1, title: 'Song A', clusterIds: [] }
		const s2: Song = { id: 2, title: 'Song B', clusterIds: [] }

		const wrapper = mount(BatchClusterSongsDialog, {
			props: {
				open: false,
				libraryId: 5,
				selectedSongs: [s1, s2],
				allSongs: [s1, s2],
			},
			...mountOpts,
		})

		await wrapper.setProps({ open: true })

		expect(wrapper.find('[data-test="cluster-option-new"]').exists()).toBe(true)
		const confirmBtn = wrapper.find('[data-test="confirm-batch-cluster-btn"]')
		expect(confirmBtn.text()).toContain('Create group')

		await confirmBtn.trigger('click')
		await flushPromises()

		expect(ocsPostMock).toHaveBeenCalledWith('/api/songs-batch-cluster', {
			libraryId: 5,
			songIds: [1, 2],
			clusterId: null,
		})
		expect(wrapper.emitted('clustered')).toBeTruthy()
		expect(wrapper.emitted('update:open')?.[0]).toEqual([false])
	})

	it('shows the union of groups across selected songs and adds remaining songs to chosen group', async () => {
		const s1: Song = { id: 1, title: 'Lobe den Herren', clusterIds: ['c1'] }
		const s2: Song = { id: 2, title: 'Lobe den Herren – Bach', clusterIds: ['c1'] }
		const s3: Song = { id: 3, title: 'Ein feste Burg', clusterIds: ['c2'] }
		const s4: Song = { id: 4, title: 'Ein feste Burg – Bach', clusterIds: ['c2'] }
		const s5: Song = { id: 5, title: 'Standalone Choral', clusterIds: [] }

		const wrapper = mount(BatchClusterSongsDialog, {
			props: {
				open: false,
				libraryId: 7,
				selectedSongs: [s1, s3, s5],
				allSongs: [s1, s2, s3, s4, s5],
			},
			...mountOpts,
		})

		await wrapper.setProps({ open: true })

		const optC1 = wrapper.find('[data-test="cluster-option-c1"]')
		const optC2 = wrapper.find('[data-test="cluster-option-c2"]')
		expect(optC1.exists()).toBe(true)
		expect(optC2.exists()).toBe(true)
		expect(optC1.text()).toContain('Lobe den Herren')
		expect(optC1.text()).toContain('Lobe den Herren – Bach')
		expect(optC2.text()).toContain('Ein feste Burg')
		expect(optC2.text()).toContain('Ein feste Burg – Bach')

		await optC2.trigger('click')
		const confirmBtn = wrapper.find('[data-test="confirm-batch-cluster-btn"]')
		expect(confirmBtn.text()).toContain('Add to group')

		await confirmBtn.trigger('click')
		await flushPromises()

		expect(ocsPostMock).toHaveBeenCalledWith('/api/songs-batch-cluster', {
			libraryId: 7,
			songIds: [1, 3, 5],
			clusterId: 'c2',
		})
	})

	it('disables confirm for an existing group that already contains all selected songs', async () => {
		const s1: Song = { id: 1, title: 'Song A', clusterIds: ['c1'] }
		const s2: Song = { id: 2, title: 'Song B', clusterIds: ['c1'] }

		const wrapper = mount(BatchClusterSongsDialog, {
			props: {
				open: false,
				libraryId: 5,
				selectedSongs: [s1, s2],
				allSongs: [s1, s2],
			},
			...mountOpts,
		})

		await wrapper.setProps({ open: true })

		const confirmBtn = wrapper.find('[data-test="confirm-batch-cluster-btn"]')
		expect(confirmBtn.attributes('disabled')).toBeUndefined()

		await wrapper.find('[data-test="cluster-option-c1"]').trigger('click')
		expect(confirmBtn.attributes('disabled')).toBeDefined()
	})
})
