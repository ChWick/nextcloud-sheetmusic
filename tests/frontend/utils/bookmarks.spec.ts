import { describe, expect, it } from 'vitest'
import { formatBookmarkPageBadge, resolveBookmarkForFile, setBookmarkFilePage } from '../../../src/utils/bookmarks'
import type { Bookmark } from '../../../src/types/song'

describe('bookmarks utility', () => {
	it('prefers explicit per-file mapping when present', () => {
		const bm: Bookmark = {
			id: 1,
			name: 'II. Andante',
			pageNum: 5,
			endPage: 8,
			filePages: {
				'101': { pageNum: 2, endPage: 3 },
			},
		}

		expect(resolveBookmarkForFile(bm, 101, 2)).toEqual({
			pageNum: 2,
			endPage: 3,
			mapped: true,
		})
	})

	it('falls back to song-level pageNum only for single-score songs with no explicit mappings', () => {
		const bm: Bookmark = { id: 1, name: 'Coda', pageNum: 4, endPage: 6 }

		expect(resolveBookmarkForFile(bm, 101, 1)).toEqual({
			pageNum: 4,
			endPage: 6,
			mapped: true,
		})
		expect(resolveBookmarkForFile(bm, 102, 2)).toEqual({
			pageNum: 1,
			endPage: null,
			mapped: false,
		})
	})

	it('returns unmapped when other files are mapped but the active file is not', () => {
		const bm: Bookmark = {
			id: 1,
			name: 'II. Andante',
			pageNum: 5,
			filePages: { '101': { pageNum: 5 } },
		}

		expect(resolveBookmarkForFile(bm, 102, 1)).toEqual({
			pageNum: 1,
			endPage: null,
			mapped: false,
		})
	})

	it('updates and removes per-file page mappings immutably', () => {
		const bm: Bookmark = { id: 1, name: 'Bridge', pageNum: 1 }
		const mapped = setBookmarkFilePage(bm, 200, 3, 5)
		expect(mapped.filePages).toEqual({ '200': { pageNum: 3, endPage: 5 } })
		expect(bm.filePages).toBeUndefined()

		const unmapped = setBookmarkFilePage(mapped, 200, null)
		expect(unmapped.filePages).toEqual({})
	})

	it('formats resolved bookmark badges', () => {
		expect(formatBookmarkPageBadge({ pageNum: 5, endPage: null, mapped: true })).toBe('p. 5')
		expect(formatBookmarkPageBadge({ pageNum: 5, endPage: 8, mapped: true })).toBe('pp. 5–8')
		expect(formatBookmarkPageBadge({ pageNum: 1, endPage: null, mapped: false })).toBe('—')
	})
})
