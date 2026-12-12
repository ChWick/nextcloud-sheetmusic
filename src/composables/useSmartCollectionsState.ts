import { computed, ref, watch, type ComputedRef, type Ref } from 'vue'
import type { LocationQuery } from 'vue-router'
import {
	BUILT_IN_SMART_COLLECTIONS,
	extractFilterQuerySnapshot,
	loadLastOpenedMap,
	loadSmartCollections,
	type SmartCollection,
} from '../utils/smart-collections'
import { getLastPracticedMap } from '../utils/practice-tracker'
import {
	fetchPracticeData,
	fetchRecentlyOpened,
	fetchSmartCollections,
	persistSmartCollection,
	persistSongOpened,
	removeSmartCollection,
} from '../api/practiceAndSmartCollections'
import type { SetlistItem, Song } from '../types/song'

export interface UseSmartCollectionsStateOptions {
	getLibraryId: () => number
	hasSongParamInUrl: ComputedRef<boolean>
	openSong: ComputedRef<Song | null>
	activeSmartCollectionId: Ref<string | null>
	getSortedSongs: () => Song[]
	getRouteQuery: () => LocationQuery
	applySmartCollection: (collection: SmartCollection | null) => void
}

export function useSmartCollectionsState(options: UseSmartCollectionsStateOptions) {
	const userSmartCollections = ref<SmartCollection[]>([])
	const lastPracticedBySongId = ref<Map<number, number>>(new Map())
	const lastOpenedBySongId = ref<Map<number, number>>(new Map())
	const isSmartEditorOpen = ref(false)
	const isSmartPerformanceOpen = ref(false)
	const editingSmartCollection = ref<SmartCollection | null>(null)

	const smartPerformanceItems = computed<SetlistItem[]>(() => {
		if (!isSmartPerformanceOpen.value) return []
		return options.getSortedSongs().map((song, idx) => ({
			id: song.id,
			setlistId: 0,
			songId: song.id,
			position: idx,
			songTitle: song.title,
			duration: song.duration ?? null,
		}))
	})

	watch([options.getLibraryId, options.hasSongParamInUrl], ([libId, viewingSong]) => {
		userSmartCollections.value = loadSmartCollections(libId)
		lastOpenedBySongId.value = loadLastOpenedMap(libId)
		if (!viewingSong) {
			lastPracticedBySongId.value = getLastPracticedMap(libId)
			if (libId > 0) {
				void fetchSmartCollections(libId).then((loaded) => {
					if (options.getLibraryId() === libId) {
						userSmartCollections.value = loaded
					}
				})
				void fetchPracticeData(libId).then(() => {
					if (options.getLibraryId() === libId) {
						lastPracticedBySongId.value = getLastPracticedMap(libId)
					}
				})
				void fetchRecentlyOpened(libId).then((loaded) => {
					if (options.getLibraryId() === libId) {
						lastOpenedBySongId.value = loaded
					}
				})
			}
		}
	}, { immediate: true })

	function recordSongOpened(songId: number) {
		const libId = options.getLibraryId()
		if (songId > 0 && libId > 0) {
			void persistSongOpened(libId, songId).then((updated) => {
				if (options.getLibraryId() === libId) {
					lastOpenedBySongId.value = updated
				}
			})
		}
	}

	watch(
		() => options.openSong.value?.id,
		(songId) => {
			if (songId) {
				recordSongOpened(songId)
			}
		},
		{ immediate: true },
	)

	const allSmartCollections = computed(() => [
		...BUILT_IN_SMART_COLLECTIONS,
		...userSmartCollections.value,
	])

	const activeSmartCollection = computed(() =>
		allSmartCollections.value.find((c) => c.id === options.activeSmartCollectionId.value) ?? null,
	)

	const canSaveCurrentPreset = computed(() =>
		Object.keys(extractFilterQuerySnapshot(options.getRouteQuery())).length > 0,
	)

	function openNewSmartCollection() {
		editingSmartCollection.value = null
		isSmartEditorOpen.value = true
	}

	function openEditSmartCollection(col: SmartCollection) {
		editingSmartCollection.value = col
		isSmartEditorOpen.value = true
	}

	function handleSaveSmartCollection(saved: SmartCollection) {
		const existingIdx = userSmartCollections.value.findIndex((c) => c.id === saved.id)
		const next = existingIdx >= 0
			? userSmartCollections.value.map((c, idx) => (idx === existingIdx ? saved : c))
			: [...userSmartCollections.value, saved]
		userSmartCollections.value = next
		void persistSmartCollection(options.getLibraryId(), saved)
		isSmartEditorOpen.value = false
		editingSmartCollection.value = null
		options.applySmartCollection(saved)
	}

	function handleDeleteSmartCollection(id: string) {
		userSmartCollections.value = userSmartCollections.value.filter((c) => c.id !== id)
		void removeSmartCollection(options.getLibraryId(), id)
		if (options.activeSmartCollectionId.value === id) {
			options.applySmartCollection(null)
		}
	}

	function handleSaveFilterPreset(name: string) {
		const snapshot = extractFilterQuerySnapshot(options.getRouteQuery())
		if (Object.keys(snapshot).length === 0) return
		const activeRules = activeSmartCollection.value?.rules ?? []
		const preset: SmartCollection = {
			id: `preset-${Date.now()}`,
			name,
			matchMode: activeSmartCollection.value?.matchMode ?? 'all',
			rules: activeRules.map((r) => ({ ...r })),
			filterQuery: snapshot,
		}
		userSmartCollections.value = [...userSmartCollections.value, preset]
		void persistSmartCollection(options.getLibraryId(), preset)
		options.applySmartCollection(preset)
	}

	return {
		userSmartCollections,
		lastPracticedBySongId,
		lastOpenedBySongId,
		isSmartEditorOpen,
		isSmartPerformanceOpen,
		editingSmartCollection,
		smartPerformanceItems,
		allSmartCollections,
		activeSmartCollection,
		canSaveCurrentPreset,
		openNewSmartCollection,
		openEditSmartCollection,
		handleSaveSmartCollection,
		handleDeleteSmartCollection,
		handleSaveFilterPreset,
		recordSongOpened,
	}
}
