import { describe, expect, it } from 'vitest'
import type { Song } from '../../../src/types/song'
import { findExistingSongForPublicDomainResult } from '../../../src/utils/public-domain-dedup'

function makeSong(partial: Partial<Song> & { id: number; title: string }): Song {
	return {
		files: [],
		...partial,
	} as unknown as Song
}

describe('public-domain-dedup', () => {
	const library: Song[] = [
		makeSong({
			id: 1,
			title: 'Moonlight Sonata',
			externalIds: { imslp: 'Piano_Sonata_No.14,_Op.27_No.2_(Beethoven,_Ludwig_van)' },
		}),
		makeSong({
			id: 2,
			title: 'BWV 846 Prelude',
			referenceAudioLinks: [
				{
					id: 'ref-1',
					url: 'https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1234/',
					provider: 'url',
				},
			],
		}),
	]

	it('matches an existing song by canonical externalIds (case-insensitive)', () => {
		const match = findExistingSongForPublicDomainResult(
			{
				source: 'imslp',
				externalId: 'piano_sonata_no.14,_op.27_no.2_(beethoven,_ludwig_van)',
				sourceUrl: 'https://imslp.org/wiki/Other',
			},
			library,
		)
		expect(match?.id).toBe(1)
	})

	it('falls back to matching normalized referenceAudioLinks URL', () => {
		const match = findExistingSongForPublicDomainResult(
			{
				source: 'mutopia',
				externalId: '1234',
				sourceUrl: 'http://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1234',
			},
			library,
		)
		expect(match?.id).toBe(2)
	})

	it('returns null when neither externalId nor sourceUrl matches', () => {
		const match = findExistingSongForPublicDomainResult(
			{
				source: 'imslp',
				externalId: 'Nocturne_Op.9_No.2_(Chopin)',
				sourceUrl: 'https://imslp.org/wiki/Nocturne_Op.9_No.2_(Chopin)',
			},
			library,
		)
		expect(match).toBeNull()
	})
})
