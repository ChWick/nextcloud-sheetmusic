import { describe, expect, it } from 'vitest'
import { LocalStorageAdapter, MemoryStorageAdapter } from '../../../src/utils/settings-store'

describe('settings-store adapters', () => {
	it('stores, retrieves, removes, and clears items in MemoryStorageAdapter', () => {
		const mem = new MemoryStorageAdapter()
		expect(mem.getItem('missing')).toBeNull()

		mem.setItem('theme', 'dark')
		expect(mem.getItem('theme')).toBe('dark')

		mem.removeItem('theme')
		expect(mem.getItem('theme')).toBeNull()

		mem.setItem('a', '1')
		mem.setItem('b', '2')
		mem.clear()
		expect(mem.getItem('a')).toBeNull()
		expect(mem.getItem('b')).toBeNull()
	})

	it('stores and removes items in LocalStorageAdapter', () => {
		const adapter = new LocalStorageAdapter()
		adapter.setItem('sm_test_key', 'hello')
		expect(adapter.getItem('sm_test_key')).toBe('hello')
		adapter.removeItem('sm_test_key')
		expect(adapter.getItem('sm_test_key')).toBeNull()
	})
})
