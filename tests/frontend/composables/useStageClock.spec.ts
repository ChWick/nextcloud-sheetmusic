/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { useStageClock } from '../../../src/composables/useStageClock'

describe('useStageClock (fake timers)', () => {
	beforeEach(() => {
		vi.useFakeTimers()
		window.localStorage.clear()
	})

	afterEach(() => {
		vi.useRealTimers()
	})

	it('ticks countdown, transitions through normal -> warning -> expired, and persists mode', () => {
		let clock!: ReturnType<typeof useStageClock>
		const Host = defineComponent({
			setup() {
				clock = useStageClock(302)
				return () => null
			},
		})
		const wrapper = mount(Host)

		expect(clock.mode.value).toBe('clock')
		clock.setMode('countdown')
		expect(window.localStorage.getItem('sheetmusic:stage-clock-mode')).toBe('countdown')

		expect(clock.countdownRemainingSeconds.value).toBe(302)
		expect(clock.countdownStatus.value).toBe('normal')

		clock.startCountdown()
		vi.advanceTimersByTime(2000)
		expect(clock.countdownRemainingSeconds.value).toBe(300)
		expect(clock.countdownStatus.value).toBe('warning')

		vi.advanceTimersByTime(300_000)
		expect(clock.countdownRemainingSeconds.value).toBe(0)
		expect(clock.isCountdownRunning.value).toBe(false)
		expect(clock.countdownStatus.value).toBe('expired')

		// Starting again from 0 resets to target
		clock.startCountdown()
		expect(clock.countdownRemainingSeconds.value).toBe(302)
		expect(clock.isCountdownRunning.value).toBe(true)

		clock.resetCountdown(120)
		expect(clock.countdownTargetSeconds.value).toBe(120)
		expect(clock.countdownRemainingSeconds.value).toBe(120)
		expect(clock.isCountdownRunning.value).toBe(false)

		wrapper.unmount()
	})
})
