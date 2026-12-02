import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import StylusFloatingPalette from '../../../src/components/song-viewer/StylusFloatingPalette.vue'

describe('StylusFloatingPalette.vue', () => {
	const baseStyle = {
		color: '#e53935',
		strokeWidth: 2.5,
		lineStyle: 'solid' as const,
	} as any

	it('switches between Pen, Highlighter, and Eraser tools', async () => {
		const wrapper = mount(StylusFloatingPalette, {
			props: {
				activeTool: 'drawing',
				toolStyle: baseStyle,
				canUndo: true,
				canRedo: false,
			},
		})

		await wrapper.find('[data-test="stylus-tool-highlight"]').trigger('click')
		expect(wrapper.emitted('update:activeTool')?.[0]).toEqual(['highlight'])

		await wrapper.find('[data-test="stylus-tool-eraser"]').trigger('click')
		expect(wrapper.emitted('update:activeTool')?.[1]).toEqual(['eraser'])

		await wrapper.find('[data-test="stylus-tool-drawing"]').trigger('click')
		expect(wrapper.emitted('update:activeTool')?.[2]).toEqual(['drawing'])
	})

	it('updates stroke width, color, line style, undo/redo, and expands full studio', async () => {
		const wrapper = mount(StylusFloatingPalette, {
			props: {
				activeTool: 'drawing',
				toolStyle: baseStyle,
				canUndo: true,
				canRedo: true,
			},
		})

		await wrapper.find('[data-test="stylus-color-blue"]').trigger('click')
		expect(wrapper.emitted('update:toolStyle')?.[0]?.[0]).toMatchObject({ color: '#1e88e5' })

		await wrapper.find('[data-test="stylus-width-2"]').trigger('click')
		expect(wrapper.emitted('update:toolStyle')?.[1]?.[0]).toMatchObject({ strokeWidth: 4 })

		await wrapper.find('[data-test="stylus-linestyle-dashed"]').trigger('click')
		expect(wrapper.emitted('update:toolStyle')?.[2]?.[0]).toMatchObject({ lineStyle: 'dashed' })

		await wrapper.find('[data-test="stylus-undo"]').trigger('click')
		await wrapper.find('[data-test="stylus-redo"]').trigger('click')
		await wrapper.find('[data-test="stylus-expand-studio"]').trigger('click')

		expect(wrapper.emitted('undo')).toHaveLength(1)
		expect(wrapper.emitted('redo')).toHaveLength(1)
		expect(wrapper.emitted('expand-studio')).toHaveLength(1)
	})
})
