import { describe, expect, it } from 'vitest'
import { MUSIC_FONT_FAMILY, MUSIC_STAMPS, STAMP_CATEGORIES } from '../../../src/utils/musicSymbols'

describe('musicSymbols', () => {
	it('defines Bravura font family and non-empty stamp categories', () => {
		expect(MUSIC_FONT_FAMILY).toContain('Bravura')
		expect(STAMP_CATEGORIES.length).toBeGreaterThan(0)
	})

	it('ensures every music stamp has valid category, symbol, and ink dimensions', () => {
		const validCategories = new Set(STAMP_CATEGORIES.map((c) => c.id))
		expect(MUSIC_STAMPS.length).toBeGreaterThan(10)

		for (const stamp of MUSIC_STAMPS) {
			expect(validCategories.has(stamp.category)).toBe(true)
			expect(stamp.symbol.length).toBeGreaterThan(0)
			expect(stamp.label.length).toBeGreaterThan(0)
			expect(stamp.inkSize.w).toBeGreaterThan(0)
			expect(stamp.inkSize.h).toBeGreaterThan(0)
		}
	})
})
