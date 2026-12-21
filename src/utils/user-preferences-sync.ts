/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { loadState } from '@nextcloud/initial-state'
import { OCS_JSON_HEADERS, ocsGet, ocsPut } from '../api/ocs'
import { isEffectivelyOffline } from '../composables/useOnlineStatus'

export interface UserUiPreferences {
	song_view_mode?: string
	song_sort_key?: string
	song_sort_order?: string
	song_visible_columns?: string[]
	songs_page_size?: number | 'all'
	song_click_mode?: string
	song_group_related?: boolean
	stage_clock_mode?: string
	stage_input_mapping?: Record<string, unknown>
	active_voices?: Record<string, number | null>
	stylus_settings?: Record<string, unknown>
	setlist_breaks?: Record<string, unknown>
	setlist_concert_plans?: Record<string, unknown>
}

type PreferencesListener = (prefs: UserUiPreferences) => void

const DEBOUNCE_MS = 350

let cachedPrefs: UserUiPreferences = {}
let pendingPatch: Partial<UserUiPreferences> = {}
let flushTimer: ReturnType<typeof setTimeout> | null = null
let hasFetched = false
let fetchPromise: Promise<UserUiPreferences> | null = null
const listeners = new Set<PreferencesListener>()

/**
 * Checks whether an authenticated Nextcloud browser session is present so
 * public shares, offline sessions, and isolated happy-dom tests do not fire
 * unauthenticated background requests.
 */
export function canSyncUserPreferences(forceAllow = false): boolean {
	if (forceAllow) return true
	if (typeof window === 'undefined' || isEffectivelyOffline()) return false
	try {
		if (loadState('sheetmusic', 'isPublicShare', false)) {
			return false
		}
	} catch {
		// initial-state unavailable
	}
	const win = window as unknown as { OC?: { requestToken?: string; currentUser?: string | null } }
	return Boolean(win.OC?.requestToken || win.OC?.currentUser)
}

export function onUserPreferencesHydrated(listener: PreferencesListener): () => void {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

export async function hydrateUserPreferences(forceAllow = false): Promise<UserUiPreferences> {
	if (!canSyncUserPreferences(forceAllow)) {
		return cachedPrefs
	}
	if (hasFetched) {
		return cachedPrefs
	}
	if (fetchPromise) {
		return fetchPromise
	}

	fetchPromise = ocsGet<UserUiPreferences>('/api/user/preferences', { headers: OCS_JSON_HEADERS })
		.then((remote) => {
			hasFetched = true
			if (remote && typeof remote === 'object') {
				cachedPrefs = { ...remote, ...pendingPatch }
				for (const listener of listeners) {
					listener(cachedPrefs)
				}
			}
			return cachedPrefs
		})
		.catch(() => cachedPrefs)
		.finally(() => {
			fetchPromise = null
		})

	return fetchPromise
}

export async function flushUserPreferencesSync(forceAllow = false): Promise<void> {
	if (flushTimer !== null) {
		clearTimeout(flushTimer)
		flushTimer = null
	}
	const patch = pendingPatch
	if (Object.keys(patch).length === 0 || !canSyncUserPreferences(forceAllow)) {
		return
	}
	pendingPatch = {}
	try {
		const saved = await ocsPut<UserUiPreferences>(
			'/api/user/preferences',
			{ preferences: patch },
			{ headers: OCS_JSON_HEADERS },
		)
		if (saved && typeof saved === 'object') {
			cachedPrefs = { ...cachedPrefs, ...saved }
		}
	} catch {
		// Retain local cache; next mutation will retry
	}
}

export function queueUserPreferencesUpdate(patch: Partial<UserUiPreferences>, forceAllow = false): void {
	cachedPrefs = { ...cachedPrefs, ...patch }
	if (!canSyncUserPreferences(forceAllow)) {
		return
	}
	pendingPatch = { ...pendingPatch, ...patch }
	if (flushTimer !== null) {
		clearTimeout(flushTimer)
	}
	flushTimer = setTimeout(() => {
		flushTimer = null
		void flushUserPreferencesSync(forceAllow)
	}, DEBOUNCE_MS)
}

export function resetUserPreferencesSyncForTests(): void {
	if (flushTimer !== null) {
		clearTimeout(flushTimer)
		flushTimer = null
	}
	cachedPrefs = {}
	pendingPatch = {}
	hasFetched = false
	fetchPromise = null
	listeners.clear()
}
