import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSyncedCollectionStore } from '../../../src/composables/createSyncedCollectionStore'

const mocks = vi.hoisted(() => ({
	ocsGet: vi.fn(),
	ocsPut: vi.fn(),
	offline: false,
}))

vi.mock('../../../src/api/ocs', () => ({
	ocsGet: mocks.ocsGet,
	ocsPut: mocks.ocsPut,
}))

vi.mock('../../../src/composables/useOnlineStatus', () => ({
	isEffectivelyOffline: () => mocks.offline,
}))

describe('createSyncedCollectionStore', () => {
	const storageKey = 'sheetmusic:test-collection:v1'

	beforeEach(() => {
		window.localStorage.clear()
		mocks.ocsGet.mockReset()
		mocks.ocsPut.mockReset()
		mocks.offline = false
	})

	it('hydrates from localStorage once and syncs from server', async () => {
		window.localStorage.setItem(storageKey, JSON.stringify([{ id: 'local-1' }]))
		mocks.ocsGet.mockResolvedValue({ items: [{ id: 'remote-1' }] })

		const store = createSyncedCollectionStore<{ id: string }>({
			storageKey,
			endpoint: '/api/test-items',
			responseKey: 'items',
		})

		store.ensureLocalHydrated()
		expect(store.items.value).toEqual([{ id: 'local-1' }])

		await store.syncFromServer()
		expect(store.items.value).toEqual([{ id: 'remote-1' }])
		expect(JSON.parse(window.localStorage.getItem(storageKey) || '[]')).toEqual([{ id: 'remote-1' }])
	})

	it('persists optimistically locally and skips network when offline', async () => {
		mocks.offline = true
		const store = createSyncedCollectionStore<{ id: string }>({
			storageKey,
			endpoint: '/api/test-items',
			responseKey: 'items',
		})

		await store.persist([{ id: 'offline-1' }])
		expect(store.items.value).toEqual([{ id: 'offline-1' }])
		expect(mocks.ocsPut).not.toHaveBeenCalled()
		expect(JSON.parse(window.localStorage.getItem(storageKey) || '[]')).toEqual([{ id: 'offline-1' }])
	})

	it('persists to server and updates cache with server response', async () => {
		mocks.ocsPut.mockResolvedValue({ items: [{ id: 'saved-normalized' }] })
		const store = createSyncedCollectionStore<{ id: string }>({
			storageKey,
			endpoint: '/api/test-items',
			responseKey: 'items',
		})

		await store.persist([{ id: 'draft' }])
		expect(mocks.ocsPut).toHaveBeenCalledWith('/api/test-items', { items: [{ id: 'draft' }] })
		expect(store.items.value).toEqual([{ id: 'saved-normalized' }])
	})
})
