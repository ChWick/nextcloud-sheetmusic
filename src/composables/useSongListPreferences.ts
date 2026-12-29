import { ref, watch } from 'vue'
import { DEFAULT_VISIBLE_COLUMNS, type SongColumn } from '../types/song'
import type { SortKey, SortOrder } from '../utils/song-formatter'
import type { ViewMode } from '../components/songs/song-view-columns'
import type { PageSize } from '../types/ui-contracts'
import {
	hydrateUserPreferences,
	onUserPreferencesHydrated,
	queueUserPreferencesUpdate,
} from '../utils/user-preferences-sync'
import { isTouchPrimary } from '../utils/touch-device'

export type SongClickMode = 'hub' | 'player'

const DEFAULT_PAGE_SIZE: PageSize = 50
const MAX_TOUCH_HYDRATED_PAGE_SIZE = 100

/**
 * Clamp persisted/synced page sizes on touch-primary devices (tablets/phones)
 * so a desktop `'all'` or `250` setting cannot mount thousands of DOM rows and
 * trigger browser tab OOM crashes on load or filter changes.
 */
function sanitizeInitialPageSize(size: PageSize): PageSize {
	if (!isTouchPrimary.value) return size
	if (size === 'all' || (typeof size === 'number' && size > MAX_TOUCH_HYDRATED_PAGE_SIZE)) {
		return DEFAULT_PAGE_SIZE
	}
	return size
}

function readStoredColumns(): SongColumn[] {
	const stored = localStorage.getItem('sheetmusic_song_visible_columns')
		?? localStorage.getItem('mobilesheetsmanager_song_visible_columns')
	if (!stored) return DEFAULT_VISIBLE_COLUMNS
	try {
		const parsed = JSON.parse(stored)
		if (Array.isArray(parsed) && parsed.length > 0) return parsed
	} catch {
		// fallback to defaults
	}
	return DEFAULT_VISIBLE_COLUMNS
}

function readStoredPageSize(): PageSize {
	try {
		const saved = localStorage.getItem('sheetmusic_songs_page_size')
		if (saved === 'all') return 'all'
		if (saved) {
			const num = parseInt(saved, 10)
			if (!isNaN(num) && num > 0) return num
		}
	} catch {
		// fallback to default
	}
	return DEFAULT_PAGE_SIZE
}

export function useSongListPreferences() {
	const viewMode = ref<ViewMode>(
		(localStorage.getItem('sheetmusic_song_view_mode')
			?? localStorage.getItem('mobilesheetsmanager_song_view_mode')) as ViewMode || 'table',
	)

	const sortKey = ref<SortKey>(
		(localStorage.getItem('sheetmusic_song_sort_key')
			?? localStorage.getItem('mobilesheetsmanager_song_sort_key')) as SortKey || 'title',
	)

	const sortOrder = ref<SortOrder>(
		(localStorage.getItem('sheetmusic_song_sort_order')
			?? localStorage.getItem('mobilesheetsmanager_song_sort_order')) as SortOrder || 'asc',
	)

	const visibleColumns = ref<SongColumn[]>(readStoredColumns())
	const pageSize = ref<PageSize>(sanitizeInitialPageSize(readStoredPageSize()))
	const songClickMode = ref<SongClickMode>(
		localStorage.getItem('sheetmusic_song_click_mode') === 'player' ? 'player' : 'hub',
	)
	const groupRelatedSongs = ref<boolean>(
		localStorage.getItem('sheetmusic_song_group_related') === '1',
	)

	let isHydratingRemote = false
	onUserPreferencesHydrated((remote) => {
		isHydratingRemote = true
		try {
			if (remote.song_view_mode) viewMode.value = remote.song_view_mode as ViewMode
			if (remote.song_sort_key) sortKey.value = remote.song_sort_key as SortKey
			if (remote.song_sort_order) sortOrder.value = remote.song_sort_order as SortOrder
			if (Array.isArray(remote.song_visible_columns) && remote.song_visible_columns.length > 0) {
				visibleColumns.value = remote.song_visible_columns as SongColumn[]
			}
			if (remote.songs_page_size === 'all' || (typeof remote.songs_page_size === 'number' && remote.songs_page_size > 0)) {
				pageSize.value = sanitizeInitialPageSize(remote.songs_page_size)
			}
			if (remote.song_click_mode === 'player' || remote.song_click_mode === 'hub') {
				songClickMode.value = remote.song_click_mode
			}
			if (typeof remote.song_group_related === 'boolean') {
				groupRelatedSongs.value = remote.song_group_related
			}
		} finally {
			isHydratingRemote = false
		}
	})
	void hydrateUserPreferences()

	watch(viewMode, (newMode) => {
		localStorage.setItem('sheetmusic_song_view_mode', newMode)
		if (!isHydratingRemote) queueUserPreferencesUpdate({ song_view_mode: newMode })
	})

	watch(sortKey, (newKey) => {
		localStorage.setItem('sheetmusic_song_sort_key', newKey)
		if (!isHydratingRemote) queueUserPreferencesUpdate({ song_sort_key: newKey })
	})

	watch(sortOrder, (newOrder) => {
		localStorage.setItem('sheetmusic_song_sort_order', newOrder)
		if (!isHydratingRemote) queueUserPreferencesUpdate({ song_sort_order: newOrder })
	})

	watch(visibleColumns, (newCols) => {
		localStorage.setItem('sheetmusic_song_visible_columns', JSON.stringify(newCols))
		if (!isHydratingRemote) queueUserPreferencesUpdate({ song_visible_columns: [...newCols] })
	}, { deep: true })

	watch(pageSize, (newSize) => {
		try {
			localStorage.setItem('sheetmusic_songs_page_size', String(newSize))
		} catch {
			// ignore storage errors
		}
		if (!isHydratingRemote) queueUserPreferencesUpdate({ songs_page_size: newSize })
	})

	watch(songClickMode, (mode) => {
		try {
			localStorage.setItem('sheetmusic_song_click_mode', mode)
		} catch {
			// ignore storage errors
		}
		if (!isHydratingRemote) queueUserPreferencesUpdate({ song_click_mode: mode })
	})

	watch(groupRelatedSongs, (enabled) => {
		try {
			localStorage.setItem('sheetmusic_song_group_related', enabled ? '1' : '0')
		} catch {
			// ignore storage errors
		}
		if (!isHydratingRemote) queueUserPreferencesUpdate({ song_group_related: enabled })
	})

	return {
		viewMode,
		sortKey,
		sortOrder,
		visibleColumns,
		pageSize,
		songClickMode,
		groupRelatedSongs,
	}
}
