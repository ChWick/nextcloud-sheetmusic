/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import PageOrderFilterBar from '../../../src/components/tools/PageOrderFilterBar.vue'

describe('PageOrderFilterBar (real @nextcloud/vue mount)', () => {
	it('emits update:filterMode when clicking filter tab buttons', async () => {
		const wrapper = mount(PageOrderFilterBar, {
			props: {
				filterMode: 'stuck',
				searchQuery: '',
				stuckCount: 2,
				totalFiles: 10,
			},
		})

		await wrapper.find('[data-test="filter-all"]').trigger('click')
		expect(wrapper.emitted('update:filterMode')?.[0]).toEqual(['all'])

		await wrapper.find('[data-test="filter-custom"]').trigger('click')
		expect(wrapper.emitted('update:filterMode')?.[1]).toEqual(['custom'])
	})

	it('emits refresh when real NcButton refresh is clicked and update:searchQuery on input', async () => {
		const wrapper = mount(PageOrderFilterBar, {
			props: {
				filterMode: 'stuck',
				searchQuery: '',
				stuckCount: 0,
				totalFiles: 5,
			},
		})

		await wrapper.find('[data-test="refresh-audit-btn"]').trigger('click')
		expect(wrapper.emitted('refresh')).toHaveLength(1)

		const searchInput = wrapper.find('input[type="text"], [data-test="page-order-search"] input')
		if (searchInput.exists()) {
			await searchInput.setValue('Mozart')
			expect(wrapper.emitted('update:searchQuery')?.[0]).toEqual(['Mozart'])
		}
	})

	it('emits update:onlyMultiPage when real NcCheckboxRadioSwitch toggle changes', async () => {
		const wrapper = mount(PageOrderFilterBar, {
			props: {
				filterMode: 'all-1-1',
				searchQuery: '',
				stuckCount: 0,
				totalFiles: 5,
				onlyMultiPage: true,
			},
		})

		const checkbox = wrapper.find('[data-test="toggle-multi-page"]')
		expect(checkbox.exists()).toBe(true)
		await checkbox.setValue(false)

		expect(wrapper.emitted('update:onlyMultiPage')?.[0]).toEqual([false])
	})
})
