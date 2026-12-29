/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { ref } from 'vue'

const TOUCH_PRIMARY_QUERY = '(hover: none), (pointer: coarse)'

/**
 * Reactive flag indicating whether the primary input is touch/coarse pointer
 * (tablets and phones). Used to avoid mounting desktop-only inline-editing
 * controls and to keep default page sizes memory-safe on touch devices.
 */
export const isTouchPrimary = ref(false)

if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
	const mql = window.matchMedia(TOUCH_PRIMARY_QUERY)
	isTouchPrimary.value = mql.matches
	const onMediaChange = (event: MediaQueryListEvent) => {
		isTouchPrimary.value = event.matches
	}
	if (typeof mql.addEventListener === 'function') {
		mql.addEventListener('change', onMediaChange)
	}
}

/** Test-only helper to toggle touch-primary mode deterministically. */
export function setTouchPrimaryForTest(value: boolean): void {
	isTouchPrimary.value = value
}
