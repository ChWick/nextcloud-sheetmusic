import type { Book, Bookmark, Song } from '../types/song'

function formatNamedEntities<T>(
	items?: T[] | null,
	getName: (item: T) => string = (item: any) => item?.name ?? '',
	fallback = '—',
): string {
	if (!items || items.length === 0) return fallback
	const names = items.map(getName).filter(Boolean)
	return names.length > 0 ? names.join(', ') : fallback
}

export function formatComposers(song: Song, fallback = '—'): string {
	return formatNamedEntities(song.composers, c => c.name, fallback)
}

export function formatBookWithNumber(book: Book): string {
	const num = book.songNumber?.trim()
	return num ? `${book.title} (${num})` : book.title
}

export function formatBooks(song: Song, fallback = '—'): string {
	return formatNamedEntities(song.books, b => formatBookWithNumber(b), fallback)
}

export function getSongBookNumbers(song: Song): Record<number, string> {
	const map: Record<number, string> = {}
	for (const book of song.books ?? []) {
		if (book.songNumber && book.songNumber.trim() !== '') {
			map[book.id] = book.songNumber.trim()
		}
	}
	return map
}

/**
 * Returns the song's own books plus any books from songs in the same relation cluster(s)
 * (without duplicating books already assigned directly to the song).
 *
 * @param song Target song
 * @param songsById Lookup map of library songs by ID
 */
export function getEffectiveBooks(song: Song, songsById?: Map<number, Song>): Book[] {
	const own = song.books ?? []
	const clusters = song.clusterIds ?? []
	if (clusters.length === 0 || !songsById) {
		return own
	}
	const clusterSet = new Set(clusters)
	const seenBooks = new Set(own.map(b => b.id))
	const merged = [...own]
	for (const candidate of songsById.values()) {
		if (candidate.id === song.id) continue
		if (!(candidate.clusterIds ?? []).some(cid => clusterSet.has(cid))) continue
		for (const cb of candidate.books ?? []) {
			if (!seenBooks.has(cb.id)) {
				merged.push(cb)
				seenBooks.add(cb.id)
			}
		}
	}
	return merged
}

/**
 * Returns the song's number for a specific book (or its primary book number if bookId is omitted),
 * falling back to book numbers from songs in the same relation cluster(s) if songsById is provided.
 *
 * @param song Target song
 * @param bookId Optional book ID to look up
 * @param songsById Optional lookup map of library songs by ID
 */
export function getSongNumberForBook(
	song: Song,
	bookId?: number | null,
	songsById?: Map<number, Song>,
): string {
	const books = getEffectiveBooks(song, songsById)
	if (bookId) {
		const matched = books.find(b => b.id === bookId)
		return matched?.songNumber?.trim() ?? ''
	}
	for (const b of books) {
		if (b.songNumber && b.songNumber.trim() !== '') {
			return b.songNumber.trim()
		}
	}
	return song.songNumber?.trim() ?? ''
}

/**
 * Returns all formatted book+number labels for a song (including book numbers from related cluster songs).
 *
 * @param song Target song
 * @param songsById Optional lookup map of library songs by ID
 * @param fallback Fallback string when no books are present
 */
export function formatEffectiveBooks(song: Song, songsById?: Map<number, Song>, fallback = '—'): string {
	const books = getEffectiveBooks(song, songsById)
	return formatNamedEntities(books, b => formatBookWithNumber(b), fallback)
}

/**
 * Resolves all songs sharing at least one relation cluster with `song`.
 *
 * @param song Target song
 * @param allSongs Full library song list
 */
export function getSongFamily(song: Song, allSongs: Song[]): {
	others: Song[]
	all: Song[]
} {
	const songClusters = song.clusterIds ?? []
	if (songClusters.length === 0) {
		return { others: [], all: [] }
	}
	const clusterSet = new Set(songClusters)
	const members = allSongs
		.filter(s => s.id === song.id || (s.clusterIds ?? []).some(cid => clusterSet.has(cid)))
		.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true }))

	if (members.length <= 1) {
		return { others: [], all: [] }
	}

	return {
		others: members.filter(s => s.id !== song.id),
		all: members,
	}
}

/**
 * Returns a short classification badge for a song (Source Type → Collection → Genre).
 *
 * @param song Target song
 */
export function getSongTypeBadge(song: Song): string {
	const sourceType = song.sourceTypes?.[0]?.name?.trim()
	if (sourceType) return sourceType
	const collection = song.collections?.[0]?.name?.trim()
	if (collection) return collection
	const genre = song.genres?.[0]?.name?.trim()
	if (genre) return genre
	return ''
}

export function formatCollections(song: Song, fallback = '—'): string {
	return formatNamedEntities(song.collections, c => c.name, fallback)
}

export function formatArtists(song: Song, fallback = '—'): string {
	return formatNamedEntities(song.artists, a => a.name, fallback)
}

export function formatGenres(song: Song, fallback = '—'): string {
	return formatNamedEntities(song.genres, g => g.name, fallback)
}

export function formatKeys(song: Song, fallback = '—'): string {
	return formatNamedEntities(song.keys, k => k.name, fallback)
}

export function formatCustomGroups(song: Song, fallback = '—'): string {
	return formatNamedEntities(song.customGroups, cg => cg.name, fallback)
}

export function formatYears(song: Song, fallback = '—'): string {
	return formatNamedEntities(song.years, y => y.name, fallback)
}

export function formatSignatures(song: Song, fallback = '—'): string {
	return formatNamedEntities(song.signatures, s => s.name, fallback)
}

export function formatSourceTypes(song: Song, fallback = '—'): string {
	return formatNamedEntities(song.sourceTypes, st => st.name, fallback)
}

export function formatInstruments(song: Song, fallback = '—'): string {
	return formatNamedEntities(song.voices, i => i.name, fallback)
}

export function formatArrangers(song: Song, fallback = '—'): string {
	return formatNamedEntities(song.arrangers, a => a.name, fallback)
}

export function formatDuration(seconds?: number | null, fallback = '—'): string {
	if (!seconds || seconds <= 0) return fallback
	const mins = Math.floor(seconds / 60)
	const secs = seconds % 60
	return `${mins}:${secs.toString().padStart(2, '0')}`
}

export function splitDurationHms(seconds?: number | null): { hours: number, minutes: number, seconds: number } {
	if (!seconds || seconds <= 0) return { hours: 0, minutes: 0, seconds: 0 }
	const total = Math.round(seconds)
	return {
		hours: Math.floor(total / 3600),
		minutes: Math.floor((total % 3600) / 60),
		seconds: total % 60,
	}
}

export function formatDurationHms(seconds?: number | null, fallback = '—'): string {
	if (!seconds || seconds <= 0) return fallback
	const { hours, minutes, seconds: secs } = splitDurationHms(seconds)
	return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
}

export function formatStars(stars?: number | null, fallback = '—'): string {
	if (!stars || stars <= 0) return fallback
	return '★'.repeat(Math.min(5, stars)) + '☆'.repeat(Math.max(0, 5 - stars))
}

export function formatDifficulty(difficulty?: number | null, fallback = '—'): string {
	if (!difficulty || difficulty <= 0) return fallback
	return `${difficulty}/5`
}

export function formatDateTimestamp(timestamp?: number | null, fallback = '—'): string {
	if (!timestamp || timestamp <= 0) return fallback
	try {
		const ms = timestamp < 100000000000 ? timestamp * 1000 : timestamp
		return new Date(ms).toLocaleString(undefined, {
			year: 'numeric',
			month: 'short',
			day: 'numeric',
			hour: '2-digit',
			minute: '2-digit',
		})
	} catch {
		return fallback
	}
}

export function formatLocaleDateTime(seconds?: number | null, fallback = ''): string {
	if (!seconds) return fallback
	return new Date(seconds * 1000).toLocaleString()
}

export function formatBookmarkLabel(bm: Pick<Bookmark, 'name' | 'pageNum' | 'endPage'>): string {
	if (bm.endPage && bm.endPage > bm.pageNum) {
		return `${bm.name} (pp. ${bm.pageNum}–${bm.endPage})`
	}
	return `${bm.name} (p. ${bm.pageNum})`
}

export type SortKey = 'title' | 'composer' | 'book' | 'collection' | 'artist' | 'genre' | 'key' | 'customGroup' | 'year' | 'signature' | 'sourceType' | 'instrument' | 'arranger' | 'opus' | 'catalogNumber' | 'songNumber' | 'stars' | 'difficulty' | 'duration' | 'keywords' | 'custom' | 'custom2' | 'lastModified' | 'dateCreated'
export type SortOrder = 'asc' | 'desc'

const NUMERIC_SORT_KEYS = new Set<SortKey>(['lastModified', 'dateCreated', 'stars', 'difficulty', 'duration'])

const ENTITY_FORMATTERS: Partial<Record<SortKey, (song: Song) => string>> = {
	composer: a => formatComposers(a, ''),
	book: a => formatBooks(a, ''),
	collection: a => formatCollections(a, ''),
	artist: a => formatArtists(a, ''),
	genre: a => formatGenres(a, ''),
	key: a => formatKeys(a, ''),
	customGroup: a => formatCustomGroups(a, ''),
	year: a => formatYears(a, ''),
	signature: a => formatSignatures(a, ''),
	sourceType: a => formatSourceTypes(a, ''),
	instrument: a => formatInstruments(a, ''),
	arranger: a => formatArrangers(a, ''),
}

const SORT_COLLATOR = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true })

export function sortSongs(
	songs: Song[],
	sortKey: SortKey,
	sortOrder: SortOrder,
	activeBookId?: number | null,
): Song[] {
	if (songs.length <= 1) {
		return [...songs]
	}

	const dir = sortOrder === 'asc' ? 1 : -1

	if (NUMERIC_SORT_KEYS.has(sortKey)) {
		const decorated = songs.map((song) => ({
			song,
			key: ((song as any)[sortKey] as number | undefined) ?? 0,
		}))
		decorated.sort((a, b) => (a.key - b.key) * dir)
		return decorated.map((d) => d.song)
	}

	if (sortKey === 'songNumber') {
		const songsById = new Map(songs.map(s => [s.id, s]))
		const decorated = songs.map((song) => ({
			song,
			key: getSongNumberForBook(song, activeBookId, songsById),
		}))
		decorated.sort((a, b) => {
			if (a.key === '' && b.key !== '') return 1
			if (b.key === '' && a.key !== '') return -1
			return SORT_COLLATOR.compare(a.key, b.key) * dir
		})
		return decorated.map((d) => d.song)
	}

	const formatter = ENTITY_FORMATTERS[sortKey]
	const decorated = songs.map((song) => ({
		song,
		key: formatter ? formatter(song) : String((song as any)[sortKey] ?? ''),
	}))
	decorated.sort((a, b) => SORT_COLLATOR.compare(a.key, b.key) * dir)
	return decorated.map((d) => d.song)
}
