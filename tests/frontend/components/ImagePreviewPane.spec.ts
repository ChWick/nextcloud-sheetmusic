import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ImagePreviewPane from '../../../src/components/file-preview/ImagePreviewPane.vue'

describe('ImagePreviewPane', () => {
	it('renders image with stage color attributes and emits error on load failure', async () => {
		const wrapper = mount(ImagePreviewPane, {
			props: {
				filePath: '/dav/score.png',
				scoreColorMode: 'night-invert',
				scoreBrightness: 85,
				scoreSepia: 20,
				imageStyle: { transform: 'rotate(90deg)' },
			},
		})

		expect(wrapper.attributes('data-score-color-mode')).toBe('night-invert')
		expect(wrapper.attributes('data-score-brightness')).toBe('85')
		expect(wrapper.attributes('data-score-sepia')).toBe('20')

		const img = wrapper.get('img')
		expect(img.attributes('src')).toBe('/dav/score.png')
		await img.trigger('error')
		expect(wrapper.emitted('error')).toHaveLength(1)
	})
})
