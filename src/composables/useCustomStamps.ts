/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { computed } from 'vue'
import type { CustomStamp } from '../types/annotation'
import { DEFAULT_CUSTOM_STAMP_CATEGORY, getCustomStampCategories } from '../utils/customStamps'
import { createSyncedCollectionStore } from './createSyncedCollectionStore'

const store = createSyncedCollectionStore<CustomStamp>({
	storageKey: 'sheetmusic:custom-stamps:v1',
	endpoint: '/api/custom-stamps',
	responseKey: 'stamps',
})

export function resetCustomStampsCacheForTests(): void {
	store.resetForTests()
}

export function useCustomStamps() {
	store.ensureLocalHydrated()

	const categories = computed(() => getCustomStampCategories(store.items.value))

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
		const existingIdx = store.items.value.findIndex((s) => s.id === stamp.id)
		const next = existingIdx >= 0
			? store.items.value.map((s, idx) => (idx === existingIdx ? stamp : s))
			: [...store.items.value, stamp]
		await store.persist(next)
		return stamp
	}

	async function deleteStamp(stampId: string): Promise<void> {
		const next = store.items.value.filter((s) => s.id !== stampId)
		await store.persist(next)
	}

	async function reorderStamp(stampId: string, direction: 'up' | 'down'): Promise<void> {
		const idx = store.items.value.findIndex((s) => s.id === stampId)
		if (idx < 0) return
		const targetIdx = direction === 'up' ? idx - 1 : idx + 1
		if (targetIdx < 0 || targetIdx >= store.items.value.length) return
		const next = [...store.items.value]
		const [moved] = next.splice(idx, 1)
		next.splice(targetIdx, 0, moved)
		await store.persist(next)
	}

	async function saveAllStamps(next: CustomStamp[]): Promise<void> {
		await store.persist(next)
	}

	void store.syncFromServer()

	return {
		stamps: store.items,
		categories,
		syncFromServer: store.syncFromServer,
		saveStamp,
		deleteStamp,
		reorderStamp,
		saveAllStamps,
	}
}
