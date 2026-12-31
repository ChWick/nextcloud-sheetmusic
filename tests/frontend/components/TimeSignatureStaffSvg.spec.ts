import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import TimeSignatureStaffSvg from '../../../src/components/song-editor/TimeSignatureStaffSvg.vue'
import { parseTimeSignatureStructured } from '../../../src/utils/time-signature'

describe('TimeSignatureStaffSvg.vue', () => {
	it('renders font-independent engraved vector clef and time signature paths for fractions and C/¢ symbols', () => {
		const cases: Array<[string, number]> = [
			['4/4', 2],
			['6/8', 2],
			['12/8', 3],
			['12/16', 4],
			['C', 1],
			['¢', 1],
		]

		for (const [raw, expectedGlyphPaths] of cases) {
			const wrapper = mount(TimeSignatureStaffSvg, {
				props: { signature: parseTimeSignatureStructured(raw) },
			})
			const svg = wrapper.find('[data-test="time-signature-staff"]')
			expect(svg.exists()).toBe(true)
			expect(svg.findAll('line')).toHaveLength(5)
			expect(svg.findAll('text')).toHaveLength(0)

			const clef = svg.find('[data-test="time-signature-clef"]')
			expect(clef.exists()).toBe(true)
			expect((clef.attributes('d') ?? '').length).toBeGreaterThan(40)

			const glyphs = svg.findAll('[data-test="time-signature-glyph"]')
			expect(glyphs).toHaveLength(expectedGlyphPaths)
			for (const g of glyphs) {
				expect((g.attributes('d') ?? '').length).toBeGreaterThan(40)
			}
		}
	})

	it('renders engraved vector glyphs (including +) for additive and combined meters without overlapping text', () => {
		const cases: Array<[string, number, string]> = [
			['3+2/8', 4, 'Additive'], // 3, +, 2 over 8
			['3+2+2/8', 6, 'Additive'], // 3, +, 2, +, 2 over 8
			['3/2 + 2/2', 5, 'Combined'], // 3/2, +, 2/2
			['3/4 + 6/8', 5, 'Combined'], // 3/4, +, 6/8
		]

		for (const [raw, expectedGlyphs, expectedDesc] of cases) {
			const wrapper = mount(TimeSignatureStaffSvg, {
				props: { signature: parseTimeSignatureStructured(raw) },
			})
			const svg = wrapper.find('[data-test="time-signature-staff"]')
			expect(svg.findAll('text')).toHaveLength(0)
			expect(svg.findAll('[data-test="time-signature-glyph"]')).toHaveLength(expectedGlyphs)
			expect(wrapper.find('[data-test="time-signature-desc"]').text()).toContain(expectedDesc)
		}
	})

	it('renders a clean pill badge on the staff for unmeasured / freeform labels', () => {
		const wrapper = mount(TimeSignatureStaffSvg, {
			props: { signature: parseTimeSignatureStructured('Senza misura') },
		})
		expect(wrapper.find('[data-test="time-signature-custom-badge"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="time-signature-custom-text"]').text()).toBe('Senza misura')
		expect(wrapper.find('[data-test="time-signature-desc"]').text()).toContain('Unmeasured')
	})
})
