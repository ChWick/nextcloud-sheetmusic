/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import SongPdfPlaceOnPageModal from '../../../src/components/song-pdf/SongPdfPlaceOnPageModal.vue'

function createMockPdf(width = 595, height = 320) {
	const mockPage = {
		rotate: 0,
		getViewport: vi.fn(({ scale = 1 }) => ({
			width: width * scale,
			height: height * scale,
		})),
		render: vi.fn(() => ({ promise: Promise.resolve() })),
		cleanup: vi.fn(),
	}
	return {
		numPages: 3,
		getPage: vi.fn(() => Promise.resolve(mockPage)),
	}
}

describe('SongPdfPlaceOnPageModal.vue', () => {
	const stubs = {
		teleport: true,
		NcDialog: {
			props: ['open', 'name'],
			template: '<div class="nc-dialog" v-if="open"><slot /></div>',
		},
	}

	it('renders defaults for A4 Portrait and emits place payload on confirm', async () => {
		const wrapper = mount(SongPdfPlaceOnPageModal, {
			props: {
				open: true,
				pdf: createMockPdf(),
				totalPages: 1,
				initialPage: 1,
			},
			global: { stubs },
		})
		await flushPromises()

		expect(wrapper.find('[data-test="dimensions-summary"]').text()).toContain('595 × 320 pt (Landscape)')
		expect(wrapper.find('[data-test="dimensions-summary"]').text()).toContain('595 × 842 pt (Portrait)')

		// Change vertical alignment to top and paper size to Letter
		await wrapper.find('[data-test="valign-top-btn"]').trigger('click')
		await wrapper.find('[data-test="paper-size-letter"]').trigger('click')

		await wrapper.find('[data-test="confirm-place-on-page-btn"]').trigger('click')

		const emitted = wrapper.emitted('place')
		expect(emitted).toBeTruthy()
		expect(emitted?.[0]?.[0]).toEqual({
			scope: 'current',
			pageNum: 1,
			paperSize: 'letter',
			orientation: 'portrait',
			verticalAlign: 'top',
			horizontalAlign: 'center',
			margin: 0,
			scaleMode: 'fit',
			scalePercent: 100,
		})
		expect(wrapper.emitted('update:open')?.[0]).toEqual([false])
	})

	it('supports multi-page scope toggle and page stepping in preview', async () => {
		const wrapper = mount(SongPdfPlaceOnPageModal, {
			props: {
				open: true,
				pdf: createMockPdf(),
				totalPages: 3,
				initialPage: 1,
			},
			global: { stubs },
		})
		await flushPromises()

		// Defaults to 'all' for multi-page documents
		expect(wrapper.find('[data-test="confirm-place-on-page-btn"]').text()).toContain('Place All 3 Pages')

		// Step preview to page 2 and switch to current page only
		await wrapper.find('[data-test="preview-next-page-btn"]').trigger('click')
		expect(wrapper.find('[data-test="preview-page-counter"]').text()).toContain('p. 2 / 3')

		await wrapper.find('[data-test="scope-current-btn"]').trigger('click')
		expect(wrapper.find('[data-test="confirm-place-on-page-btn"]').text()).toContain('Place on Page')

		await wrapper.find('[data-test="confirm-place-on-page-btn"]').trigger('click')
		expect(wrapper.emitted('place')?.[0]?.[0]).toMatchObject({
			scope: 'current',
			pageNum: 2,
			paperSize: 'a4',
			orientation: 'portrait',
		})
	})

	it('shows overflow warning when scale exceeds target page bounds', async () => {
		const wrapper = mount(SongPdfPlaceOnPageModal, {
			props: {
				open: true,
				pdf: createMockPdf(595, 320),
				totalPages: 1,
			},
			global: { stubs },
		})
		await flushPromises()

		expect(wrapper.find('[data-test="exceeds-page-warning"]').exists()).toBe(false)

		const slider = wrapper.find('[data-test="place-scale-slider"]')
		await slider.setValue('120')
		expect(wrapper.find('[data-test="exceeds-page-warning"]').exists()).toBe(true)

		// Clicking "Fit to Page" resets scale to 100% and clears overflow warning
		await wrapper.find('[data-test="scale-mode-fit-btn"]').trigger('click')
		expect(wrapper.find('[data-test="exceeds-page-warning"]').exists()).toBe(false)
	})
})
