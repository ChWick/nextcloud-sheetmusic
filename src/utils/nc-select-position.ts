/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

export interface VueSelectPositionComponent {
	$el?: HTMLElement | null
	$refs?: {
		toggle?: HTMLElement | null
	}
}

export interface VueSelectPositionSizing {
	width: string
	top?: string
	left?: string
}

const DEFAULT_MAX_DROPDOWN_HEIGHT = 320
const MIN_DROPDOWN_HEIGHT = 120
const FLIP_THRESHOLD_PX = 160
const VIEWPORT_MARGIN_PX = 8
const TOP_PLACEMENT_OFFSET_PX = 10

/**
 * Safe, rAF-throttled `calculatePosition` callback for `NcSelect` (`appendToBody: true`).
 *
 * Replaces `@nextcloud/vue`'s default Floating UI `autoUpdate` (which attaches `ResizeObserver`s
 * to both toggle and dropdown and can throw when `$refs.toggle` unmounts mid-promise or thrash
 * layout when tablet virtual keyboards resize the viewport).
 *
 * @param dropdownMenu Floating `<ul>` element appended to `document.body`
 * @param component VueSelect instance
 * @param sizing Initial sizing provided by vue-select
 * @returns Cleanup function invoked when the dropdown unmounts
 */
export function calculateFilterDropdownPosition(
	dropdownMenu: HTMLElement,
	component: VueSelectPositionComponent,
	sizing: VueSelectPositionSizing,
): () => void {
	dropdownMenu.classList.add('vs__dropdown-menu--floating', 'nc-select__dropdown')
	if (sizing?.width) {
		dropdownMenu.style.width = sizing.width
	}

	let disposed = false
	let rafId: number | null = null

	const updatePosition = () => {
		if (disposed) return
		const toggle = component?.$refs?.toggle
		if (!toggle || !toggle.isConnected || !dropdownMenu.isConnected) return

		const rect = toggle.getBoundingClientRect()
		const vv = typeof window !== 'undefined' ? window.visualViewport : null
		const vpTop = vv ? vv.offsetTop : 0
		const vpLeft = vv ? vv.offsetLeft : 0
		const vpHeight = vv ? vv.height : (typeof window !== 'undefined' ? window.innerHeight : 768)
		const vpWidth = vv ? vv.width : (typeof window !== 'undefined' ? window.innerWidth : 1024)
		const vpBottom = vpTop + vpHeight

		const spaceBelow = Math.max(0, vpBottom - rect.bottom - VIEWPORT_MARGIN_PX)
		const spaceAbove = Math.max(0, rect.top - vpTop - TOP_PLACEMENT_OFFSET_PX - VIEWPORT_MARGIN_PX)
		const placeTop = spaceBelow < FLIP_THRESHOLD_PX && spaceAbove > spaceBelow

		const availableSpace = placeTop ? spaceAbove : spaceBelow
		const maxHeight = Math.max(
			MIN_DROPDOWN_HEIGHT,
			Math.min(DEFAULT_MAX_DROPDOWN_HEIGHT, Math.floor(availableSpace)),
		)

		const scrollX = typeof window !== 'undefined' ? (window.scrollX || window.pageXOffset || 0) : 0
		const scrollY = typeof window !== 'undefined' ? (window.scrollY || window.pageYOffset || 0) : 0

		const maxMenuWidth = Math.max(0, vpWidth - VIEWPORT_MARGIN_PX * 2)
		const menuWidth = maxMenuWidth > 0 ? Math.min(rect.width, maxMenuWidth) : rect.width
		const minLeft = vpLeft + VIEWPORT_MARGIN_PX
		const maxLeft = Math.max(minLeft, vpLeft + vpWidth - menuWidth - VIEWPORT_MARGIN_PX)
		const clampedLeft = Math.min(Math.max(rect.left, minLeft), maxLeft)

		dropdownMenu.style.maxHeight = `${maxHeight}px`
		dropdownMenu.style.width = `${menuWidth}px`
		dropdownMenu.style.left = `${scrollX + clampedLeft}px`

		if (placeTop) {
			const menuHeight = Math.min(dropdownMenu.scrollHeight || maxHeight, maxHeight)
			const top = Math.max(scrollY + vpTop + VIEWPORT_MARGIN_PX, scrollY + rect.top - menuHeight - TOP_PLACEMENT_OFFSET_PX)
			dropdownMenu.style.top = `${top}px`
		} else {
			dropdownMenu.style.top = `${scrollY + rect.bottom - 1}px`
		}

		component.$el?.classList?.toggle('select--drop-up', placeTop)
		dropdownMenu.classList.toggle('vs__dropdown-menu--floating-placement-top', placeTop)
	}

	const scheduleUpdate = () => {
		if (disposed || rafId !== null) return
		if (typeof requestAnimationFrame === 'function') {
			rafId = requestAnimationFrame(() => {
				rafId = null
				updatePosition()
			})
		} else {
			updatePosition()
		}
	}

	updatePosition()

	if (typeof window !== 'undefined') {
		window.addEventListener('resize', scheduleUpdate, { passive: true })
		window.addEventListener('scroll', scheduleUpdate, { capture: true, passive: true })
		window.visualViewport?.addEventListener('resize', scheduleUpdate, { passive: true })
		window.visualViewport?.addEventListener('scroll', scheduleUpdate, { passive: true })
	}

	return () => {
		disposed = true
		if (rafId !== null && typeof cancelAnimationFrame === 'function') {
			cancelAnimationFrame(rafId)
			rafId = null
		}
		if (typeof window !== 'undefined') {
			window.removeEventListener('resize', scheduleUpdate)
			window.removeEventListener('scroll', scheduleUpdate, true)
			window.visualViewport?.removeEventListener('resize', scheduleUpdate)
			window.visualViewport?.removeEventListener('scroll', scheduleUpdate)
		}
		component?.$el?.classList?.remove('select--drop-up')
	}
}
