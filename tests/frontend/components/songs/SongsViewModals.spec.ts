import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import SongsViewModals from '../../../../src/components/songs/SongsViewModals.vue'

describe('SongsViewModals.vue', () => {
	it('renders nothing when all modal flags are closed', () => {
		const wrapper = mount(SongsViewModals, {
			props: {
				selectedLibrary: 1,
				canWrite: true,
				songs: [],
				sortedSongs: [],
				voices: [],
				entityListsProps: { composers: [], arrangers: [] },
				currentLibraryData: { songs: [] } as any,
				openSong: null,
				selectedCount: 0,
				selectedSongIds: [],
				selectedSongs: [],
				isBatchEditorOpen: false,
				isApplyingBatchUpdate: false,
				batchUpdateProgressPercent: 0,
				batchUpdateProgressMessage: '',
				isBatchDeleteDialogOpen: false,
				isMergeDialogOpen: false,
				mergeIssue: null,
				isMerging: false,
				mergeError: '',
				isHistoryModalOpen: false,
				isBatchAddToSetlistOpen: false,
				isBatchClusterDialogOpen: false,
				isSmartEditorOpen: false,
				editingSmartCollection: null,
				lastPracticedBySongId: new Map(),
				lastOpenedBySongId: new Map(),
				isCatalogImportOpen: false,
				isPublicDomainImportOpen: false,
				playingSong: null,
				playingSongItems: [],
				isSmartPerformanceOpen: false,
				smartPerformanceItems: [],
				activeSmartCollection: null,
			},
		})

		expect(wrapper.text().trim()).toBe('')
		expect(wrapper.findAll('[role="dialog"]')).toHaveLength(0)
	})
})
