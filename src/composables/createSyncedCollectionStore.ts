/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { shallowRef, type ShallowRef } from 'vue'
import { ocsGet, ocsPut } from '../api/ocs'
import { isEffectivelyOffline } from './useOnlineStatus'

export interface SyncedCollectionStoreOptions {
	storageKey: string
	endpoint: string
	responseKey: string
}

export interface SyncedCollectionStore<T> {
	items: ShallowRef<T[]>
	ensureLocalHydrated: () => void
	syncFromServer: (force?: boolean) => Promise<void>
	persist: (next: T[]) => Promise<void>
	resetForTests: () => void
}

/**
 * Create a module-level localStorage-cached collection store backed by a Nextcloud OCS GET/PUT endpoint.
 */
export function createSyncedCollectionStore<T>(
	options: SyncedCollectionStoreOptions,
): SyncedCollectionStore<T> {
	const { storageKey, endpoint, responseKey } = options
	const items = shallowRef<T[]>([])
	let hasHydratedLocal = false
	let hasSyncedRemote = false

	function readLocal(): T[] {
		if (typeof window === 'undefined') return []
		try {
			const raw = window.localStorage.getItem(storageKey)
			if (!raw) return []
			const parsed = JSON.parse(raw)
			return Array.isArray(parsed) ? parsed : []
		} catch {
			return []
		}
	}

	function writeLocal(next: T[]): void {
		if (typeof window === 'undefined') return
		try {
			window.localStorage.setItem(storageKey, JSON.stringify(next))
		} catch {
			// Ignore storage quota errors
		}
	}

	function ensureLocalHydrated(): void {
		if (hasHydratedLocal) return
		hasHydratedLocal = true
		items.value = readLocal()
	}

	async function syncFromServer(force = false): Promise<void> {
		if ((hasSyncedRemote && !force) || isEffectivelyOffline()) return
		hasSyncedRemote = true
		try {
			const res = await ocsGet<Record<string, unknown>>(endpoint)
			const remote = res?.[responseKey]
			if (Array.isArray(remote) && (remote.length > 0 || items.value.length === 0)) {
				items.value = remote as T[]
				writeLocal(remote as T[])
			}
		} catch {
			// Offline or endpoint unavailable; keep local cache
		}
	}

	async function persist(next: T[]): Promise<void> {
		items.value = next
		writeLocal(next)
		if (isEffectivelyOffline()) return
		try {
			const res = await ocsPut<Record<string, unknown>>(endpoint, { [responseKey]: next })
			const remote = res?.[responseKey]
			if (Array.isArray(remote)) {
				items.value = remote as T[]
				writeLocal(remote as T[])
			}
		} catch {
			// Local cache already updated
		}
	}

	function resetForTests(): void {
		items.value = []
		hasHydratedLocal = false
		hasSyncedRemote = false
	}

	return {
		items,
		ensureLocalHydrated,
		syncFromServer,
		persist,
		resetForTests,
	}
}
