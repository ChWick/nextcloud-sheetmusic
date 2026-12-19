/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { generateUrl } from '@nextcloud/router'
import { scheduleIdleTask } from './pdf-doc-cache'
import { cleanupPdfJsPage, releaseCanvas, renderPdfPageToCanvas } from './pdfjs'

export const THUMBNAIL_DB_NAME = 'sheetmusic-pdf-thumbnails-v1'
export const THUMBNAIL_STORE_NAME = 'thumbnails'
export const THUMBNAIL_DB_VERSION = 1

export const DEFAULT_THUMBNAIL_WIDTH = 88
export const DEFAULT_THUMBNAIL_MAX_DPR = 1.5
export const DEFAULT_L1_MAX_ENTRIES = 400
export const DEFAULT_L1_MAX_BYTES = 8 * 1024 * 1024
export const DEFAULT_L2_MAX_ENTRIES = 3000

export interface CachedThumbnailEntry {
	blob: Blob
	width: number
	height: number
	sizeBytes: number
}

interface StoredThumbnailRecord {
	key: string
	blob: Blob
	width: number
	height: number
	sizeBytes: number
	updatedAt: number
}

export function buildThumbnailCacheKey(fileKey: string, physicalPage: number, targetWidth = DEFAULT_THUMBNAIL_WIDTH): string {
	return `${fileKey}::p${physicalPage}::w${Math.round(targetWidth)}`
}

/**
 * Compute page indices radiating outward from `centerIndex` (0-based)
 * so pages nearest the musician's current position are precomputed first.
 */
export function buildOutwardPageOrder(orderedPages: number[], currentLogicalPage: number): number[] {
	const total = orderedPages.length
	if (total === 0) return []
	const centerIdx = Math.min(Math.max(0, currentLogicalPage - 1), total - 1)
	const seen = new Set<number>()
	const result: number[] = []
	const pushAt = (idx: number) => {
		if (idx < 0 || idx >= total) return
		const pageNum = orderedPages[idx]
		if (!pageNum || seen.has(pageNum)) return
		seen.add(pageNum)
		result.push(pageNum)
	}
	pushAt(centerIdx)
	for (let offset = 1; offset < total; offset++) {
		pushAt(centerIdx + offset)
		pushAt(centerIdx - offset)
	}
	return result
}

function encodeCanvasToThumbnailBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
	return new Promise((resolve) => {
		if (typeof canvas.toBlob !== 'function') {
			resolve(null)
			return
		}
		canvas.toBlob(
			(webpBlob) => {
				if (webpBlob && webpBlob.size > 0) {
					resolve(webpBlob)
					return
				}
				canvas.toBlob(
					(jpegBlob) => {
						resolve(jpegBlob && jpegBlob.size > 0 ? jpegBlob : null)
					},
					'image/jpeg',
					0.72,
				)
			},
			'image/webp',
			0.72,
		)
	})
}

export interface PdfThumbnailCache {
	getFromMemory(key: string): CachedThumbnailEntry | null
	get(key: string): Promise<CachedThumbnailEntry | null>
	has(key: string): Promise<boolean>
	set(key: string, entry: CachedThumbnailEntry): Promise<void>
	getOrRender(params: {
		pdf: any
		fileKey: string
		physicalPage: number
		fileId?: number
		targetWidth?: number
		maxDpr?: number
	}): Promise<CachedThumbnailEntry | null>
	clearMemory(): void
	clearAll(): Promise<void>
	memorySize(): number
	memoryBytes(): number
}

export function createPdfThumbnailCache(options: {
	l1MaxEntries?: number
	l1MaxBytes?: number
	l2MaxEntries?: number
	useIndexedDb?: boolean
} = {}): PdfThumbnailCache {
	const l1MaxEntries = options.l1MaxEntries ?? DEFAULT_L1_MAX_ENTRIES
	const l1MaxBytes = options.l1MaxBytes ?? DEFAULT_L1_MAX_BYTES
	const l2MaxEntries = options.l2MaxEntries ?? DEFAULT_L2_MAX_ENTRIES
	const useIndexedDb = options.useIndexedDb ?? true

	const l1 = new Map<string, CachedThumbnailEntry>()
	let l1Bytes = 0
	const inFlight = new Map<string, Promise<CachedThumbnailEntry | null>>()
	const serverMissFileIds = new Set<number>()
	let dbPromise: Promise<IDBDatabase | null> | null = null
	let writesSincePrune = 0

	async function fetchServerThumbnail(fileId: number, physicalPage: number, fileKey: string): Promise<CachedThumbnailEntry | null> {
		if (!fileId || fileId <= 0 || serverMissFileIds.has(fileId)) return null
		if (typeof fetch !== 'function' || typeof generateUrl !== 'function') return null
		try {
			const baseUrl = generateUrl('/apps/sheetmusic/pdf-thumbnail')
			const vMatch = fileKey.match(/[?&]v=([^&]+)/)
			const vParam = vMatch ? `&v=${encodeURIComponent(vMatch[1])}` : ''
			const res = await fetch(`${baseUrl}?fileId=${encodeURIComponent(String(fileId))}&page=${encodeURIComponent(String(physicalPage))}${vParam}`, {
				credentials: 'include',
			})
			if (!res.ok) {
				if (res.status === 404 || res.status === 401 || res.status === 403) {
					serverMissFileIds.add(fileId)
				}
				return null
			}
			const blob = await res.blob()
			if (!blob || blob.size === 0) return null
			return {
				blob,
				width: Math.round(DEFAULT_THUMBNAIL_WIDTH * DEFAULT_THUMBNAIL_MAX_DPR),
				height: Math.round(DEFAULT_THUMBNAIL_WIDTH * DEFAULT_THUMBNAIL_MAX_DPR * 1.414),
				sizeBytes: blob.size,
			}
		} catch {
			// Offline or network error -> fall back to local PDF.js rendering
			return null
		}
	}

	function openDb(): Promise<IDBDatabase | null> {
		if (!useIndexedDb || typeof indexedDB === 'undefined') {
			return Promise.resolve(null)
		}
		if (dbPromise) return dbPromise
		dbPromise = new Promise((resolve) => {
			try {
				const request = indexedDB.open(THUMBNAIL_DB_NAME, THUMBNAIL_DB_VERSION)
				request.onupgradeneeded = () => {
					const db = request.result
					if (!db.objectStoreNames.contains(THUMBNAIL_STORE_NAME)) {
						const store = db.createObjectStore(THUMBNAIL_STORE_NAME, { keyPath: 'key' })
						store.createIndex('byUpdatedAt', 'updatedAt', { unique: false })
					}
				}
				request.onsuccess = () => resolve(request.result)
				request.onerror = () => resolve(null)
			} catch {
				resolve(null)
			}
		})
		return dbPromise
	}

	function setL1(key: string, entry: CachedThumbnailEntry): void {
		const existing = l1.get(key)
		if (existing) {
			l1Bytes = Math.max(0, l1Bytes - existing.sizeBytes)
			l1.delete(key)
		}
		if (entry.sizeBytes > l1MaxBytes) {
			return
		}
		while (l1.size > 0 && (l1.size >= l1MaxEntries || l1Bytes + entry.sizeBytes > l1MaxBytes)) {
			const oldestKey = l1.keys().next().value
			if (oldestKey === undefined) break
			const oldest = l1.get(oldestKey)
			if (oldest) {
				l1Bytes = Math.max(0, l1Bytes - oldest.sizeBytes)
			}
			l1.delete(oldestKey)
		}
		l1.set(key, entry)
		l1Bytes += entry.sizeBytes
	}

	function getL1(key: string): CachedThumbnailEntry | null {
		const existing = l1.get(key)
		if (!existing) return null
		l1.delete(key)
		l1.set(key, existing)
		return existing
	}

	async function getL2(key: string): Promise<CachedThumbnailEntry | null> {
		const db = await openDb()
		if (!db) return null
		return new Promise((resolve) => {
			try {
				const tx = db.transaction(THUMBNAIL_STORE_NAME, 'readonly')
				const store = tx.objectStore(THUMBNAIL_STORE_NAME)
				const req = store.get(key)
				req.onsuccess = () => {
					const rec = req.result as StoredThumbnailRecord | undefined
					if (!rec || !rec.blob) {
						resolve(null)
						return
					}
					resolve({
						blob: rec.blob,
						width: rec.width,
						height: rec.height,
						sizeBytes: rec.sizeBytes || rec.blob.size,
					})
				}
				req.onerror = () => resolve(null)
			} catch {
				resolve(null)
			}
		})
	}

	async function pruneL2(db: IDBDatabase): Promise<void> {
		return new Promise((resolve) => {
			try {
				const tx = db.transaction(THUMBNAIL_STORE_NAME, 'readwrite')
				const store = tx.objectStore(THUMBNAIL_STORE_NAME)
				const countReq = store.count()
				countReq.onsuccess = () => {
					const excess = countReq.result - l2MaxEntries
					if (excess <= 0) {
						resolve()
						return
					}
					let deleted = 0
					const idx = store.index('byUpdatedAt')
					const cursorReq = idx.openCursor()
					cursorReq.onsuccess = () => {
						const cursor = cursorReq.result
						if (!cursor || deleted >= excess) {
							resolve()
							return
						}
						cursor.delete()
						deleted++
						cursor.continue()
					}
					cursorReq.onerror = () => resolve()
				}
				countReq.onerror = () => resolve()
			} catch {
				resolve()
			}
		})
	}

	async function setL2(key: string, entry: CachedThumbnailEntry): Promise<void> {
		const db = await openDb()
		if (!db) return
		await new Promise<void>((resolve) => {
			try {
				const tx = db.transaction(THUMBNAIL_STORE_NAME, 'readwrite')
				const store = tx.objectStore(THUMBNAIL_STORE_NAME)
				const record: StoredThumbnailRecord = {
					key,
					blob: entry.blob,
					width: entry.width,
					height: entry.height,
					sizeBytes: entry.sizeBytes,
					updatedAt: Date.now(),
				}
				store.put(record)
				tx.oncomplete = () => resolve()
				tx.onerror = () => resolve()
			} catch {
				resolve()
			}
		})
		writesSincePrune++
		if (writesSincePrune >= 50) {
			writesSincePrune = 0
			void pruneL2(db)
		}
	}

	async function get(key: string): Promise<CachedThumbnailEntry | null> {
		const mem = getL1(key)
		if (mem) return mem
		const disk = await getL2(key)
		if (disk) {
			setL1(key, disk)
		}
		return disk
	}

	async function has(key: string): Promise<boolean> {
		if (l1.has(key)) return true
		const disk = await getL2(key)
		if (disk) {
			setL1(key, disk)
			return true
		}
		return false
	}

	async function set(key: string, entry: CachedThumbnailEntry): Promise<void> {
		setL1(key, entry)
		await setL2(key, entry)
	}

	async function getOrRender(params: {
		pdf: any
		fileKey: string
		physicalPage: number
		fileId?: number
		targetWidth?: number
		maxDpr?: number
	}): Promise<CachedThumbnailEntry | null> {
		const targetWidth = params.targetWidth ?? DEFAULT_THUMBNAIL_WIDTH
		const maxDpr = params.maxDpr ?? DEFAULT_THUMBNAIL_MAX_DPR
		const key = buildThumbnailCacheKey(params.fileKey, params.physicalPage, targetWidth)

		const cached = await get(key)
		if (cached) return cached

		const pending = inFlight.get(key)
		if (pending) return pending

		const work = (async (): Promise<CachedThumbnailEntry | null> => {
			let page: any = null
			let offscreen: HTMLCanvasElement | null = null
			try {
				if (params.fileId && params.fileId > 0) {
					const serverEntry = await fetchServerThumbnail(params.fileId, params.physicalPage, params.fileKey)
					if (serverEntry) {
						await set(key, serverEntry)
						return serverEntry
					}
				}
				offscreen = document.createElement('canvas')
				page = await params.pdf.getPage(params.physicalPage)
				const baseViewport = page.getViewport({ scale: 1.0 })
				const scale = targetWidth / Math.max(1, baseViewport.width)
				const viewport = page.getViewport({ scale })
				const dims = await renderPdfPageToCanvas(page, offscreen, viewport, {
					applyCssSize: false,
					maxDpr,
					imageSmoothingQuality: 'medium',
				})
				const blob = await encodeCanvasToThumbnailBlob(offscreen)
				if (!blob) return null
				const entry: CachedThumbnailEntry = {
					blob,
					width: dims.pixelWidth,
					height: dims.pixelHeight,
					sizeBytes: blob.size,
				}
				await set(key, entry)
				return entry
			} catch {
				return null
			} finally {
				releaseCanvas(offscreen)
				cleanupPdfJsPage(page)
				inFlight.delete(key)
			}
		})()

		inFlight.set(key, work)
		return work
	}

	return {
		getFromMemory: getL1,
		get,
		has,
		set,
		getOrRender,
		clearMemory() {
			l1.clear()
			l1Bytes = 0
			serverMissFileIds.clear()
		},
		async clearAll() {
			l1.clear()
			l1Bytes = 0
			serverMissFileIds.clear()
			const db = await openDb()
			if (!db) return
			await new Promise<void>((resolve) => {
				try {
					const tx = db.transaction(THUMBNAIL_STORE_NAME, 'readwrite')
					tx.objectStore(THUMBNAIL_STORE_NAME).clear()
					tx.oncomplete = () => resolve()
					tx.onerror = () => resolve()
				} catch {
					resolve()
				}
			})
		},
		memorySize: () => l1.size,
		memoryBytes: () => l1Bytes,
	}
}

/**
 * Draw a cached thumbnail Blob onto a target `<canvas>` without invoking PDF.js.
 */
export async function drawThumbnailBlobToCanvas(
	entry: CachedThumbnailEntry,
	canvas: HTMLCanvasElement,
): Promise<boolean> {
	const ctx = canvas.getContext('2d')
	if (!ctx) return false

	if (typeof createImageBitmap === 'function') {
		try {
			const bitmap = await createImageBitmap(entry.blob)
			try {
				canvas.width = entry.width || bitmap.width
				canvas.height = entry.height || bitmap.height
				ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
				return true
			} finally {
				bitmap.close?.()
			}
		} catch {
			// Fall through to Image fallback
		}
	}

	if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function' || typeof Image === 'undefined') {
		return false
	}

	const url = URL.createObjectURL(entry.blob)
	try {
		const img = await new Promise<HTMLImageElement>((resolve, reject) => {
			const image = new Image()
			image.onload = () => resolve(image)
			image.onerror = (err) => reject(err)
			image.src = url
		})
		canvas.width = entry.width || img.naturalWidth || DEFAULT_THUMBNAIL_WIDTH
		canvas.height = entry.height || img.naturalHeight || Math.round(DEFAULT_THUMBNAIL_WIDTH * 1.4)
		ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
		return true
	} catch {
		return false
	} finally {
		URL.revokeObjectURL(url)
	}
}

/**
 * Trickle-precompute thumbnails for a loaded PDF during idle time, radiating
 * outward from the current page and skipping pages already in L1/IndexedDB.
 * Returns a cancel handle.
 */
export function precomputeSongThumbnailsInIdle(params: {
	pdf: any
	fileKey: string
	fileId?: number
	orderedPages: number[]
	currentLogicalPage: number
	targetWidth?: number
	maxPages?: number
	cache?: PdfThumbnailCache
	isStale: () => boolean
}): () => void {
	const {
		pdf,
		fileKey,
		fileId,
		orderedPages,
		currentLogicalPage,
		targetWidth = DEFAULT_THUMBNAIL_WIDTH,
		maxPages = 40,
		cache = defaultPdfThumbnailCache,
		isStale,
	} = params

	if (!pdf || !fileKey || orderedPages.length === 0) {
		return () => {}
	}

	const pagesToWarm = buildOutwardPageOrder(orderedPages, currentLogicalPage).slice(0, maxPages)
	let idx = 0
	let cancelled = false
	let cancelHandle: (() => void) | null = null

	const step = () => {
		if (cancelled || isStale() || idx >= pagesToWarm.length) return
		const physicalPage = pagesToWarm[idx++]
		cancelHandle = scheduleIdleTask(() => {
			cancelHandle = null
			void (async () => {
				if (cancelled || isStale()) return
				const key = buildThumbnailCacheKey(fileKey, physicalPage, targetWidth)
				const exists = await cache.has(key)
				if (cancelled || isStale()) return
				if (!exists) {
					await cache.getOrRender({
						pdf,
						fileKey,
						fileId,
						physicalPage,
						targetWidth,
					})
				}
				step()
			})()
		}, { idleTimeout: 1000, fallbackDelay: 250 })
	}

	step()

	return () => {
		cancelled = true
		if (cancelHandle) {
			cancelHandle()
			cancelHandle = null
		}
	}
}

export const defaultPdfThumbnailCache = createPdfThumbnailCache()
