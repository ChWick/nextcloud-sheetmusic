/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest'
import {
	CLUSTER_TOKEN_MAP,
	HANDWRITING_TEMPLATES,
	MULTI_GLYPH_SEQUENCES,
} from '../../../src/utils/handwritingTemplates'

describe('handwritingTemplates', () => {
	it('defines valid normalized stroke templates with non-empty symbols and finite points', () => {
		expect(HANDWRITING_TEMPLATES.length).toBeGreaterThan(20)
		for (const tpl of HANDWRITING_TEMPLATES) {
			expect(tpl.symbol.trim().length).toBeGreaterThan(0)
			expect(tpl.strokes.length).toBeGreaterThan(0)
			for (const stroke of tpl.strokes) {
				expect(stroke.length).toBeGreaterThanOrEqual(2)
				for (const pt of stroke) {
					expect(Number.isFinite(pt.x)).toBe(true)
					expect(Number.isFinite(pt.y)).toBe(true)
					expect(pt.x).toBeGreaterThanOrEqual(-0.2)
					expect(pt.x).toBeLessThanOrEqual(1.2)
					expect(pt.y).toBeGreaterThanOrEqual(-0.2)
					expect(pt.y).toBeLessThanOrEqual(1.2)
				}
			}
		}
	})

	it('maps multi-glyph dynamic sequences exclusively from known cluster tokens', () => {
		const knownTokens = new Set(Object.values(CLUSTER_TOKEN_MAP))
		expect(Object.keys(MULTI_GLYPH_SEQUENCES).length).toBeGreaterThan(5)
		for (const [seq, symbol] of Object.entries(MULTI_GLYPH_SEQUENCES)) {
			expect(symbol.length).toBeGreaterThan(0)
			for (const ch of seq) {
				expect(knownTokens.has(ch)).toBe(true)
			}
		}
	})
})
