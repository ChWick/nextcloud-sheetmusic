/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { ReferenceAudioProvider } from '../types/song'

/**
 * Detect a streaming provider from an HTTP(S) URL.
 *
 * @param rawUrl Reference audio URL
 */
export function detectReferenceAudioProvider(rawUrl: string): ReferenceAudioProvider {
	try {
		const parsed = new URL(rawUrl.trim())
		const host = parsed.hostname.toLowerCase().replace(/^www\./, '')
		const path = parsed.pathname.toLowerCase()
		if (host.includes('youtube.com') || host === 'youtu.be' || host.includes('music.youtube.com')) {
			return 'youtube'
		}
		if (host.includes('spotify.com') || host === 'spoti.fi') {
			return 'spotify'
		}
		if (host.includes('music.apple.com') || host.includes('itunes.apple.com')) {
			return 'apple-music'
		}
		if (host.includes('deezer.com') || host.includes('deezer.page.link')) {
			return 'deezer'
		}
		if (host.includes('music.amazon.')) {
			return 'amazon-music'
		}
		if (host.includes('imslp.org')) {
			return 'imslp'
		}
		if (host.includes('musescore.com') || host.includes('musescore.org')) {
			return 'musescore'
		}
		if (host.includes('cpdl.org')) {
			return 'cpdl'
		}
		if (host.includes('wikipedia.org')) {
			return 'wikipedia'
		}
		if (/\.(mid|midi|kar)$/.test(path)) {
			return 'midi'
		}
	} catch {
		// Invalid URL falls back to generic label
	}
	return 'url'
}

/**
 * Validate whether a string is an allowed HTTP(S) reference audio URL.
 *
 * @param rawUrl Candidate URL string
 */
export function isValidReferenceAudioUrl(rawUrl: string): boolean {
	try {
		const parsed = new URL(rawUrl.trim())
		return parsed.protocol === 'http:' || parsed.protocol === 'https:'
	} catch {
		return false
	}
}

/**
 * Return a concise human-readable label for a reference audio provider.
 *
 * @param provider Provider identifier
 */
export function formatReferenceAudioProvider(provider: ReferenceAudioProvider): string {
	switch (provider) {
	case 'youtube':
		return 'YouTube'
	case 'spotify':
		return 'Spotify'
	case 'apple-music':
		return 'Apple Music'
	case 'deezer':
		return 'Deezer'
	case 'amazon-music':
		return 'Amazon Music'
	case 'imslp':
		return 'IMSLP'
	case 'musescore':
		return 'MuseScore'
	case 'cpdl':
		return 'CPDL'
	case 'wikipedia':
		return 'Wikipedia'
	case 'midi':
		return 'MIDI'
	default:
		return 'Link'
	}
}
