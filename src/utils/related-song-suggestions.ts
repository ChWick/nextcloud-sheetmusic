import type { Song } from '../types/song'
import { getEffectiveBooks, getSongFamily } from './song-formatter'

export interface RelatedSongSuggestion {
	song: Song
	score: number
	reason: string
}

const ARRANGEMENT_KEYWORDS = /\b(choralvorspiel|vorspiel|orgelchoral|begleitsatz|satz|überchor|ueberchor|intonation|arrangement|arr\.?|variation|variations|transposition|transpose|prelude|postlude|fantasie|fantasia|fugue|fuge|partita|toccata|medley|instrumental|piano|organ|orgel|choir|chor|satb|version|edition|setting)\b/i
const CATALOG_PATTERN = /\b(bwv|kv|k\.?|op\.?|woo|hob\.?|rv|hwv|twv|d\.?|s\.?|wq\.?)\s*\d+[a-z]?\b/gi
const KEY_SUFFIX_PATTERN = /\b(in\s+)?[a-gh](?:#|♯|b|♭|is|es)?\s*[-–]?\s*(major|minor|dur|moll|maj|min)\b/gi
const STOP_WORDS = new Set([
	'the', 'a', 'an', 'of', 'in', 'to', 'for', 'and', 'or', 'on', 'at', 'by', 'from',
	'der', 'die', 'das', 'den', 'dem', 'des', 'ein', 'eine', 'einen', 'und', 'oder', 'zu', 'zur', 'zum', 'vom', 'von', 'mit', 'ist', 'uns', 'unser',
	'le', 'la', 'les', 'de', 'du', 'des', 'et', 'en', 'un', 'une',
])

/**
 * Strips diacritics, punctuation, parentheticals, arrangement suffixes, and catalog/key markers
 * to recover the canonical base title of a piece or hymn.
 *
 * @param title Raw song title
 */
export function normalizeBaseTitle(title: string): string {
	let s = title
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()

	s = s.replace(/\([^)]*\)/g, ' ').replace(/\[[^\]]*\]/g, ' ')

	const dashSplit = s.split(/\s*[–—\-:/|]\s*/)
	if (dashSplit.length > 1 && dashSplit[0].trim().length >= 5) {
		const tail = dashSplit.slice(1).join(' ')
		if (ARRANGEMENT_KEYWORDS.test(tail) || CATALOG_PATTERN.test(tail) || KEY_SUFFIX_PATTERN.test(tail)) {
			s = dashSplit[0]
		}
	}

	s = s
		.replace(CATALOG_PATTERN, ' ')
		.replace(KEY_SUFFIX_PATTERN, ' ')
		.replace(/['’`´".,;!?]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()

	return s
}

function countTitleWords(normalized: string): number {
	return normalized === '' ? 0 : normalized.split(/\s+/).filter(Boolean).length
}

function extractSignificantWords(normalized: string): string[] {
	return normalized
		.split(/\s+/)
		.filter((w) => w.length >= 3 && !STOP_WORDS.has(w))
}

/**
 * Automatically suggests likely related songs for a song using shared hymnbook numbers,
 * base title similarity (>= 3 words), and catalog/opus matches.
 *
 * @param song Target song currently being viewed
 * @param allSongs Full library song list
 * @param maxResults Maximum number of suggestions to return
 */
export function suggestRelatedSongs(
	song: Song,
	allSongs: Song[],
	maxResults = 6,
): RelatedSongSuggestion[] {
	if (!song || allSongs.length <= 1) return []

	const songsById = new Map(allSongs.map((s) => [s.id, s]))
	const family = getSongFamily(song, allSongs)
	const existingClusterIds = new Set<number>([
		song.id,
		...family.all.map((s) => s.id),
	])

	const songBaseTitle = normalizeBaseTitle(song.title)
	const songWordCount = countTitleWords(songBaseTitle)
	const songWords = new Set(extractSignificantWords(songBaseTitle))
	const songBooks = getEffectiveBooks(song, songsById)
	const songBookKeys = new Map<string, string>()
	for (const b of songBooks) {
		const num = b.songNumber?.trim().toLowerCase()
		if (num) {
			songBookKeys.set(`${b.id}:${num}`, `${b.title} (${b.songNumber?.trim()})`)
		}
	}
	const songCatalog = song.catalogNumber?.trim().toLowerCase() ?? ''
	const songOpus = song.opus?.trim().toLowerCase() ?? ''

	const results: RelatedSongSuggestion[] = []

	for (const candidate of allSongs) {
		if (existingClusterIds.has(candidate.id)) continue

		let score = 0
		let reason = ''

		// 1. Exact shared Book + Number match
		const candBooks = getEffectiveBooks(candidate, songsById)
		for (const cb of candBooks) {
			const cNum = cb.songNumber?.trim().toLowerCase()
			if (!cNum) continue
			const matchLabel = songBookKeys.get(`${cb.id}:${cNum}`)
			if (matchLabel) {
				score += 100
				reason = `Same book entry: ${matchLabel}`
				break
			}
		}

		// 2. Normalized base title matching (require >= 3 words to avoid generic titles like "Adagio", "Finale", "Agnus Dei")
		const candBaseTitle = normalizeBaseTitle(candidate.title)
		const candWordCount = countTitleWords(candBaseTitle)
		if (songWordCount >= 3 && candWordCount >= 3) {
			if (songBaseTitle === candBaseTitle) {
				score += 80
				if (!reason) reason = 'Matching base title'
			} else if (candBaseTitle.includes(songBaseTitle) || songBaseTitle.includes(candBaseTitle)) {
				score += 60
				if (!reason) reason = 'Similar title'
			} else if (songWords.size > 0) {
				const candWords = extractSignificantWords(candBaseTitle)
				if (candWords.length > 0) {
					let overlap = 0
					for (const w of candWords) {
						if (songWords.has(w)) overlap++
					}
					const dice = (2 * overlap) / (songWords.size + candWords.length)
					if (overlap >= 3 && dice >= 0.6) {
						score += Math.round(dice * 55)
						if (!reason) reason = 'Similar title'
					}
				}
			}
		}

		// 3. Shared Catalog Number or Opus
		const candCatalog = candidate.catalogNumber?.trim().toLowerCase() ?? ''
		const candOpus = candidate.opus?.trim().toLowerCase() ?? ''
		if (songCatalog && candCatalog && songCatalog === candCatalog) {
			score += 55
			if (!reason) reason = `Same catalog (${song.catalogNumber})`
		} else if (songOpus && candOpus && songOpus === candOpus) {
			score += 50
			if (!reason) reason = `Same opus (${song.opus})`
		}

		if (score < 45) continue

		results.push({
			song: candidate,
			score,
			reason,
		})
	}

	return results
		.sort((a, b) => b.score - a.score || a.song.title.localeCompare(b.song.title, undefined, { sensitivity: 'base', numeric: true }))
		.slice(0, maxResults)
}
