/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { sanitizeFileStem, triggerBlobDownload } from '../../../src/utils/browser-download'

describe('browser-download utilities', () => {
	afterEach(() => {
		vi.useRealTimers()
		vi.restoreAllMocks()
		document.body.innerHTML = ''
	})

	it('sanitizes arbitrary strings into lowercase ASCII filename stems', () => {
		expect(sanitizeFileStem('Spring Concert (2026)!')).toBe('spring-concert-2026')
		expect(sanitizeFileStem('  ---  ', 'fallback')).toBe('fallback')
		expect(sanitizeFileStem('', '')).toBe('')
		expect(sanitizeFileStem('')).toBe('export')
	})

	it('downloads Uint8Array, string, BlobPart[], and Blob payloads and revokes URLs', () => {
		vi.useFakeTimers()
		const createdBlobs: Blob[] = []
		const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockImplementation((obj: Blob | MediaSource) => {
			if (obj instanceof Blob) createdBlobs.push(obj)
			return `blob:test-${createdBlobs.length}`
		})
		const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
		const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

		triggerBlobDownload(new Uint8Array([1, 2, 3]), 'scores.pdf', 'application/pdf')
		triggerBlobDownload('hello,world', 'data.csv', 'text/csv')
		triggerBlobDownload(['\uFEFF', 'a,b'], 'bom.csv', 'text/csv;charset=utf-8')
		triggerBlobDownload(new Blob(['raw'], { type: 'text/plain' }), 'note.txt')

		expect(createUrlSpy).toHaveBeenCalledTimes(4)
		expect(clickSpy).toHaveBeenCalledTimes(4)
		expect(createdBlobs.map((b) => b.type)).toEqual([
			'application/pdf',
			'text/csv',
			'text/csv;charset=utf-8',
			'text/plain',
		])
		expect(document.querySelector('a')).toBeNull()

		vi.advanceTimersByTime(1000)
		expect(revokeUrlSpy).toHaveBeenCalledTimes(4)
	})
})
