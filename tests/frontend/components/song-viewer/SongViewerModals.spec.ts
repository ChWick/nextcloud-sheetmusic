import { config, flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import type { Song, SongFile } from '../../../../src/types/song'
import SongViewerModals from '../../../../src/components/song-viewer/SongViewerModals.vue'
import DeleteSongDialog from '../../../../src/components/DeleteSongDialog.vue'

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
	const file = { id: 100, path: '/Songs/Demo/score.pdf', type: 1 } as SongFile
	const song = { id: 42, title: 'Test Song', files: [file] } as unknown as Song
	return {
		song,
		allSongs: [song],
		libraryId: 1,
		songFilesCount: 1,
		songPdfFiles: [file],
		selectedFileId: 100,
		catalogVoices: [],
		activeVoiceId: null,
		entityListsProps: {},
		fileVersions: [],
		isLoadingVersions: false,
		isRevertingVersion: false,
		performanceItems: [],
		annotations: [],
		canWrite: true,
		autoStartPractice: false,
		inspectorInitialTab: 'info' as const,
		bookmarksDialogFileId: null,
		addToSetlistBookmark: null,
		isDeleteDialogOpen: false,
		isAddToSetlistOpen: false,
		isVersionsModalOpen: false,
		isMergePdfsModalOpen: false,
		isPerformanceMode: false,
		isInspectorOpen: false,
		isBookmarksDialogOpen: false,
		isExportPdfOpen: false,
		...overrides,
	}
}

describe('SongViewerModals', () => {
	it('forwards deleted event from DeleteSongDialog', async () => {
		const wrapper = mount(SongViewerModals, {
			props: createProps({ isDeleteDialogOpen: true }),
		})
		await flushPromises()

		const deleteDialog = wrapper.findComponent(DeleteSongDialog)
		expect(deleteDialog.exists()).toBe(true)

		deleteDialog.vm.$emit('deleted', { songs: [] }, 42)
		expect(wrapper.emitted('deleted')).toEqual([[{ songs: [] }, 42]])
	})

	it('updates v-model open states when child dialogs emit close', async () => {
		const wrapper = mount(SongViewerModals, {
			props: createProps({ isDeleteDialogOpen: true }),
		})
		await flushPromises()

		const deleteDialog = wrapper.findComponent(DeleteSongDialog)
		deleteDialog.vm.$emit('update:open', false)
		expect(wrapper.emitted('update:isDeleteDialogOpen')).toEqual([[false]])
	})
})
