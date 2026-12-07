/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SongPdfJoinControls from '../../../src/components/song-pdf/SongPdfJoinControls.vue'

describe('SongPdfJoinControls.vue', () => {
	const stubs = {
		NcActions: {
			props: ['menuName'],
			template: '<div class="nc-actions"><span class="menu-name">{{ menuName }}</span><slot /></div>',
		},
		NcActionButton: {
			props: ['disabled'],
			template: '<button type="button" :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
		},
	}

	const defaultProps = {
		pageA: 1,
		pageB: 2,
		totalPages: 4,
		pageCrops: { 1: { left: 0.1, top: 0.1, width: 0.8, height: 0.8 } },
		paperSize: 'a4' as const,
		orientation: 'portrait' as const,
		layout: 'vertical' as const,
		targetDim: { width: 595.28, height: 841.89 },
		boxA: { x: 0.02, y: 0.02, width: 0.96, height: 0.46 },
		boxB: { x: 0.02, y: 0.52, width: 0.96, height: 0.46 },
		selectedSlot: 'a' as const,
	}

	it('renders page pickers with Cropped label and emits page changes and swap', async () => {
		const wrapper = mount(SongPdfJoinControls, {
			props: defaultProps,
			global: { stubs },
		})

		const pickerA = wrapper.find('[data-test="page-a-picker"]')
		expect(pickerA.text()).toContain('Page 1 (Cropped)')

		const page3Btn = pickerA.findAll('button').find((b) => b.text().includes('Page 3'))
		await page3Btn?.trigger('click')
		expect(wrapper.emitted('update:pageA')?.[0]).toEqual([3])

		await wrapper.find('[data-test="swap-pages-btn"]').trigger('click')
		expect(wrapper.emitted('swapPages')).toHaveLength(1)
	})

	it('emits output paper size and orientation updates', async () => {
		const wrapper = mount(SongPdfJoinControls, {
			props: defaultProps,
			global: { stubs },
		})

		await wrapper.find('[data-test="join-paper-letter"]').trigger('click')
		expect(wrapper.emitted('update:paperSize')?.[0]).toEqual(['letter'])

		await wrapper.find('[data-test="join-orient-landscape"]').trigger('click')
		expect(wrapper.emitted('update:orientation')?.[0]).toEqual(['landscape'])
	})

	it('emits 50/50 layout, align sizes, and reset layout actions', async () => {
		const wrapper = mount(SongPdfJoinControls, {
			props: defaultProps,
			global: { stubs },
		})

		await wrapper.find('[data-test="layout-horizontal-btn"]').trigger('click')
		expect(wrapper.emitted('update:layout')?.[0]).toEqual(['horizontal'])

		await wrapper.find('[data-test="align-sizes-btn"]').trigger('click')
		expect(wrapper.emitted('alignSizes')).toHaveLength(1)

		await wrapper.find('[data-test="reset-layout-btn"]').trigger('click')
		expect(wrapper.emitted('resetLayout')).toHaveLength(1)
	})
})
