import { describe, expect, it } from 'vitest'
import type { Song } from '../../../src/types/song'
import { buildSongGroupVisuals, getGroupAccentColor, groupSongsByCluster } from '../../../src/utils/song-group-visuals'

describe('song-group-visuals', () => {
	it('returns deterministic HSL accent colors per cluster ID', () => {
		const color1 = getGroupAccentColor('cluster-lobe')
		const color2 = getGroupAccentColor('cluster-lobe')
		expect(color1).toBe(color2)
		expect(color1).toMatch(/^hsl\(\d+ 65% 46%\)$/)
	})

	it('builds visual badges only for groups with at least 2 members', () => {
		const songs: Song[] = [
			{ id: 1, title: 'Lobe den Herren', clusterIds: ['c1'] },
			{ id: 2, title: 'Lobe den Herren – Bach', clusterIds: ['c1'] },
			{ id: 3, title: 'Orphan', clusterIds: ['c-single'] },
			{ id: 4, title: 'Standalone' },
		]

		const map = buildSongGroupVisuals(songs)
		expect(map.has(1)).toBe(true)
		expect(map.has(2)).toBe(true)
		expect(map.has(3)).toBe(false)
		expect(map.has(4)).toBe(false)

		const badge1 = map.get(1)![0]
		expect(badge1.memberCount).toBe(2)
		expect(badge1.peerTitles).toEqual(['Lobe den Herren – Bach'])
		expect(badge1.accentColor).toBe(map.get(2)![0].accentColor)
	})

	it('groups related songs adjacent to their first-encountered member while preserving sort order', () => {
		const songs: Song[] = [
			{ id: 1, title: 'Alpha', clusterIds: ['c1'] },
			{ id: 2, title: 'Bravo' },
			{ id: 3, title: 'Charlie', clusterIds: ['c2'] },
			{ id: 4, title: 'Delta', clusterIds: ['c1'] },
			{ id: 5, title: 'Echo', clusterIds: ['c2'] },
		]

		const grouped = groupSongsByCluster(songs)
		expect(grouped.map((s) => s.id)).toEqual([1, 4, 2, 3, 5])
	})
})
