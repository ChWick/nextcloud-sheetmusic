/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { computed, onMounted, onUnmounted, ref, watch, type Ref } from 'vue'
import { persistPracticeSession } from '../api/practiceAndSmartCollections'

export interface UsePracticeSessionTrackerOptions {
	libraryId: Ref<number>
	songId: Ref<number | null>
	songTitle: Ref<string>
	setlistId?: Ref<number | undefined>
	setlistName?: Ref<string | undefined>
}

const IDLE_PAUSE_MS = 5 * 60 * 1000 // Pause auto-tracking after 5 min of inactivity

const activeManualTimerCount = ref(0)

/** True while any explicit per-song manual practice timer is running. */
export const isManualPracticeTimerActive = computed(() => activeManualTimerCount.value > 0)

/**
 * Acquires a reference-counted lock while a manual practice timer is running so
 * background viewing auto-trackers pause and do not double-count the same session.
 * Returns a release callback (idempotent).
 */
export function acquireManualPracticeTimerLock(): () => void {
	activeManualTimerCount.value += 1
	let released = false
	return () => {
		if (released) return
		released = true
		activeManualTimerCount.value = Math.max(0, activeManualTimerCount.value - 1)
	}
}

/**
 * Automatically tracks active viewing/performance time per song and records
 * completed practice sessions when switching songs, hiding the tab, going idle,
 * or unmounting.
 *
 * @param opts Reactive library, song, and optional setlist metadata
 */
export function usePracticeSessionTracker(opts: UsePracticeSessionTrackerOptions) {
	let activeStartedAt: number | null = null
	let accumulatedMs = 0
	let trackedSongId: number | null = null
	let trackedSongTitle = ''
	let idleTimer: ReturnType<typeof setTimeout> | null = null

	function clearIdleTimer() {
		if (idleTimer !== null) {
			clearTimeout(idleTimer)
			idleTimer = null
		}
	}

	function scheduleIdlePause() {
		clearIdleTimer()
		if (typeof window === 'undefined' || !trackedSongId) return
		idleTimer = setTimeout(() => {
			idleTimer = null
			pauseSegment()
		}, IDLE_PAUSE_MS)
	}

	function startSegment() {
		if (isManualPracticeTimerActive.value) return
		if (typeof document !== 'undefined' && document.hidden) return
		if (trackedSongId && activeStartedAt === null) {
			activeStartedAt = Date.now()
		}
		scheduleIdlePause()
	}

	function pauseSegment() {
		clearIdleTimer()
		if (activeStartedAt !== null) {
			accumulatedMs += Math.max(0, Date.now() - activeStartedAt)
			activeStartedAt = null
		}
	}

	function handleUserActivity() {
		if (isManualPracticeTimerActive.value) return
		if (!trackedSongId || (typeof document !== 'undefined' && document.hidden)) return
		if (activeStartedAt === null) {
			activeStartedAt = Date.now()
		}
		scheduleIdlePause()
	}

	function flushSession() {
		pauseSegment()
		const durationSeconds = Math.round(accumulatedMs / 1000)
		if (trackedSongId && opts.libraryId.value > 0 && durationSeconds > 0) {
			const now = Date.now()
			void persistPracticeSession(opts.libraryId.value, {
				songId: trackedSongId,
				songTitle: trackedSongTitle,
				setlistId: opts.setlistId?.value ?? null,
				setlistName: opts.setlistName?.value ?? null,
				startedAt: now - durationSeconds * 1000,
				endedAt: now,
				durationSeconds,
			})
		}
		accumulatedMs = 0
	}

	function handleVisibilityChange() {
		if (document.hidden) {
			pauseSegment()
		} else {
			startSegment()
		}
	}

	watch(isManualPracticeTimerActive, (manualActive) => {
		if (manualActive) {
			pauseSegment()
		} else {
			startSegment()
		}
	})

	watch(
		() => [opts.songId.value, opts.songTitle.value] as const,
		([nextSongId, nextTitle]) => {
			if (nextSongId !== trackedSongId) {
				flushSession()
				trackedSongId = nextSongId
				trackedSongTitle = nextTitle
				startSegment()
			} else if (nextTitle) {
				trackedSongTitle = nextTitle
			}
		},
		{ immediate: true },
	)

	const activityEvents: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'wheel', 'touchstart']

	onMounted(() => {
		if (typeof document !== 'undefined') {
			document.addEventListener('visibilitychange', handleVisibilityChange)
		}
		if (typeof window !== 'undefined') {
			for (const evt of activityEvents) {
				window.addEventListener(evt, handleUserActivity, { passive: true })
			}
		}
	})

	onUnmounted(() => {
		if (typeof document !== 'undefined') {
			document.removeEventListener('visibilitychange', handleVisibilityChange)
		}
		if (typeof window !== 'undefined') {
			for (const evt of activityEvents) {
				window.removeEventListener(evt, handleUserActivity)
			}
		}
		flushSession()
	})
}
