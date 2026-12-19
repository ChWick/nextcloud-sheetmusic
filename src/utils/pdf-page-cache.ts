/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { type DoublePageTurnMode, type DoubleSpread, nextDoubleSpread, prevDoubleSpread } from './page-turn'
import type { PageLayoutMode, RenderPagePlan } from './pdf-layout'
import type { NormalizedCropBox } from './pdfCrop'
import { releaseCanvas } from './pdfjs'

export interface AdaptivePdfRenderBudget {
	/** Maximum backing-store DPR for stage canvases */
	maxDpr: number
	/** Maximum backing-store pixel area per canvas */
	maxCanvasPixels: number
	/** Maximum number of pre-rendered page canvases retained in memory */
	maxCacheEntries: number
	/** Maximum total RGBA backing-store bytes retained across cached pages */
	maxCacheBytes: number
}

export const DEFAULT_PAGE_CACHE_MAX_ENTRIES = 6
export const DEFAULT_PAGE_CACHE_MAX_BYTES = 96 * 1024 * 1024
export const DEFAULT_STAGE_MAX_CANVAS_PIXELS = 16_777_216
export const LOW_MEMORY_PAGE_CACHE_MAX_ENTRIES = 5
export const LOW_MEMORY_PAGE_CACHE_MAX_BYTES = 56 * 1024 * 1024
export const LOW_MEMORY_MAX_CANVAS_PIXELS = 8_388_608 // ~32 MiB RGBA max per page

/**
 * Determine a device-appropriate rendering and preload cache budget.
 * On lower-RAM tablets/mobile devices (deviceMemory <= 4 GiB), caps DPR and
 * pixel area more conservatively so a sliding window of preloaded pages fits
 * comfortably in memory while cutting per-page rasterization work.
 */
export function getAdaptivePdfRenderBudget(): AdaptivePdfRenderBudget {
	const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { deviceMemory?: number }) : undefined
	const deviceMemory = typeof nav?.deviceMemory === 'number' && Number.isFinite(nav.deviceMemory)
		? nav.deviceMemory
		: undefined
	const isLowMemory = deviceMemory !== undefined && deviceMemory <= 4

	if (isLowMemory) {
		return {
			maxDpr: 2,
			maxCanvasPixels: LOW_MEMORY_MAX_CANVAS_PIXELS,
			maxCacheEntries: LOW_MEMORY_PAGE_CACHE_MAX_ENTRIES,
			maxCacheBytes: LOW_MEMORY_PAGE_CACHE_MAX_BYTES,
		}
	}

	return {
		maxDpr: 2,
		maxCanvasPixels: DEFAULT_STAGE_MAX_CANVAS_PIXELS,
		maxCacheEntries: DEFAULT_PAGE_CACHE_MAX_ENTRIES,
		maxCacheBytes: DEFAULT_PAGE_CACHE_MAX_BYTES,
	}
}

export interface RenderedPageCacheKeyParams {
	filePath: string
	physicalPage: number
	rotation: number
	tightCrop: boolean
	scale: number
	dpr: number
}

/**
 * Build a deterministic cache key for a pre-rendered PDF page canvas.
 * Rounding scale and DPR avoids false misses from tiny floating-point drift
 * while still invalidating on any real zoom, resize, rotation, or crop change.
 */
export function buildRenderedPageCacheKey(params: RenderedPageCacheKeyParams): string {
	const normRot = ((params.rotation % 360) + 360) % 360
	const scaleBucket = Math.round(params.scale * 1000)
	const dprBucket = Math.round(params.dpr * 100)
	return `${params.filePath}::p${params.physicalPage}::r${normRot}::c${params.tightCrop ? 1 : 0}::s${scaleBucket}::d${dprBucket}`
}

export interface CachedRenderedPdfPage {
	key: string
	filePath: string
	physicalPage: number
	canvas: HTMLCanvasElement
	viewportWidth: number
	viewportHeight: number
	displayWidth: number
	displayHeight: number
	cropBox: NormalizedCropBox
	cropped: boolean
	pixelBytes: number
}

export interface RenderedPdfPageCache {
	has(key: string): boolean
	get(key: string): CachedRenderedPdfPage | null
	set(entry: CachedRenderedPdfPage, protectedKeys?: Iterable<string>): void
	ownsCanvas(canvas: HTMLCanvasElement): boolean
	delete(key: string): boolean
	clear(): void
	size(): number
	byteSize(): number
}

export function estimateCanvasPixelBytes(canvas: HTMLCanvasElement): number {
	const w = Math.max(0, canvas.width || 0)
	const h = Math.max(0, canvas.height || 0)
	// Fallback minimum weight so 0x0 canvases in happy-dom tests still have bounded accounting
	return Math.max(1, w * h * 4)
}

/**
 * Bounded LRU cache for pre-rendered PDF page canvases.
 * Owns the backing pixel buffer of every stored canvas and calls `releaseCanvas`
 * only upon eviction or explicit `clear()`, allowing instant DOM swaps on page
 * turns and double-page half/step turns without re-rendering.
 */
export function createRenderedPdfPageCache(
	options: { maxEntries?: number; maxBytes?: number } = {},
): RenderedPdfPageCache {
	const maxEntries = options.maxEntries ?? DEFAULT_PAGE_CACHE_MAX_ENTRIES
	const maxBytes = options.maxBytes ?? DEFAULT_PAGE_CACHE_MAX_BYTES
	const entries = new Map<string, CachedRenderedPdfPage>()
	const ownedCanvases = new Set<HTMLCanvasElement>()
	let totalBytes = 0

	function removeEntry(key: string, release = true): boolean {
		const existing = entries.get(key)
		if (!existing) return false
		entries.delete(key)
		ownedCanvases.delete(existing.canvas)
		totalBytes = Math.max(0, totalBytes - existing.pixelBytes)
		if (release) {
			releaseCanvas(existing.canvas)
		}
		return true
	}

	function evictIfNeeded(protectedSet: Set<string>): void {
		while (entries.size > maxEntries || totalBytes > maxBytes) {
			let evictedKey: string | null = null
			for (const key of entries.keys()) {
				if (!protectedSet.has(key)) {
					evictedKey = key
					break
				}
			}
			if (!evictedKey) break
			removeEntry(evictedKey, true)
		}
	}

	return {
		has(key: string): boolean {
			return entries.has(key)
		},

		get(key: string): CachedRenderedPdfPage | null {
			const existing = entries.get(key)
			if (!existing) return null
			// Refresh LRU recency
			entries.delete(key)
			entries.set(key, existing)
			return existing
		},

		set(entry: CachedRenderedPdfPage, protectedKeys?: Iterable<string>): void {
			const protectedSet = new Set<string>([entry.key])
			if (protectedKeys) {
				for (const k of protectedKeys) {
					if (k) protectedSet.add(k)
				}
			}

			const existing = entries.get(entry.key)
			if (existing) {
				const sameCanvas = existing.canvas === entry.canvas
				removeEntry(entry.key, !sameCanvas)
			}

			entries.set(entry.key, entry)
			ownedCanvases.add(entry.canvas)
			totalBytes += entry.pixelBytes
			evictIfNeeded(protectedSet)
		},

		ownsCanvas(canvas: HTMLCanvasElement): boolean {
			return ownedCanvases.has(canvas)
		},

		delete(key: string): boolean {
			return removeEntry(key, true)
		},

		clear(): void {
			for (const entry of entries.values()) {
				releaseCanvas(entry.canvas)
			}
			entries.clear()
			ownedCanvases.clear()
			totalBytes = 0
		},

		size(): number {
			return entries.size
		},

		byteSize(): number {
			return totalBytes
		},
	}
}

export interface PreloadTarget {
	pageNum: number
	isNextFile: boolean
}

/**
 * Compute the prioritized list of adjacent pages to pre-render in the background
 * for `single` and `double` page layouts:
 * - Single layout: next 2 pages (+1, +2), then previous page (-1), plus next song's
 *   opening page when on the last 2 pages.
 * - Double layout: next spread, next+1 spread, then previous spread (deduplicated
 *   against pages already displayed on screen).
 */
export function computeAdjacentPagesToPreload(opts: {
	layout: PageLayoutMode
	currentPage: number
	doubleSpread: DoubleSpread
	doublePageTurnMode: DoublePageTurnMode
	effectiveDoubleTotalPages: number
	orderedPages: number[]
	activePages: RenderPagePlan[]
	canInterleaveWithNext: boolean
	hasNextFile: boolean
	nextTargetPage?: number
}): PreloadTarget[] {
	const {
		layout,
		currentPage,
		doubleSpread,
		doublePageTurnMode,
		effectiveDoubleTotalPages,
		orderedPages,
		activePages,
		canInterleaveWithNext,
		hasNextFile,
		nextTargetPage,
	} = opts

	if (layout === 'continuous' || orderedPages.length === 0) {
		return []
	}

	const total = orderedPages.length
	const nextFileStartPage = nextTargetPage && nextTargetPage >= 1 ? nextTargetPage : 1
	const seen = new Set<string>(
		activePages.map((p) => `${p.isNextFile ? 'next' : 'cur'}:${p.pageNum}`),
	)
	const result: PreloadTarget[] = []

	const pushCurrentLogical = (logical: number | null | undefined) => {
		if (!logical || logical < 1) return
		if (logical <= total) {
			const physical = orderedPages[logical - 1]
			if (!physical) return
			const key = `cur:${physical}`
			if (seen.has(key)) return
			seen.add(key)
			result.push({ pageNum: physical, isNextFile: false })
		} else if (logical === total + 1 && canInterleaveWithNext && hasNextFile) {
			const key = `next:${nextFileStartPage}`
			if (seen.has(key)) return
			seen.add(key)
			result.push({ pageNum: nextFileStartPage, isNextFile: true })
		}
	}

	if (layout === 'single') {
		// Prioritize forward turns (+1, +2), then backward turn (-1)
		pushCurrentLogical(currentPage + 1)
		pushCurrentLogical(currentPage + 2)
		pushCurrentLogical(currentPage - 1)
		if (hasNextFile && currentPage >= total - 1) {
			const key = `next:${nextFileStartPage}`
			if (!seen.has(key)) {
				seen.add(key)
				result.push({ pageNum: nextFileStartPage, isNextFile: true })
			}
		}
		return result
	}

	// Double-page layout: next spread, next+1 spread, then previous spread
	const next1 = nextDoubleSpread(doubleSpread, effectiveDoubleTotalPages, doublePageTurnMode)
	if (next1) {
		pushCurrentLogical(next1[0])
		pushCurrentLogical(next1[1])
		const next2 = nextDoubleSpread(next1, effectiveDoubleTotalPages, doublePageTurnMode)
		if (next2) {
			pushCurrentLogical(next2[0])
			pushCurrentLogical(next2[1])
		}
	}
	const prev1 = prevDoubleSpread(doubleSpread, effectiveDoubleTotalPages, doublePageTurnMode)
	if (prev1) {
		pushCurrentLogical(prev1[0])
		pushCurrentLogical(prev1[1])
	}

	return result
}
