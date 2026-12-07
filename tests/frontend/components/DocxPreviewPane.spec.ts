import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import DocxPreviewPane from '../../../src/components/file-preview/DocxPreviewPane.vue'

const renderAsyncMock = vi.fn()

vi.mock('docx-preview', () => ({
	renderAsync: (...args: unknown[]) => renderAsyncMock(...args),
}))

describe('DocxPreviewPane', () => {
	it('calls docx-preview renderAsync when binaryData is provided', async () => {
		renderAsyncMock.mockResolvedValueOnce(undefined)
		const wrapper = mount(DocxPreviewPane, {
			props: {
				binaryData: new Uint8Array([80, 75, 3, 4]),
			},
		})
		await flushPromises()

		expect(renderAsyncMock).toHaveBeenCalledTimes(1)
		expect(wrapper.emitted('renderError')).toBeUndefined()
		wrapper.unmount()
	})

	it('emits renderError when docx-preview throws', async () => {
		renderAsyncMock.mockRejectedValueOnce(new Error('invalid docx'))
		const wrapper = mount(DocxPreviewPane, {
			props: {
				binaryData: new Uint8Array([1, 2, 3]),
			},
		})
		await flushPromises()

		expect(wrapper.emitted('renderError')).toHaveLength(1)
		wrapper.unmount()
	})
})
