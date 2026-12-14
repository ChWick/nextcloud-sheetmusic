import { config, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import type { Song, SongFile } from '../../../../src/types/song'
import SongPdfModifierModals from '../../../../src/components/song-pdf/SongPdfModifierModals.vue'
import ConfirmDeleteDialog from '../../../../src/components/ConfirmDeleteDialog.vue'
import SongPdfVersionsModal from '../../../../src/components/song-pdf/SongPdfVersionsModal.vue'
import SongPageOrderZoomModal from '../../../../src/components/song-pdf/SongPageOrderZoomModal.vue'

config.global.stubs = { teleport: true }

vi.mock('focus-trap', () => ({
	createFocusTrap: () => ({
		activate: vi.fn(),
		deactivate: vi.fn(),
		pause: vi.fn(),
		unpause: vi.fn(),
	}),
}))

function createProps(overrides: Record<string, any> = {}) {
	const file = { id: 10, path: '/Songs/Demo/score.pdf', type: 1 } as SongFile
	const song = { id: 5, title: 'Demo Song', files: [file] } as unknown as Song
	return {
		song,
		libraryId: 1,
		targetFile: file,
		songPdfFiles: [file],
		totalPages: 4,
		activePdfDoc: null,
		pageRotations: [0, 90, 0, 0],
		pageRotateCropToOriginal: {},
		pageCrops: {},
		pageEnhancements: {},
		hasAnyChange: true,
		joinModalPageA: 1,
		joinModalPageB: 2,
		placeOnPageInitialPage: 1,
		fileVersions: [],
		isLoadingVersions: false,
		isRevertingVersion: false,
		isDiscardConfirmOpen: false,
		discardConfirmMessage: 'Discard unsaved edits?',
		zoomPageNum: 2,
		zoomHighResCache: {},
		zoomThumbnailUrl: undefined,
		isLoadingZoomHighRes: false,
		isCropModalOpen: false,
		cropModalPage: 1,
		isJoinModalOpen: false,
		isPlaceOnPageModalOpen: false,
		isRotateModalOpen: false,
		rotateModalPage: 1,
		isEnhanceModalOpen: false,
		enhanceModalPage: 1,
		isVersionsModalOpen: false,
		isPageOrderModalOpen: false,
		isMergePdfsModalOpen: false,
		isZoomModalOpen: false,
		...overrides,
	}
}

describe('SongPdfModifierModals', () => {
	it('forwards confirm and cancel events from ConfirmDeleteDialog', () => {
		const wrapper = mount(SongPdfModifierModals, {
			props: createProps({ isDiscardConfirmOpen: true }),
		})

		const dialog = wrapper.findComponent(ConfirmDeleteDialog)
		expect(dialog.exists()).toBe(true)
		expect(wrapper.text()).toContain('Discard unsaved edits?')

		dialog.vm.$emit('confirm')
		dialog.vm.$emit('close')

		expect(wrapper.emitted('confirm-discard')).toHaveLength(1)
		expect(wrapper.emitted('cancel-discard')).toHaveLength(1)
	})

	it('forwards version history actions from SongPdfVersionsModal', () => {
		const wrapper = mount(SongPdfModifierModals, {
			props: createProps({
				isVersionsModalOpen: true,
				fileVersions: [{ revision: 123, timestamp: 1700000000, size: 1024 }],
			}),
		})

		const versionsModal = wrapper.findComponent(SongPdfVersionsModal)
		versionsModal.vm.$emit('discard-unsaved')
		versionsModal.vm.$emit('revert', 123)

		expect(wrapper.emitted('discard-unsaved')).toHaveLength(1)
		expect(wrapper.emitted('revert-version')).toEqual([[123]])
	})

	it('forwards zoom lightbox prev/next navigation as go-to-zoom-page events', () => {
		const wrapper = mount(SongPdfModifierModals, {
			props: createProps({
				isZoomModalOpen: true,
				zoomPageNum: 2,
			}),
		})

		const zoomModal = wrapper.findComponent(SongPageOrderZoomModal)
		zoomModal.vm.$emit('prev')
		zoomModal.vm.$emit('next')

		expect(wrapper.emitted('go-to-zoom-page')).toEqual([[1], [3]])
	})
})
