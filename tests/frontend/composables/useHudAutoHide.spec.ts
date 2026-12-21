import { defineComponent, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useHudAutoHide } from '../../../src/composables/useHudAutoHide'

function waitMs(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms))
}

describe('useHudAutoHide (real timers, no mocks)', () => {
	function mountComposable(isBlocked = () => false, timeoutMs = 45) {
		let api!: ReturnType<typeof useHudAutoHide>
		const Comp = defineComponent({
			setup() {
				api = useHudAutoHide(timeoutMs, isBlocked)
				return {}
			},
			template: '<div />',
		})
		const wrapper = mount(Comp)
		return { api, wrapper }
	}

	it('auto-hides after timeout and respects pause/resume', async () => {
		const { api, wrapper } = mountComposable()
		api.scheduleHudAutoHide()
		expect(api.isHudVisible.value).toBe(true)

		api.pauseHudAutoHide()
		await waitMs(70)
		expect(api.isHudVisible.value).toBe(true)

		api.resumeHudAutoHide()
		await waitMs(70)
		expect(api.isHudVisible.value).toBe(false)

		api.toggleHud()
		expect(api.isHudVisible.value).toBe(true)

		wrapper.unmount()
	})

	it('does not auto-hide while blocked and reschedules once unblocked', async () => {
		const isPopoverOpen = ref(true)
		const { api, wrapper } = mountComposable(() => isPopoverOpen.value)
		api.scheduleHudAutoHide()
		await waitMs(70)
		expect(api.isHudVisible.value).toBe(true)

		// Closing the popover automatically reschedules HUD auto-hide
		isPopoverOpen.value = false
		await wrapper.vm.$nextTick()
		await waitMs(70)
		expect(api.isHudVisible.value).toBe(false)

		wrapper.unmount()
	})
})

describe('useHudAutoHide (fake timers)', () => {
	beforeEach(() => {
		vi.useFakeTimers()
	})

	afterEach(() => {
		vi.useRealTimers()
	})

	it('auto-hides after timeout, respects user pin and blocked drawers, and cleans up on unmount', async () => {
		const blocked = ref(false)
		let api!: ReturnType<typeof useHudAutoHide>

		const Host = defineComponent({
			setup() {
				api = useHudAutoHide(1500, () => blocked.value)
				return () => null
			},
		})
		const wrapper = mount(Host)

		expect(api.isHudVisible.value).toBe(true)
		api.scheduleHudAutoHide()
		vi.advanceTimersByTime(1499)
		expect(api.isHudVisible.value).toBe(true)
		vi.advanceTimersByTime(1)
		expect(api.isHudVisible.value).toBe(false)

		// Pinning keeps HUD visible indefinitely and ignores hideHud()
		api.togglePinHud()
		expect(api.isHudUserPinned.value).toBe(true)
		expect(api.isHudVisible.value).toBe(true)
		api.hideHud()
		vi.advanceTimersByTime(5000)
		expect(api.isHudVisible.value).toBe(true)

		// Unpinning schedules auto-hide, but opening a blocking drawer cancels the timer until closed
		api.togglePinHud()
		blocked.value = true
		await wrapper.vm.$nextTick()
		vi.advanceTimersByTime(5000)
		expect(api.isHudVisible.value).toBe(true)

		blocked.value = false
		await wrapper.vm.$nextTick()
		vi.advanceTimersByTime(1500)
		expect(api.isHudVisible.value).toBe(false)

		wrapper.unmount()
	})
})
