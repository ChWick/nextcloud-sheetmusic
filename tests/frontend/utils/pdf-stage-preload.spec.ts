import { afterEach, describe, expect, it, vi } from 'vitest'
import {
	scheduleLowResJumpPreview,
	scheduleSequentialIdlePreload,
} from '../../../src/utils/pdf-stage-preload'

describe('utils/pdf-stage-preload', () => {
	afterEach(() => {
		vi.useRealTimers()
		vi.clearAllMocks()
	})

	it('fires low-res jump preview after delay unless cancelled early', async () => {
		vi.useFakeTimers()
		const onApplyPreview = vi.fn()
		const previewEl = document.createElement('div')

		// Cancelled before delay -> never fires
		const cancel1 = scheduleLowResJumpPreview({
			delayMs: 140,
			isStale: () => false,
			buildPreviewChildren: async () => [previewEl],
			onApplyPreview,
		})
		await vi.advanceTimersByTimeAsync(100)
		cancel1()
		await vi.advanceTimersByTimeAsync(100)
		expect(onApplyPreview).not.toHaveBeenCalled()

		// Not cancelled -> fires after 140ms
		scheduleLowResJumpPreview({
			delayMs: 140,
			isStale: () => false,
			buildPreviewChildren: async () => [previewEl],
			onApplyPreview,
		})
		await vi.advanceTimersByTimeAsync(150)
		expect(onApplyPreview).toHaveBeenCalledWith([previewEl])
	})

	it('runs sequential idle preload items one by one and stops immediately when stale', async () => {
		vi.useFakeTimers()
		const seen: number[] = []
		const onComplete = vi.fn()
		let stale = false

		scheduleSequentialIdlePreload({
			items: [1, 2, 3],
			isStale: () => stale,
			runItem: async (item) => {
				seen.push(item)
				if (item === 2) stale = true
			},
			onComplete,
			fallbackDelay: 50,
		})

		await vi.advanceTimersByTimeAsync(500)
		expect(seen).toEqual([1, 2])
		expect(onComplete).not.toHaveBeenCalled()
	})
})
