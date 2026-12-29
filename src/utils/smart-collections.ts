/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { Song } from '../types/song'
import { normalizeSearchString } from './string'

export type SmartRuleType =
	| 'rating-min'
	| 'difficulty-min'
	| 'difficulty-max'
	| 'recently-added'
	| 'recently-opened'
	| 'recently-modified'
	| 'not-modified-days'
	| 'missing-files'
	| 'has-bookmarks'
	| 'title-contains'
	| 'composer-contains'
	| 'genre-contains'
	| 'key-contains'
	| 'instrument-contains'

export type SmartMatchMode = 'all' | 'any'

export interface SmartRule {
	type: SmartRuleType
	value?: number | string
}

export interface SmartCollection {
	id: string
	name: string
	builtIn?: boolean
	matchMode: SmartMatchMode
	rules: SmartRule[]
	/** Optional saved SongFilterBar URL query parameters (e.g. composers, genres, title). */
	filterQuery?: Record<string, string>
}

export const BUILT_IN_SMART_COLLECTIONS: SmartCollection[] = [
	{
		id: 'builtin-top-rated',
		name: 'Top Rated (4+ ★)',
		builtIn: true,
		matchMode: 'all',
		rules: [{ type: 'rating-min', value: 4 }],
	},
	{
		id: 'builtin-recently-added',
		name: 'Recently Added (30d)',
		builtIn: true,
		matchMode: 'all',
		rules: [{ type: 'recently-added', value: 30 }],
	},
	{
		id: 'builtin-recently-opened',
		name: 'Recently Opened (30d)',
		builtIn: true,
		matchMode: 'all',
		rules: [{ type: 'recently-opened', value: 30 }],
	},
	{
		id: 'builtin-needs-practice',
		name: 'Not Practiced (30d)',
		builtIn: true,
		matchMode: 'all',
		rules: [{ type: 'not-modified-days', value: 30 }],
	},
	{
		id: 'builtin-missing-files',
		name: 'Missing Files',
		builtIn: true,
		matchMode: 'all',
		rules: [{ type: 'missing-files' }],
	},
]

const VALID_RULE_TYPES = new Set<SmartRuleType>([
	'rating-min',
	'difficulty-min',
	'difficulty-max',
	'recently-added',
	'recently-opened',
	'recently-modified',
	'not-modified-days',
	'missing-files',
	'has-bookmarks',
	'title-contains',
	'composer-contains',
	'genre-contains',
	'key-contains',
	'instrument-contains',
])

const FILTER_QUERY_KEYS = new Set([
	'title',
	'withoutFiles',
	'sublibraries',
	'composers',
	'books',
	'works',
	'artists',
	'genres',
	'keys',
	'tags',
	'years',
	'signatures',
	'versionlabels',
	'voices',
	'arrangers',
])

const DAY_MS = 24 * 60 * 60 * 1000

function normalizeTimestampMs(raw: unknown): number | null {
	if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) {
		return null
	}
	return raw > 1e12 ? raw : raw * 1000
}

export interface SmartEvalContext {
	nowMs?: number
	lastPracticedBySongId?: Map<number, number>
	lastOpenedBySongId?: Map<number, number>
}

function resolveEvalContext(ctx?: number | SmartEvalContext): {
	nowMs: number
	lastPracticedBySongId?: Map<number, number>
	lastOpenedBySongId?: Map<number, number>
} {
	if (typeof ctx === 'number') {
		return { nowMs: ctx }
	}
	return {
		nowMs: ctx?.nowMs ?? Date.now(),
		lastPracticedBySongId: ctx?.lastPracticedBySongId,
		lastOpenedBySongId: ctx?.lastOpenedBySongId,
	}
}

/**
 * Evaluates a single smart collection rule against a song.
 *
 * @param song Song to test
 * @param rule Smart rule definition
 * @param ctx Reference timestamp in ms or evaluation context with practice/open history
 */
export function matchesSmartRule(song: Song, rule: SmartRule, ctx?: number | SmartEvalContext): boolean {
	const { nowMs, lastPracticedBySongId, lastOpenedBySongId } = resolveEvalContext(ctx)
	switch (rule.type) {
		case 'rating-min': {
			const min = Number(rule.value ?? 4)
			return (song.stars ?? 0) >= min
		}
		case 'difficulty-min': {
			const min = Number(rule.value ?? 1)
			return (song.difficulty ?? 0) >= min
		}
		case 'difficulty-max': {
			const max = Number(rule.value ?? 5)
			return (song.difficulty ?? 0) > 0 && (song.difficulty ?? 0) <= max
		}
		case 'recently-added': {
			const days = Math.max(1, Number(rule.value ?? 30))
			const createdMs = normalizeTimestampMs((song as any).dateCreated)
			return createdMs !== null && createdMs >= nowMs - days * DAY_MS
		}
		case 'recently-opened': {
			const days = Math.max(1, Number(rule.value ?? 30))
			const openedMs = lastOpenedBySongId?.get(song.id) ?? normalizeTimestampMs((song as any).lastOpened)
			return openedMs !== null && openedMs >= nowMs - days * DAY_MS
		}
		case 'recently-modified': {
			const days = Math.max(1, Number(rule.value ?? 30))
			const modifiedMs = normalizeTimestampMs((song as any).lastModified)
			return modifiedMs !== null && modifiedMs >= nowMs - days * DAY_MS
		}
		case 'not-modified-days': {
			const days = Math.max(1, Number(rule.value ?? 30))
			const cutoff = nowMs - days * DAY_MS
			if (lastPracticedBySongId) {
				const practicedMs = lastPracticedBySongId.get(song.id) ?? null
				return practicedMs === null || practicedMs < cutoff
			}
			const modifiedMs = normalizeTimestampMs((song as any).lastModified ?? (song as any).dateCreated)
			return modifiedMs === null || modifiedMs < cutoff
		}
		case 'missing-files':
			return !song.files || song.files.length === 0
		case 'has-bookmarks':
			return Boolean(song.bookmarks && song.bookmarks.length > 0)
		case 'title-contains': {
			const needle = normalizeSearchString(String(rule.value ?? ''))
			if (!needle) return true
			return normalizeSearchString(song.title).includes(needle)
		}
		case 'composer-contains':
			return matchesEntityList(song.composers, rule.value)
		case 'genre-contains':
			return matchesEntityList(song.genres, rule.value)
		case 'key-contains':
			return matchesEntityList(song.keys, rule.value)
		case 'instrument-contains':
			return matchesEntityList(song.voices, rule.value)
		default:
			return true
	}
}

function matchesEntityList(entities: Array<{ name?: string }> | undefined, rawNeedle: unknown): boolean {
	const needle = normalizeSearchString(String(rawNeedle ?? ''))
	if (!needle) return true
	return Boolean(entities?.some((e) => normalizeSearchString(e.name ?? '').includes(needle)))
}

/**
 * Checks whether a song matches all (or any) rules of a smart collection.
 *
 * @param song Song to test
 * @param collection Smart collection definition
 * @param ctx Reference timestamp in ms or evaluation context
 */
export function matchesSmartCollection(
	song: Song,
	collection: SmartCollection,
	ctx?: number | SmartEvalContext,
): boolean {
	if (!collection.rules || collection.rules.length === 0) {
		return true
	}
	if (collection.matchMode === 'any') {
		return collection.rules.some((rule) => matchesSmartRule(song, rule, ctx))
	}
	return collection.rules.every((rule) => matchesSmartRule(song, rule, ctx))
}

/**
 * Filters a list of songs against a smart collection's metadata rules.
 *
 * @param songs Candidate songs
 * @param collection Active smart collection (or null for no smart filtering)
 * @param ctx Reference timestamp in ms or evaluation context
 */
export function filterBySmartCollection(
	songs: Song[],
	collection: SmartCollection | null,
	ctx?: number | SmartEvalContext,
): Song[] {
	if (!collection || collection.rules.length === 0) {
		return songs
	}
	return songs.filter((song) => matchesSmartCollection(song, collection, ctx))
}

/**
 * Counts how many songs match a smart collection without allocating an intermediate array.
 *
 * @param songs Candidate songs
 * @param collection Active smart collection (or null for no smart filtering)
 * @param ctx Reference timestamp in ms or evaluation context
 */
export function countMatchingSmartCollection(
	songs: Song[],
	collection: SmartCollection | null,
	ctx?: number | SmartEvalContext,
): number {
	if (!collection || collection.rules.length === 0) {
		return songs.length
	}
	const resolvedCtx = resolveEvalContext(ctx)
	let count = 0
	for (let i = 0; i < songs.length; i++) {
		if (matchesSmartCollection(songs[i], collection, resolvedCtx)) {
			count++
		}
	}
	return count
}

/**
 * Extracts only the filter-bar query parameters from a Vue Router query object
 * so they can be saved as a reusable filter preset.
 *
 * @param query Current route query record
 */
export function extractFilterQuerySnapshot(query: Record<string, unknown>): Record<string, string> {
	const snapshot: Record<string, string> = {}
	for (const [key, raw] of Object.entries(query)) {
		if (!FILTER_QUERY_KEYS.has(key)) continue
		const val = Array.isArray(raw)
			? raw.filter(Boolean).join(',')
			: (raw !== null && raw !== undefined ? String(raw) : '')
		if (val.trim()) {
			snapshot[key] = val
		}
	}
	return snapshot
}

function getStorageKey(libraryId: number): string {
	return `sheetmusic:smart-collections:v1:${libraryId}`
}

function sanitizeRule(raw: unknown): SmartRule | null {
	if (!raw || typeof raw !== 'object') return null
	const obj = raw as Record<string, unknown>
	if (typeof obj.type !== 'string' || !VALID_RULE_TYPES.has(obj.type as SmartRuleType)) {
		return null
	}
	const rule: SmartRule = { type: obj.type as SmartRuleType }
	if (typeof obj.value === 'number' && Number.isFinite(obj.value)) {
		rule.value = obj.value
	} else if (typeof obj.value === 'string') {
		rule.value = obj.value
	}
	return rule
}

/**
 * Validates and sanitizes raw parsed smart collections from localStorage.
 *
 * @param raw Unknown parsed JSON value
 */
export function validateSmartCollections(raw: unknown): SmartCollection[] {
	if (!Array.isArray(raw)) return []
	const out: SmartCollection[] = []
	for (const entry of raw) {
		if (!entry || typeof entry !== 'object') continue
		const obj = entry as Record<string, unknown>
		const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : ''
		const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : ''
		if (!id || !name) continue
		const matchMode: SmartMatchMode = obj.matchMode === 'any' ? 'any' : 'all'
		const rules = Array.isArray(obj.rules)
			? obj.rules.map(sanitizeRule).filter((r): r is SmartRule => r !== null)
			: []
		const filterQuery = obj.filterQuery && typeof obj.filterQuery === 'object'
			? extractFilterQuerySnapshot(obj.filterQuery as Record<string, unknown>)
			: undefined
		if (rules.length === 0 && (!filterQuery || Object.keys(filterQuery).length === 0)) {
			continue
		}
		out.push({
			id,
			name,
			matchMode,
			rules,
			...(filterQuery && Object.keys(filterQuery).length > 0 ? { filterQuery } : {}),
		})
	}
	return out
}

/**
 * Loads user-saved smart collections and filter presets for a library.
 *
 * @param libraryId Active library ID
 */
export function loadSmartCollections(libraryId: number): SmartCollection[] {
	if (typeof window === 'undefined' || !libraryId) return []
	try {
		const raw = window.localStorage.getItem(getStorageKey(libraryId))
		if (!raw) return []
		return validateSmartCollections(JSON.parse(raw))
	} catch {
		return []
	}
}

/**
 * Persists user-saved smart collections and filter presets for a library.
 *
 * @param libraryId Active library ID
 * @param collections User-defined collections to store
 */
export function saveSmartCollections(libraryId: number, collections: SmartCollection[]): void {
	if (typeof window === 'undefined' || !libraryId) return
	try {
		const clean = validateSmartCollections(collections.filter((c) => !c.builtIn))
		window.localStorage.setItem(getStorageKey(libraryId), JSON.stringify(clean))
	} catch {
		// Ignore storage quota errors
	}
}

function getLastOpenedStorageKey(libraryId: number): string {
	return `sheetmusic_last_opened_v1_${libraryId}`
}

/**
 * Loads the map of songId -> last opened timestamp (ms) for a library.
 *
 * @param libraryId Active library ID
 */
export function loadLastOpenedMap(libraryId: number): Map<number, number> {
	const map = new Map<number, number>()
	if (typeof window === 'undefined' || !libraryId) return map
	try {
		const raw = window.localStorage.getItem(getLastOpenedStorageKey(libraryId))
		if (!raw) return map
		const parsed = JSON.parse(raw) as Record<string, unknown>
		if (parsed && typeof parsed === 'object') {
			for (const [k, v] of Object.entries(parsed)) {
				const id = Number(k)
				const ts = normalizeTimestampMs(v)
				if (Number.isFinite(id) && id > 0 && ts !== null) {
					map.set(id, ts)
				}
			}
		}
	} catch {
		// Ignore malformed storage
	}
	return map
}

/**
 * Persists the map of songId -> last opened timestamp (ms) into the local offline cache.
 *
 * @param libraryId Active library ID
 * @param map Map of songId -> timestamp (ms)
 */
export function saveLastOpenedMap(libraryId: number, map: Map<number, number>): void {
	if (typeof window === 'undefined' || !libraryId) return
	try {
		const obj: Record<string, number> = {}
		for (const [id, ts] of map.entries()) {
			if (Number.isFinite(id) && id > 0 && Number.isFinite(ts) && ts > 0) {
				obj[String(id)] = ts
			}
		}
		window.localStorage.setItem(getLastOpenedStorageKey(libraryId), JSON.stringify(obj))
	} catch {
		// Ignore storage quota errors
	}
}

/**
 * Records that a song was opened and returns the updated map for the library.
 *
 * @param libraryId Active library ID
 * @param songId Opened song ID
 * @param atMs Timestamp in ms (defaults to Date.now())
 */
export function recordSongOpened(libraryId: number, songId: number, atMs: number = Date.now()): Map<number, number> {
	const map = loadLastOpenedMap(libraryId)
	if (!libraryId || !songId) return map
	map.set(songId, atMs)
	saveLastOpenedMap(libraryId, map)
	return map
}
