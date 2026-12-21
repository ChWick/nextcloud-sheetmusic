/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { computed, onBeforeUnmount, ref, type Ref } from 'vue'
import { showError, showInfo, showSuccess } from '@nextcloud/dialogs'
import { translate as t } from '@nextcloud/l10n'
import type { Setlist, Song } from '../types/song'
import {
	getOfflineSetlistMap,
	isOfflineSetlistsSupported,
	removeSetlistOffline,
	syncSetlistOffline,
} from '../utils/offlineSetlists'

export function useSetlistOfflineSync(options: {
	getLibraryId: () => number
	selectedSetlist: Ref<Setlist | null>
	songs: Ref<Song[]>
}) {
	const offlineSupported = isOfflineSetlistsSupported()
	const offlineSetlistMap = ref(getOfflineSetlistMap())
	const syncingProgressBySetlistId = ref<Record<number, string>>({})

	function refreshOfflineMap() {
		offlineSetlistMap.value = getOfflineSetlistMap()
	}

	const offlineSetlistIds = computed(() =>
		Object.values(offlineSetlistMap.value)
			.filter((entry) => entry.libraryId === options.getLibraryId())
			.map((entry) => entry.setlistId),
	)

	const syncingOfflineSetlistIds = computed(() =>
		Object.keys(syncingProgressBySetlistId.value).map(Number),
	)

	const isSelectedSetlistOffline = computed(() =>
		Boolean(options.selectedSetlist.value && offlineSetlistIds.value.includes(options.selectedSetlist.value.id)),
	)

	const isSelectedSetlistSyncingOffline = computed(() =>
		Boolean(options.selectedSetlist.value && options.selectedSetlist.value.id in syncingProgressBySetlistId.value),
	)

	const selectedSetlistOfflineProgressText = computed(() =>
		options.selectedSetlist.value ? (syncingProgressBySetlistId.value[options.selectedSetlist.value.id] ?? '') : '',
	)

	const selectedSetlistOfflineSyncedAt = computed<number | null>(() => {
		const sl = options.selectedSetlist.value
		if (!sl) return null
		const rec = offlineSetlistMap.value[`${options.getLibraryId()}:${sl.id}`]
		return rec?.syncedAt ?? null
	})

	async function syncSelectedSetlistNow() {
		if (!options.selectedSetlist.value) return
		const setlistId = options.selectedSetlist.value.id
		if (setlistId in syncingProgressBySetlistId.value) return

		syncingProgressBySetlistId.value = {
			...syncingProgressBySetlistId.value,
			[setlistId]: t('sheetmusic', 'Syncing…'),
		}
		try {
			const synced = await syncSetlistOffline({
				libraryId: options.getLibraryId(),
				setlistId,
				songs: options.songs.value,
				onProgress: (done, total) => {
					syncingProgressBySetlistId.value = {
						...syncingProgressBySetlistId.value,
						[setlistId]: `${done}/${total}`,
					}
				},
			})
			refreshOfflineMap()
			if (synced.hasChanges) {
				showInfo(t('sheetmusic', 'Offline setlist "{name}" synced with latest changes.', { name: synced.setlistName ?? '' }))
			}
		} catch {
			showError(t('sheetmusic', 'Could not sync offline setlist.'))
		} finally {
			const next = { ...syncingProgressBySetlistId.value }
			delete next[setlistId]
			syncingProgressBySetlistId.value = next
		}
	}

	let resyncTimer: ReturnType<typeof setTimeout> | null = null

	function scheduleSelectedSetlistResync(delayMs = 1000) {
		if (!offlineSupported || !isSelectedSetlistOffline.value) return
		const targetSetlistId = options.selectedSetlist.value?.id
		if (!targetSetlistId) return
		if (resyncTimer) {
			clearTimeout(resyncTimer)
		}
		resyncTimer = setTimeout(() => {
			resyncTimer = null
			if (options.selectedSetlist.value?.id === targetSetlistId && isSelectedSetlistOffline.value) {
				void syncSelectedSetlistNow()
			}
		}, delayMs)
	}

	onBeforeUnmount(() => {
		if (resyncTimer) {
			clearTimeout(resyncTimer)
			resyncTimer = null
		}
	})

	async function removeOffline(setlistId: number) {
		await removeSetlistOffline(options.getLibraryId(), setlistId)
		refreshOfflineMap()
	}

	async function toggleSelectedSetlistOffline() {
		if (!options.selectedSetlist.value) return
		const setlistId = options.selectedSetlist.value.id
		if (setlistId in syncingProgressBySetlistId.value) return

		if (offlineSetlistIds.value.includes(setlistId)) {
			await removeOffline(setlistId)
			showSuccess(t('sheetmusic', 'Removed setlist from offline storage.'))
			return
		}

		syncingProgressBySetlistId.value = {
			...syncingProgressBySetlistId.value,
			[setlistId]: t('sheetmusic', 'Saving offline…'),
		}
		try {
			await syncSetlistOffline({
				libraryId: options.getLibraryId(),
				setlistId,
				songs: options.songs.value,
				onProgress: (done, total) => {
					syncingProgressBySetlistId.value = {
						...syncingProgressBySetlistId.value,
						[setlistId]: `${done}/${total}`,
					}
				},
			})
			refreshOfflineMap()
			showSuccess(t('sheetmusic', 'Setlist is now available offline.'))
		} catch {
			showError(t('sheetmusic', 'Could not cache all setlist files for offline use.'))
		} finally {
			const next = { ...syncingProgressBySetlistId.value }
			delete next[setlistId]
			syncingProgressBySetlistId.value = next
		}
	}

	return {
		offlineSupported,
		offlineSetlistIds,
		syncingOfflineSetlistIds,
		isSelectedSetlistOffline,
		isSelectedSetlistSyncingOffline,
		selectedSetlistOfflineProgressText,
		selectedSetlistOfflineSyncedAt,
		refreshOfflineMap,
		removeOffline,
		scheduleSelectedSetlistResync,
		syncSelectedSetlistNow,
		toggleSelectedSetlistOffline,
	}
}
