import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import MusicalKeyStaffSvg from '../../../src/components/song-editor/MusicalKeyStaffSvg.vue'

describe('MusicalKeyStaffSvg.vue', () => {
	it('renders a font-independent vector clef, 5 staff lines, and exact vector accidentals for all 15 signatures', () => {
		for (let acc = -7; acc <= 7; acc++) {
			const wrapper = mount(MusicalKeyStaffSvg, {
				props: { accidentals: acc },
			})

			const svg = wrapper.find('[data-test="key-signature-staff"]')
			expect(svg.exists()).toBe(true)

			// Never rely on OS music fonts (<text> glyphs like 𝄞 can render as tofu boxes)
			expect(svg.findAll('text')).toHaveLength(0)

			// Always renders 5 staff lines
			expect(svg.findAll('line')).toHaveLength(5)

			// Always renders a non-empty vector path for the treble clef
			const clef = svg.find('[data-test="key-signature-clef"]')
			expect(clef.exists()).toBe(true)
			expect(clef.element.tagName.toLowerCase()).toBe('path')
			expect((clef.attributes('d') ?? '').length).toBeGreaterThan(40)

			// Renders exact number of accidental vector paths in strictly increasing X order
			const accidentals = svg.findAll('[data-test="key-signature-accidental"]')
			expect(accidentals).toHaveLength(Math.abs(acc))
			const xs: number[] = []
			for (const el of accidentals) {
				expect(el.element.tagName.toLowerCase()).toBe('path')
				expect((el.attributes('d') ?? '').length).toBeGreaterThan(20)
				const match = /translate\(\s*([\d.]+)/.exec(el.attributes('transform') ?? '')
				expect(match).not.toBeNull()
				xs.push(Number(match![1]))
			}
			for (let i = 1; i < xs.length; i++) {
				expect(xs[i]).toBeGreaterThan(xs[i - 1])
			}
		}
	})
})
