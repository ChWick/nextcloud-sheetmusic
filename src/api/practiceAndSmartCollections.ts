/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { isEffectivelyOffline } from '../composables/useOnlineStatus'
import {
	loadPracticeData,
	MIN_AUTO_SESSION_SECONDS,
	recordPracticeSession,
	savePracticeData,
	type PracticeGoals,
	type PracticeSession,
	type PracticeStoreData,
} from '../utils/practice-tracker'
import {
	loadLastOpenedMap,
	loadSmartCollections,
	recordSongOpened,
	saveLastOpenedMap,
	saveSmartCollections,
	validateSmartCollections,
	type SmartCollection,
} from '../utils/smart-collections'
import { ocsDelete, ocsGet, ocsPost, ocsPut } from './ocs'

/**
 * Fetches practice goals & sessions from Nextcloud, updating the local offline cache.
 * Falls back to the local cache when offline or unreachable.
 *
 * @param libraryId Active library ID
 */
export async function fetchPracticeData(libraryId: number): Promise<PracticeStoreData> {
	if (!libraryId) {
		return loadPracticeData(libraryId)
	}
	if (isEffectivelyOffline()) {
		return loadPracticeData(libraryId)
	}
	try {
		const data = await ocsGet<PracticeStoreData>(`/api/libraries/${libraryId}/practice`)
		if (data && typeof data === 'object' && Array.isArray(data.sessions)) {
			savePracticeData(libraryId, data)
			return loadPracticeData(libraryId)
		}
	} catch {
		// Fall back to local cache
	}
	return loadPracticeData(libraryId)
}

/**
 * Records a practice session both in the local cache and on the Nextcloud server.
 *
 * @param libraryId Active library ID
 * @param input Session payload
 * @param options Recording options
 * @param options.minSeconds Minimum duration required to persist (default 5s)
 */
export async function persistPracticeSession(
	libraryId: number,
	input: Omit<PracticeSession, 'id'>,
	options: { minSeconds?: number } = {},
): Promise<PracticeSession | null> {
	const minSeconds = options.minSeconds ?? MIN_AUTO_SESSION_SECONDS
	const local = recordPracticeSession(libraryId, input, { minSeconds })
	if (!local) return null
	if (isEffectivelyOffline()) return local
	try {
		const saved = await ocsPost<PracticeSession>(`/api/libraries/${libraryId}/practice/sessions`, {
			songId: local.songId,
			songTitle: local.songTitle ?? '',
			setlistId: local.setlistId ?? null,
			setlistName: local.setlistName ?? null,
			startedAt: local.startedAt,
			endedAt: local.endedAt,
			durationSeconds: local.durationSeconds,
			tempoBpm: local.tempoBpm ?? null,
			notes: local.notes ?? null,
		})
		if (saved?.id) {
			const cached = loadPracticeData(libraryId)
			cached.sessions = cached.sessions.map((s) => (s.id === local.id ? saved : s))
			savePracticeData(libraryId, cached)
			return saved
		}
	} catch {
		// Local cache already retains the session
	}
	return local
}

/**
 * Deletes a practice session from Nextcloud and the local cache.
 *
 * @param libraryId Active library ID
 * @param sessionId Practice session ID
 */
export async function removePracticeSession(libraryId: number, sessionId: string): Promise<void> {
	const cached = loadPracticeData(libraryId)
	cached.sessions = cached.sessions.filter((s) => s.id !== sessionId)
	savePracticeData(libraryId, cached)
	if (!libraryId || isEffectivelyOffline()) return
	if (!/^\d+$/.test(sessionId)) return
	try {
		await ocsDelete(`/api/libraries/${libraryId}/practice/sessions/${sessionId}`)
	} catch {
		// Ignore offline/transient delete errors
	}
}

/**
 * Saves daily & weekly practice goals to Nextcloud and the local cache.
 *
 * @param libraryId Active library ID
 * @param goals Updated practice goals
 */
export async function persistPracticeGoals(libraryId: number, goals: PracticeGoals): Promise<PracticeGoals> {
	const cached = loadPracticeData(libraryId)
	cached.goals = goals
	savePracticeData(libraryId, cached)
	if (!libraryId || isEffectivelyOffline()) {
		return loadPracticeData(libraryId).goals
	}
	try {
		const saved = await ocsPut<PracticeGoals>(`/api/libraries/${libraryId}/practice/goals`, goals)
		if (saved) {
			const updated = loadPracticeData(libraryId)
			updated.goals = saved
			savePracticeData(libraryId, updated)
			return saved
		}
	} catch {
		// Local cache already updated
	}
	return loadPracticeData(libraryId).goals
}

/**
 * Fetches user smart collections & saved filter presets from Nextcloud,
 * updating the local offline cache.
 *
 * @param libraryId Active library ID
 */
export async function fetchSmartCollections(libraryId: number): Promise<SmartCollection[]> {
	if (!libraryId || isEffectivelyOffline()) {
		return loadSmartCollections(libraryId)
	}
	try {
		const list = await ocsGet<SmartCollection[]>(`/api/libraries/${libraryId}/smart-collections`)
		if (Array.isArray(list)) {
			const clean = validateSmartCollections(list)
			saveSmartCollections(libraryId, clean)
			return clean
		}
	} catch {
		// Fall back to local cache
	}
	return loadSmartCollections(libraryId)
}

/**
 * Upserts a smart collection or filter preset on Nextcloud and in the local cache.
 *
 * @param libraryId Active library ID
 * @param collection Smart collection to save
 */
export async function persistSmartCollection(libraryId: number, collection: SmartCollection): Promise<SmartCollection> {
	const existing = loadSmartCollections(libraryId)
	const idx = existing.findIndex((c) => c.id === collection.id)
	const next = idx >= 0
		? existing.map((c, i) => (i === idx ? collection : c))
		: [...existing, collection]
	saveSmartCollections(libraryId, next)

	if (!libraryId || isEffectivelyOffline()) {
		return collection
	}
	try {
		const saved = await ocsPost<SmartCollection>(`/api/libraries/${libraryId}/smart-collections`, collection)
		if (saved?.id) {
			return saved
		}
	} catch {
		// Local cache already updated
	}
	return collection
}

/**
 * Deletes a smart collection or filter preset from Nextcloud and the local cache.
 *
 * @param libraryId Active library ID
 * @param clientId Smart collection ID
 */
export async function removeSmartCollection(libraryId: number, clientId: string): Promise<void> {
	const next = loadSmartCollections(libraryId).filter((c) => c.id !== clientId)
	saveSmartCollections(libraryId, next)
	if (!libraryId || isEffectivelyOffline()) return
	try {
		await ocsDelete(`/api/libraries/${libraryId}/smart-collections/${encodeURIComponent(clientId)}`)
	} catch {
		// Ignore offline/transient delete errors
	}
}

function parseRecentlyOpenedRecord(raw: unknown): Map<number, number> {
	const map = new Map<number, number>()
	if (!raw || typeof raw !== 'object') return map
	for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
		const id = Number(k)
		const ts = Number(v)
		if (Number.isFinite(id) && id > 0 && Number.isFinite(ts) && ts > 0) {
			map.set(id, ts)
		}
	}
	return map
}

/**
 * Fetches per-user recently opened song timestamps from Nextcloud and updates the local cache.
 * Falls back to local cache when offline or unreachable.
 *
 * @param libraryId Active library ID
 */
export async function fetchRecentlyOpened(libraryId: number): Promise<Map<number, number>> {
	if (!libraryId || isEffectivelyOffline()) {
		return loadLastOpenedMap(libraryId)
	}
	try {
		const data = await ocsGet<Record<string, number>>(`/api/libraries/${libraryId}/recently-opened`)
		if (data && typeof data === 'object') {
			const map = parseRecentlyOpenedRecord(data)
			saveLastOpenedMap(libraryId, map)
			return map
		}
	} catch {
		// Fall back to local cache
	}
	return loadLastOpenedMap(libraryId)
}

/**
 * Records a song open both in the local cache and on the Nextcloud server (per-user).
 *
 * @param libraryId Active library ID
 * @param songId Opened song ID
 * @param atMs Timestamp in ms (defaults to Date.now())
 */
export async function persistSongOpened(
	libraryId: number,
	songId: number,
	atMs: number = Date.now(),
): Promise<Map<number, number>> {
	const local = recordSongOpened(libraryId, songId, atMs)
	if (!libraryId || !songId || isEffectivelyOffline()) {
		return local
	}
	try {
		const data = await ocsPost<Record<string, number>>(`/api/libraries/${libraryId}/recently-opened`, {
			songId,
			openedAt: atMs,
		})
		if (data && typeof data === 'object') {
			const merged = parseRecentlyOpenedRecord(data)
			saveLastOpenedMap(libraryId, merged)
			return merged
		}
	} catch {
		// Local cache already retains the open timestamp
	}
	return local
}
