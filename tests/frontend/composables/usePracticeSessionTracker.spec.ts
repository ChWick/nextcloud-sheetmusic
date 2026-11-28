/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, nextTick, ref } from 'vue'
import { mount } from '@vue/test-utils'
import {
	acquireManualPracticeTimerLock,
	usePracticeSessionTracker,
} from '../../../src/composables/usePracticeSessionTracker'
import { loadPracticeData } from '../../../src/utils/practice-tracker'

// Simulate offline so persistPracticeSession exercises real localStorage persistence without network mocks
vi.mock('../../../src/composables/useOnlineStatus', () => ({
	isEffectivelyOffline: () => true,
}))

describe('usePracticeSessionTracker', () => {
	beforeEach(() => {
		vi.useFakeTimers()
		vi.setSystemTime(new Date('2026-11-28T12:00:00Z'))
		window.localStorage.clear()
	})

	afterEach(() => {
		vi.useRealTimers()
	})

	function mountTracker(songId = 5, songTitle = 'Symphony No. 5') {
		const libraryId = ref(1)
		const songIdRef = ref<number | null>(songId)
		const songTitleRef = ref(songTitle)

		const Host = defineComponent({
			setup() {
				usePracticeSessionTracker({
					libraryId,
					songId: songIdRef,
					songTitle: songTitleRef,
				})
				return () => null
			},
		})
		return { wrapper: mount(Host), songIdRef }
	}

	it('records viewing duration on unmount and pauses after 5 minutes of inactivity', () => {
		const { wrapper } = mountTracker()

		// Advance 6 minutes with no user interaction -> idle auto-pause triggers at 5m
		vi.advanceTimersByTime(6 * 60 * 1000)
		wrapper.unmount()

		const stored = loadPracticeData(1)
		expect(stored.sessions).toHaveLength(1)
		expect(stored.sessions[0].durationSeconds).toBe(300)
	})

	it('pauses background auto-tracking while a manual practice timer lock is held (no double-counting)', async () => {
		const { wrapper } = mountTracker()

		// 10s of background viewing before starting manual timer
		vi.advanceTimersByTime(10_000)

		// User starts explicit manual timer for 120s
		const release = acquireManualPracticeTimerLock()
		await nextTick()
		vi.advanceTimersByTime(120_000)

		// Even user interactions during manual timer must not resume background auto-tracking
		window.dispatchEvent(new Event('pointerdown'))
		vi.advanceTimersByTime(30_000)

		// User stops manual timer, views song for 10 more seconds, then leaves
		release()
		await nextTick()
		vi.advanceTimersByTime(10_000)
		wrapper.unmount()

		const stored = loadPracticeData(1)
		expect(stored.sessions).toHaveLength(1)
		// Only the 10s before + 10s after manual timer (20s), NOT the 150s during manual timer
		expect(stored.sessions[0].durationSeconds).toBe(20)
	})
})
