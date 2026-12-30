/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { Book, Composer, Song, Work } from '../types/song'
import { ENTITY_COLUMNS } from '../components/songs/song-view-columns'
import { getKeySearchTokens } from './musical-key'
import { getTimeSignatureSearchTokens } from './time-signature'
import { buildClusterSongMap, getEffectiveBooks } from './song-formatter'
import { normalizeSearchString } from './string'

export type SearchFieldScope =
	| 'title'
	| 'composers'
	| 'books'
	| 'works'
	| 'artists'
	| 'genres'
	| 'keys'
	| 'tags'
	| 'years'
	| 'signatures'
	| 'versionLabels'
	| 'voices'
	| 'arrangers'
	| 'opus'
	| 'catalogNumber'
	| 'songNumber'
	| 'keywords'
	| 'publisher'
	| 'proId'
	| 'medleyContents'
	| 'custom'
	| 'custom2'

export interface SmartSearchToken {
	/** Normalized text variants to match (OR across variants, e.g. ['praludium', 'praeludium']). */
	variants: string[]
	/** Optional field scope (e.g. 'composers', 'keys', 'books'). Undefined matches any field. */
	field?: SearchFieldScope
}

export interface IndexedSongSearch {
	effectiveBooks: Book[]
	/** Lazily populated on first text search so book-only filtering avoids normalizing all fields. */
	searchableText?: string
	/** Lazily populated per-field normalized text for field-scoped tokens (e.g. composer:bach). */
	fieldTexts?: Partial<Record<SearchFieldScope, string>>
}

export interface SongSearchContext {
	composers?: readonly Composer[]
	works?: readonly Work[]
	books?: readonly Book[]
}

interface SongSearchLookup {
	composersById: Map<number, Composer>
	worksById: Map<number, Work>
	booksById: Map<number, Book>
}

interface CachedSongSearchIndex {
	composersRef?: readonly Composer[]
	worksRef?: readonly Work[]
	booksRef?: readonly Book[]
	index: Map<number, IndexedSongSearch>
}

const IS_WORD_CHAR = /[\p{L}\p{N}]/u
const HAS_GERMAN_UMLAUT = /[äöüÄÖÜ]/
const songSearchIndexCache = new WeakMap<Song[], CachedSongSearchIndex>()
const indexLookupCache = new WeakMap<Map<number, IndexedSongSearch>, SongSearchLookup>()

function buildSearchLookup(songs?: readonly Song[], context?: SongSearchContext): SongSearchLookup {
	const composersById = new Map<number, Composer>()
	if (songs) {
		for (const s of songs) {
			for (const c of s.composers ?? []) {
				if (c && typeof c.id === 'number' && !composersById.has(c.id)) {
					composersById.set(c.id, c)
				}
			}
		}
	}
	for (const c of context?.composers ?? []) {
		if (c && typeof c.id === 'number') {
			composersById.set(c.id, c)
		}
	}

	const worksById = new Map<number, Work>()
	for (const w of context?.works ?? []) {
		if (w && typeof w.id === 'number') {
			worksById.set(w.id, w)
		}
	}

	const booksById = new Map<number, Book>()
	for (const b of context?.books ?? []) {
		if (b && typeof b.id === 'number') {
			booksById.set(b.id, b)
		}
	}

	return { composersById, worksById, booksById }
}

/**
 * Checks whether a song matches a composer filter selection using OR across
 * the song's own composers and its linked work(s)' default composers.
 * That way, filtering by a work's composer still finds every piece in that work
 * even if an individual song has a different (guest) composer or no composer yet.
 */
export function songMatchesComposerFilter(
	song: Song,
	selectedIds: ReadonlySet<number>,
	unassignedId: number,
	worksById?: ReadonlyMap<number, Work>,
): boolean {
	if (selectedIds.size === 0) return true
	if (selectedIds.has(unassignedId) && (!song.composers || song.composers.length === 0)) {
		return true
	}
	if (song.composers?.some((c) => selectedIds.has(c.id))) {
		return true
	}
	for (const work of song.works ?? []) {
		const fullWork = worksById?.get(work.id)
		const workComposerIds = work.composerIds?.length ? work.composerIds : fullWork?.composerIds
		if (workComposerIds?.some((cid) => selectedIds.has(cid))) {
			return true
		}
	}
	return false
}

const SCALAR_SEARCH_KEYS: ReadonlyArray<Extract<SearchFieldScope, keyof Song>> = [
	'opus',
	'catalogNumber',
	'songNumber',
	'keywords',
	'publisher',
	'proId',
	'medleyContents',
	'custom',
	'custom2',
]

const FIELD_SCOPE_ALIASES: Readonly<Record<string, SearchFieldScope>> = {
	title: 'title',
	composer: 'composers',
	composers: 'composers',
	book: 'books',
	books: 'books',
	work: 'works',
	works: 'works',
	artist: 'artists',
	artists: 'artists',
	genre: 'genres',
	genres: 'genres',
	key: 'keys',
	keys: 'keys',
	tag: 'tags',
	tags: 'tags',
	year: 'years',
	years: 'years',
	signature: 'signatures',
	signatures: 'signatures',
	time: 'signatures',
	version: 'versionLabels',
	versionlabel: 'versionLabels',
	versionlabels: 'versionLabels',
	voice: 'voices',
	voices: 'voices',
	instrument: 'voices',
	instruments: 'voices',
	arranger: 'arrangers',
	arrangers: 'arrangers',
	opus: 'opus',
	catalog: 'catalogNumber',
	cat: 'catalogNumber',
	number: 'songNumber',
	no: 'songNumber',
	songnumber: 'songNumber',
	keyword: 'keywords',
	keywords: 'keywords',
	publisher: 'publisher',
	pro: 'proId',
	proid: 'proId',
	gema: 'proId',
	medley: 'medleyContents',
	custom: 'custom',
	custom2: 'custom2',
}

/**
 * Normalizes text for smart song search:
 * - Applies `normalizeSearchString` (NFD accent stripping, lowercase, trim)
 * - Maps ligatures & German sharp-s (`ß` -> `ss`, `æ` -> `ae`, `œ` -> `oe`)
 * - Maps Unicode musical accidentals (`♯` -> `#`, `♭` -> `b`, `♮` -> ``)
 */
export function normalizeSmartSearchText(str: string | null | undefined): string {
	if (!str) return ''
	return normalizeSearchString(str)
		.replace(/ß/g, 'ss')
		.replace(/æ/g, 'ae')
		.replace(/œ/g, 'oe')
		.replace(/♯/g, '#')
		.replace(/♭/g, 'b')
		.replace(/♮/g, '')
}

/**
 * Expands German umlauts (`ä` -> `ae`, `ö` -> `oe`, `ü` -> `ue`) and normalizes.
 * Returns `null` if the input contains no German umlauts (avoiding unnecessary expansion).
 */
function toGermanUmlautDigraphForm(str: string): string | null {
	if (!HAS_GERMAN_UMLAUT.test(str)) return null
	const expanded = str
		.replace(/ä/g, 'ae')
		.replace(/ö/g, 'oe')
		.replace(/ü/g, 'ue')
		.replace(/Ä/g, 'Ae')
		.replace(/Ö/g, 'Oe')
		.replace(/Ü/g, 'Ue')
	return normalizeSmartSearchText(expanded)
}

function buildTokenVariants(raw: string): string[] {
	const primary = normalizeSmartSearchText(raw)
	if (!primary) return []
	const digraph = toGermanUmlautDigraphForm(raw)
	if (digraph && digraph !== primary) {
		return [primary, digraph]
	}
	return [primary]
}

/**
 * Splits a smart search query into deduplicated normalized tokens.
 * Supports:
 * - Whitespace-separated terms (`Bach Präludium in C`)
 * - Double-quoted phrases (`"in c" Bach`)
 * - Field-scoped prefixes (`composer:bach`, `book:"real book"`, `key:c`, `voice:organ`)
 * - German umlaut digraph variants (`Präludium` <-> `Praeludium`, `Händel` <-> `Haendel`)
 * - Graceful handling of stray/unclosed quotes while typing (`"in c`)
 */
export function tokenizeSmartSearch(query: string | null | undefined): SmartSearchToken[] {
	if (!query) return []
	const tokens: SmartSearchToken[] = []
	const seen = new Set<string>()
	// Matches:
	// 1. field:"quoted value" -> group 1 (field), group 2 (quoted value)
	// 2. "quoted phrase"      -> group 3
	// 3. unquoted token       -> group 4 (may contain field:value)
	const pattern = /([a-zA-Z0-9_]+):"([^"]+)"|"([^"]+)"|(\S+)/g
	let match: RegExpExecArray | null

	while ((match = pattern.exec(query)) !== null) {
		let field: SearchFieldScope | undefined
		let rawValue = ''

		if (match[1] !== undefined && match[2] !== undefined) {
			const mapped = FIELD_SCOPE_ALIASES[match[1].toLowerCase()]
			if (mapped) {
				field = mapped
				rawValue = match[2]
			} else {
				rawValue = `${match[1]}:${match[2]}`
			}
		} else if (match[3] !== undefined) {
			rawValue = match[3]
		} else if (match[4] !== undefined) {
			const rawToken = match[4]
			const colonIdx = rawToken.indexOf(':')
			if (colonIdx > 0) {
				const prefix = rawToken.slice(0, colonIdx).toLowerCase()
				const mapped = FIELD_SCOPE_ALIASES[prefix]
				if (mapped) {
					field = mapped
					rawValue = rawToken.slice(colonIdx + 1).replace(/"/g, '')
				} else {
					rawValue = rawToken.replace(/"/g, '')
				}
			} else {
				rawValue = rawToken.replace(/"/g, '')
			}
		}

		const variants = buildTokenVariants(rawValue)
		if (variants.length === 0) continue

		const dedupeKey = `${field ?? ''}\0${variants[0]}`
		if (!seen.has(dedupeKey)) {
			seen.add(dedupeKey)
			tokens.push(field ? { field, variants } : { variants })
		}
	}

	return tokens
}

function matchesAtWordStart(haystack: string, token: string): boolean {
	let pos = haystack.indexOf(token)
	while (pos !== -1) {
		if (pos === 0 || !IS_WORD_CHAR.test(haystack[pos - 1])) {
			return true
		}
		pos = haystack.indexOf(token, pos + 1)
	}
	return false
}

/**
 * Checks whether a single normalized token matches the precomputed searchable text of a song.
 * Single-character tokens (e.g. "c" in "Bach Präludium in C") require a word-start boundary
 * so they match keys/titles like "C-Dur" or "C major" without falsely matching mid-word letters
 * like the "c" in "Bach".
 */
export function matchesSearchToken(searchableText: string, token: string): boolean {
	if (!token) return true
	if (token.length === 1) {
		return matchesAtWordStart(searchableText, token)
	}
	return searchableText.includes(token)
}

function buildSongSearchFields(
	song: Song,
	effectiveBooks?: Book[],
	lookup?: SongSearchLookup,
): { searchableText: string; fieldTexts: Partial<Record<SearchFieldScope, string>> } {
	const allParts: string[] = []
	const partsByField: Partial<Record<SearchFieldScope, string[]>> = {}

	const add = (field: SearchFieldScope, value: string | number | null | undefined) => {
		if (value === null || value === undefined) return
		const str = String(value)
		const norm = normalizeSmartSearchText(str)
		if (!norm) return

		let list = partsByField[field]
		if (!list) {
			list = []
			partsByField[field] = list
		}
		if (!list.includes(norm)) {
			list.push(norm)
			allParts.push(norm)
		}

		// Also index umlaut digraph expansion (ä -> ae, ö -> oe, ü -> ue) when umlauts are present
		const digraph = toGermanUmlautDigraphForm(str)
		if (digraph && digraph !== norm && !list.includes(digraph)) {
			list.push(digraph)
			allParts.push(digraph)
		}
	}

	add('title', song.title)
	if (song.sortTitle && song.sortTitle !== song.title) {
		add('title', song.sortTitle)
	}

	const books = effectiveBooks ?? song.books ?? []
	for (const b of books) {
		const fullBook = lookup?.booksById.get(b.id)
		const title = b.title || fullBook?.title || ''
		add('books', title)
		const num = b.songNumber?.trim()
		if (num) {
			add('books', num)
			if (title) {
				add('books', `${title} ${num}`)
			}
			add('songNumber', num)
		}
		// OR with song-level publisher + book metadata (edition, editor, ISBN)
		const bookPublisher = b.publisher || fullBook?.publisher
		if (bookPublisher) {
			add('publisher', bookPublisher)
		}
		const bookEdition = b.edition || fullBook?.edition
		if (bookEdition) {
			add('books', bookEdition)
		}
		const bookEditor = b.editor || fullBook?.editor
		if (bookEditor) {
			add('books', bookEditor)
		}
		const bookIsbn = b.isbn || fullBook?.isbn
		if (bookIsbn) {
			add('books', bookIsbn)
		}
	}

	// Works: index work name, alternate titles, part number, type, AND OR work-level
	// composers, opus, and catalogNumber alongside the song's own fields.
	for (const w of song.works ?? []) {
		const fullWork = lookup?.worksById.get(w.id)
		const name = w.name || fullWork?.name || ''
		add('works', name)

		const altTitles = w.altTitles || fullWork?.altTitles
		if (altTitles) {
			add('works', altTitles)
		}

		const partNum = w.partNumber?.trim()
		if (partNum) {
			add('works', partNum)
			if (name) {
				add('works', `${name} ${partNum}`)
			}
			add('songNumber', partNum)
		}

		const workType = w.workType || fullWork?.workType
		if (workType) {
			add('works', workType)
			if (workType.includes('_')) {
				add('works', workType.replace(/_/g, ' '))
			}
		}

		const workOpus = w.opus || fullWork?.opus
		if (workOpus) {
			add('opus', workOpus)
		}

		const workCatalog = w.catalogNumber || fullWork?.catalogNumber
		if (workCatalog) {
			add('catalogNumber', workCatalog)
		}

		const workComposerIds = w.composerIds?.length ? w.composerIds : fullWork?.composerIds
		if (workComposerIds?.length && lookup) {
			for (const cid of workComposerIds) {
				const comp = lookup.composersById.get(cid)
				if (comp?.name) {
					add('composers', comp.name)
				}
			}
		}
	}

	for (const col of ENTITY_COLUMNS) {
		if (col.entityType === 'books' || col.entityType === 'works') continue
		const items = col.getItems(song)
		for (const item of items) {
			if (col.entityType === 'keys') {
				for (const tok of getKeySearchTokens(item as any)) {
					add('keys', tok)
				}
				continue
			}
			if (col.entityType === 'signatures') {
				for (const tok of getTimeSignatureSearchTokens(item as any)) {
					add('signatures', tok)
				}
				continue
			}
			if ('title' in item) {
				add(col.songProp, item.title)
			} else if (item.name) {
				add(col.songProp, item.name)
			} else if ('year' in item && item.year) {
				add(col.songProp, item.year)
			} else if ('type' in item && item.type) {
				add(col.songProp, item.type)
			}
		}
	}

	for (const key of SCALAR_SEARCH_KEYS) {
		const value = song[key]
		if (typeof value === 'string' && value.trim()) {
			add(key, value)
		}
	}

	const fieldTexts: Partial<Record<SearchFieldScope, string>> = {}
	for (const [field, parts] of Object.entries(partsByField) as Array<[SearchFieldScope, string[]]>) {
		fieldTexts[field] = parts.join(' | ')
	}

	return {
		searchableText: allParts.join(' | '),
		fieldTexts,
	}
}

/**
 * Builds the normalized searchable text for a single song across its title,
 * entity metadata (composers, books + song numbers + book metadata, works +
 * work composers/opus/catalog/alt titles, artists, genres, keys, tags, years,
 * time signatures, version labels, voices, arrangers), and scalar text fields
 * (opus, catalog number, song number, keywords, publisher, PRO ID, medley
 * contents, custom fields).
 */
export function buildSongSearchableText(
	song: Song,
	effectiveBooks?: Book[],
	context?: SongSearchContext,
): string {
	const lookup = context ? buildSearchLookup([song], context) : undefined
	return buildSongSearchFields(song, effectiveBooks, lookup).searchableText
}

/**
 * Returns a WeakMap-cached search index for a songs array so filtering
 * across thousands of songs stays fast on tablets and mobile devices.
 * `searchableText` and `fieldTexts` are populated lazily on first text search.
 */
export function getSongSearchIndex(
	songs: Song[],
	context?: SongSearchContext,
): Map<number, IndexedSongSearch> {
	const cached = songSearchIndexCache.get(songs)
	if (
		cached
		&& cached.composersRef === context?.composers
		&& cached.worksRef === context?.works
		&& cached.booksRef === context?.books
	) {
		return cached.index
	}

	const songsByCluster = buildClusterSongMap(songs)
	const lookup = buildSearchLookup(songs, context)
	const index = new Map<number, IndexedSongSearch>()
	for (const song of songs) {
		const effectiveBooks = getEffectiveBooks(song, undefined, songsByCluster)
		index.set(song.id, { effectiveBooks })
	}
	indexLookupCache.set(index, lookup)
	songSearchIndexCache.set(songs, {
		composersRef: context?.composers,
		worksRef: context?.works,
		booksRef: context?.books,
		index,
	})
	return index
}

/**
 * Returns true if every token in `tokens` matches the song's indexed searchable text
 * (or the token's specific field when field-scoped, e.g. `composer:bach`).
 */
export function matchesSmartSongSearch(
	song: Song,
	tokens: readonly SmartSearchToken[],
	searchIndex?: Map<number, IndexedSongSearch> | null,
	context?: SongSearchContext,
): boolean {
	if (tokens.length === 0) return true
	let searchableText: string
	let fieldTexts: Partial<Record<SearchFieldScope, string>>

	const entry = searchIndex?.get(song.id)
	if (entry) {
		if (entry.searchableText === undefined || entry.fieldTexts === undefined) {
			const lookup = searchIndex ? indexLookupCache.get(searchIndex) : undefined
			const built = buildSongSearchFields(song, entry.effectiveBooks, lookup)
			entry.searchableText = built.searchableText
			entry.fieldTexts = built.fieldTexts
		}
		searchableText = entry.searchableText
		fieldTexts = entry.fieldTexts
	} else {
		const lookup = context ? buildSearchLookup([song], context) : undefined
		const built = buildSongSearchFields(song, undefined, lookup)
		searchableText = built.searchableText
		fieldTexts = built.fieldTexts
	}

	for (const token of tokens) {
		const target = token.field ? (fieldTexts[token.field] ?? '') : searchableText
		if (!target) return false
		const matched = token.variants.some((variant) => matchesSearchToken(target, variant))
		if (!matched) {
			return false
		}
	}
	return true
}
