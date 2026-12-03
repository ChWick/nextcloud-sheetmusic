import { describe, expect, it } from 'vitest'
import { generateArrowPath, generateHairpinPath } from '../../../src/utils/annotationShapes'

describe('annotationShapes', () => {
	const p1 = { x: 0.1, y: 0.5 }
	const p2 = { x: 0.6, y: 0.5 }

	it('generates crescendo and decrescendo hairpin paths with opposite tips', () => {
		const cresc = generateHairpinPath(p1, p2, false, 20, 1000)
		const decresc = generateHairpinPath(p1, p2, true, 20, 1000)

		expect(cresc).toMatch(/^M .* L 100\.0 500\.0 L /)
		expect(decresc).toMatch(/^M .* L 600\.0 500\.0 L /)
	})

	it('generates an arrow path pointing to p2', () => {
		const path = generateArrowPath(p1, p2, 4, 1000)
		expect(path).toContain('M 100.0 500.0 L 600.0 500.0')
		expect(path.split('M ').length).toBeGreaterThanOrEqual(2)
	})
})
