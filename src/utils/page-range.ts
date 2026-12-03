/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

export interface PageRange {
	start: number
	end: number
}

/**
 * 2-click continuous page range selection:
 * - If currently a single page (start === end) and a different page is clicked,
 *   returns the full contiguous range [min(start, clicked) .. max(start, clicked)].
 * - Otherwise starts a fresh single-page selection at `clickedPage`.
 */
export function nextTwoClickPageRange(current: PageRange | null, clickedPage: number): PageRange {
	if (current && current.start >= 1 && current.start === current.end && clickedPage !== current.start) {
		return {
			start: Math.min(current.start, clickedPage),
			end: Math.max(current.start, clickedPage),
		}
	}
	return { start: clickedPage, end: clickedPage }
}

/**
 * Expands an inclusive [start .. end] range into an array of page numbers.
 */
export function expandPageRange(start: number, end: number): number[] {
	const lo = Math.min(start, end)
	const hi = Math.max(start, end)
	const pages: number[] = []
	for (let p = lo; p <= hi; p++) {
		pages.push(p)
	}
	return pages
}

/**
 * Determines a page's visual role within a contiguous selection range.
 */
export function getSelectionRangeRole(
	pageNum: number,
	selectedPages: readonly number[],
): 'start' | 'middle' | 'end' | 'single' | null {
	if (selectedPages.length === 0 || !selectedPages.includes(pageNum)) {
		return null
	}
	let min = Infinity
	let max = -Infinity
	for (const p of selectedPages) {
		if (p < min) min = p
		if (p > max) max = p
	}
	if (min === max) return 'single'
	if (pageNum === min) return 'start'
	if (pageNum === max) return 'end'
	return 'middle'
}
