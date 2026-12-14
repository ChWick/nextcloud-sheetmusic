import type { PublicDomainSearchResult } from '../api/publicDomain'
import type { Song } from '../types/song'

function normalizeUrlForComparison(url: string): string {
	return url.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '')
}

/**
 * Find an existing library song that matches a public-domain search result,
 * checking canonical `song.externalIds` first and falling back to matching
 * `song.referenceAudioLinks` URLs (for works imported before `externalIds` existed).
 */
export function findExistingSongForPublicDomainResult(
	result: Pick<PublicDomainSearchResult, 'source' | 'externalId' | 'sourceUrl'>,
	existingSongs: Song[] | null | undefined,
): Song | null {
	if (!existingSongs || existingSongs.length === 0) return null

	const targetExternalId = result.externalId?.trim().toLowerCase() ?? ''
	const targetUrl = result.sourceUrl ? normalizeUrlForComparison(result.sourceUrl) : ''

	for (const song of existingSongs) {
		if (targetExternalId && song.externalIds) {
			const stored = song.externalIds[result.source]?.trim().toLowerCase()
			if (stored && stored === targetExternalId) {
				return song
			}
		}
		if (targetUrl && Array.isArray(song.referenceAudioLinks)) {
			for (const link of song.referenceAudioLinks) {
				if (link?.url && normalizeUrlForComparison(link.url) === targetUrl) {
					return song
				}
			}
		}
	}

	return null
}
