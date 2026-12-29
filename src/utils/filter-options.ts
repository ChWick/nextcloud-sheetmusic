/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { normalizeSearchString } from './string'

/** Entity lists larger than this threshold are filtered and capped before rendering in dropdowns. */
export const LARGE_FILTER_OPTION_THRESHOLD = 150

/** Maximum number of options rendered in a single large filter dropdown at once. */
export const MAX_FILTER_DROPDOWN_OPTIONS = 100

const normalizedLabelCache = new WeakMap<object[], Map<string, string[]>>()

function getNormalizedLabels<T extends Record<string, any>>(
	allOptions: T[],
	labelKey: string,
): string[] {
	let byKey = normalizedLabelCache.get(allOptions)
	if (!byKey) {
		byKey = new Map<string, string[]>()
		normalizedLabelCache.set(allOptions, byKey)
	}
	let cached = byKey.get(labelKey)
	if (cached && cached.length === allOptions.length) {
		return cached
	}
	cached = allOptions.map((opt) =>
		normalizeSearchString(String(opt[labelKey] ?? opt.name ?? opt.title ?? '')),
	)
	byKey.set(labelKey, cached)
	return cached
}

/**
 * Filter and cap a dropdown option list for large libraries so mobile/tablet browsers
 * never mount thousands of DOM nodes inside a single `NcSelect` popover.
 *
 * When `allOptions.length <= LARGE_FILTER_OPTION_THRESHOLD` and `query` is empty,
 * returns `allOptions` untouched (preserving reference identity).
 *
 * @param allOptions Full list of options (may start with an unassigned sentinel id === -1)
 * @param selected Currently selected options (always kept in the returned list)
 * @param labelKey Property name holding the display label (e.g. 'name' or 'title')
 * @param query User search query inside the dropdown
 * @param maxItems Maximum options to return when capping (default MAX_FILTER_DROPDOWN_OPTIONS)
 */
export function filterAndCapSelectOptions<T extends { id: number } & Record<string, any>>(
	allOptions: T[],
	selected: T[],
	labelKey: string,
	query: string,
	maxItems = MAX_FILTER_DROPDOWN_OPTIONS,
): T[] {
	const normalizedQuery = normalizeSearchString(query)
	if (allOptions.length <= LARGE_FILTER_OPTION_THRESHOLD && !normalizedQuery) {
		return allOptions
	}

	const result: T[] = []
	const includedIds = new Set<number>()

	// Always keep currently selected entries so chips/deselection remain consistent
	for (const item of selected) {
		if (!includedIds.has(item.id)) {
			includedIds.add(item.id)
			result.push(item)
		}
	}

	const normalizedLabels = normalizedQuery ? getNormalizedLabels(allOptions, labelKey) : null

	for (let i = 0; i < allOptions.length; i++) {
		if (result.length >= maxItems) break
		const opt = allOptions[i]
		if (includedIds.has(opt.id)) continue

		if (normalizedLabels && !normalizedLabels[i].includes(normalizedQuery)) {
			continue
		}

		includedIds.add(opt.id)
		result.push(opt)
	}

	return result
}
