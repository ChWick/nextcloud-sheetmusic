/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type {
	HorizontalAlign,
	PageOrientation,
	PaperSizeId,
	PlaceScaleMode,
	VerticalAlign,
} from './pdf-place-on-page-engine'

export interface FileVersionInfo {
	revision: number
	timestamp: number
	size: number
}

export function formatTimestamp(timestamp: number): string {
	if (!timestamp) return ''
	const d = new Date(timestamp * 1000)
	return d.toLocaleString()
}

export interface PlaceOnPageModalResult {
	scope: 'current' | 'all'
	pageNum: number
	paperSize: PaperSizeId
	orientation: PageOrientation
	verticalAlign: VerticalAlign
	horizontalAlign: HorizontalAlign
	margin: number
	scaleMode: PlaceScaleMode
	scalePercent: number
}

export type OriginalSongAction = 'keep' | 'remove-pages' | 'delete-file' | 'delete-song'

export interface SplitSegment {
	id: string
	title: string
	startPage: number
	endPage: number
}

export const segmentColors = [
	'#3b82f6', // blue
	'#10b981', // emerald
	'#f59e0b', // amber
	'#8b5cf6', // purple
	'#ec4899', // pink
	'#06b6d4', // cyan
	'#84cc16', // lime
	'#f97316', // orange
]

export function getSegmentColor(segIndex: number): string {
	return segmentColors[segIndex % segmentColors.length]
}

export interface SplitSegmentSummary {
	id: string
	title: string
	index: number
	color: string
}

export interface BookmarkPageSummary {
	id: string
	name: string
	index: number
}

export type MovementPageSummary = BookmarkPageSummary
