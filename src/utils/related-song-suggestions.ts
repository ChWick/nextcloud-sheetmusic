import type { Song } from '../types/song'
import { getEffectiveBooks, getSongFamily } from './song-formatter'

export type SuggestedRelationType = 'parent' | 'child' | 'sibling'

export interface RelatedSongSuggestion {
	song: Song
	relation: SuggestedRelationType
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

	// Strip parenthetical / bracketed annotations like "(Bach)", "(G-Dur)", "(BWV 650)"
	s = s.replace(/\([^)]*\)/g, ' ').replace(/\[[^\]]*\]/g, ' ')

	// Split off trailing arrangement / setting segments after dash/colon/slash if the left side is substantial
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

function computeArrangementSpecificity(song: Song): number {
	let score = 0
	if (ARRANGEMENT_KEYWORDS.test(song.title)) score += 3
	if (/[–—\-:(]/.test(song.title)) score += 1
	if (song.catalogNumber && song.catalogNumber.trim() !== '') score += 2
	if (song.opus && song.opus.trim() !== '') score += 2
	if ((song.composers?.length ?? 0) > 0) score += 1
	if ((song.collections?.length ?? 0) > 0) score += 1
	// Hymnbook entries are a strong signal of a canonical parent hymn
	const bookWithNumCount = (song.books ?? []).filter((b) => Boolean(b.songNumber?.trim())).length
	score -= bookWithNumCount * 2
	return score
}

function wouldCreateCycle(songId: number, proposedParentId: number, songsById: Map<number, Song>): boolean {
	if (songId === proposedParentId) return true
	let curr = songsById.get(proposedParentId)
	let hops = 0
	while (curr && hops < 25) {
		if (curr.id === songId) return true
		if (!curr.parentSongId) break
		curr = songsById.get(curr.parentSongId)
		hops++
	}
	return false
}

/**
 * Automatically suggests likely Parent, Child, or Sibling candidates for a song
 * using shared hymnbook numbers, base title similarity, and catalog/opus matches.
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
	const existingFamilyIds = new Set<number>([
		song.id,
		...(family.parent ? [family.parent.id] : []),
		...family.children.map((c) => c.id),
		...family.siblings.map((s) => s.id),
	])

	const childCountBySongId = new Map<number, number>()
	for (const s of allSongs) {
		if (s.parentSongId) {
			childCountBySongId.set(s.parentSongId, (childCountBySongId.get(s.parentSongId) ?? 0) + 1)
		}
	}

	const songBaseTitle = normalizeBaseTitle(song.title)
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
	const songSpecificity = computeArrangementSpecificity(song)
	const songHasChildren = (childCountBySongId.get(song.id) ?? 0) > 0

	const results: RelatedSongSuggestion[] = []

	for (const candidate of allSongs) {
		if (existingFamilyIds.has(candidate.id)) continue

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
		const songWordCount = countTitleWords(songBaseTitle)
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

		// Determine proposed relation role
		let relation: SuggestedRelationType
		const candHasChildren = (childCountBySongId.get(candidate.id) ?? 0) > 0

		if (song.parentSongId) {
			// Current song already has a parent -> unparented candidates become Siblings
			if (!candidate.parentSongId && !wouldCreateCycle(candidate.id, song.parentSongId, songsById)) {
				relation = 'sibling'
			} else if (!wouldCreateCycle(candidate.id, song.id, songsById)) {
				relation = 'child'
			} else {
				continue
			}
		} else if (candHasChildren && !wouldCreateCycle(song.id, candidate.id, songsById)) {
			relation = 'parent'
		} else if (songHasChildren && !candidate.parentSongId && !wouldCreateCycle(candidate.id, song.id, songsById)) {
			relation = 'child'
		} else {
			const candSpecificity = computeArrangementSpecificity(candidate)
			const preferCandidateAsParent = candSpecificity < songSpecificity
				|| (candSpecificity === songSpecificity && candidate.title.length < song.title.length)

			if (preferCandidateAsParent && !wouldCreateCycle(song.id, candidate.id, songsById)) {
				relation = 'parent'
			} else if (!candidate.parentSongId && !wouldCreateCycle(candidate.id, song.id, songsById)) {
				relation = 'child'
			} else if (!wouldCreateCycle(song.id, candidate.id, songsById)) {
				relation = 'parent'
			} else {
				continue
			}
		}

		results.push({
			song: candidate,
			relation,
			score,
			reason,
		})
	}

	return results
		.sort((a, b) => b.score - a.score || a.song.title.localeCompare(b.song.title, undefined, { sensitivity: 'base', numeric: true }))
		.slice(0, maxResults)
}
