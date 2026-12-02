import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import DraggableFloatingDialog from '../../../src/components/DraggableFloatingDialog.vue'

describe('DraggableFloatingDialog', () => {
	it('renders title and slot when open, emits close on button click, and repositions on pointer drag', async () => {
		const wrapper = mount(DraggableFloatingDialog, {
			props: {
				open: true,
				title: 'Audio & MIDI Player',
				initialTop: 80,
				initialRight: 20,
				dialogTestId: 'test-floating-dialog',
			},
			slots: {
				default: '<div data-test="dialog-content">Body</div>',
			},
			attachTo: document.body,
		})

		const dialog = document.body.querySelector('[data-test="test-floating-dialog"]') as HTMLElement
		expect(dialog).not.toBeNull()
		expect(dialog.textContent).toContain('Audio & MIDI Player')
		expect(dialog.querySelector('[data-test="dialog-content"]')).not.toBeNull()

		// Simulate pointer drag on the drag handle
		dialog.getBoundingClientRect = () => ({
			left: 100,
			top: 80,
			width: 300,
			height: 200,
			right: 400,
			bottom: 280,
			x: 100,
			y: 80,
			toJSON: () => ({}),
		})

		const handle = dialog.querySelector('[data-test="floating-dialog-drag-handle"]') as HTMLElement
		handle.dispatchEvent(new PointerEvent('pointerdown', {
			bubbles: true,
			button: 0,
			pointerType: 'mouse',
			clientX: 120,
			clientY: 90,
		}))
		window.dispatchEvent(new PointerEvent('pointermove', {
			bubbles: true,
			clientX: 220,
			clientY: 160,
		}))
		window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))
		await wrapper.vm.$nextTick()

		expect(dialog.style.left).toBe('200px')
		expect(dialog.style.top).toBe('150px')

		// Click close button
		const closeBtn = dialog.querySelector('[data-test="floating-dialog-close"]') as HTMLButtonElement
		closeBtn.click()
		await wrapper.vm.$nextTick()
		expect(wrapper.emitted('close')).toHaveLength(1)

		wrapper.unmount()
	})
})
