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
		props: ['modelValue', 'value', 'type', 'name'],
		emits: ['update:modelValue'],
		template: '<label><input :type="type || \'radio\'" :name="name" :value="value" :checked="modelValue === value" @change="$emit(\'update:modelValue\', value)" /><slot /></label>',
	},
}

describe('BatchClusterSongsDialog', () => {
	beforeEach(() => {
		ocsPostMock.mockReset()
		showSuccessMock.mockReset()
		showErrorMock.mockReset()
		ocsPostMock.mockResolvedValue({ songs: [] })
	})

	it('creates a new cluster when selected songs have no existing clusters', async () => {
		const s1: Song = { id: 1, title: 'Song A', clusterIds: [] }
		const s2: Song = { id: 2, title: 'Song B', clusterIds: [] }

		const wrapper = mount(BatchClusterSongsDialog, {
			props: {
				open: false,
				libraryId: 5,
				selectedSongs: [s1, s2],
				allSongs: [s1, s2],
			},
			global: { stubs },
		})

		await wrapper.setProps({ open: true })

		expect(wrapper.find('[data-test="cluster-option-new"]').exists()).toBe(true)
		const confirmBtn = wrapper.find('[data-test="confirm-batch-cluster-btn"]')
		expect(confirmBtn.text()).toContain('Create cluster')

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

	it('shows the union of clusters across selected songs and adds remaining songs to chosen cluster', async () => {
		const s1: Song = { id: 1, title: 'Lobe den Herren', clusterIds: ['c1'] }
		const s2: Song = { id: 2, title: 'Lobe den Herren – Bach', clusterIds: ['c1'] }
		const s3: Song = { id: 3, title: 'Ein feste Burg', clusterIds: ['c2'] }
		const s4: Song = { id: 4, title: 'Ein feste Burg – Bach', clusterIds: ['c2'] }
		const s5: Song = { id: 5, title: 'Standalone Choral', clusterIds: [] }

		// Select s1 (in c1), s3 (in c2), and s5 (no cluster)
		const wrapper = mount(BatchClusterSongsDialog, {
			props: {
				open: false,
				libraryId: 7,
				selectedSongs: [s1, s3, s5],
				allSongs: [s1, s2, s3, s4, s5],
			},
			global: { stubs },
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

		// Select c2 explicitly
		await optC2.find('input[type="radio"]').setValue(true)
		const confirmBtn = wrapper.find('[data-test="confirm-batch-cluster-btn"]')
		expect(confirmBtn.text()).toContain('Add to cluster')

		await confirmBtn.trigger('click')
		await flushPromises()

		expect(ocsPostMock).toHaveBeenCalledWith('/api/songs-batch-cluster', {
			libraryId: 7,
			songIds: [1, 3, 5],
			clusterId: 'c2',
		})
	})

	it('disables confirm for an existing cluster that already contains all selected songs', async () => {
		const s1: Song = { id: 1, title: 'Song A', clusterIds: ['c1'] }
		const s2: Song = { id: 2, title: 'Song B', clusterIds: ['c1'] }

		const wrapper = mount(BatchClusterSongsDialog, {
			props: {
				open: false,
				libraryId: 5,
				selectedSongs: [s1, s2],
				allSongs: [s1, s2],
			},
			global: { stubs },
		})

		await wrapper.setProps({ open: true })

		// Defaults to new cluster since c1 has 0 new songs to add
		const confirmBtn = wrapper.find('[data-test="confirm-batch-cluster-btn"]')
		expect(confirmBtn.attributes('disabled')).toBeUndefined()

		// Switching to c1 disables confirm because all selected songs are already in c1
		await wrapper.find('[data-test="cluster-option-c1"] input[type="radio"]').setValue(true)
		expect(confirmBtn.attributes('disabled')).toBeDefined()
	})
})
