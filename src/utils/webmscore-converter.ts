/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { generateFilePath } from '@nextcloud/router'
import { getFileExtensionLower } from './file'

export type WebMscoreInputFormat =
	| 'mscz'
	| 'mscx'
	| 'gtp'
	| 'gp3'
	| 'gp4'
	| 'gp5'
	| 'gpx'
	| 'gp'
	| 'ptb'

interface WebMscoreInstance {
	saveXml(): Promise<string>
	destroy(soft?: boolean): void
}

export interface WebMscoreModule {
	ready: Promise<void>
	load(
		format: WebMscoreInputFormat,
		data: Uint8Array,
		fonts?: Uint8Array[],
		doLayout?: boolean,
	): Promise<WebMscoreInstance>
}

const SUPPORTED_FORMATS = new Set<string>([
	'mscz',
	'mscx',
	'gtp',
	'gp3',
	'gp4',
	'gp5',
	'gpx',
	'gp',
	'ptb',
])

const MAX_CONVERTED_CACHE = 24
const convertedXmlCache = new Map<string, string>()

let webMscoreModulePromise: Promise<WebMscoreModule> | null = null
let customModuleLoader: (() => Promise<WebMscoreModule>) | null = null

/**
 * Resolve the self-hosted URL for the lazy-loaded webmscore ES module.
 */
export function getWebMscoreModuleUrl(): string {
	if (typeof generateFilePath === 'function') {
		return generateFilePath('sheetmusic', 'js', 'webmscore/webmscore.mjs')
	}
	return new URL('../../js/webmscore/webmscore.mjs', import.meta.url).href
}

/**
 * Override the webmscore dynamic loader (used in unit tests).
 *
 * @param loader Custom loader function, or null to restore default
 */
export function setWebMscoreLoaderForTesting(loader: (() => Promise<WebMscoreModule>) | null): void {
	customModuleLoader = loader
	webMscoreModulePromise = null
}

/**
 * Clear the in-memory converted MusicXML cache (used in unit tests).
 */
export function clearWebMscoreCache(): void {
	convertedXmlCache.clear()
}

/**
 * Map a filename or path to a webmscore InputFileFormat, or null if unsupported.
 *
 * @param filename File name or path
 */
export function getWebMscoreFormat(filename?: string | null): WebMscoreInputFormat | null {
	const ext = getFileExtensionLower(filename).replace(/^\./, '')
	if (!ext || !SUPPORTED_FORMATS.has(ext)) {
		return null
	}
	return ext as WebMscoreInputFormat
}

/**
 * Extract the primary .musicxml/.xml entry from a compressed .mxl ZIP archive
 * using standard Web Streams `DecompressionStream('deflate-raw')`.
 *
 * @param bytes Compressed MXL archive bytes
 */
export async function extractMxlXmlText(bytes: Uint8Array): Promise<string> {
	// Check PK\x03\x04 ZIP magic
	if (bytes.length < 30 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
		return new TextDecoder('utf-8').decode(bytes)
	}

	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
	const entries: Array<{ name: string; method: number; data: Uint8Array }> = []
	let offset = 0

	while (offset + 30 <= bytes.length) {
		const sig = view.getUint32(offset, true)
		if (sig !== 0x04034b50) break
		const flags = view.getUint16(offset + 6, true)
		const method = view.getUint16(offset + 8, true)
		const compSize = view.getUint32(offset + 18, true)
		const nameLen = view.getUint16(offset + 26, true)
		const extraLen = view.getUint16(offset + 28, true)
		const nameStart = offset + 30
		const dataStart = nameStart + nameLen + extraLen
		if (dataStart + compSize > bytes.length) break
		const name = new TextDecoder('utf-8').decode(bytes.subarray(nameStart, nameStart + nameLen))
		entries.push({
			name,
			method,
			data: bytes.subarray(dataStart, dataStart + compSize),
		})
		offset = dataStart + compSize
		// Skip optional data descriptor (bit 3) if present with 0-size header
		if ((flags & 0x08) !== 0 && compSize === 0) break
	}

	const scoreEntry = entries.find((e) =>
		!e.name.startsWith('META-INF/')
		&& (e.name.toLowerCase().endsWith('.musicxml')
			|| e.name.toLowerCase().endsWith('.mxml')
			|| e.name.toLowerCase().endsWith('.xml')),
	)
	if (!scoreEntry) {
		throw new Error('No MusicXML score found inside MXL archive')
	}

	if (scoreEntry.method === 0) {
		return new TextDecoder('utf-8').decode(scoreEntry.data)
	}
	if (scoreEntry.method === 8 && typeof DecompressionStream !== 'undefined') {
		const ds = new DecompressionStream('deflate-raw')
		const writer = ds.writable.getWriter()
		const payload = new Uint8Array(scoreEntry.data.byteLength)
		payload.set(scoreEntry.data)
		void writer.write(payload)
		void writer.close()
		const decompressed = await new Response(ds.readable).arrayBuffer()
		return new TextDecoder('utf-8').decode(decompressed)
	}
	throw new Error('Unsupported MXL compression method')
}

function computeBufferFingerprint(bytes: Uint8Array, keyHint: string): string {
	// Fast FNV-1a sample hash over start, middle, end + length
	let hash = 0x811c9dc5
	const step = Math.max(1, Math.floor(bytes.length / 256))
	for (let i = 0; i < bytes.length; i += step) {
		hash ^= bytes[i]
		hash = Math.imul(hash, 0x01000193)
	}
	return `${keyHint}:${bytes.length}:${(hash >>> 0).toString(16)}`
}

function isLikelyMuseScore4(format: WebMscoreInputFormat, bytes: Uint8Array): boolean {
	if (format === 'mscx') {
		const head = new TextDecoder('utf-8').decode(bytes.subarray(0, Math.min(bytes.length, 512)))
		return /<museScore\s+version="4\./i.test(head)
	}
	return false
}

async function loadWebMscoreModule(): Promise<WebMscoreModule> {
	if (customModuleLoader) {
		return customModuleLoader()
	}
	if (!webMscoreModulePromise) {
		const url = getWebMscoreModuleUrl()
		webMscoreModulePromise = import(/* @vite-ignore */ url)
			.then((mod) => (mod.default ?? mod) as WebMscoreModule)
			.catch((err) => {
				webMscoreModulePromise = null
				throw err
			})
	}
	return webMscoreModulePromise
}

/**
 * Lazily load self-hosted webmscore WASM and convert a MuseScore (1-3),
 * Guitar Pro (3-7), or Power Tab file into MusicXML text.
 *
 * @param bytes Raw binary score data
 * @param filename File name or path (used to detect format)
 */
export async function convertToMusicXmlWithWebMscore(
	bytes: Uint8Array,
	filename: string,
): Promise<string> {
	const format = getWebMscoreFormat(filename)
	if (!format) {
		throw new Error(`Unsupported notation format: ${filename}`)
	}

	const cacheKey = computeBufferFingerprint(bytes, `${format}:${filename}`)
	const cached = convertedXmlCache.get(cacheKey)
	if (cached) {
		return cached
	}

	if (isLikelyMuseScore4(format, bytes)) {
		throw new Error('MuseScore 4 files are not supported by the in-browser converter yet. Please export the score as MusicXML (.musicxml / .mxl).')
	}

	const WebMscore = await loadWebMscoreModule()
	await WebMscore.ready

	let score: WebMscoreInstance | null = null
	try {
		// Copy bytes because the worker may transfer the underlying ArrayBuffer
		const copy = new Uint8Array(bytes.byteLength)
		copy.set(bytes)
		score = await WebMscore.load(format, copy, [], true)
		const xml = await score.saveXml()
		if (!xml || !xml.trim()) {
			throw new Error('Converted score produced empty MusicXML output')
		}
		if (convertedXmlCache.size >= MAX_CONVERTED_CACHE) {
			const oldest = convertedXmlCache.keys().next().value
			if (oldest !== undefined) {
				convertedXmlCache.delete(oldest)
			}
		}
		convertedXmlCache.set(cacheKey, xml)
		return xml
	} catch (err: unknown) {
		const message = err instanceof Error ? err.message : String(err)
		if ((format === 'mscz' || format === 'mscx') && /version|unsupported|corrupt|4\./i.test(message)) {
			throw new Error(
				'Could not convert this MuseScore file. If it was saved with MuseScore 4, please export it as MusicXML (.musicxml / .mxl).',
				{ cause: err },
			)
		}
		throw err
	} finally {
		try {
			score?.destroy(false)
		} catch {
			// Ignore worker cleanup errors
		}
	}
}
