import type { Book, Bookmark, Song } from '../types/song'
import { compareMusicalKeys, formatMusicalKey } from './musical-key'
import { compareTimeSignatures, formatTimeSignature } from './time-signature'
import { naturalCompare } from './string'
import { formatWorkWithPart, getEffectiveSongCatalogNumber, getEffectiveSongOpus } from './work-meta'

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
 * Builds a clusterId -> Song[] lookup map in O(N) so `getEffectiveBooks` and
 * `getSongNumberForBook` can resolve cluster peers in O(clusterSize) instead of O(N).
 *
 * @param songs List of songs
 */
export function buildClusterSongMap(songs: Iterable<Song>): Map<string, Song[]> {
	const map = new Map<string, Song[]>()
	for (const song of songs) {
		for (const cid of song.clusterIds ?? []) {
			if (!cid) continue
			const bucket = map.get(cid)
			if (bucket) {
				bucket.push(song)
			} else {
				map.set(cid, [song])
			}
		}
	}
	return map
}

/**
 * Returns the song's own books plus any books from songs in the same relation cluster(s)
 * (without duplicating books already assigned directly to the song).
 *
 * @param song Target song
 * @param songsById Lookup map of library songs by ID (fallback when `songsByCluster` is omitted)
 * @param songsByCluster Pre-indexed clusterId -> Song[] map for O(1) cluster peer lookup
 */
export function getEffectiveBooks(
	song: Song,
	songsById?: Map<number, Song>,
	songsByCluster?: Map<string, Song[]>,
): Book[] {
	const own = song.books ?? []
	const clusters = song.clusterIds ?? []
	if (clusters.length === 0 || (!songsByCluster && !songsById)) {
		return own
	}
	const seenBooks = new Set(own.map(b => b.id))
	const merged = [...own]

	if (songsByCluster) {
		const visitedPeers = new Set<number>([song.id])
		for (const cid of clusters) {
			const peers = songsByCluster.get(cid)
			if (!peers) continue
			for (const candidate of peers) {
				if (visitedPeers.has(candidate.id)) continue
				visitedPeers.add(candidate.id)
				for (const cb of candidate.books ?? []) {
					if (!seenBooks.has(cb.id)) {
						merged.push(cb)
						seenBooks.add(cb.id)
					}
				}
			}
		}
		return merged
	}

	const clusterSet = new Set(clusters)
	for (const candidate of songsById!.values()) {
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
 * falling back to book numbers from songs in the same relation cluster(s) if songsById or songsByCluster is provided.
 *
 * @param song Target song
 * @param bookId Optional book ID to look up
 * @param songsById Optional lookup map of library songs by ID
 * @param songsByCluster Optional pre-indexed clusterId -> Song[] map
 */
export function getSongNumberForBook(
	song: Song,
	bookId?: number | null,
	songsById?: Map<number, Song>,
	songsByCluster?: Map<string, Song[]>,
): string {
	const books = getEffectiveBooks(song, songsById, songsByCluster)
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
		.sort((a, b) => naturalCompare(a.title, b.title))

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
	const versionLabel = song.versionLabels?.[0]?.name?.trim()
	if (versionLabel) return versionLabel
	const tag = song.tags?.[0]?.name?.trim()
	if (tag) return tag
	const genre = song.genres?.[0]?.name?.trim()
	if (genre) return genre
	return ''
}

export function formatWorks(song: Song, fallback = '—'): string {
	return formatNamedEntities(song.works, w => formatWorkWithPart(w), fallback)
}

export function formatArtists(song: Song, fallback = '—'): string {
	return formatNamedEntities(song.artists, a => a.name, fallback)
}

export function formatGenres(song: Song, fallback = '—'): string {
	return formatNamedEntities(song.genres, g => g.name, fallback)
}

export function formatKeys(song: Song, fallback = '—'): string {
	return formatNamedEntities(song.keys, k => formatMusicalKey(k) || k.name, fallback)
}

export function formatTags(song: Song, fallback = '—'): string {
	return formatNamedEntities(song.tags, tg => tg.name, fallback)
}

export function formatYears(song: Song, fallback = '—'): string {
	return formatNamedEntities(song.years, y => y.name, fallback)
}

export function formatSignatures(song: Song, fallback = '—'): string {
	return formatNamedEntities(song.signatures, s => formatTimeSignature(s) || s.name, fallback)
}

export function formatVersionLabels(song: Song, fallback = '—'): string {
	return formatNamedEntities(song.versionLabels, vl => vl.name, fallback)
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

export type SortKey = 'title' | 'composer' | 'book' | 'work' | 'artist' | 'genre' | 'key' | 'tag' | 'year' | 'signature' | 'versionLabel' | 'instrument' | 'arranger' | 'opus' | 'catalogNumber' | 'songNumber' | 'stars' | 'difficulty' | 'duration' | 'keywords' | 'custom' | 'custom2' | 'lastModified' | 'dateCreated'
export type SortOrder = 'asc' | 'desc'

const NUMERIC_SORT_KEYS = new Set<SortKey>(['lastModified', 'dateCreated', 'stars', 'difficulty', 'duration'])

const ENTITY_FORMATTERS: Partial<Record<SortKey, (song: Song) => string>> = {
	composer: a => formatComposers(a, ''),
	book: a => formatBooks(a, ''),
	work: a => formatWorks(a, ''),
	artist: a => formatArtists(a, ''),
	genre: a => formatGenres(a, ''),
	key: a => formatKeys(a, ''),
	tag: a => formatTags(a, ''),
	year: a => formatYears(a, ''),
	signature: a => formatSignatures(a, ''),
	versionLabel: a => formatVersionLabels(a, ''),
	instrument: a => formatInstruments(a, ''),
	arranger: a => formatArrangers(a, ''),
}

export function sortSongs(
	songs: Song[],
	sortKey: SortKey,
	sortOrder: SortOrder,
	activeBookId?: number | null,
	activeWorkId?: number | null,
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
		const songsByCluster = buildClusterSongMap(songs)
		const decorated = songs.map((song) => ({
			song,
			key: getSongNumberForBook(song, activeBookId, undefined, songsByCluster),
		}))
		decorated.sort((a, b) => {
			if (a.key === '' && b.key !== '') return 1
			if (b.key === '' && a.key !== '') return -1
			return naturalCompare(a.key, b.key) * dir
		})
		return decorated.map((d) => d.song)
	}

	if (sortKey === 'work') {
		const decorated = songs.map((song) => {
			const works = song.works ?? []
			const primary = (activeWorkId ? works.find((w) => w.id === activeWorkId) : undefined) ?? works[0]
			return {
				song,
				workName: primary?.name?.trim() ?? '',
				partNumber: primary?.partNumber?.trim() ?? '',
			}
		})
		decorated.sort((a, b) => {
			if (a.workName === '' && b.workName !== '') return 1
			if (b.workName === '' && a.workName !== '') return -1
			const workCmp = naturalCompare(a.workName, b.workName)
			if (workCmp !== 0) return workCmp * dir
			if (a.partNumber !== '' && b.partNumber === '') return -1
			if (a.partNumber === '' && b.partNumber !== '') return 1
			const partCmp = naturalCompare(a.partNumber, b.partNumber)
			if (partCmp !== 0) return partCmp * dir
			return naturalCompare(a.song.title, b.song.title) * dir
		})
		return decorated.map((d) => d.song)
	}

	if (sortKey === 'key') {
		const decorated = songs.map((song) => ({
			song,
			primaryKey: song.keys?.[0] ?? null,
		}))
		decorated.sort((a, b) => {
			if (!a.primaryKey && b.primaryKey) return 1
			if (a.primaryKey && !b.primaryKey) return -1
			const keyCmp = compareMusicalKeys(a.primaryKey, b.primaryKey)
			if (keyCmp !== 0) return keyCmp * dir
			return naturalCompare(a.song.title, b.song.title) * dir
		})
		return decorated.map((d) => d.song)
	}

	if (sortKey === 'signature') {
		const decorated = songs.map((song) => ({
			song,
			primarySig: song.signatures?.[0] ?? null,
		}))
		decorated.sort((a, b) => {
			if (!a.primarySig && b.primarySig) return 1
			if (a.primarySig && !b.primarySig) return -1
			const sigCmp = compareTimeSignatures(a.primarySig, b.primarySig)
			if (sigCmp !== 0) return sigCmp * dir
			return naturalCompare(a.song.title, b.song.title) * dir
		})
		return decorated.map((d) => d.song)
	}

	if (sortKey === 'opus' || sortKey === 'catalogNumber') {
		const decorated = songs.map((song) => ({
			song,
			key: sortKey === 'opus' ? getEffectiveSongOpus(song) : getEffectiveSongCatalogNumber(song),
		}))
		decorated.sort((a, b) => {
			if (a.key === '' && b.key !== '') return 1
			if (b.key === '' && a.key !== '') return -1
			return naturalCompare(a.key, b.key) * dir
		})
		return decorated.map((d) => d.song)
	}

	const formatter = ENTITY_FORMATTERS[sortKey]
	const decorated = songs.map((song) => ({
		song,
		key: formatter ? formatter(song) : String((song as any)[sortKey] ?? ''),
	}))
	decorated.sort((a, b) => naturalCompare(a.key, b.key) * dir)
	return decorated.map((d) => d.song)
}
