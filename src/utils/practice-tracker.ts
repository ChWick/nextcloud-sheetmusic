/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { Setlist, Song } from '../types/song'

export interface PracticeSession {
	id: string
	songId: number
	songTitle?: string
	setlistId?: number | null
	setlistName?: string | null
	startedAt: number
	endedAt: number
	durationSeconds: number
	tempoBpm?: number | null
	notes?: string | null
}

export interface PracticeGoals {
	dailyGoalMinutes: number
	weeklyGoalMinutes: number
	reminderEnabled?: boolean
}

export interface PracticeStoreData {
	goals: PracticeGoals
	sessions: PracticeSession[]
}

export interface SongPracticeStat {
	songId: number
	title: string
	totalSeconds: number
	sessionCount: number
	lastPracticedAt: number | null
}

export interface DailyPracticeBucket {
	dateKey: string
	label: string
	minutes: number
}

export interface PracticeAnalytics {
	todaySeconds: number
	weekSeconds: number
	totalSeconds: number
	sessionCount: number
	dailyProgressPct: number
	weeklyProgressPct: number
	currentStreakDays: number
	last7Days: DailyPracticeBucket[]
	recentlyPracticed: SongPracticeStat[]
	leastPracticed: SongPracticeStat[]
}

export const DEFAULT_PRACTICE_GOALS: PracticeGoals = {
	dailyGoalMinutes: 30,
	weeklyGoalMinutes: 180,
	reminderEnabled: false,
}

export const MIN_AUTO_SESSION_SECONDS = 5
const MAX_STORED_SESSIONS = 1000
const DAY_MS = 24 * 60 * 60 * 1000

function getStorageKey(libraryId: number): string {
	return `sheetmusic:practice-log:v1:${libraryId}`
}

function toLocalDateKey(ms: number): string {
	const d = new Date(ms)
	const y = d.getFullYear()
	const m = String(d.getMonth() + 1).padStart(2, '0')
	const day = String(d.getDate()).padStart(2, '0')
	return `${y}-${m}-${day}`
}

function sanitizeGoals(raw: unknown): PracticeGoals {
	const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
	const daily = typeof obj.dailyGoalMinutes === 'number' && Number.isFinite(obj.dailyGoalMinutes)
		? Math.min(600, Math.max(5, Math.round(obj.dailyGoalMinutes)))
		: DEFAULT_PRACTICE_GOALS.dailyGoalMinutes
	const weekly = typeof obj.weeklyGoalMinutes === 'number' && Number.isFinite(obj.weeklyGoalMinutes)
		? Math.min(4200, Math.max(15, Math.round(obj.weeklyGoalMinutes)))
		: DEFAULT_PRACTICE_GOALS.weeklyGoalMinutes
	const reminderEnabled = Boolean(obj.reminderEnabled)
	return { dailyGoalMinutes: daily, weeklyGoalMinutes: weekly, reminderEnabled }
}

function sanitizeSession(raw: unknown): PracticeSession | null {
	if (!raw || typeof raw !== 'object') return null
	const obj = raw as Record<string, unknown>
	const songId = Number(obj.songId)
	const startedAt = Number(obj.startedAt)
	const endedAt = Number(obj.endedAt)
	const durationSeconds = Math.round(Number(obj.durationSeconds))
	if (!Number.isFinite(songId) || songId < 0 || !Number.isFinite(startedAt) || !Number.isFinite(endedAt) || !Number.isFinite(durationSeconds) || durationSeconds <= 0) {
		return null
	}
	const tempoBpm = typeof obj.tempoBpm === 'number' && Number.isFinite(obj.tempoBpm) && obj.tempoBpm > 0
		? Math.min(320, Math.max(20, Math.round(obj.tempoBpm)))
		: null
	const notes = typeof obj.notes === 'string' && obj.notes.trim()
		? obj.notes.trim().slice(0, 1000)
		: null
	return {
		id: typeof obj.id === 'string' && obj.id ? obj.id : `ps-${startedAt}-${songId}`,
		songId,
		...(typeof obj.songTitle === 'string' && obj.songTitle ? { songTitle: obj.songTitle } : {}),
		...(typeof obj.setlistId === 'number' ? { setlistId: obj.setlistId } : {}),
		...(typeof obj.setlistName === 'string' && obj.setlistName ? { setlistName: obj.setlistName } : {}),
		startedAt,
		endedAt,
		durationSeconds,
		...(tempoBpm !== null ? { tempoBpm } : {}),
		...(notes !== null ? { notes } : {}),
	}
}

/**
 * Loads persisted practice goals and session history for a library.
 *
 * @param libraryId Active library ID
 */
export function loadPracticeData(libraryId: number): PracticeStoreData {
	if (typeof window === 'undefined' || !libraryId) {
		return { goals: { ...DEFAULT_PRACTICE_GOALS }, sessions: [] }
	}
	try {
		const raw = window.localStorage.getItem(getStorageKey(libraryId))
		if (!raw) return { goals: { ...DEFAULT_PRACTICE_GOALS }, sessions: [] }
		const parsed = JSON.parse(raw) as Record<string, unknown>
		const goals = sanitizeGoals(parsed?.goals)
		const sessions = Array.isArray(parsed?.sessions)
			? parsed.sessions.map(sanitizeSession).filter((s): s is PracticeSession => s !== null)
			: []
		return { goals, sessions }
	} catch {
		return { goals: { ...DEFAULT_PRACTICE_GOALS }, sessions: [] }
	}
}

/**
 * Persists practice goals and session history for a library.
 *
 * @param libraryId Active library ID
 * @param data Practice goals and sessions
 */
export function savePracticeData(libraryId: number, data: PracticeStoreData): void {
	if (typeof window === 'undefined' || !libraryId) return
	try {
		const trimmedSessions = data.sessions.slice(-MAX_STORED_SESSIONS)
		window.localStorage.setItem(getStorageKey(libraryId), JSON.stringify({
			goals: sanitizeGoals(data.goals),
			sessions: trimmedSessions,
		}))
	} catch {
		// Ignore storage quota errors
	}
}

/**
 * Records a completed practice session into the library's local practice log.
 *
 * @param libraryId Active library ID
 * @param input Session payload
 * @param options Recording options
 * @param options.minSeconds Minimum duration required to persist (default 5s)
 */
export function recordPracticeSession(
	libraryId: number,
	input: Omit<PracticeSession, 'id'>,
	options: { minSeconds?: number } = {},
): PracticeSession | null {
	const minSeconds = options.minSeconds ?? MIN_AUTO_SESSION_SECONDS
	const durationSeconds = Math.round(input.durationSeconds)
	if (!libraryId || durationSeconds < minSeconds) {
		return null
	}
	const session: PracticeSession = {
		...input,
		id: `ps-${input.startedAt}-${input.songId}-${Math.random().toString(36).slice(2, 6)}`,
		durationSeconds,
	}
	const data = loadPracticeData(libraryId)
	data.sessions.push(session)
	savePracticeData(libraryId, data)
	return session
}

/**
 * Builds a map of `songId -> latest practiced timestamp (ms)` for a library.
 *
 * @param libraryId Active library ID
 */
export function getLastPracticedMap(libraryId: number): Map<number, number> {
	const map = new Map<number, number>()
	const { sessions } = loadPracticeData(libraryId)
	for (const s of sessions) {
		if (s.songId <= 0) continue
		const prev = map.get(s.songId) ?? 0
		if (s.endedAt > prev) {
			map.set(s.songId, s.endedAt)
		}
	}
	return map
}

/**
 * Formats a practice duration in seconds into a compact human-readable string.
 *
 * @param totalSeconds Duration in seconds
 */
export function formatPracticeDuration(totalSeconds: number): string {
	const secs = Math.max(0, Math.round(totalSeconds))
	if (secs < 60) return `${secs}s`
	const mins = Math.floor(secs / 60)
	if (mins < 60) return `${mins}m`
	const hrs = Math.floor(mins / 60)
	const remMins = mins % 60
	return remMins > 0 ? `${hrs}h ${remMins}m` : `${hrs}h`
}

export interface SetlistPracticeSummary {
	setlistId: number
	name: string
	totalSongs: number
	practicedSongs: number
	coveragePct: number
	totalSeconds: number
	lastPracticedAt: number | null
}

export interface PracticeAnalyticsOptions {
	scopeSongIds?: Set<number> | null
}

/**
 * Computes per-setlist practice time and song coverage so musicians preparing
 * for a gig can track progress on a specific setlist rather than the entire catalog.
 *
 * @param data Practice store data
 * @param setlists Setlists with their items hydrated
 */
export function computeSetlistPracticeSummaries(
	data: PracticeStoreData,
	setlists: Setlist[],
): SetlistPracticeSummary[] {
	const secondsBySong = new Map<number, number>()
	const lastBySong = new Map<number, number>()
	for (const s of data.sessions) {
		if (s.songId <= 0) continue
		secondsBySong.set(s.songId, (secondsBySong.get(s.songId) ?? 0) + s.durationSeconds)
		const prev = lastBySong.get(s.songId) ?? 0
		if (s.endedAt > prev) {
			lastBySong.set(s.songId, s.endedAt)
		}
	}

	return setlists.map((sl) => {
		const uniqueSongIds = Array.from(new Set((sl.items ?? []).map((item) => item.songId).filter((id) => id > 0)))
		let practicedSongs = 0
		let totalSeconds = 0
		let lastPracticedAt: number | null = null
		for (const songId of uniqueSongIds) {
			const secs = secondsBySong.get(songId) ?? 0
			const last = lastBySong.get(songId) ?? null
			if (secs > 0 || last !== null) {
				practicedSongs += 1
				totalSeconds += secs
				if (last !== null && (lastPracticedAt === null || last > lastPracticedAt)) {
					lastPracticedAt = last
				}
			}
		}
		const totalSongs = uniqueSongIds.length
		return {
			setlistId: sl.id,
			name: sl.name,
			totalSongs,
			practicedSongs,
			coveragePct: totalSongs > 0 ? Math.round((practicedSongs / totalSongs) * 100) : 0,
			totalSeconds,
			lastPracticedAt,
		}
	})
}

/**
 * Computes daily/weekly goal progress, streak, 7-day chart buckets, and
 * recently / least-practiced song rankings (optionally scoped to a setlist's songs).
 *
 * @param data Practice store data
 * @param songs All songs in the active library
 * @param nowMs Reference timestamp in milliseconds
 * @param options Optional song scope filter (e.g. songs belonging to a setlist)
 */
export function computePracticeAnalytics(
	data: PracticeStoreData,
	songs: Song[],
	nowMs = Date.now(),
	options: PracticeAnalyticsOptions = {},
): PracticeAnalytics {
	const todayKey = toLocalDateKey(nowMs)
	const weekCutoff = nowMs - 7 * DAY_MS
	const scope = options.scopeSongIds ?? null

	let todaySeconds = 0
	let weekSeconds = 0
	let totalSeconds = 0
	const secondsByDay = new Map<string, number>()
	const statsBySong = new Map<number, SongPracticeStat>()

	for (const song of songs) {
		if (scope && !scope.has(song.id)) continue
		statsBySong.set(song.id, {
			songId: song.id,
			title: song.title,
			totalSeconds: 0,
			sessionCount: 0,
			lastPracticedAt: null,
		})
	}

	for (const s of data.sessions) {
		totalSeconds += s.durationSeconds
		const key = toLocalDateKey(s.endedAt)
		secondsByDay.set(key, (secondsByDay.get(key) ?? 0) + s.durationSeconds)
		if (key === todayKey) {
			todaySeconds += s.durationSeconds
		}
		if (s.endedAt >= weekCutoff) {
			weekSeconds += s.durationSeconds
		}
		if (s.songId > 0 && (!scope || scope.has(s.songId))) {
			const existing = statsBySong.get(s.songId) ?? {
				songId: s.songId,
				title: s.songTitle || `Song #${s.songId}`,
				totalSeconds: 0,
				sessionCount: 0,
				lastPracticedAt: null,
			}
			existing.totalSeconds += s.durationSeconds
			existing.sessionCount += 1
			if (existing.lastPracticedAt === null || s.endedAt > existing.lastPracticedAt) {
				existing.lastPracticedAt = s.endedAt
			}
			statsBySong.set(s.songId, existing)
		}
	}

	// Calculate consecutive-day practice streak ending today (or yesterday if not yet practiced today)
	let currentStreakDays = 0
	const startOffset = (secondsByDay.get(todayKey) ?? 0) > 0 ? 0 : 1
	for (let offset = startOffset; offset < 365; offset++) {
		const key = toLocalDateKey(nowMs - offset * DAY_MS)
		if ((secondsByDay.get(key) ?? 0) > 0) {
			currentStreakDays++
		} else {
			break
		}
	}

	const last7Days: DailyPracticeBucket[] = []
	for (let i = 6; i >= 0; i--) {
		const ts = nowMs - i * DAY_MS
		const key = toLocalDateKey(ts)
		const d = new Date(ts)
		const label = d.toLocaleDateString(undefined, { weekday: 'short' })
		last7Days.push({
			dateKey: key,
			label,
			minutes: Math.round((secondsByDay.get(key) ?? 0) / 60),
		})
	}

	const allStats = Array.from(statsBySong.values())
	const recentlyPracticed = allStats
		.filter((s) => s.lastPracticedAt !== null)
		.sort((a, b) => (b.lastPracticedAt ?? 0) - (a.lastPracticedAt ?? 0))
		.slice(0, 8)

	const leastPracticed = [...allStats]
		.sort((a, b) => {
			if (a.lastPracticedAt === null && b.lastPracticedAt !== null) return -1
			if (a.lastPracticedAt !== null && b.lastPracticedAt === null) return 1
			if (a.lastPracticedAt !== b.lastPracticedAt) {
				return (a.lastPracticedAt ?? 0) - (b.lastPracticedAt ?? 0)
			}
			return a.totalSeconds - b.totalSeconds
		})
		.slice(0, 8)

	const dailyTargetSec = Math.max(60, data.goals.dailyGoalMinutes * 60)
	const weeklyTargetSec = Math.max(60, data.goals.weeklyGoalMinutes * 60)

	return {
		todaySeconds,
		weekSeconds,
		totalSeconds,
		sessionCount: data.sessions.length,
		dailyProgressPct: Math.min(100, Math.round((todaySeconds / dailyTargetSec) * 100)),
		weeklyProgressPct: Math.min(100, Math.round((weekSeconds / weeklyTargetSec) * 100)),
		currentStreakDays,
		last7Days,
		recentlyPracticed,
		leastPracticed,
	}
}

export interface TempoProgressPoint {
	sessionId: string
	endedAt: number
	tempoBpm: number
	label: string
}

export interface SongTempoSummary {
	songId: number
	songTitle: string
	points: TempoProgressPoint[]
	firstBpm: number
	latestBpm: number
	bestBpm: number
	deltaBpm: number
	lastEndedAt: number
}

/**
 * Extracts chronological BPM data points for a single song from practice sessions.
 *
 * @param sessions Practice sessions
 * @param songId Target song ID
 */
export function computeSongTempoProgression(
	sessions: PracticeSession[],
	songId: number,
): TempoProgressPoint[] {
	return sessions
		.filter((s) => s.songId === songId && typeof s.tempoBpm === 'number' && Number.isFinite(s.tempoBpm) && s.tempoBpm > 0)
		.slice()
		.sort((a, b) => a.endedAt - b.endedAt)
		.map((s) => ({
			sessionId: s.id,
			endedAt: s.endedAt,
			tempoBpm: Math.round(s.tempoBpm as number),
			label: new Date(s.endedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
		}))
}

/**
 * Aggregates per-song tempo progressions across a library (optionally scoped to a setlist),
 * sorted by most recently practiced BPM session first.
 *
 * @param sessions Practice sessions
 * @param songs Library songs for title lookup
 * @param scopeSongIds Optional setlist song ID filter
 */
export function computeLibraryTempoProgressions(
	sessions: PracticeSession[],
	songs: Song[],
	scopeSongIds: Set<number> | null = null,
): SongTempoSummary[] {
	const titleById = new Map<number, string>()
	for (const song of songs) {
		titleById.set(song.id, song.title)
	}

	const grouped = new Map<number, PracticeSession[]>()
	for (const s of sessions) {
		if (s.songId <= 0) continue
		if (scopeSongIds && !scopeSongIds.has(s.songId)) continue
		if (typeof s.tempoBpm !== 'number' || !Number.isFinite(s.tempoBpm) || s.tempoBpm <= 0) continue
		const list = grouped.get(s.songId)
		if (list) {
			list.push(s)
		} else {
			grouped.set(s.songId, [s])
		}
	}

	const summaries: SongTempoSummary[] = []
	for (const [songId, list] of grouped.entries()) {
		const points = computeSongTempoProgression(list, songId)
		if (points.length === 0) continue
		const firstBpm = points[0].tempoBpm
		const latestBpm = points[points.length - 1].tempoBpm
		const bestBpm = Math.max(...points.map((p) => p.tempoBpm))
		const lastSession = list.reduce((a, b) => (b.endedAt > a.endedAt ? b : a))
		summaries.push({
			songId,
			songTitle: titleById.get(songId) || lastSession.songTitle || `Song #${songId}`,
			points,
			firstBpm,
			latestBpm,
			bestBpm,
			deltaBpm: latestBpm - firstBpm,
			lastEndedAt: points[points.length - 1].endedAt,
		})
	}

	return summaries.sort((a, b) => b.lastEndedAt - a.lastEndedAt)
}

export interface HeatmapDayCell {
	dateKey: string
	label: string
	minutes: number
	level: 0 | 1 | 2 | 3 | 4
	isToday: boolean
}

export interface GoalReminderState {
	goalMet: boolean
	remainingMinutes: number
	todayMinutes: number
}

/**
 * Computes a daily activity heatmap over the last `days` calendar days (default 84 = 12 weeks).
 * Intensity levels 0..4 scale relative to the user's daily practice goal.
 *
 * @param sessions Practice sessions
 * @param dailyGoalMinutes User's daily goal in minutes
 * @param days Number of days to include (e.g. 28 or 84)
 * @param nowMs Reference timestamp
 */
export function computePracticeHeatmap(
	sessions: PracticeSession[],
	dailyGoalMinutes: number,
	days = 84,
	nowMs = Date.now(),
): HeatmapDayCell[] {
	const safeDays = Math.max(7, Math.min(365, Math.round(days)))
	const goal = Math.max(5, Math.round(dailyGoalMinutes))
	const secondsByDay = new Map<string, number>()

	for (const s of sessions) {
		const key = toLocalDateKey(s.endedAt)
		secondsByDay.set(key, (secondsByDay.get(key) ?? 0) + s.durationSeconds)
	}

	const todayKey = toLocalDateKey(nowMs)
	const cells: HeatmapDayCell[] = []
	for (let i = safeDays - 1; i >= 0; i--) {
		const ts = nowMs - i * DAY_MS
		const key = toLocalDateKey(ts)
		const seconds = secondsByDay.get(key) ?? 0
		const minutes = seconds > 0 ? Math.max(1, Math.round(seconds / 60)) : 0
		let level: 0 | 1 | 2 | 3 | 4 = 0
		if (seconds > 0) {
			const ratio = minutes / goal
			if (ratio >= 1) level = 4
			else if (ratio >= 0.67) level = 3
			else if (ratio >= 0.33) level = 2
			else level = 1
		}
		cells.push({
			dateKey: key,
			label: new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
			minutes,
			level,
			isToday: key === todayKey,
		})
	}
	return cells
}

/**
 * Computes whether today's practice goal has been reached and how many minutes remain.
 *
 * @param todaySeconds Seconds practiced today
 * @param dailyGoalMinutes Daily goal in minutes
 */
export function computeGoalReminderState(
	todaySeconds: number,
	dailyGoalMinutes: number,
): GoalReminderState {
	const goal = Math.max(5, Math.round(dailyGoalMinutes))
	const todayMinutes = Math.floor(Math.max(0, todaySeconds) / 60)
	const remainingMinutes = Math.max(0, goal - todayMinutes)
	return {
		goalMet: remainingMinutes === 0,
		remainingMinutes,
		todayMinutes,
	}
}
