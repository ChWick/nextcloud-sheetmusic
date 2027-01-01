import { describe, expect, it, vi } from 'vitest'
import { defineComponent, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { usePdfTouchZoom } from '../../../src/composables/usePdfTouchZoom'

function makeTouch(clientX: number, clientY: number): Touch {
	return { clientX, clientY } as Touch
}

function makeTouchEvent(type: string, touches: Touch[]): TouchEvent {
	const evt = new Event(type, { cancelable: true }) as TouchEvent
	Object.defineProperty(evt, 'touches', { value: touches })
	return evt
}

describe('usePdfTouchZoom', () => {
	it('applies live CSS scale during two-finger pinch and commits zoom on release', async () => {
		const container = document.createElement('div')
		const stage = document.createElement('div')
		container.appendChild(stage)
		container.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 600 } as DOMRect)

		const onCommitZoom = vi.fn().mockResolvedValue(undefined)
		let api!: ReturnType<typeof usePdfTouchZoom>

		const Comp = defineComponent({
			setup() {
				const containerRef = ref<HTMLElement | undefined>(container)
				const stageRef = ref<HTMLElement | undefined>(stage)
				api = usePdfTouchZoom({
					containerRef,
					stageRef,
					getCurrentScale: () => 1.0,
					isEnabled: () => true,
					onCommitZoom,
				})
				return {}
			},
			template: '<div />',
		})

		mount(Comp)

		container.dispatchEvent(makeTouchEvent('touchstart', [makeTouch(100, 100), makeTouch(200, 100)]))
		const moveEvt = makeTouchEvent('touchmove', [makeTouch(50, 100), makeTouch(250, 100)])
		container.dispatchEvent(moveEvt)

		expect(moveEvt.defaultPrevented).toBe(true)
		expect(stage.style.transform).toBe('scale(2)')
		expect(api.wasRecentlyPinching()).toBe(true)

		container.dispatchEvent(makeTouchEvent('touchend', [makeTouch(50, 100)]))
		await Promise.resolve()

		expect(stage.style.transform).toBe('')
		expect(onCommitZoom).toHaveBeenCalledWith(2, expect.any(Function))
	})

	it('clamps zoom scale within [minScale, maxScale] and ignores when disabled', async () => {
		const container = document.createElement('div')
		const stage = document.createElement('div')
		container.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 600 } as DOMRect)

		const onCommitZoom = vi.fn()
		let enabled = false

		const Comp = defineComponent({
			setup() {
				usePdfTouchZoom({
					containerRef: ref<HTMLElement | undefined>(container),
					stageRef: ref<HTMLElement | undefined>(stage),
					getCurrentScale: () => 1.0,
					isEnabled: () => enabled,
					onCommitZoom,
					minScale: 0.5,
					maxScale: 3.0,
				})
				return {}
			},
			template: '<div />',
		})

		mount(Comp)

		container.dispatchEvent(makeTouchEvent('touchstart', [makeTouch(100, 100), makeTouch(200, 100)]))
		container.dispatchEvent(makeTouchEvent('touchmove', [makeTouch(0, 100), makeTouch(500, 100)]))
		container.dispatchEvent(makeTouchEvent('touchend', []))
		expect(onCommitZoom).not.toHaveBeenCalled()

		enabled = true
		container.dispatchEvent(makeTouchEvent('touchstart', [makeTouch(100, 100), makeTouch(200, 100)]))
		container.dispatchEvent(makeTouchEvent('touchmove', [makeTouch(0, 100), makeTouch(500, 100)]))
		container.dispatchEvent(makeTouchEvent('touchend', []))
		await Promise.resolve()
		expect(onCommitZoom).toHaveBeenCalledWith(3.0, expect.any(Function))
	})

	it('persists two-finger pan offset on release and clears it via resetPan', async () => {
		const container = document.createElement('div')
		const stage = document.createElement('div')
		container.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 600 } as DOMRect)

		let api!: ReturnType<typeof usePdfTouchZoom>
		const Comp = defineComponent({
			setup() {
				api = usePdfTouchZoom({
					containerRef: ref<HTMLElement | undefined>(container),
					stageRef: ref<HTMLElement | undefined>(stage),
					getCurrentScale: () => 1.0,
					isEnabled: () => true,
					onCommitZoom: vi.fn(),
				})
				return {}
			},
			template: '<div />',
		})

		mount(Comp)

		container.dispatchEvent(makeTouchEvent('touchstart', [makeTouch(100, 100), makeTouch(200, 100)]))
		container.dispatchEvent(makeTouchEvent('touchmove', [makeTouch(140, 120), makeTouch(240, 120)]))
		expect(stage.style.transform).toBe('translate(40px, 20px)')

		container.dispatchEvent(makeTouchEvent('touchend', [makeTouch(140, 120)]))
		await Promise.resolve()
		expect(stage.style.transform).toBe('translate(40px, 20px)')

		api.resetPan()
		expect(stage.style.transform).toBe('')
	})

	it('zooms on Ctrl+wheel and pans on Ctrl+drag', async () => {
		vi.useFakeTimers()
		const container = document.createElement('div')
		const stage = document.createElement('div')
		container.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 600 } as DOMRect)

		const onCommitZoom = vi.fn()
		let api!: ReturnType<typeof usePdfTouchZoom>
		const Comp = defineComponent({
			setup() {
				api = usePdfTouchZoom({
					containerRef: ref<HTMLElement | undefined>(container),
					stageRef: ref<HTMLElement | undefined>(stage),
					getCurrentScale: () => 1.0,
					isEnabled: () => true,
					isAnnotating: () => true,
					onCommitZoom,
				})
				return {}
			},
			template: '<div />',
		})

		mount(Comp)

		const wheelEvt = Object.assign(new Event('wheel', { bubbles: true, cancelable: true }), {
			deltaY: -100,
			ctrlKey: true,
			clientX: 200,
			clientY: 300,
		})
		container.dispatchEvent(wheelEvt)
		expect(wheelEvt.defaultPrevented).toBe(true)

		vi.advanceTimersByTime(150)
		await Promise.resolve()
		expect(onCommitZoom).toHaveBeenCalledTimes(1)
		expect(onCommitZoom.mock.calls[0][0]).toBeGreaterThan(1.0)

		// Ctrl+drag should pan even when isAnnotating() is true
		container.dispatchEvent(new MouseEvent('mousedown', { button: 0, ctrlKey: true, clientX: 100, clientY: 100, cancelable: true }))
		window.dispatchEvent(new MouseEvent('mousemove', { clientX: 150, clientY: 130 }))
		expect(stage.style.transform).toBe('translate(50px, 30px)')
		window.dispatchEvent(new MouseEvent('mouseup'))
		expect(stage.style.transform).toBe('translate(50px, 30px)')

		api.resetPan()
		expect(stage.style.transform).toBe('')
		vi.useRealTimers()
	})

	it('toggles sheetmusic-pan-ready cursor class on Ctrl keydown/keyup and blur', () => {
		const container = document.createElement('div')
		const stage = document.createElement('div')

		const Comp = defineComponent({
			setup() {
				usePdfTouchZoom({
					containerRef: ref<HTMLElement | undefined>(container),
					stageRef: ref<HTMLElement | undefined>(stage),
					getCurrentScale: () => 1.0,
					isEnabled: () => true,
					onCommitZoom: vi.fn(),
				})
				return {}
			},
			template: '<div />',
		})

		mount(Comp)

		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Control', ctrlKey: true }))
		expect(container.classList.contains('sheetmusic-pan-ready')).toBe(true)

		window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Control', ctrlKey: false }))
		expect(container.classList.contains('sheetmusic-pan-ready')).toBe(false)

		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Control', ctrlKey: true }))
		expect(container.classList.contains('sheetmusic-pan-ready')).toBe(true)
		window.dispatchEvent(new Event('blur'))
		expect(container.classList.contains('sheetmusic-pan-ready')).toBe(false)
	})

	it('marks wasRecentlyDragging only when mouse moves past drag threshold, not on plain click', () => {
		const container = document.createElement('div')
		const stage = document.createElement('div')
		let api!: ReturnType<typeof usePdfTouchZoom>

		const Comp = defineComponent({
			setup() {
				api = usePdfTouchZoom({
					containerRef: ref<HTMLElement | undefined>(container),
					stageRef: ref<HTMLElement | undefined>(stage),
					getCurrentScale: () => 2.0,
					isEnabled: () => true,
					onCommitZoom: vi.fn(),
				})
				return {}
			},
			template: '<div />',
		})

		mount(Comp)

		// Plain click (no movement) should NOT mark wasRecentlyDragging
		container.dispatchEvent(new MouseEvent('mousedown', { button: 0, clientX: 100, clientY: 100 }))
		window.dispatchEvent(new MouseEvent('mouseup'))
		expect(api.wasRecentlyDragging()).toBe(false)

		// Dragging > 5px SHOULD mark wasRecentlyDragging
		container.dispatchEvent(new MouseEvent('mousedown', { button: 0, clientX: 100, clientY: 100 }))
		window.dispatchEvent(new MouseEvent('mousemove', { clientX: 130, clientY: 100 }))
		expect(api.wasRecentlyDragging()).toBe(true)
		window.dispatchEvent(new MouseEvent('mouseup'))
		expect(api.wasRecentlyDragging()).toBe(true)
	})

	it('ignores palm-sized touch contacts and sub-deadzone jitter', async () => {
		const container = document.createElement('div')
		const stage = document.createElement('div')
		container.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 600 } as DOMRect)

		const onCommitZoom = vi.fn()
		const Comp = defineComponent({
			setup() {
				usePdfTouchZoom({
					containerRef: ref<HTMLElement | undefined>(container),
					stageRef: ref<HTMLElement | undefined>(stage),
					getCurrentScale: () => 1.0,
					isEnabled: () => true,
					onCommitZoom,
				})
				return {}
			},
			template: '<div />',
		})

		mount(Comp)

		// Palm-sized contact (radiusX > 28) is ignored
		const palmTouch = { clientX: 100, clientY: 100, radiusX: 40, radiusY: 35 } as Touch
		container.dispatchEvent(makeTouchEvent('touchstart', [palmTouch, makeTouch(200, 100)]))
		container.dispatchEvent(makeTouchEvent('touchmove', [{ clientX: 50, clientY: 100, radiusX: 40, radiusY: 35 } as Touch, makeTouch(250, 100)]))
		expect(stage.style.transform).toBe('')

		// Small jitter below deadzone (< 14px dist, < 16px pan) does not transform stage
		container.dispatchEvent(makeTouchEvent('touchstart', [makeTouch(100, 100), makeTouch(200, 100)]))
		container.dispatchEvent(makeTouchEvent('touchmove', [makeTouch(96, 102), makeTouch(204, 102)]))
		expect(stage.style.transform).toBe('')
		container.dispatchEvent(makeTouchEvent('touchend', []))
		await Promise.resolve()
		expect(onCommitZoom).not.toHaveBeenCalled()
	})

	it('cancels active pinch on pen proximity and respects isTouchZoomLocked while annotating', () => {
		const container = document.createElement('div')
		const stage = document.createElement('div')
		container.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 600 } as DOMRect)

		let locked = false
		const Comp = defineComponent({
			setup() {
				usePdfTouchZoom({
					containerRef: ref<HTMLElement | undefined>(container),
					stageRef: ref<HTMLElement | undefined>(stage),
					getCurrentScale: () => 1.0,
					isEnabled: () => true,
					isAnnotating: () => true,
					isTouchZoomLocked: () => locked,
					onCommitZoom: vi.fn(),
				})
				return {}
			},
			template: '<div />',
		})

		mount(Comp)

		// Active pinch gets cancelled immediately when a pen hovers/moves over the container
		container.dispatchEvent(makeTouchEvent('touchstart', [makeTouch(100, 100), makeTouch(200, 100)]))
		container.dispatchEvent(makeTouchEvent('touchmove', [makeTouch(50, 100), makeTouch(250, 100)]))
		expect(stage.style.transform).toBe('scale(2)')

		const penMove = Object.assign(new Event('pointermove'), { pointerType: 'pen' })
		container.dispatchEvent(penMove)
		expect(stage.style.transform).toBe('')

		// Locked touch zoom while annotating ignores pinch entirely
		locked = true
		container.dispatchEvent(makeTouchEvent('touchstart', [makeTouch(100, 100), makeTouch(200, 100)]))
		container.dispatchEvent(makeTouchEvent('touchmove', [makeTouch(50, 100), makeTouch(250, 100)]))
		expect(stage.style.transform).toBe('')
	})

	it('preserves live CSS scale when an in-flight commit is superseded and compounds overlapping wheel zoom bursts', async () => {
		vi.useFakeTimers()
		const container = document.createElement('div')
		const stage = document.createElement('div')
		container.appendChild(stage)
		Object.defineProperty(container, 'clientWidth', { value: 800, configurable: true })
		Object.defineProperty(container, 'clientHeight', { value: 600, configurable: true })
		Object.defineProperty(container, 'scrollWidth', { value: 1600, configurable: true })
		Object.defineProperty(container, 'scrollHeight', { value: 1200, configurable: true })
		container.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 600 } as DOMRect)
		stage.getBoundingClientRect = () => {
			const scaleMatch = stage.style.transform.match(/scale\(([0-9.]+)\)/)
			const s = scaleMatch ? Number(scaleMatch[1]) : 1
			const originParts = (stage.style.transformOrigin || '0px 0px').split(' ').map((p) => Number.parseFloat(p) || 0)
			const ox = originParts[0] ?? 0
			const oy = originParts[1] ?? 0
			return {
				left: ox * (1 - s),
				top: oy * (1 - s),
				width: 800 * s,
				height: 600 * s,
			} as DOMRect
		}

		let renderedScale = 1.0
		const commitResolvers: Array<(swapped: boolean) => void> = []
		const onCommitZoom = vi.fn((scale: number, onBeforeSwap?: () => void) => {
			return new Promise<boolean>((resolve) => {
				commitResolvers.push((swapped: boolean) => {
					if (swapped) {
						renderedScale = scale
						onBeforeSwap?.()
					}
					resolve(swapped)
				})
			})
		})

		let api!: ReturnType<typeof usePdfTouchZoom>
		const Comp = defineComponent({
			setup() {
				api = usePdfTouchZoom({
					containerRef: ref<HTMLElement | undefined>(container),
					stageRef: ref<HTMLElement | undefined>(stage),
					getCurrentScale: () => renderedScale,
					isEnabled: () => true,
					onCommitZoom,
				})
				return {}
			},
			template: '<div />',
		})

		mount(Comp)

		// First wheel notch -> live scale ~1.35
		container.dispatchEvent(Object.assign(new Event('wheel', { bubbles: true, cancelable: true }), {
			deltaY: -180,
			ctrlKey: true,
			clientX: 400,
			clientY: 300,
		}))
		expect(api.isZoomActive()).toBe(true)
		const firstTransform = stage.style.transform
		expect(firstTransform).toMatch(/^scale\(1\.35\)/)

		// Advance past 120ms debounce so Commit #1 starts (still pending)
		vi.advanceTimersByTime(130)
		expect(onCommitZoom).toHaveBeenCalledTimes(1)
		expect(api.isZoomActive()).toBe(true)

		// Second wheel notch arrives while Commit #1 is still in flight -> must compound scale (> 1.35), NOT shrink
		container.dispatchEvent(Object.assign(new Event('wheel', { bubbles: true, cancelable: true }), {
			deltaY: -180,
			ctrlKey: true,
			clientX: 400,
			clientY: 300,
		}))
		const secondScaleMatch = stage.style.transform.match(/scale\(([0-9.]+)\)/)
		expect(secondScaleMatch).not.toBeNull()
		expect(Number(secondScaleMatch![1])).toBeGreaterThan(1.7)

		// Commit #2 starts and supersedes Commit #1 (Commit #1 resolves false)
		vi.advanceTimersByTime(130)
		expect(onCommitZoom).toHaveBeenCalledTimes(2)
		commitResolvers[0](false)
		await Promise.resolve()
		await Promise.resolve()

		// Aborted Commit #1 MUST NOT wipe out Commit #2's active CSS transform!
		expect(stage.style.transform).toContain('scale(')

		// Commit #2 swaps -> clears scale cleanly and marks zoom inactive
		commitResolvers[1](true)
		await Promise.resolve()
		await Promise.resolve()
		expect(stage.style.transform).toBe('')
		expect(api.isZoomActive()).toBe(false)

		vi.useRealTimers()
	})

	it('uses true rendered base scale when getCurrentScale() is below minScale (e.g. 300-DPI scans) and blocks leftover 1-finger scroll on staggered pinch release', async () => {
		const container = document.createElement('div')
		const stage = document.createElement('div')
		container.appendChild(stage)
		container.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 800 } as DOMRect)

		const onCommitZoom = vi.fn().mockResolvedValue(true)
		let api!: ReturnType<typeof usePdfTouchZoom>

		const Comp = defineComponent({
			setup() {
				api = usePdfTouchZoom({
					containerRef: ref<HTMLElement | undefined>(container),
					stageRef: ref<HTMLElement | undefined>(stage),
					getCurrentScale: () => 0.15,
					isEnabled: () => true,
					onCommitZoom,
					minScale: 0.25,
					maxScale: 4.0,
				})
				return {}
			},
			template: '<div />',
		})

		mount(Comp)

		// Pinch 1.6x from 0.15 -> should preview scale(1.6) and commit 0.24 (NOT 0.25 * 1.6 = 0.40)
		container.dispatchEvent(makeTouchEvent('touchstart', [makeTouch(400, 400), makeTouch(500, 400)]))
		container.dispatchEvent(makeTouchEvent('touchmove', [makeTouch(370, 400), makeTouch(530, 400)]))
		expect(stage.style.transform).toBe('scale(1.6)')

		// Staggered release: lift first finger, second finger remains down
		container.dispatchEvent(makeTouchEvent('touchend', [makeTouch(530, 400)]))
		await Promise.resolve()
		expect(onCommitZoom).toHaveBeenCalledWith(0.24, expect.any(Function))
		expect(api.wasRecentlyPinching()).toBe(true)

		// Leftover 1-finger drag before lifting second finger MUST be prevented so browser doesn't fling-scroll
		const leftoverMove = makeTouchEvent('touchmove', [makeTouch(560, 420)])
		container.dispatchEvent(leftoverMove)
		expect(leftoverMove.defaultPrevented).toBe(true)

		// Lifting last finger clears the staggered release guard
		container.dispatchEvent(makeTouchEvent('touchend', []))
		const laterMove = makeTouchEvent('touchmove', [makeTouch(570, 420)])
		container.dispatchEvent(laterMove)
		expect(laterMove.defaultPrevented).toBe(false)
	})
})
