/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Song } from '../../../src/types/song'
import {
	A4_HEIGHT,
	A4_WIDTH,
	formatSongCredit,
	formatSongKeys,
	sanitizePdfFilename,
	toWinAnsiSafe,
	triggerPdfDownload,
	triggerPdfPrint,
	truncatePdfText,
} from '../../../src/utils/pdf-export-helpers'

describe('pdf-export-helpers', () => {
	afterEach(() => {
		vi.useRealTimers()
		vi.restoreAllMocks()
		document.body.innerHTML = ''
	})

	it('exports standard A4 page dimensions in PDF points', () => {
		expect(A4_WIDTH).toBeCloseTo(595.28, 2)
		expect(A4_HEIGHT).toBeCloseTo(841.89, 2)
	})

	it('sanitizes text to WinAnsi-safe characters', () => {
		expect(toWinAnsiSafe('  Allegro – “Con Brio” ’26… • 🎻  ')).toBe('Allegro - "Con Brio" \'26... -')
		expect(toWinAnsiSafe('Für Elise (Op. 59)')).toBe('Für Elise (Op. 59)')
	})

	it('truncates long strings with ellipsis while preserving short ones', () => {
		expect(truncatePdfText('Short', 10)).toBe('Short')
		expect(truncatePdfText('ExactSize!', 10)).toBe('ExactSize!')
		expect(truncatePdfText('Symphony No. 5 in C Minor', 12)).toBe('Symphony ...')
	})

	it('formats song composer and arranger credits', () => {
		expect(formatSongCredit(null)).toBe('')
		expect(formatSongCredit({ composers: [{ id: 1, name: 'J. S. Bach' }], arrangers: [] } as unknown as Song)).toBe('J. S. Bach')
		expect(formatSongCredit({ composers: [], arrangers: [{ id: 2, name: 'M. Reger' }] } as unknown as Song)).toBe('arr. M. Reger')
		expect(formatSongCredit({
			composers: [{ id: 1, name: 'J. S. Bach' }, { id: 2, name: '' }],
			arrangers: [{ id: 3, name: 'M. Reger' }],
		} as unknown as Song)).toBe('J. S. Bach / arr. M. Reger')
	})

	it('formats song keys cleanly', () => {
		expect(formatSongKeys(null)).toBe('')
		expect(formatSongKeys({ keys: [] } as unknown as Song)).toBe('')
		expect(formatSongKeys({
			keys: [{ id: 1, name: 'C minor' }, { id: 2, name: 'Eb major' }],
		} as unknown as Song)).toBe('C minor, Eb major')
	})

	it('sanitizes PDF filenames with fallback', () => {
		expect(sanitizePdfFilename('Spring Concert 2026!')).toBe('spring-concert-2026.pdf')
		expect(sanitizePdfFilename('!!!', 'booklet')).toBe('booklet.pdf')
		expect(sanitizePdfFilename('')).toBe('sheet-music.pdf')
	})

	it('triggers a browser download and revokes the object URL', () => {
		vi.useFakeTimers()
		const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:pdf-download')
		const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
		const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

		triggerPdfDownload(new Uint8Array([0x25, 0x50, 0x44, 0x46]), 'concert-program')

		expect(createUrlSpy).toHaveBeenCalledTimes(1)
		expect(clickSpy).toHaveBeenCalledTimes(1)
		expect(document.querySelector('a')).toBeNull()

		vi.advanceTimersByTime(1000)
		expect(revokeUrlSpy).toHaveBeenCalledWith('blob:pdf-download')
	})

	it('mounts a hidden print iframe, invokes print on load, and cleans up', () => {
		vi.useFakeTimers()
		vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:pdf-print')
		const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})

		triggerPdfPrint(new Uint8Array([0x25, 0x50, 0x44, 0x46]))

		const iframe = document.querySelector('iframe[data-test="pdf-print-iframe"]') as HTMLIFrameElement | null
		expect(iframe).not.toBeNull()
		expect(iframe?.getAttribute('src')).toBe('blob:pdf-print')

		const focusSpy = vi.fn()
		const printSpy = vi.fn()
		Object.defineProperty(iframe!, 'contentWindow', {
			value: { focus: focusSpy, print: printSpy },
			configurable: true,
		})

		iframe!.onload?.(new Event('load'))
		expect(focusSpy).toHaveBeenCalledTimes(1)
		expect(printSpy).toHaveBeenCalledTimes(1)

		vi.advanceTimersByTime(60_000)
		expect(document.querySelector('iframe[data-test="pdf-print-iframe"]')).toBeNull()
		expect(revokeUrlSpy).toHaveBeenCalledWith('blob:pdf-print')
	})

	it('falls back to window.open if iframe printing throws', () => {
		vi.useFakeTimers()
		vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:pdf-print-fallback')
		vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
		const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null)

		triggerPdfPrint(new Uint8Array([0x25, 0x50, 0x44, 0x46]))

		const iframe = document.querySelector('iframe[data-test="pdf-print-iframe"]') as HTMLIFrameElement
		Object.defineProperty(iframe, 'contentWindow', {
			value: {
				focus: () => { throw new Error('blocked') },
				print: vi.fn(),
			},
			configurable: true,
		})

		iframe.onload?.(new Event('load'))
		expect(openSpy).toHaveBeenCalledWith('blob:pdf-print-fallback', '_blank', 'noopener,noreferrer')
	})
})
