/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { translate as t } from '@nextcloud/l10n'
import type { Composer, Song, Work, WorkType } from '../types/song'

export interface WorkTypeOption {
	id: WorkType
	label: () => string
}

export const WORK_TYPE_OPTIONS: WorkTypeOption[] = [
	{ id: '', label: () => t('sheetmusic', 'Not specified') },
	{ id: 'opera', label: () => t('sheetmusic', 'Opera') },
	{ id: 'musical', label: () => t('sheetmusic', 'Musical') },
	{ id: 'song_cycle', label: () => t('sheetmusic', 'Song Cycle') },
	{ id: 'oratorio', label: () => t('sheetmusic', 'Oratorio') },
	{ id: 'collection', label: () => t('sheetmusic', 'Collection / Set') },
	{ id: 'other', label: () => t('sheetmusic', 'Other') },
]

export function formatWorkTypeLabel(workType?: string | null): string {
	if (!workType) return ''
	const found = WORK_TYPE_OPTIONS.find((opt) => opt.id === workType)
	return found && found.id !== '' ? found.label() : ''
}

export function indexComposersById(composers?: readonly Composer[] | null): Map<number, Composer> {
	const map = new Map<number, Composer>()
	for (const composer of composers ?? []) {
		map.set(composer.id, composer)
	}
	return map
}

export function resolveWorkById<T extends { id?: number }>(
	option: T,
	works?: readonly Work[] | null,
): Work | T {
	if (typeof option.id === 'number') {
		return (works ?? []).find((w) => w.id === option.id) ?? option
	}
	return option
}

export function resolveWorkComposerNames(
	work: Pick<Work, 'composerIds'>,
	composersById?: Map<number, Composer>,
): string[] {
	if (!work.composerIds?.length || !composersById) return []
	return work.composerIds
		.map((id) => composersById.get(id)?.name?.trim() ?? '')
		.filter((name): name is string => name !== '')
}

/**
 * Formats a compact metadata summary badge for a Work row or editor hint
 * (e.g. "Opera · Mozart · K. 620").
 */
export function formatWorkBadge(
	work: Pick<Work, 'workType' | 'opus' | 'catalogNumber' | 'composerIds'>,
	composersById?: Map<number, Composer>,
): string {
	const parts: string[] = []
	const typeLabel = formatWorkTypeLabel(work.workType)
	if (typeLabel) parts.push(typeLabel)
	const composerNames = resolveWorkComposerNames(work, composersById)
	if (composerNames.length > 0) parts.push(composerNames.join(', '))
	if (work.opus?.trim()) parts.push(work.opus.trim())
	if (work.catalogNumber?.trim()) parts.push(work.catalogNumber.trim())
	return parts.join(' · ')
}

/**
 * Formats an inline work label with its metadata in parentheses
 * (e.g. "Die Zauberflöte (W. A. Mozart, K. 620)" or "Winterreise (Franz Schubert, Op. 89, D. 911)").
 */
export function formatWorkOptionLabel(
	work: Pick<Work, 'name' | 'opus' | 'catalogNumber' | 'composerIds'>,
	composersById?: Map<number, Composer>,
): string {
	const base = work.name.trim()
	const details: string[] = []
	const composerNames = resolveWorkComposerNames(work, composersById)
	if (composerNames.length > 0) {
		details.push(composerNames.join(', '))
	}
	if (work.opus?.trim()) {
		details.push(work.opus.trim())
	}
	if (work.catalogNumber?.trim()) {
		details.push(work.catalogNumber.trim())
	}
	return details.length > 0 ? `${base} (${details.join(', ')})` : base
}

/**
 * Matches a Work option against a search query across its title, composer(s),
 * opus, catalog number, and alternate titles.
 */
export function matchesWorkOptionSearch(
	work: Pick<Work, 'name' | 'opus' | 'catalogNumber' | 'altTitles' | 'composerIds'>,
	search: string,
	composersById?: Map<number, Composer>,
): boolean {
	const q = search.trim().toLocaleLowerCase()
	if (!q) return true
	const haystack = [
		formatWorkOptionLabel(work, composersById),
		work.altTitles?.trim() ?? '',
	]
		.filter(Boolean)
		.join(' ')
		.toLocaleLowerCase()
	return haystack.includes(q)
}

/**
 * Formats a Work with its per-song part/movement number if present
 * (e.g. "Die Zauberflöte (Act II, No. 14)").
 */
export function formatWorkWithPart(work: Pick<Work, 'name' | 'partNumber'>): string {
	const part = work.partNumber?.trim()
	return part ? `${work.name} (${part})` : work.name
}

export function getSongWorkNumbers(song: Song): Record<number, string> {
	const map: Record<number, string> = {}
	for (const work of song.works ?? []) {
		if (work.partNumber && work.partNumber.trim() !== '') {
			map[work.id] = work.partNumber.trim()
		}
	}
	return map
}

export function getEffectiveSongOpus(song?: Song | null): string {
	if (!song) return ''
	const own = song.opus?.trim()
	if (own) return own
	for (const work of song.works ?? []) {
		const wOpus = work.opus?.trim()
		if (wOpus) return wOpus
	}
	return ''
}

export function getEffectiveSongCatalogNumber(song?: Song | null): string {
	if (!song) return ''
	const own = song.catalogNumber?.trim()
	if (own) return own
	for (const work of song.works ?? []) {
		const wCat = work.catalogNumber?.trim()
		if (wCat) return wCat
	}
	return ''
}

/**
 * Returns true if the work already carries any structured metadata (type, opus, catalog, alt titles, or composers).
 */
export function hasWorkMetadata(work?: Partial<Work> | null): boolean {
	if (!work) return false
	return Boolean(
		work.workType?.trim()
		|| work.opus?.trim()
		|| work.catalogNumber?.trim()
		|| work.altTitles?.trim()
		|| (work.composerIds && work.composerIds.length > 0),
	)
}

/**
 * Increments a trailing numeric token in a work part number for rapid multi-song entry
 * (e.g. "No. 1" -> "No. 2", "Act II, No. 14" -> "Act II, No. 15", "3" -> "4").
 */
export function incrementWorkPartNumber(partNumber?: string | null): string {
	const trimmed = (partNumber ?? '').trim()
	if (!trimmed) return ''
	const match = /^(.*?)(\d+)(\D*)$/.exec(trimmed)
	if (!match) return ''
	const [, prefix, digits, suffix] = match
	const next = String(Number(digits) + 1).padStart(digits.length, '0')
	return `${prefix}${next}${suffix}`
}
