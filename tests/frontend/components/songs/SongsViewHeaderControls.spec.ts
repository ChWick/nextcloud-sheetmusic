import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import SongsViewHeaderControls from '../../../../src/components/songs/SongsViewHeaderControls.vue'

describe('SongsViewHeaderControls.vue', () => {
	const baseProps = {
		isSelectionMode: false,
		canWrite: true,
		hasSongs: true,
		visibleColumns: ['title', 'composers'],
		sortKey: 'title' as const,
		sortOrder: 'asc' as const,
		viewMode: 'table' as const,
		songClickMode: 'viewer' as const,
		groupRelatedSongs: false,
	}

	it('emits toggle-selection-mode and catalog import/export actions', async () => {
		const wrapper = mount(SongsViewHeaderControls, {
			props: baseProps,
			global: {
				stubs: {
					NcPopover: { template: '<div><slot name="trigger" /><slot /></div>' },
				},
			},
		})

		await wrapper.find('[data-test="toggle-selection-mode-btn"]').trigger('click')
		expect(wrapper.emitted('toggle-selection-mode')).toHaveLength(1)

		await wrapper.find('[data-test="public-domain-import-open-btn"] button').trigger('click')
		expect(wrapper.emitted('open-public-domain-import')).toHaveLength(1)

		await wrapper.find('[data-test="catalog-import-open-btn"] button').trigger('click')
		expect(wrapper.emitted('open-catalog-import')).toHaveLength(1)

		await wrapper.find('[data-test="catalog-export-xlsx-btn"] button').trigger('click')
		await wrapper.find('[data-test="catalog-export-csv-btn"] button').trigger('click')
		expect(wrapper.emitted('export-catalog')).toEqual([['xlsx'], ['csv']])
	})

	it('hides import button when canWrite is false and export buttons when library is empty', () => {
		const wrapper = mount(SongsViewHeaderControls, {
			props: { ...baseProps, canWrite: false, hasSongs: false },
			global: {
				stubs: {
					NcPopover: { template: '<div><slot name="trigger" /><slot /></div>' },
				},
			},
		})

		expect(wrapper.find('[data-test="public-domain-import-open-btn"]').exists()).toBe(false)
		expect(wrapper.find('[data-test="catalog-import-open-btn"]').exists()).toBe(false)
		expect(wrapper.find('[data-test="catalog-export-xlsx-btn"]').exists()).toBe(false)
		expect(wrapper.find('[data-test="catalog-export-csv-btn"]').exists()).toBe(false)
	})
})
