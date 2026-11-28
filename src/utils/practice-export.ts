/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { Song } from '../types/song'
import {
	formatPracticeDuration,
	type PracticeSession,
	type PracticeStoreData,
} from './practice-tracker'

function resolveSongTitle(session: PracticeSession, titleById: Map<number, string>): string {
	if (session.songId <= 0) {
		return session.songTitle || 'General Practice'
	}
	return titleById.get(session.songId) || session.songTitle || `Song #${session.songId}`
}

function escapeCsvCell(value: string | number | null | undefined): string {
	if (value === null || value === undefined) return ''
	const str = String(value)
	if (/[",\r\n]/.test(str)) {
		return `"${str.replace(/"/g, '""')}"`
	}
	return str
}

function buildTitleMap(songs: Song[]): Map<number, string> {
	const map = new Map<number, string>()
	for (const song of songs) {
		map.set(song.id, song.title)
	}
	return map
}

/**
 * Serializes practice sessions to RFC-4180 CSV.
 *
 * @param sessions Sessions to export
 * @param songs Optional library songs for canonical title lookup
 */
export function serializePracticeSessionsCsv(
	sessions: PracticeSession[],
	songs: Song[] = [],
): string {
	const titleById = buildTitleMap(songs)
	const header = 'date,song,setlist,duration_seconds,duration,tempo_bpm,notes'
	const rows = sessions.map((s) => [
		new Date(s.endedAt).toISOString(),
		resolveSongTitle(s, titleById),
		s.setlistName ?? '',
		s.durationSeconds,
		formatPracticeDuration(s.durationSeconds),
		s.tempoBpm ?? '',
		s.notes ?? '',
	].map(escapeCsvCell).join(','))
	return [header, ...rows].join('\r\n') + '\r\n'
}

/**
 * Serializes practice goals, summary stats, and sessions to formatted JSON.
 *
 * @param data Practice store data (used for goals)
 * @param sessions Filtered/scoped sessions to export
 * @param songs Optional library songs for canonical title lookup
 */
export function serializePracticeDataJson(
	data: PracticeStoreData,
	sessions: PracticeSession[],
	songs: Song[] = [],
): string {
	const titleById = buildTitleMap(songs)
	const totalSeconds = sessions.reduce((sum, s) => sum + s.durationSeconds, 0)
	const payload = {
		exportedAt: new Date().toISOString(),
		goals: data.goals,
		summary: {
			sessionCount: sessions.length,
			totalSeconds,
			totalDuration: formatPracticeDuration(totalSeconds),
		},
		sessions: sessions.map((s) => ({
			id: s.id,
			songId: s.songId,
			songTitle: resolveSongTitle(s, titleById),
			setlistId: s.setlistId ?? null,
			setlistName: s.setlistName ?? null,
			startedAt: new Date(s.startedAt).toISOString(),
			endedAt: new Date(s.endedAt).toISOString(),
			durationSeconds: s.durationSeconds,
			tempoBpm: s.tempoBpm ?? null,
			notes: s.notes ?? null,
		})),
	}
	return JSON.stringify(payload, null, 2) + '\n'
}

/**
 * Builds a clean filename for a practice log export.
 *
 * @param format Export file format
 * @param scopeLabel Optional setlist name for scoped exports
 * @param nowMs Reference timestamp
 */
export function buildPracticeExportFilename(
	format: 'csv' | 'json',
	scopeLabel?: string | null,
	nowMs = Date.now(),
): string {
	const datePart = new Date(nowMs).toISOString().slice(0, 10)
	const slug = (scopeLabel ?? '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 40)
	return slug
		? `practice-log-${slug}-${datePart}.${format}`
		: `practice-log-${datePart}.${format}`
}

/**
 * Triggers a browser file download of the practice log in CSV or JSON format.
 *
 * @param format Export format ('csv' | 'json')
 * @param data Full practice store data
 * @param sessions Scoped sessions to export
 * @param songs Library songs for title lookup
 * @param scopeLabel Optional active setlist name
 */
export function downloadPracticeExport(
	format: 'csv' | 'json',
	data: PracticeStoreData,
	sessions: PracticeSession[],
	songs: Song[] = [],
	scopeLabel?: string | null,
): void {
	if (typeof document === 'undefined' || typeof URL === 'undefined') return
	const content = format === 'csv'
		? serializePracticeSessionsCsv(sessions, songs)
		: serializePracticeDataJson(data, sessions, songs)
	const mime = format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8'
	const blobParts = format === 'csv' ? ['\uFEFF', content] : [content]
	const blob = new Blob(blobParts, { type: mime })
	const url = URL.createObjectURL(blob)
	const link = document.createElement('a')
	link.href = url
	link.download = buildPracticeExportFilename(format, scopeLabel)
	document.body.appendChild(link)
	link.click()
	document.body.removeChild(link)
	setTimeout(() => URL.revokeObjectURL(url), 1000)
}
