/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { defineComponent, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import FileViewerContent from '../../../src/components/file-preview/FileViewerContent.vue'

const toggleAnnotationsSpy = vi.fn()
const toggleEditModeSpy = vi.fn()
const exitEditModeSpy = vi.fn()

const AnnotatableFilePreviewStub = defineComponent({
	name: 'AnnotatableFilePreview',
	props: ['filePath', 'fileName', 'canAnnotate', 'annotations'],
	emits: ['update:annotations', 'update:is-editing'],
	setup() {
		const currentPage = ref(3)
		const totalPages = ref(8)
		const fileSizeBytes = ref(12345)
		const pageResolutions = ref([])
		const showAnnotationsState = ref(true)
		return {
			currentPage,
			totalPages,
			fileSizeBytes,
			pageResolutions,
			showAnnotationsState,
			toggleAnnotations: toggleAnnotationsSpy,
			toggleEditMode: toggleEditModeSpy,
			exitEditMode: exitEditModeSpy,
		}
	},
	template: '<div data-test="annotatable-preview-stub" />',
})

describe('FileViewerContent.vue', () => {
	it('renders compact file header, wires AnnotatableFilePreview, and exposes currentPage & exitEditMode', async () => {
		toggleAnnotationsSpy.mockClear()
		toggleEditModeSpy.mockClear()
		exitEditModeSpy.mockClear()

		const wrapper = mount(FileViewerContent, {
			props: {
				file: { id: 1, path: 'notes.pdf', fileSize: 1024 },
				filePath: '/api/file/1',
				fileName: 'notes.pdf',
				isPdf: true,
				annotationContext: { libraryId: 1, setlistId: 2, setlistFileId: 1, fileId: 99 },
				showBack: true,
			},
			global: {
				stubs: {
					AnnotatableFilePreview: AnnotatableFilePreviewStub,
				},
			},
		})

		expect(wrapper.find('[data-test="file-viewer-header"]').text()).toContain('notes.pdf')
		expect(wrapper.vm.currentPage).toBe(3)

		await wrapper.find('[data-test="toggle-annotations-button"]').trigger('click')
		await wrapper.find('[data-test="edit-annotations-button"]').trigger('click')
		await wrapper.find('[data-test="file-viewer-back-button"]').trigger('click')
		await wrapper.find('button[aria-label="Fullscreen"]').trigger('click')

		expect(toggleAnnotationsSpy).toHaveBeenCalledTimes(1)
		expect(toggleEditModeSpy).toHaveBeenCalledTimes(1)
		expect(wrapper.emitted('back')).toHaveLength(1)
		expect(wrapper.emitted('toggle-fullscreen')).toHaveLength(1)

		wrapper.vm.exitEditMode()
		expect(exitEditModeSpy).toHaveBeenCalledTimes(1)
	})

	it('renders the #missing-file slot when filePath is empty', () => {
		const wrapper = mount(FileViewerContent, {
			props: {
				file: { id: 1, path: '' },
				filePath: '',
				isPdf: false,
				annotationContext: { songId: 1, fileId: 0 },
			},
			slots: {
				missingFile: '<div data-test="missing-slot">File missing</div>',
			},
			global: {
				stubs: {
					AnnotatableFilePreview: AnnotatableFilePreviewStub,
				},
			},
		})

		expect(wrapper.find('[data-test="annotatable-preview-stub"]').exists()).toBe(false)
		expect(wrapper.find('[data-test="missing-slot"]').text()).toBe('File missing')
	})
})
