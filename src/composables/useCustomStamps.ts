/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { computed, shallowRef } from 'vue'
import { ocsGet, ocsPut } from '../api/ocs'
import type { CustomStamp } from '../types/annotation'
import { DEFAULT_CUSTOM_STAMP_CATEGORY, getCustomStampCategories } from '../utils/customStamps'
import { isEffectivelyOffline } from './useOnlineStatus'

const STORAGE_KEY = 'sheetmusic:custom-stamps:v1'

const sharedStamps = shallowRef<CustomStamp[]>([])
let hasHydratedLocal = false
let hasSyncedRemote = false

function readLocalStamps(): CustomStamp[] {
	if (typeof window === 'undefined') return []
	try {
		const raw = window.localStorage.getItem(STORAGE_KEY)
		if (!raw) return []
		const parsed = JSON.parse(raw)
		return Array.isArray(parsed) ? parsed : []
	} catch {
		return []
	}
}

function writeLocalStamps(stamps: CustomStamp[]): void {
	if (typeof window === 'undefined') return
	try {
		window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stamps))
	} catch {
		// Ignore storage quota errors
	}
}

function ensureLocalHydrated(): void {
	if (hasHydratedLocal) return
	hasHydratedLocal = true
	sharedStamps.value = readLocalStamps()
}

export function resetCustomStampsCacheForTests(): void {
	sharedStamps.value = []
	hasHydratedLocal = false
	hasSyncedRemote = false
}

export function useCustomStamps() {
	ensureLocalHydrated()

	const categories = computed(() => getCustomStampCategories(sharedStamps.value))

	async function syncFromServer(force = false): Promise<void> {
		if ((hasSyncedRemote && !force) || isEffectivelyOffline()) return
		hasSyncedRemote = true
		try {
			const res = await ocsGet<{ stamps?: CustomStamp[] }>('/api/custom-stamps')
			if (Array.isArray(res?.stamps) && (res.stamps.length > 0 || sharedStamps.value.length === 0)) {
				sharedStamps.value = res.stamps
				writeLocalStamps(res.stamps)
			}
		} catch {
			// Offline or endpoint unavailable; keep local cache
		}
	}

	async function persistStamps(next: CustomStamp[]): Promise<void> {
		sharedStamps.value = next
		writeLocalStamps(next)
		if (isEffectivelyOffline()) return
		try {
			const res = await ocsPut<{ stamps?: CustomStamp[] }>('/api/custom-stamps', { stamps: next })
			if (Array.isArray(res?.stamps)) {
				sharedStamps.value = res.stamps
				writeLocalStamps(res.stamps)
			}
		} catch {
			// Local cache already updated
		}
	}

	async function saveStamp(
		input: Omit<CustomStamp, 'id'> & { id?: string },
	): Promise<CustomStamp> {
		const trimmedName = input.name.trim() || 'Custom Stamp'
		const trimmedCategory = input.category.trim() || DEFAULT_CUSTOM_STAMP_CATEGORY
		const stamp: CustomStamp = {
			id: input.id || `stamp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
			name: trimmedName,
			category: trimmedCategory,
			kind: input.kind,
			content: input.content,
			aspectRatio: Math.max(0.1, Math.min(10, Number(input.aspectRatio) || 1)),
			tintable: input.kind !== 'image' && Boolean(input.tintable),
		}
		const existingIdx = sharedStamps.value.findIndex((s) => s.id === stamp.id)
		const next = existingIdx >= 0
			? sharedStamps.value.map((s, idx) => (idx === existingIdx ? stamp : s))
			: [...sharedStamps.value, stamp]
		await persistStamps(next)
		return stamp
	}

	async function deleteStamp(stampId: string): Promise<void> {
		const next = sharedStamps.value.filter((s) => s.id !== stampId)
		await persistStamps(next)
	}

	async function reorderStamp(stampId: string, direction: 'up' | 'down'): Promise<void> {
		const idx = sharedStamps.value.findIndex((s) => s.id === stampId)
		if (idx < 0) return
		const targetIdx = direction === 'up' ? idx - 1 : idx + 1
		if (targetIdx < 0 || targetIdx >= sharedStamps.value.length) return
		const next = [...sharedStamps.value]
		const [moved] = next.splice(idx, 1)
		next.splice(targetIdx, 0, moved)
		await persistStamps(next)
	}

	async function saveAllStamps(next: CustomStamp[]): Promise<void> {
		await persistStamps(next)
	}

	void syncFromServer()

	return {
		stamps: sharedStamps,
		categories,
		syncFromServer,
		saveStamp,
		deleteStamp,
		reorderStamp,
		saveAllStamps,
	}
}
