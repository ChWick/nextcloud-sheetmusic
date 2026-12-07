/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it, vi } from 'vitest'
import { config, flushPromises, mount } from '@vue/test-utils'
import SongPdfJoinModal from '../../../src/components/song-pdf/SongPdfJoinModal.vue'

// Avoid teleporting NcDialog to body so wrapper.find queries work without mocks
config.global.stubs = { teleport: true }

describe('SongPdfJoinModal.vue', () => {
	const mockPdf = {
		getPage: vi.fn().mockResolvedValue({
			getViewport: vi.fn().mockReturnValue({ width: 595.28, height: 420 }),
			render: vi.fn().mockReturnValue({ promise: Promise.resolve() }),
		}),
	}

	it('renders output page size, orientation, 50/50 layout controls, and resizable page boxes', async () => {
		const wrapper = mount(SongPdfJoinModal, {
			props: {
				open: true,
				pdf: mockPdf,
				totalPages: 5,
				initialPageA: 1,
				initialPageB: 2,
				pageCrops: {},
				pageRotations: [0, 0, 0, 0, 0],
			},
		})
		await flushPromises()

		expect(wrapper.find('[data-test="join-paper-a4"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="join-orient-portrait"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="join-orient-landscape"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="join-target-sheet"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="join-box-a"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="join-box-b"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="join-box-a-handle-se"]').exists()).toBe(true)
	})

	it('places pages at 50/50 and emits paper size, orientation, and boxes on join', async () => {
		const wrapper = mount(SongPdfJoinModal, {
			props: {
				open: true,
				pdf: mockPdf,
				totalPages: 5,
				initialPageA: 1,
				initialPageB: 2,
				pageCrops: {},
				pageRotations: [0, 0, 0, 0, 0],
			},
		})
		await flushPromises()

		// Switch to Landscape + Horizontal 50/50
		await wrapper.find('[data-test="join-orient-landscape"]').trigger('click')
		await wrapper.find('[data-test="layout-horizontal-btn"]').trigger('click')

		await wrapper.find('[data-test="confirm-join-pages-btn"]').trigger('click')

		const payload = wrapper.emitted('join')?.[0]?.[0] as any
		expect(payload).toBeDefined()
		expect(payload.paperSize).toBe('a4')
		expect(payload.orientation).toBe('landscape')
		expect(payload.layout).toBe('horizontal')
		expect(payload.boxA.x + payload.boxA.width).toBeLessThanOrEqual(0.5)
		expect(payload.boxB.x).toBeGreaterThanOrEqual(0.5)
	})

	it('allows dragging a page box to move it and dragging a corner handle to resize it', async () => {
		const wrapper = mount(SongPdfJoinModal, {
			props: {
				open: true,
				pdf: mockPdf,
				totalPages: 5,
				initialPageA: 1,
				initialPageB: 2,
				pageCrops: {},
				pageRotations: [0, 0, 0, 0, 0],
			},
		})
		await flushPromises()

		const sheetEl = wrapper.find('[data-test="join-target-sheet"]').element as HTMLElement
		vi.spyOn(sheetEl, 'getBoundingClientRect').mockReturnValue({
			left: 0,
			top: 0,
			width: 300,
			height: 400,
			right: 300,
			bottom: 400,
			x: 0,
			y: 0,
			toJSON: () => ({}),
		})

		const boxA = wrapper.find('[data-test="join-box-a"]')
		const beforeTop = parseFloat((boxA.element as HTMLElement).style.top)
		const beforeWidth = parseFloat((boxA.element as HTMLElement).style.width)

		// Move box A downward by 40px (10% of 400px height)
		await boxA.trigger('pointerdown', { button: 0, pointerId: 1, pointerType: 'mouse', clientX: 100, clientY: 50 })
		await boxA.trigger('pointermove', { pointerId: 1, clientX: 100, clientY: 90 })
		await boxA.trigger('pointerup', { pointerId: 1 })

		const afterMoveTop = parseFloat((boxA.element as HTMLElement).style.top)
		expect(afterMoveTop).toBeGreaterThan(beforeTop + 5)

		// Resize box A smaller via SE handle
		const handleSE = wrapper.find('[data-test="join-box-a-handle-se"]')
		await handleSE.trigger('pointerdown', { button: 0, pointerId: 2, pointerType: 'mouse', clientX: 250, clientY: 200 })
		await handleSE.trigger('pointermove', { pointerId: 2, clientX: 190, clientY: 160 })
		await handleSE.trigger('pointerup', { pointerId: 2 })

		const afterResizeWidth = parseFloat((boxA.element as HTMLElement).style.width)
		expect(afterResizeWidth).toBeLessThan(beforeWidth)
	})
})
