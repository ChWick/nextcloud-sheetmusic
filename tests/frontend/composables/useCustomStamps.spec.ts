import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
	resetCustomStampsCacheForTests,
	useCustomStamps,
} from '../../../src/composables/useCustomStamps'

const mockOcsGet = vi.fn()
const mockOcsPut = vi.fn()

vi.mock('../../../src/api/ocs', () => ({
	ocsGet: (...args: unknown[]) => mockOcsGet(...args),
	ocsPut: (...args: unknown[]) => mockOcsPut(...args),
}))

describe('useCustomStamps', () => {
	beforeEach(() => {
		window.localStorage.clear()
		resetCustomStampsCacheForTests()
		mockOcsGet.mockReset()
		mockOcsPut.mockReset()
		mockOcsGet.mockResolvedValue({ stamps: [] })
		mockOcsPut.mockImplementation(async (_url: string, body: { stamps: unknown[] }) => ({
			stamps: body.stamps,
		}))
	})

	it('saves, updates, reorders, and deletes custom stamps with server + localStorage sync', async () => {
		const { stamps, categories, saveStamp, reorderStamp, deleteStamp } = useCustomStamps()

		const first = await saveStamp({
			name: 'Breath Mark',
			category: 'Choir',
			kind: 'svg',
			content: '<svg viewBox="0 0 24 24"><path d="M12 4 L12 20"/></svg>',
			aspectRatio: 1,
			tintable: true,
		})
		const second = await saveStamp({
			name: 'Up Bow',
			category: 'Strings',
			kind: 'drawing',
			content: '<svg viewBox="0 0 24 24"><path d="M4 4 L12 20 L20 4"/></svg>',
			aspectRatio: 1,
			tintable: true,
		})

		expect(stamps.value).toHaveLength(2)
		expect(categories.value).toEqual(['Choir', 'Strings'])
		expect(mockOcsPut).toHaveBeenLastCalledWith('/api/custom-stamps', {
			stamps: [first, second],
		})

		// Update existing stamp by id
		const updated = await saveStamp({ ...first, name: 'Big Breath' })
		expect(stamps.value).toHaveLength(2)
		expect(updated.id).toBe(first.id)
		expect(stamps.value[0].name).toBe('Big Breath')

		// Reorder second stamp up
		await reorderStamp(second.id, 'up')
		expect(stamps.value.map((s) => s.id)).toEqual([second.id, first.id])

		// Delete stamp
		await deleteStamp(first.id)
		expect(stamps.value.map((s) => s.id)).toEqual([second.id])
	})
})
