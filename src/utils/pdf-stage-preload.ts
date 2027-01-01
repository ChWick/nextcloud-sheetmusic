/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { scheduleIdleTask } from './pdf-doc-cache'
import type { RenderPagePlan } from './pdf-layout'
import { releaseCanvas } from './pdfjs'
import {
	buildThumbnailCacheKey,
	DEFAULT_THUMBNAIL_WIDTH,
	defaultPdfThumbnailCache,
	drawThumbnailBlobToCanvas,
} from './pdf-thumbnail-cache'

export interface ThumbPreviewSlotsOptions {
	filePath: string
	items: RenderPagePlan[]
	isDoubleLayout: boolean
	doubleSlotW: number
	targetW: number
	containerH: number
	wrapSlot: (item: RenderPagePlan, canvas: HTMLCanvasElement, slotIndex: number) => HTMLElement
}

/**
 * Build low-resolution preview slots from L1-cached thumbnails when all target
 * pages already have thumbnails in memory. Returns null if any page is missing.
 */
export async function buildThumbPreviewSlots(opts: ThumbPreviewSlotsOptions): Promise<HTMLElement[] | null> {
	const { filePath, items, isDoubleLayout, doubleSlotW, targetW, containerH, wrapSlot } = opts
	if (items.length === 0 || items.some((p) => p.isNextFile)) return null

	const thumbEntries = items.map((p) =>
		defaultPdfThumbnailCache.getFromMemory(buildThumbnailCacheKey(filePath, p.pageNum, DEFAULT_THUMBNAIL_WIDTH)),
	)
	if (thumbEntries.some((entry) => !entry)) return null

	const slots: HTMLElement[] = []
	for (let i = 0; i < items.length; i++) {
		const item = items[i]
		const entry = thumbEntries[i]!
		const previewCanvas = document.createElement('canvas')
		previewCanvas.className = 'sheetmusic-pdf-page sheetmusic-pdf-page-preview'
		previewCanvas.style.display = 'block'
		previewCanvas.style.boxShadow = '0 2px 8px rgba(0, 0, 0, 0.2)'
		const aspect = entry.width > 0 && entry.height > 0 ? entry.height / entry.width : 1.414
		const displayW = isDoubleLayout
			? Math.min(doubleSlotW, Math.round(containerH / aspect))
			: Math.min(targetW, Math.round(containerH / aspect))
		const displayH = Math.round(displayW * aspect)
		previewCanvas.style.width = `${displayW}px`
		previewCanvas.style.height = `${displayH}px`
		const painted = await drawThumbnailBlobToCanvas(entry, previewCanvas)
		if (!painted) {
			releaseCanvas(previewCanvas)
			return null
		}
		slots.push(wrapSlot(item, previewCanvas, i))
	}
	return slots
}

/**
 * Schedule a deferred low-res preview swap if a full-res render takes longer
 * than `delayMs`. Returns a cancel function to clear the timer when full-res finishes.
 */
export function scheduleLowResJumpPreview(opts: {
	delayMs?: number
	isStale: () => boolean
	buildPreviewChildren: () => Promise<HTMLElement[] | null>
	onApplyPreview: (children: HTMLElement[]) => void
}): () => void {
	let cancelled = false
	const timer = setTimeout(() => {
		if (cancelled || opts.isStale()) return
		void opts.buildPreviewChildren().then((previewChildren) => {
			if (cancelled || opts.isStale() || !previewChildren) return
			opts.onApplyPreview(previewChildren)
		})
	}, opts.delayMs ?? 140)
	return () => {
		cancelled = true
		clearTimeout(timer)
	}
}

/**
 * Run an ordered list of async background tasks one-by-one in idle slices,
 * stopping immediately if cancelled or `isStale()` becomes true, and calling
 * `onComplete` once all items finish.
 */
export function scheduleSequentialIdlePreload<T>(opts: {
	items: T[]
	isStale: () => boolean
	runItem: (item: T) => Promise<void>
	onComplete?: () => void
	idleTimeout?: number
	fallbackDelay?: number
}): () => void {
	const { items, isStale, runItem, onComplete, idleTimeout = 600, fallbackDelay = 120 } = opts
	let index = 0
	let cancelled = false
	let cancelHandle: (() => void) | null = null

	const step = () => {
		if (cancelled || isStale()) return
		if (index >= items.length) {
			onComplete?.()
			return
		}
		const item = items[index++]
		cancelHandle = scheduleIdleTask(() => {
			cancelHandle = null
			void (async () => {
				if (cancelled || isStale()) return
				try {
					await runItem(item)
				} catch {
					// Best-effort background preload
				}
				step()
			})()
		}, { idleTimeout, fallbackDelay })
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
