/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { Voice } from '../types/song'

export type VoiceClef = '' | 'G' | 'F' | 'C'
export type VoiceRole = '' | 'part' | 'full_score' | 'condensed_score' | 'vocal_score' | 'lead_sheet'

export function formatClefLabel(clef?: string | null): string {
	switch (clef) {
	case 'G':
		return 'Treble'
	case 'F':
		return 'Bass'
	case 'C':
		return 'Alto/Tenor'
	default:
		return ''
	}
}

export function formatVoiceRoleLabel(role?: string | null): string {
	switch (role) {
	case 'full_score':
		return 'Full Score'
	case 'condensed_score':
		return 'Condensed Score'
	case 'vocal_score':
		return 'Vocal / Piano Score'
	case 'lead_sheet':
		return 'Lead Sheet'
	case 'part':
		return 'Part'
	default:
		return ''
	}
}

/**
 * Format optional structured voice metadata into a concise badge string
 * such as `"Bb · Treble"` or `"Full Score"`.
 *
 * @param voice Voice entity with optional variant fields
 */
export function formatVoiceVariantBadge(voice?: Partial<Voice> | null): string {
	if (!voice) return ''
	const parts: string[] = []
	if (voice.role && voice.role !== 'part') {
		const r = formatVoiceRoleLabel(voice.role)
		if (r) parts.push(r)
	}
	if (voice.transposition?.trim()) {
		parts.push(voice.transposition.trim())
	}
	const clefLabel = formatClefLabel(voice.clef)
	if (clefLabel) {
		parts.push(clefLabel)
	}
	return parts.join(' · ')
}
