/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest'
import type { Song } from '../../../src/types/song'
import {
	buildPracticeExportFilename,
	serializePracticeDataJson,
	serializePracticeSessionsCsv,
} from '../../../src/utils/practice-export'
import type { PracticeSession, PracticeStoreData } from '../../../src/utils/practice-tracker'

const sampleSongs: Song[] = [
	{ id: 5, title: 'Symphony No. 5, Op. 67' } as Song,
]

const sampleSessions: PracticeSession[] = [
	{
		id: '1',
		songId: 5,
		songTitle: 'Fallback Title',
		setlistId: 10,
		setlistName: 'Concert, Fall',
		startedAt: Date.UTC(2026, 10, 28, 10, 0, 0),
		endedAt: Date.UTC(2026, 10, 28, 10, 15, 0),
		durationSeconds: 900,
		tempoBpm: 108,
		notes: 'Worked on "coda", bars 12-24',
	},
	{
		id: '2',
		songId: 0,
		startedAt: Date.UTC(2026, 10, 28, 11, 0, 0),
		endedAt: Date.UTC(2026, 10, 28, 11, 5, 0),
		durationSeconds: 300,
	},
]

const sampleStore: PracticeStoreData = {
	goals: { dailyGoalMinutes: 30, weeklyGoalMinutes: 180 },
	sessions: sampleSessions,
}

describe('practice-export', () => {
	it('serializes practice sessions to RFC-4180 CSV with proper escaping', () => {
		const csv = serializePracticeSessionsCsv(sampleSessions, sampleSongs)
		const lines = csv.trim().split('\r\n')
		expect(lines).toHaveLength(3)
		expect(lines[0]).toBe('date,song,setlist,duration_seconds,duration,tempo_bpm,notes')
		expect(lines[1]).toBe(
			'2026-11-28T10:15:00.000Z,"Symphony No. 5, Op. 67","Concert, Fall",900,15m,108,"Worked on ""coda"", bars 12-24"',
		)
		expect(lines[2]).toBe('2026-11-28T11:05:00.000Z,General Practice,,300,5m,,')
	})

	it('serializes goals, summary, and sessions to valid JSON', () => {
		const raw = serializePracticeDataJson(sampleStore, sampleSessions, sampleSongs)
		const parsed = JSON.parse(raw)
		expect(parsed.goals).toEqual({ dailyGoalMinutes: 30, weeklyGoalMinutes: 180 })
		expect(parsed.summary).toEqual({
			sessionCount: 2,
			totalSeconds: 1200,
			totalDuration: '20m',
		})
		expect(parsed.sessions[0]).toMatchObject({
			songId: 5,
			songTitle: 'Symphony No. 5, Op. 67',
			tempoBpm: 108,
			notes: 'Worked on "coda", bars 12-24',
		})
	})

	it('builds clean export filenames with optional setlist slug', () => {
		const ts = Date.UTC(2026, 10, 28, 12, 0, 0)
		expect(buildPracticeExportFilename('csv', null, ts)).toBe('practice-log-2026-11-28.csv')
		expect(buildPracticeExportFilename('json', 'Strings & Winds!', ts)).toBe('practice-log-strings-winds-2026-11-28.json')
	})
})
