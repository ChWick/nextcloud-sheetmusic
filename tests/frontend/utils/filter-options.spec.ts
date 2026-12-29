/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest'
import {
	filterAndCapSelectOptions,
	LARGE_FILTER_OPTION_THRESHOLD,
	MAX_FILTER_DROPDOWN_OPTIONS,
} from '../../../src/utils/filter-options'

describe('filterAndCapSelectOptions', () => {
	it('returns the exact same array reference when below threshold and query is empty', () => {
		const options = [
			{ id: -1, name: '(No composer)' },
			{ id: 1, name: 'Bach' },
			{ id: 2, name: 'Mozart' },
		]
		const result = filterAndCapSelectOptions(options, [], 'name', '')
		expect(result).toBe(options)
	})

	it('caps large option lists while preserving selected items', () => {
		const options = [
			{ id: -1, name: '(No composer)' },
			...Array.from({ length: LARGE_FILTER_OPTION_THRESHOLD + 80 }, (_, idx) => ({
				id: idx + 1,
				name: `Composer ${idx + 1}`,
			})),
		]
		const selected = [options[options.length - 1]] // far beyond cap

		const result = filterAndCapSelectOptions(options, selected, 'name', '')
		expect(result.length).toBe(MAX_FILTER_DROPDOWN_OPTIONS)
		expect(result[0]).toBe(selected[0])
	})

	it('filters diacritic-insensitively using custom labelKey and keeps selected items', () => {
		const options = Array.from({ length: LARGE_FILTER_OPTION_THRESHOLD + 20 }, (_, idx) => ({
			id: idx + 1,
			title: idx === 160 ? 'Choralbuch für Orgel' : `Book ${idx + 1}`,
		}))
		const selected = [options[0]]

		const result = filterAndCapSelectOptions(options, selected, 'title', 'fur orgel')
		expect(result.map((o) => o.id)).toEqual([1, 161])
	})

	it('reuses cached normalized labels accurately across repeated searches on the same list', () => {
		const options = Array.from({ length: LARGE_FILTER_OPTION_THRESHOLD + 30 }, (_, idx) => ({
			id: idx + 1,
			name: idx === 10 ? 'Georg Friedrich Händel' : idx === 170 ? 'Johann Sebastian Bach' : `Composer ${idx + 1}`,
		}))

		expect(filterAndCapSelectOptions(options, [], 'name', 'handel').map(o => o.id)).toEqual([11])
		expect(filterAndCapSelectOptions(options, [], 'name', 'bach').map(o => o.id)).toEqual([171])
		expect(filterAndCapSelectOptions(options, [], 'name', '').length).toBe(MAX_FILTER_DROPDOWN_OPTIONS)
	})
})
