/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
	clearWebMscoreCache,
	convertToMusicXmlWithWebMscore,
	extractMxlXmlText,
	getWebMscoreFormat,
	getWebMscoreModuleUrl,
	setWebMscoreLoaderForTesting,
	type WebMscoreModule,
} from '../../../src/utils/webmscore-converter'

describe('webmscore-converter', () => {
	beforeEach(() => {
		clearWebMscoreCache()
		setWebMscoreLoaderForTesting(null)
	})

	afterEach(() => {
		clearWebMscoreCache()
		setWebMscoreLoaderForTesting(null)
	})

	it('maps supported MuseScore, Guitar Pro, and Power Tab extensions', () => {
		expect(getWebMscoreFormat('song.mscz')).toBe('mscz')
		expect(getWebMscoreFormat('song.MSCX')).toBe('mscx')
		expect(getWebMscoreFormat('riff.gp5')).toBe('gp5')
		expect(getWebMscoreFormat('riff.gtp')).toBe('gtp')
		expect(getWebMscoreFormat('tab.ptb')).toBe('ptb')
		expect(getWebMscoreFormat('score.musicxml')).toBeNull()
		expect(getWebMscoreFormat('score.pdf')).toBeNull()
	})

	it('resolves a self-hosted webmscore module URL', () => {
		const url = getWebMscoreModuleUrl()
		expect(url).toContain('webmscore/webmscore.mjs')
		expect(url).not.toContain('jsdelivr')
	})

	it('lazily loads webmscore, converts to MusicXML, destroys worker, and caches result', async () => {
		const destroy = vi.fn()
		const saveXml = vi.fn().mockResolvedValue('<score-partwise version="3.1"></score-partwise>')
		const load = vi.fn().mockResolvedValue({ saveXml, destroy })
		const loader = vi.fn().mockResolvedValue({
			ready: Promise.resolve(),
			load,
		} satisfies WebMscoreModule)

		setWebMscoreLoaderForTesting(loader)

		const bytes = new TextEncoder().encode('<museScore version="3.01"></museScore>')
		const xml1 = await convertToMusicXmlWithWebMscore(bytes, 'twinkle.mscx')
		const xml2 = await convertToMusicXmlWithWebMscore(bytes, 'twinkle.mscx')

		expect(xml1).toContain('<score-partwise')
		expect(xml2).toBe(xml1)
		expect(loader).toHaveBeenCalledTimes(1)
		expect(load).toHaveBeenCalledTimes(1)
		expect(load).toHaveBeenCalledWith('mscx', expect.any(Uint8Array), [], true)
		expect(destroy).toHaveBeenCalledWith(false)
	})

	it('gives a clear message for MuseScore 4 .mscx files without loading WASM', async () => {
		const loader = vi.fn()
		setWebMscoreLoaderForTesting(loader)

		const ms4Bytes = new TextEncoder().encode('<?xml version="1.0"?><museScore version="4.20"></museScore>')
		await expect(convertToMusicXmlWithWebMscore(ms4Bytes, 'modern.mscx')).rejects.toThrow(/MuseScore 4/i)
		expect(loader).not.toHaveBeenCalled()
	})

	it('extracts stored XML from a minimal uncompressed MXL ZIP archive', async () => {
		const xmlPayload = new TextEncoder().encode('<score-partwise><work><work-title>Test</work-title></work></score-partwise>')
		const nameBytes = new TextEncoder().encode('score.musicxml')
		const buf = new Uint8Array(30 + nameBytes.length + xmlPayload.length)
		const view = new DataView(buf.buffer)
		view.setUint32(0, 0x04034b50, true) // PK\x03\x04
		view.setUint16(8, 0, true) // method = stored
		view.setUint32(18, xmlPayload.length, true) // compressed size
		view.setUint32(22, xmlPayload.length, true) // uncompressed size
		view.setUint16(26, nameBytes.length, true) // name length
		buf.set(nameBytes, 30)
		buf.set(xmlPayload, 30 + nameBytes.length)

		const extracted = await extractMxlXmlText(buf)
		expect(extracted).toContain('<work-title>Test</work-title>')
	})
})
