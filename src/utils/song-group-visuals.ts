import type { Song } from '../types/song'

export interface SongGroupBadge {
	clusterId: string
	accentColor: string
	tintColor: string
	memberCount: number
	peerTitles: string[]
	tooltip: string
}

const CURATED_HUES = [205, 152, 28, 276, 340, 178, 46, 232, 118, 10, 305, 192]

function hashString(input: string): number {
	let hash = 2166136261
	for (let i = 0; i < input.length; i++) {
		hash ^= input.charCodeAt(i)
		hash = Math.imul(hash, 16777619)
	}
	return hash >>> 0
}

/**
 * Returns a deterministic, theme-safe HSL accent color for a song group ID.
 *
 * @param clusterId Cluster UUID
 */
export function getGroupAccentColor(clusterId: string): string {
	const hue = CURATED_HUES[hashString(clusterId) % CURATED_HUES.length]
	return `hsl(${hue} 65% 46%)`
}

/**
 * Returns a subtle translucent tint derived from the group accent color.
 *
 * @param clusterId Cluster UUID
 */
export function getGroupTintColor(clusterId: string): string {
	const accent = getGroupAccentColor(clusterId)
	return `color-mix(in srgb, ${accent} 16%, transparent)`
}

/**
 * Builds visual badge metadata for every song belonging to at least one group (>= 2 members).
 *
 * @param allSongs Full list of songs in the library
 */
export function buildSongGroupVisuals(allSongs: Song[]): Map<number, SongGroupBadge[]> {
	const membersByCluster = new Map<string, Song[]>()
	for (const song of allSongs) {
		for (const cid of song.clusterIds ?? []) {
			if (!cid) continue
			const bucket = membersByCluster.get(cid)
			if (bucket) {
				bucket.push(song)
			} else {
				membersByCluster.set(cid, [song])
			}
		}
	}

	const result = new Map<number, SongGroupBadge[]>()
	for (const song of allSongs) {
		const badges: SongGroupBadge[] = []
		for (const cid of song.clusterIds ?? []) {
			const members = membersByCluster.get(cid)
			if (!members || members.length < 2) continue
			const peerTitles = members
				.filter((m) => m.id !== song.id)
				.map((m) => m.title)
				.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true }))
			badges.push({
				clusterId: cid,
				accentColor: getGroupAccentColor(cid),
				tintColor: getGroupTintColor(cid),
				memberCount: members.length,
				peerTitles,
				tooltip: peerTitles.length > 0
					? `Group (${members.length}): ${peerTitles.join(', ')}`
					: `Group (${members.length})`,
			})
		}
		if (badges.length > 0) {
			result.set(song.id, badges)
		}
	}

	return result
}

/**
 * Reorders an already-sorted song list so songs sharing a group appear adjacent to
 * the first-encountered member of that group, preserving relative sort order otherwise.
 *
 * @param sortedSongs Pre-sorted song list
 */
export function groupSongsByCluster(sortedSongs: Song[]): Song[] {
	const indicesByCluster = new Map<string, number[]>()
	for (let i = 0; i < sortedSongs.length; i++) {
		for (const cid of sortedSongs[i].clusterIds ?? []) {
			if (!cid) continue
			const bucket = indicesByCluster.get(cid)
			if (bucket) {
				bucket.push(i)
			} else {
				indicesByCluster.set(cid, [i])
			}
		}
	}

	const placed = new Set<number>()
	const out: Song[] = []

	for (let i = 0; i < sortedSongs.length; i++) {
		if (placed.has(i)) continue
		placed.add(i)
		const song = sortedSongs[i]
		out.push(song)

		for (const cid of song.clusterIds ?? []) {
			const peerIndices = indicesByCluster.get(cid)
			if (!peerIndices || peerIndices.length < 2) continue
			for (const peerIdx of peerIndices) {
				if (!placed.has(peerIdx)) {
					placed.add(peerIdx)
					out.push(sortedSongs[peerIdx])
				}
			}
		}
	}

	return out
}
