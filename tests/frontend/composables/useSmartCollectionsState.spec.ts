import { computed, ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useSmartCollectionsState } from '../../../src/composables/useSmartCollectionsState'
import type { SmartCollection } from '../../../src/utils/smart-collections'
import type { Song } from '../../../src/types/song'

const mockPersistSmartCollection = vi.fn().mockResolvedValue(undefined)
const mockRemoveSmartCollection = vi.fn().mockResolvedValue(undefined)
const mockPersistSongOpened = vi.fn().mockResolvedValue(new Map([[1, 1700000000]]))

vi.mock('../../../src/api/practiceAndSmartCollections', () => ({
	fetchSmartCollections: vi.fn().mockResolvedValue([]),
	fetchPracticeData: vi.fn().mockResolvedValue(undefined),
	fetchRecentlyOpened: vi.fn().mockResolvedValue(new Map()),
	persistSmartCollection: (...args: unknown[]) => mockPersistSmartCollection(...args),
	removeSmartCollection: (...args: unknown[]) => mockRemoveSmartCollection(...args),
	persistSongOpened: (...args: unknown[]) => mockPersistSongOpened(...args),
}))

describe('useSmartCollectionsState', () => {
	beforeEach(() => {
		vi.clearAllMocks()
		localStorage.clear()
	})

	it('creates, updates, deletes smart collections and saves filter presets', () => {
		const activeSmartCollectionId = ref<string | null>(null)
		const applySmartCollection = vi.fn((c: SmartCollection | null) => {
			activeSmartCollectionId.value = c?.id ?? null
		})
		const routeQuery = ref<Record<string, string>>({ composers: 'Bach' })

		const state = useSmartCollectionsState({
			getLibraryId: () => 3,
			hasSongParamInUrl: computed(() => false),
			openSong: computed(() => null),
			activeSmartCollectionId,
			getSortedSongs: () => [{ id: 1, title: 'Toccata', duration: 180 } as unknown as Song],
			getRouteQuery: () => routeQuery.value,
			applySmartCollection,
		})

		expect(state.canSaveCurrentPreset.value).toBe(true)

		state.openNewSmartCollection()
		expect(state.isSmartEditorOpen.value).toBe(true)
		expect(state.editingSmartCollection.value).toBeNull()

		const col: SmartCollection = { id: 'custom-1', name: 'Favorites', matchMode: 'all', rules: [{ type: 'rating-min', value: 4 }] }
		state.handleSaveSmartCollection(col)
		expect(state.userSmartCollections.value).toEqual([col])
		expect(mockPersistSmartCollection).toHaveBeenCalledWith(3, col)
		expect(applySmartCollection).toHaveBeenCalledWith(col)
		expect(state.isSmartEditorOpen.value).toBe(false)

		state.handleDeleteSmartCollection('custom-1')
		expect(state.userSmartCollections.value).toEqual([])
		expect(mockRemoveSmartCollection).toHaveBeenCalledWith(3, 'custom-1')
		expect(applySmartCollection).toHaveBeenLastCalledWith(null)

		state.handleSaveFilterPreset('Bach Preset')
		expect(state.userSmartCollections.value).toHaveLength(1)
		expect(state.userSmartCollections.value[0].name).toBe('Bach Preset')
		expect(state.userSmartCollections.value[0].filterQuery).toEqual({ composers: 'Bach' })

		state.isSmartPerformanceOpen.value = true
		expect(state.smartPerformanceItems.value).toHaveLength(1)
		expect(state.smartPerformanceItems.value[0].songTitle).toBe('Toccata')
	})
})
