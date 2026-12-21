/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { SheetAnnotation } from './annotation'
import type { LinkMarkerStyle } from '../utils/annotationLinks'
import type { SongEntityProp, SongScalarProp } from '../components/songs/song-view-columns'

export type XlsxCellValue = string | number | boolean | null | undefined

export interface XlsxSheet {
	name: string
	rows?: XlsxCellValue[][]
	/** @deprecated Legacy HTML table fallback parsed safely into plain text cells without v-html. */
	html?: string
}

export interface PendingTextEdit {
	mode: 'create' | 'edit'
	x: number
	y: number
	width: number
	height: number
	text: string
	existing?: SheetAnnotation
}

export interface PendingLinkEdit {
	mode?: 'create' | 'edit'
	x: number
	y: number
	width: number
	height: number
	targetPageOneIndexed: number
	targetX?: number
	targetY?: number
	label: string
	linkStyle: LinkMarkerStyle
	createReverse: boolean
	existing?: SheetAnnotation
}

export interface SideBySideLinkResult {
	sourcePageIndex: number
	sourceX: number
	sourceY: number
	targetPageIndex: number
	targetX: number
	targetY: number
	label: string
	linkStyle: LinkMarkerStyle
	createReverse: boolean
}

export interface SetlistStripSong {
	itemIndex: number
	title: string
	bookmarkName?: string | null
	filePath: string
	fileId?: number
	pageOrder?: string | null
	pageCount: number
}

export type BatchAction = 'add' | 'replace' | 'remove'

export interface CategoryBatchUpdate {
	action: BatchAction
	ids: number[]
	newLabels?: string[]
}

export type BatchScalarUpdates = Partial<Record<SongScalarProp, string | number | null>>

export type BatchUpdatePayload = Partial<Record<SongEntityProp, CategoryBatchUpdate>> & {
	scalars?: BatchScalarUpdates
}

export type PageSize = number | 'all'
