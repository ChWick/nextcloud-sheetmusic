import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import NonPdfPreviewPane from '../../../../src/components/file-preview/NonPdfPreviewPane.vue'
import ImagePreviewPane from '../../../../src/components/file-preview/ImagePreviewPane.vue'
import ChordProTextPreviewPane from '../../../../src/components/file-preview/ChordProTextPreviewPane.vue'
import FileFallbackPreviewCard from '../../../../src/components/file-preview/FileFallbackPreviewCard.vue'

describe('NonPdfPreviewPane.vue', () => {
	const baseProps = {
		filePath: '/Music/test.png',
		fileName: undefined,
		imageStyle: {},
		stageStyle: {},
		scoreColorMode: 'normal' as const,
		scoreBrightness: 100,
		scoreSepia: 0,
		docxBinary: null,
		xlsxSheets: [],
		textContent: '{title: Amazing Grace}\n[G]Amazing grace',
		notationBinary: null,
		midiBinary: null,
		fileSizeBytes: 2048,
		showExternalButton: true,
	}

	it('dispatches image files to ImagePreviewPane and relays image-error', async () => {
		const wrapper = mount(NonPdfPreviewPane, {
			props: { ...baseProps, kind: 'image' },
		})

		const pane = wrapper.findComponent(ImagePreviewPane)
		expect(pane.exists()).toBe(true)
		pane.vm.$emit('error')
		expect(wrapper.emitted('image-error')).toHaveLength(1)
	})

	it('dispatches text/ChordPro files to ChordProTextPreviewPane', () => {
		const wrapper = mount(NonPdfPreviewPane, {
			props: { ...baseProps, kind: 'text', filePath: '/Music/grace.cho' },
		})

		const pane = wrapper.findComponent(ChordProTextPreviewPane)
		expect(pane.exists()).toBe(true)
		expect(pane.props('fileName')).toBe('grace.cho')
	})

	it('dispatches unsupported/source files to FileFallbackPreviewCard and relays open-external', () => {
		const wrapper = mount(NonPdfPreviewPane, {
			props: { ...baseProps, kind: 'unsupported', filePath: '/Music/archive.zip' },
		})

		const card = wrapper.findComponent(FileFallbackPreviewCard)
		expect(card.exists()).toBe(true)
		expect(card.props('variant')).toBe('unsupported')
		card.vm.$emit('open-external')
		expect(wrapper.emitted('open-external')).toHaveLength(1)
	})
})
