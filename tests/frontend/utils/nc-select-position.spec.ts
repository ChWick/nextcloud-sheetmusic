import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { calculateFilterDropdownPosition } from '../../../src/utils/nc-select-position'

describe('calculateFilterDropdownPosition', () => {
	let container: HTMLElement
	let toggle: HTMLElement
	let menu: HTMLElement

	beforeEach(() => {
		container = document.createElement('div')
		toggle = document.createElement('div')
		menu = document.createElement('ul')
		container.appendChild(toggle)
		document.body.appendChild(container)
		document.body.appendChild(menu)
	})

	afterEach(() => {
		container.remove()
		menu.remove()
		vi.restoreAllMocks()
	})

	it('positions dropdown below toggle and applies required NcSelect floating classes', () => {
		vi.spyOn(toggle, 'getBoundingClientRect').mockReturnValue({
			top: 100,
			bottom: 144,
			left: 40,
			right: 340,
			width: 300,
			height: 44,
			x: 40,
			y: 100,
			toJSON: () => ({}),
		} as DOMRect)

		const cleanup = calculateFilterDropdownPosition(
			menu,
			{ $el: container, $refs: { toggle } },
			{ width: '300px' },
		)

		expect(menu.classList.contains('vs__dropdown-menu--floating')).toBe(true)
		expect(menu.classList.contains('nc-select__dropdown')).toBe(true)
		expect(menu.classList.contains('vs__dropdown-menu--floating-placement-top')).toBe(false)
		expect(container.classList.contains('select--drop-up')).toBe(false)
		expect(menu.style.left).toBe('40px')
		expect(menu.style.top).toBe('143px')
		expect(menu.style.width).toBe('300px')

		cleanup()
	})

	it('flips above toggle when viewport space below is constrained (e.g. tablet virtual keyboard)', () => {
		const originalInnerHeight = window.innerHeight
		Object.defineProperty(window, 'innerHeight', { configurable: true, value: 420 })

		vi.spyOn(toggle, 'getBoundingClientRect').mockReturnValue({
			top: 320,
			bottom: 364,
			left: 20,
			right: 280,
			width: 260,
			height: 44,
			x: 20,
			y: 320,
			toJSON: () => ({}),
		} as DOMRect)

		try {
			const cleanup = calculateFilterDropdownPosition(
				menu,
				{ $el: container, $refs: { toggle } },
				{ width: '260px' },
			)

			expect(menu.classList.contains('vs__dropdown-menu--floating-placement-top')).toBe(true)
			expect(container.classList.contains('select--drop-up')).toBe(true)

			cleanup()
			expect(container.classList.contains('select--drop-up')).toBe(false)
		} finally {
			Object.defineProperty(window, 'innerHeight', { configurable: true, value: originalInnerHeight })
		}
	})

	it('coalesces rapid resize/scroll events via rAF and safely ignores detached toggles', () => {
		let rafCb: FrameRequestCallback | null = null
		const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
			rafCb = cb
			return 42
		})
		const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {
			rafCb = null
		})

		const rectSpy = vi.spyOn(toggle, 'getBoundingClientRect').mockReturnValue({
			top: 80,
			bottom: 124,
			left: 16,
			right: 256,
			width: 240,
			height: 44,
			x: 16,
			y: 80,
			toJSON: () => ({}),
		} as DOMRect)

		const component: { $el: HTMLElement; $refs: { toggle: HTMLElement | null } } = {
			$el: container,
			$refs: { toggle },
		}

		const cleanup = calculateFilterDropdownPosition(menu, component, { width: '240px' })
		expect(rectSpy).toHaveBeenCalledTimes(1)

		// Burst of resize & scroll events schedules only one rAF
		window.dispatchEvent(new Event('resize'))
		window.dispatchEvent(new Event('scroll'))
		window.dispatchEvent(new Event('resize'))
		expect(rafSpy).toHaveBeenCalledTimes(1)

		// Detach toggle before rAF runs -> must not throw
		component.$refs.toggle = null
		expect(() => rafCb?.(16)).not.toThrow()
		expect(rectSpy).toHaveBeenCalledTimes(1)

		// Schedule another frame and clean up before it runs
		window.dispatchEvent(new Event('resize'))
		cleanup()
		expect(cancelSpy).toHaveBeenCalledWith(42)
	})
})
