import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildSharesPath, deleteLibraryShare } from '../../../src/api/shares'

const mocks = vi.hoisted(() => ({
	ocsDelete: vi.fn(),
}))

vi.mock('../../../src/api/ocs', () => ({
	OCS_JSON_HEADERS: { 'OCS-APIRequest': 'true', Accept: 'application/json' },
	ocsDelete: mocks.ocsDelete,
}))

describe('shares API helpers', () => {
	beforeEach(() => {
		mocks.ocsDelete.mockReset()
	})

	it('builds library and sublibrary share paths', () => {
		expect(buildSharesPath(5)).toBe('/api/libraries/5/shares')
		expect(buildSharesPath(5, null)).toBe('/api/libraries/5/shares')
		expect(buildSharesPath(5, 12)).toBe('/api/libraries/5/sublibraries/12/shares')
	})

	it('URL-encodes share IDs when deleting library and sublibrary shares', async () => {
		await deleteLibraryShare(5, 'abc/123')
		expect(mocks.ocsDelete).toHaveBeenCalledWith(
			'/api/libraries/5/shares/abc%2F123',
			expect.objectContaining({ headers: expect.any(Object) }),
		)

		await deleteLibraryShare(5, 'sub/456', 12)
		expect(mocks.ocsDelete).toHaveBeenCalledWith(
			'/api/libraries/5/sublibraries/12/shares/sub%2F456',
			expect.objectContaining({ headers: expect.any(Object) }),
		)
	})
})
