/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { beforeEach, describe, expect, it } from 'vitest'
import type { Song } from '../../../src/types/song'
import {
	BUILT_IN_SMART_COLLECTIONS,
	countMatchingSmartCollection,
	extractFilterQuerySnapshot,
	filterBySmartCollection,
	loadLastOpenedMap,
	loadSmartCollections,
	matchesSmartCollection,
	recordSongOpened,
	saveSmartCollections,
	type SmartCollection,
} from '../../../src/utils/smart-collections'

const NOW = Date.UTC(2026, 5, 1)
const DAY = 24 * 60 * 60 * 1000

const sampleSongs: Song[] = [
	{
		id: 1,
		title: 'Symphony No. 5',
		stars: 5,
		difficulty: 4,
		dateCreated: Math.floor((NOW - 5 * DAY) / 1000),
		lastModified: Math.floor((NOW - 2 * DAY) / 1000),
		files: [{ id: 10, path: '/a.pdf' }],
		bookmarks: [{ id: 1, name: 'Mvt 1', pageNum: 1 }],
	} as any,
	{
		id: 2,
		title: 'Easy Minuet',
		stars: 3,
		difficulty: 1,
		dateCreated: Math.floor((NOW - 90 * DAY) / 1000),
		lastModified: Math.floor((NOW - 60 * DAY) / 1000),
		files: [],
		bookmarks: [],
	} as any,
	{
		id: 3,
		title: 'Requiem',
		stars: 4,
		difficulty: 3,
		dateCreated: Math.floor((NOW - 45 * DAY) / 1000),
		lastModified: Math.floor((NOW - 10 * DAY) / 1000),
		files: [{ id: 11, path: '/b.pdf' }],
	} as any,
]

describe('smart-collections', () => {
	beforeEach(() => {
		window.localStorage.clear()
	})

	it('evaluates built-in smart collections accurately', () => {
		const byId = (id: string) => BUILT_IN_SMART_COLLECTIONS.find((c) => c.id === id)!

		expect(filterBySmartCollection(sampleSongs, byId('builtin-top-rated'), NOW).map((s) => s.id)).toEqual([1, 3])
		expect(filterBySmartCollection(sampleSongs, byId('builtin-recently-added'), NOW).map((s) => s.id)).toEqual([1])
		expect(filterBySmartCollection(sampleSongs, byId('builtin-needs-practice'), NOW).map((s) => s.id)).toEqual([2])
		expect(filterBySmartCollection(sampleSongs, byId('builtin-missing-files'), NOW).map((s) => s.id)).toEqual([2])
	})

	it('supports AND (all) and OR (any) multi-rule evaluation', () => {
		const andCol: SmartCollection = {
			id: 'c1',
			name: 'Hard Top Rated',
			matchMode: 'all',
			rules: [
				{ type: 'rating-min', value: 4 },
				{ type: 'has-bookmarks' },
			],
		}
		expect(filterBySmartCollection(sampleSongs, andCol, NOW).map((s) => s.id)).toEqual([1])

		const orCol: SmartCollection = {
			id: 'c2',
			name: 'Easy or Bookmarked',
			matchMode: 'any',
			rules: [
				{ type: 'difficulty-max', value: 2 },
				{ type: 'has-bookmarks' },
			],
		}
		expect(filterBySmartCollection(sampleSongs, orCol, NOW).map((s) => s.id)).toEqual([1, 2])
		expect(matchesSmartCollection(sampleSongs[2], orCol, NOW)).toBe(false)
	})

	it('extracts filter query snapshots and persists per-library smart collections', () => {
		const snap = extractFilterQuerySnapshot({
			composers: '1,2',
			title: 'Symphony',
			smart: 'builtin-top-rated',
			song: '5',
		})
		expect(snap).toEqual({ composers: '1,2', title: 'Symphony' })

		const custom: SmartCollection = {
			id: 'preset-1',
			name: 'Beethoven Preset',
			matchMode: 'all',
			rules: [],
			filterQuery: snap,
		}
		saveSmartCollections(42, [...BUILT_IN_SMART_COLLECTIONS, custom])
		expect(loadSmartCollections(42)).toEqual([custom])
		expect(loadSmartCollections(99)).toEqual([])
	})

	it('uses real practice history for Not Practiced (30d) when lastPracticedBySongId is supplied', () => {
		const needsPractice = BUILT_IN_SMART_COLLECTIONS.find((c) => c.id === 'builtin-needs-practice')!
		const lastPracticedBySongId = new Map<number, number>([
			[1, NOW - 2 * DAY], // practiced 2 days ago -> excluded
			[2, NOW - 45 * DAY], // practiced 45 days ago -> included
			// song 3 never practiced -> included
		])
		const matched = filterBySmartCollection(sampleSongs, needsPractice, {
			nowMs: NOW,
			lastPracticedBySongId,
		})
		expect(matched.map((s) => s.id)).toEqual([2, 3])
	})

	it('evaluates entity rules (composer, genre, key, instrument)', () => {
		const richSongs: Song[] = [
			{
				id: 10,
				title: 'Sonata in C minor',
				composers: [{ id: 1, name: 'Ludwig van Beethoven' }],
				genres: [{ id: 1, name: 'Classical' }],
				keys: [{ id: 1, name: 'C minor' }],
				voices: [{ id: 1, name: 'Piano' }],
			} as any,
			{
				id: 11,
				title: 'Autumn Leaves',
				composers: [{ id: 2, name: 'Joseph Kosma' }],
				genres: [{ id: 2, name: 'Jazz' }],
				keys: [{ id: 2, name: 'G minor' }],
				voices: [{ id: 2, name: 'Saxophone' }],
			} as any,
		]

		const composerCol: SmartCollection = {
			id: 'e1',
			name: 'Beethoven',
			matchMode: 'all',
			rules: [{ type: 'composer-contains', value: 'beethoven' }],
		}
		expect(filterBySmartCollection(richSongs, composerCol, NOW).map((s) => s.id)).toEqual([10])

		const genreKeyCol: SmartCollection = {
			id: 'e2',
			name: 'Jazz in G',
			matchMode: 'all',
			rules: [
				{ type: 'genre-contains', value: 'jazz' },
				{ type: 'key-contains', value: 'g minor' },
				{ type: 'instrument-contains', value: 'sax' },
			],
		}
		expect(filterBySmartCollection(richSongs, genreKeyCol, NOW).map((s) => s.id)).toEqual([11])
	})

	it('evaluates Recently Opened (30d) using recorded song open timestamps', () => {
		const recentlyOpened = BUILT_IN_SMART_COLLECTIONS.find((c) => c.id === 'builtin-recently-opened')!
		expect(recentlyOpened).toBeDefined()

		recordSongOpened(7, 1, NOW - 5 * DAY)
		recordSongOpened(7, 2, NOW - 45 * DAY)
		const map = loadLastOpenedMap(7)

		const matched = filterBySmartCollection(sampleSongs, recentlyOpened, {
			nowMs: NOW,
			lastOpenedBySongId: map,
		})
		expect(matched.map((s) => s.id)).toEqual([1])
		expect(countMatchingSmartCollection(sampleSongs, recentlyOpened, {
			nowMs: NOW,
			lastOpenedBySongId: map,
		})).toBe(1)
		expect(countMatchingSmartCollection(sampleSongs, null)).toBe(sampleSongs.length)
	})
})
