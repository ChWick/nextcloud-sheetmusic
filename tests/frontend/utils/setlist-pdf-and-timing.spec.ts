/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest'
import { buildSetlistPdfBytes } from '../../../src/utils/setlist-pdf-export'
import { computeConcertTiming, normalizeSetlistConcertPlan } from '../../../src/utils/setlist-timing'
import { detectReferenceAudioProvider, isValidReferenceAudioUrl } from '../../../src/utils/reference-audio'
import type { SetlistItem, Song } from '../../../src/types/song'

describe('concert timing, reference audio, and setlist PDF export', () => {
	it('computes moderation buffers and overtime accurately', () => {
		const plan = normalizeSetlistConcertPlan({ targetMinutes: 10, moderationSeconds: 30 })
		// 3 songs -> 2 transitions * 30s = 60s moderation
		// 400s songs + 300s break + 60s moderation = 760s vs 600s target -> 160s overtime
		const result = computeConcertTiming(400, 300, 3, plan)
		expect(result.moderationTotalSeconds).toBe(60)
		expect(result.totalSeconds).toBe(760)
		expect(result.targetSeconds).toBe(600)
		expect(result.overtimeSeconds).toBe(160)
		expect(result.isOvertime).toBe(true)
	})

	it('detects reference audio providers and validates schemes', () => {
		expect(detectReferenceAudioProvider('https://www.youtube.com/watch?v=abc')).toBe('youtube')
		expect(detectReferenceAudioProvider('https://open.spotify.com/track/123')).toBe('spotify')
		expect(detectReferenceAudioProvider('https://music.apple.com/album/123')).toBe('apple-music')
		expect(detectReferenceAudioProvider('https://imslp.org/wiki/BWV_846')).toBe('imslp')
		expect(detectReferenceAudioProvider('https://example.org/practice.mid')).toBe('midi')
		expect(isValidReferenceAudioUrl('https://youtu.be/abc')).toBe(true)
		expect(isValidReferenceAudioUrl('javascript:alert(1)')).toBe(false)
	})

	it('builds a real printable A4 PDF document with pdf-lib', async () => {
		const items: SetlistItem[] = [
			{ id: 1, songId: 10, title: 'Prelude in C Major', duration: 135, position: 0 },
			{ id: 2, songId: 11, title: 'Für Elise', duration: 175, position: 1 },
		]
		const songsById = new Map<number, Song>([
			[10, {
				id: 10,
				title: 'Prelude in C Major',
				composers: [{ id: 1, name: 'J. S. Bach' }],
				keys: [{ id: 1, name: 'C Major' }],
				publisher: 'Breitkopf & Härtel',
				proId: 'GEMA-123456',
			} as Song],
		])

		const bytes = await buildSetlistPdfBytes({
			title: 'Evening Concert',
			items,
			songsById,
			breaks: [{ id: 'b1', afterIndex: 0, label: 'Intermission', durationMinutes: 15 }],
			plan: { targetMinutes: 15, moderationSeconds: 30 },
		})

		expect(bytes.byteLength).toBeGreaterThan(800)
		const header = new TextDecoder('ascii').decode(bytes.subarray(0, 5))
		expect(header).toBe('%PDF-')
	})
})
