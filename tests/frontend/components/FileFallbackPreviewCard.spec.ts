import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import FileFallbackPreviewCard from '../../../src/components/file-preview/FileFallbackPreviewCard.vue'

describe('FileFallbackPreviewCard', () => {
	it('renders source notation card with format badge, size, download link, and openExternal action', async () => {
		const wrapper = mount(FileFallbackPreviewCard, {
			props: {
				variant: 'source',
				filePath: '/dav/Symphony.mscz',
				fileName: 'Symphony.mscz',
				fileSizeBytes: 2048,
				showExternalButton: true,
			},
		})

		expect(wrapper.find('[data-test="source-notation-card"]').exists()).toBe(true)
		expect(wrapper.text()).toContain('MuseScore')
		expect(wrapper.text()).toContain('Symphony.mscz')
		expect(wrapper.text()).toContain('2.0 KB')
		expect(wrapper.get('[data-test="source-download-button"]').attributes('href')).toBe('/dav/Symphony.mscz')

		await wrapper.get('button').trigger('click')
		expect(wrapper.emitted('openExternal')).toHaveLength(1)
	})

	it('renders unsupported fallback card with download link and optional external button', async () => {
		const wrapper = mount(FileFallbackPreviewCard, {
			props: {
				variant: 'unsupported',
				filePath: '/dav/data.bin',
				fileName: 'data.bin',
				showExternalButton: false,
			},
		})

		expect(wrapper.find('[data-test="unsupported-file-card"]').exists()).toBe(true)
		expect(wrapper.get('[data-test="unsupported-download-button"]').attributes('download')).toBe('data.bin')
		expect(wrapper.find('button').exists()).toBe(false)
	})
})
