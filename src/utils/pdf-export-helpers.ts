/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { Song } from '../types/song'

export const A4_WIDTH = 595.28
export const A4_HEIGHT = 841.89

/**
 * Strip characters outside WinAnsi encoding so pdf-lib StandardFonts never throw.
 *
 * @param text Input string
 */
export function toWinAnsiSafe(text: string): string {
	return text
		.replace(/[\u2013\u2014]/g, '-')
		.replace(/[\u2018\u2019]/g, '\'')
		.replace(/[\u201C\u201D]/g, '"')
		.replace(/\u2026/g, '...')
		.replace(/\u2022/g, '-')
		.replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ')
		.trim()
}

/**
 * Truncate a string to a maximum character length with an ellipsis suffix.
 *
 * @param text Input string
 * @param maxChars Maximum length
 */
export function truncatePdfText(text: string, maxChars: number): string {
	if (text.length <= maxChars) return text
	return `${text.slice(0, Math.max(1, maxChars - 3))}...`
}

/**
 * Format composer and arranger credits for a song.
 *
 * @param song Song metadata
 */
export function formatSongCredit(song?: Song | null): string {
	if (!song) return ''
	const composers = (song.composers ?? []).map((c) => c.name).filter(Boolean).join(', ')
	const arrangers = (song.arrangers ?? []).map((a) => a.name).filter(Boolean).join(', ')
	return arrangers ? `${composers}${composers ? ' / ' : ''}arr. ${arrangers}` : composers
}

/**
 * Format musical keys for a song as a comma-separated string.
 *
 * @param song Song metadata
 */
export function formatSongKeys(song?: Song | null): string {
	if (!song) return ''
	return (song.keys ?? []).map((k) => k.name).filter(Boolean).join(', ')
}

/**
 * Derive a filesystem-safe `.pdf` filename from an arbitrary title.
 *
 * @param name Raw title
 * @param fallback Fallback stem when title has no alphanumeric characters
 */
export function sanitizePdfFilename(name: string, fallback = 'sheet-music'): string {
	const cleaned = (name || fallback)
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
	return `${cleaned || fallback}.pdf`
}

/**
 * Download generated PDF bytes as a file in the browser.
 *
 * @param bytes Generated PDF bytes
 * @param filename Target download filename
 */
export function triggerPdfDownload(bytes: Uint8Array, filename: string): void {
	const blob = new Blob([bytes.slice().buffer], { type: 'application/pdf' })
	const url = URL.createObjectURL(blob)
	const anchor = document.createElement('a')
	anchor.href = url
	anchor.download = filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`
	document.body.appendChild(anchor)
	anchor.click()
	document.body.removeChild(anchor)
	setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Open generated PDF bytes in the browser print dialog using a hidden iframe,
 * falling back to opening a new tab if iframe printing is unavailable.
 *
 * @param bytes Generated PDF bytes
 */
export function triggerPdfPrint(bytes: Uint8Array): void {
	const blob = new Blob([bytes.slice().buffer], { type: 'application/pdf' })
	const url = URL.createObjectURL(blob)

	const iframe = document.createElement('iframe')
	iframe.style.position = 'fixed'
	iframe.style.right = '0'
	iframe.style.bottom = '0'
	iframe.style.width = '0'
	iframe.style.height = '0'
	iframe.style.border = '0'
	iframe.setAttribute('aria-hidden', 'true')
	iframe.setAttribute('data-test', 'pdf-print-iframe')
	iframe.src = url

	const cleanup = () => {
		setTimeout(() => {
			if (iframe.parentNode) {
				iframe.parentNode.removeChild(iframe)
			}
			URL.revokeObjectURL(url)
		}, 60_000)
	}

	iframe.onload = () => {
		try {
			iframe.contentWindow?.focus()
			iframe.contentWindow?.print()
		} catch {
			window.open(url, '_blank', 'noopener,noreferrer')
		}
		cleanup()
	}

	document.body.appendChild(iframe)
}
