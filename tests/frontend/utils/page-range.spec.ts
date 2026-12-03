import { describe, expect, it } from 'vitest'
import { expandPageRange, getSelectionRangeRole, nextTwoClickPageRange } from '../../../src/utils/page-range'

describe('page-range utilities', () => {
	it('computes 2-click continuous ranges forward, backward, and resets on 3rd click', () => {
		const first = nextTwoClickPageRange(null, 3)
		expect(first).toEqual({ start: 3, end: 3 })

		const forward = nextTwoClickPageRange(first, 7)
		expect(forward).toEqual({ start: 3, end: 7 })

		const backward = nextTwoClickPageRange(first, 1)
		expect(backward).toEqual({ start: 1, end: 3 })

		// 3rd click on an already multi-page range starts a fresh selection
		const fresh = nextTwoClickPageRange(forward, 5)
		expect(fresh).toEqual({ start: 5, end: 5 })
	})

	it('expands inclusive page ranges in either direction', () => {
		expect(expandPageRange(2, 5)).toEqual([2, 3, 4, 5])
		expect(expandPageRange(5, 2)).toEqual([2, 3, 4, 5])
		expect(expandPageRange(4, 4)).toEqual([4])
	})

	it('determines visual rangeRole for start, middle, end, single, and unselected pages', () => {
		expect(getSelectionRangeRole(1, [])).toBeNull()
		expect(getSelectionRangeRole(4, [4])).toBe('single')
		expect(getSelectionRangeRole(2, [2, 3, 4, 5])).toBe('start')
		expect(getSelectionRangeRole(3, [2, 3, 4, 5])).toBe('middle')
		expect(getSelectionRangeRole(4, [2, 3, 4, 5])).toBe('middle')
		expect(getSelectionRangeRole(5, [2, 3, 4, 5])).toBe('end')
		expect(getSelectionRangeRole(6, [2, 3, 4, 5])).toBeNull()
	})
})
