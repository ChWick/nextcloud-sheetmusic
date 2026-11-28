/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { beforeEach, describe, expect, it } from 'vitest'
import type { Setlist, Song } from '../../../src/types/song'
import {
	computeGoalReminderState,
	computeLibraryTempoProgressions,
	computePracticeAnalytics,
	computePracticeHeatmap,
	computeSetlistPracticeSummaries,
	computeSongTempoProgression,
	formatPracticeDuration,
	getLastPracticedMap,
	loadPracticeData,
	recordPracticeSession,
	savePracticeData,
} from '../../../src/utils/practice-tracker'

const NOW = Date.UTC(2026, 5, 10, 12, 0, 0)
const DAY = 24 * 60 * 60 * 1000

const sampleSongs: Song[] = [
	{ id: 1, title: 'Symphony No. 5' } as Song,
	{ id: 2, title: 'Requiem' } as Song,
	{ id: 3, title: 'Moonlight Sonata' } as Song,
]

describe('practice-tracker', () => {
	beforeEach(() => {
		window.localStorage.clear()
	})

	it('records sessions, ignores sub-threshold opens, and builds lastPracticed map', () => {
		expect(recordPracticeSession(1, {
			songId: 1,
			startedAt: NOW - 2000,
			endedAt: NOW,
			durationSeconds: 2,
		})).toBeNull()

		const saved = recordPracticeSession(1, {
			songId: 1,
			songTitle: 'Symphony No. 5',
			startedAt: NOW - 600_000,
			endedAt: NOW,
			durationSeconds: 600,
		})
		expect(saved).not.toBeNull()

		const map = getLastPracticedMap(1)
		expect(map.get(1)).toBe(NOW)
		expect(map.has(2)).toBe(false)
	})

	it('computes daily/weekly goal progress, streak, and recently/least-practiced rankings', () => {
		savePracticeData(1, {
			goals: { dailyGoalMinutes: 20, weeklyGoalMinutes: 100 },
			sessions: [
				{
					id: 's1',
					songId: 1,
					songTitle: 'Symphony No. 5',
					startedAt: NOW - 2 * DAY - 900_000,
					endedAt: NOW - 2 * DAY,
					durationSeconds: 900,
				},
				{
					id: 's2',
					songId: 2,
					songTitle: 'Requiem',
					startedAt: NOW - DAY - 600_000,
					endedAt: NOW - DAY,
					durationSeconds: 600,
				},
				{
					id: 's3',
					songId: 1,
					songTitle: 'Symphony No. 5',
					startedAt: NOW - 600_000,
					endedAt: NOW,
					durationSeconds: 600,
				},
			],
		})

		const data = loadPracticeData(1)
		const analytics = computePracticeAnalytics(data, sampleSongs, NOW)

		expect(analytics.todaySeconds).toBe(600)
		expect(analytics.weekSeconds).toBe(2100)
		expect(analytics.dailyProgressPct).toBe(50) // 10m / 20m
		expect(analytics.weeklyProgressPct).toBe(35) // 35m / 100m
		expect(analytics.currentStreakDays).toBe(3)
		expect(analytics.last7Days).toHaveLength(7)

		expect(analytics.recentlyPracticed.map((s) => s.songId)).toEqual([1, 2])
		// Never-practiced Song 3 comes first in leastPracticed, then older Song 2, then Song 1
		expect(analytics.leastPracticed.map((s) => s.songId)).toEqual([3, 2, 1])
	})

	it('formats durations cleanly across seconds, minutes, and hours', () => {
		expect(formatPracticeDuration(45)).toBe('45s')
		expect(formatPracticeDuration(720)).toBe('12m')
		expect(formatPracticeDuration(3600)).toBe('1h')
		expect(formatPracticeDuration(5100)).toBe('1h 25m')
	})

	it('computes per-setlist readiness summaries and scopes analytics to a specific setlist', () => {
		const data = {
			goals: { dailyGoalMinutes: 30, weeklyGoalMinutes: 180 },
			sessions: [
				{
					id: 's1',
					songId: 1,
					songTitle: 'Symphony No. 5',
					startedAt: NOW - 300_000,
					endedAt: NOW,
					durationSeconds: 300,
				},
			],
		}
		const setlists: Setlist[] = [
			{
				id: 10,
				name: 'Evening Gig',
				items: [
					{ id: 1, setlistId: 10, songId: 1, position: 0 },
					{ id: 2, setlistId: 10, songId: 2, position: 1 },
				],
			},
		]

		const summaries = computeSetlistPracticeSummaries(data, setlists)
		expect(summaries).toHaveLength(1)
		expect(summaries[0]).toMatchObject({
			setlistId: 10,
			totalSongs: 2,
			practicedSongs: 1,
			coveragePct: 50,
			totalSeconds: 300,
		})

		const scoped = computePracticeAnalytics(data, sampleSongs, NOW, {
			scopeSongIds: new Set([1, 2]),
		})
		// Song 3 is outside the setlist so it must NOT appear in leastPracticed
		expect(scoped.leastPracticed.map((s) => s.songId)).toEqual([2, 1])
	})

	it('computes chronological per-song and scoped library tempo progressions', () => {
		const sessions = [
			{ id: 's3', songId: 1, songTitle: 'Symphony No. 5', startedAt: NOW - 1000, endedAt: NOW, durationSeconds: 300, tempoBpm: 112 },
			{ id: 's1', songId: 1, songTitle: 'Symphony No. 5', startedAt: NOW - 3 * DAY, endedAt: NOW - 3 * DAY + 300_000, durationSeconds: 300, tempoBpm: 84 },
			{ id: 's2', songId: 1, songTitle: 'Symphony No. 5', startedAt: NOW - DAY, endedAt: NOW - DAY + 300_000, durationSeconds: 300, tempoBpm: null },
			{ id: 's4', songId: 2, songTitle: 'Requiem', startedAt: NOW - 2 * DAY, endedAt: NOW - 2 * DAY + 300_000, durationSeconds: 300, tempoBpm: 72 },
		]

		const points = computeSongTempoProgression(sessions, 1)
		expect(points.map((p) => p.tempoBpm)).toEqual([84, 112])
		expect(points.map((p) => p.sessionId)).toEqual(['s1', 's3'])

		const allSummaries = computeLibraryTempoProgressions(sessions, sampleSongs)
		expect(allSummaries.map((s) => s.songId)).toEqual([1, 2])
		expect(allSummaries[0]).toMatchObject({
			songId: 1,
			firstBpm: 84,
			latestBpm: 112,
			bestBpm: 112,
			deltaBpm: 28,
		})

		const scopedSummaries = computeLibraryTempoProgressions(sessions, sampleSongs, new Set([2]))
		expect(scopedSummaries.map((s) => s.songId)).toEqual([2])
	})

	it('computes practice activity heatmap levels and daily goal reminder state', () => {
		const sessions = [
			// 2 days ago: 5m of 30m goal -> level 1
			{ id: 'h1', songId: 1, startedAt: NOW - 2 * DAY - 300_000, endedAt: NOW - 2 * DAY, durationSeconds: 300 },
			// 1 day ago: 15m of 30m goal -> level 2
			{ id: 'h2', songId: 1, startedAt: NOW - DAY - 900_000, endedAt: NOW - DAY, durationSeconds: 900 },
			// today: 30m of 30m goal -> level 4
			{ id: 'h3', songId: 1, startedAt: NOW - 1800_000, endedAt: NOW, durationSeconds: 1800 },
		]

		const cells = computePracticeHeatmap(sessions, 30, 28, NOW)
		expect(cells).toHaveLength(28)
		expect(cells[27].isToday).toBe(true)
		expect(cells[27].level).toBe(4)
		expect(cells[26].level).toBe(2)
		expect(cells[25].level).toBe(1)
		expect(cells[24].level).toBe(0)

		expect(computeGoalReminderState(900, 30)).toEqual({
			goalMet: false,
			remainingMinutes: 15,
			todayMinutes: 15,
		})
		expect(computeGoalReminderState(1800, 30)).toEqual({
			goalMet: true,
			remainingMinutes: 0,
			todayMinutes: 30,
		})
	})
})
