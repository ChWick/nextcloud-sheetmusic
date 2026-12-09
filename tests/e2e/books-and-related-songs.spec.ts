import { expect, test } from '@playwright/test'
import { setupMockApi } from './helpers/mock-api'
import { fulfillOcs } from './helpers/ocs'

function buildChurchLibraryData() {
	const books = [
		{ id: 10, title: 'Schweizerisches Gotteslob' },
		{ id: 11, title: 'Deutsches Gotteslob' },
		{ id: 12, title: 'Schübler-Choräle' },
	]
	const composers = [
		{ id: 1, name: 'Johann Sebastian Bach' },
		{ id: 2, name: 'Johann Pachelbel' },
	]
	const collections = [
		{ id: 100, name: 'Choralvorspiele' },
	]
	const keys = [
		{ id: 3000, name: 'G Major' },
		{ id: 3001, name: 'D Major' },
	]

	const songs: any[] = [
		{
			id: 101,
			title: 'Lobe den Herren',
			books: [
				{ id: 10, title: 'Schweizerisches Gotteslob', songNumber: '201' },
				{ id: 11, title: 'Deutsches Gotteslob', songNumber: '392' },
			],
			composers: [],
			collections: [],
			sourceTypes: [{ id: 7001, type: 'Melodie', name: 'Melodie' }],
			keys: [keys[0]],
			files: [{ id: 1001, path: '/dav/files/admin/Noten/lobe-den-herren.pdf', category: 'score' }],
			clusterIds: ['cluster-lobe'],
		},
		{
			id: 102,
			title: 'Lobe den Herren – Choralvorspiel (Bach)',
			books: [{ id: 12, title: 'Schübler-Choräle', songNumber: '6' }],
			composers: [composers[0]],
			collections: [collections[0]],
			sourceTypes: [{ id: 7002, type: 'Choralvorspiel', name: 'Choralvorspiel' }],
			keys: [keys[0]],
			catalogNumber: 'BWV 650',
			files: [{ id: 1002, path: '/dav/files/admin/Noten/bach-bwv650.pdf', category: 'score' }],
			clusterIds: ['cluster-lobe'],
		},
		{
			id: 103,
			title: 'Lobe den Herren – Orgelchoral (Pachelbel)',
			books: [],
			composers: [composers[1]],
			collections: [collections[0]],
			sourceTypes: [{ id: 7003, type: 'Orgelchoral', name: 'Orgelchoral' }],
			keys: [keys[0]],
			files: [{ id: 1003, path: '/dav/files/admin/Noten/pachelbel-lobe.pdf', category: 'score' }],
			clusterIds: [],
		},
		{
			id: 104,
			title: 'Adagio',
			books: [],
			composers: [],
			collections: [],
			keys: [],
			files: [{ id: 1004, path: '/dav/files/admin/Noten/adagio1.pdf', category: 'score' }],
			clusterIds: [],
		},
		{
			id: 105,
			title: 'Adagio in D Minor',
			books: [],
			composers: [],
			collections: [],
			keys: [keys[1]],
			files: [{ id: 1005, path: '/dav/files/admin/Noten/adagio2.pdf', category: 'score' }],
			clusterIds: [],
		},
	]

	return {
		songs,
		books,
		composers,
		collections,
		artists: [],
		genres: [],
		keys,
		customGroups: [],
		years: [],
		signatures: [],
		sourceTypes: [],
		voices: [],
		arrangers: [],
	}
}

test.describe('Per-book song numbers, Related Songs, Setlist version switcher & A-Z preset', () => {
	test('edits per-book song numbers in Books group box and saves bookNumbers payload', async ({ page }) => {
		const libData = buildChurchLibraryData()
		await setupMockApi(page)

		let savedPayload: Record<string, any> | null = null
		await page.route(/\/api\/songs(\/\d+)?(\?|$)/, async (route) => {
			const req = route.request()
			if (req.method() === 'GET' && !req.url().includes('/annotations')) {
				return fulfillOcs(route, libData)
			}
			if (req.method() === 'POST' && /\/api\/songs\/101(\?|$)/.test(req.url())) {
				savedPayload = req.postDataJSON()
				const updatedBooks = (savedPayload?.bookIds ?? []).map((bid: number) => {
					const b = libData.books.find((x) => x.id === bid)
					return {
						id: bid,
						title: b?.title ?? `Book ${bid}`,
						songNumber: savedPayload?.bookNumbers?.[bid] ?? null,
					}
				})
				libData.songs[0].books = updatedBooks
				return fulfillOcs(route, libData)
			}
			return route.fallback()
		})

		await page.goto('/#/library/1/songs?song=101')
		await expect(page.getByText('Schweizerisches Gotteslob (201)')).toBeVisible()
		await expect(page.getByText('Deutsches Gotteslob (392)')).toBeVisible()

		// Open inline metadata editor
		await page.locator('[data-test="song-hub-edit-button"]').click()
		await expect(page.locator('[data-test="books-group-box"]')).toBeVisible()
		await expect(page.locator('[data-test="book-row-10"]')).toBeVisible()
		await expect(page.locator('[data-test="book-row-11"]')).toBeVisible()

		// Update number for Deutsches Gotteslob to 540
		const deInput = page.locator('#book-number-11')
		await deInput.fill('540')

		await page.getByRole('button', { name: 'Save and Close' }).dispatchEvent('click')

		await expect.poll(() => savedPayload).not.toBeNull()
		expect(savedPayload?.bookNumbers).toEqual({ 10: '201', 11: '540' })
		await expect(page.getByText('Deutsches Gotteslob (540)')).toBeVisible()
	})

	test('shows cluster songs with Source Type badges, accepts magic-wand suggestion, and removes relation', async ({ page }) => {
		const libData = buildChurchLibraryData()
		await setupMockApi(page)

		const relationCalls: Array<{ action: 'link' | 'unlink', songId: number, relatedSongId: number }> = []
		await page.route(/\/api\/songs(\/\d+\/relations(\/\d+)?)?(\?|$)/, async (route) => {
			const req = route.request()
			if (req.method() === 'GET' && !req.url().includes('/annotations')) {
				return fulfillOcs(route, libData)
			}
			const linkMatch = req.url().match(/\/api\/songs\/(\d+)\/relations(\?|$)/)
			if (req.method() === 'POST' && linkMatch) {
				const songId = Number(linkMatch[1])
				const relatedSongId = Number(req.postDataJSON()?.relatedSongId)
				relationCalls.push({ action: 'link', songId, relatedSongId })
				const songA = libData.songs.find((s) => s.id === songId)
				const songB = libData.songs.find((s) => s.id === relatedSongId)
				if (songA && songB) {
					const cid = songA.clusterIds[0] ?? 'cluster-new'
					if (!songA.clusterIds.includes(cid)) songA.clusterIds.push(cid)
					if (!songB.clusterIds.includes(cid)) songB.clusterIds.push(cid)
				}
				return fulfillOcs(route, libData)
			}
			const unlinkMatch = req.url().match(/\/api\/songs\/(\d+)\/relations\/(\d+)/)
			if (req.method() === 'DELETE' && unlinkMatch) {
				const songId = Number(unlinkMatch[1])
				const relatedSongId = Number(unlinkMatch[2])
				relationCalls.push({ action: 'unlink', songId, relatedSongId })
				const songB = libData.songs.find((s) => s.id === relatedSongId)
				if (songB) {
					songB.clusterIds = []
				}
				return fulfillOcs(route, libData)
			}
			return route.fallback()
		})

		await page.goto('/#/library/1/songs?song=101')
		await expect(page.locator('[data-test="hub-related-songs-card"]')).toBeVisible()
		await expect(page.locator('[data-test="hub-related-song-102"]')).toContainText('Choralvorspiel')

		await expect(page.locator('[data-test="hub-suggestion-103"]')).toBeVisible()
		await expect(page.locator('[data-test="hub-suggestion-103"]')).toContainText('Orgelchoral')

		await page.locator('[data-test="hub-accept-suggestion-103"]').click()
		await expect.poll(() => relationCalls.length).toBe(1)
		expect(relationCalls[0]).toEqual({ action: 'link', songId: 101, relatedSongId: 103 })
		await expect(page.locator('[data-test="hub-related-song-103"]')).toContainText('Orgelchoral')

		await page.locator('[data-test="hub-related-song-102"] button').first().click()
		await expect(page.locator('[data-test="song-file-preview-sidebar"]')).toBeVisible()
		await page.locator('[data-test="preview-open-song-btn"]').click()
		await expect(page.locator('[data-test="hub-related-song-101"]')).toContainText('Melodie')
		await expect(page.locator('[data-test="hub-related-song-103"]')).toContainText('Orgelchoral')

		await page.locator('[data-test="hub-related-song-103"] button').first().click()
		await expect(page.locator('[data-test="song-file-preview-sidebar"]')).toBeVisible()
		await page.getByRole('tab', { name: 'Cluster' }).click()
		await page.locator('[data-test="cluster-panel-unlink-btn"]').click()
		await expect.poll(() => relationCalls.length).toBe(2)
		expect(relationCalls[1]).toEqual({ action: 'unlink', songId: 102, relatedSongId: 103 })

		await page.goto('/#/library/1/songs?song=104')
		await expect(page.locator('[data-test="hub-related-suggestions"]')).toHaveCount(0)
	})

	test('searches by book number when adding to setlist and switches related song version inline', async ({ page }) => {
		const libData = buildChurchLibraryData()
		await setupMockApi(page)

		const setlist = {
			id: 50,
			libraryId: 1,
			name: 'Sunday Mass',
			itemCount: 1,
			items: [{ id: 501, setlistId: 50, songId: 101, songTitle: 'Lobe den Herren', duration: 180, position: 0 }],
		}
		let switchedSongId: number | null = null

		await page.route('**/api/songs*', async (route) => {
			if (route.request().method() === 'GET' && !route.request().url().includes('/annotations')) {
				return fulfillOcs(route, libData)
			}
			return route.fallback()
		})
		await page.route('**/api/libraries/*/setlists', (route) => fulfillOcs(route, [setlist]))
		await page.route('**/api/libraries/*/setlists/**', async (route) => {
			if (route.request().url().endsWith('/files')) {
				return fulfillOcs(route, [])
			}
			return fulfillOcs(route, setlist)
		})
		await page.route('**/api/setlists/50/items/501', async (route) => {
			const body = route.request().postDataJSON()
			switchedSongId = Number(body?.songId)
			const nextSong = libData.songs.find((s) => s.id === switchedSongId)
			setlist.items[0] = {
				...setlist.items[0],
				songId: switchedSongId,
				songTitle: nextSong?.title ?? '',
			}
			return fulfillOcs(route, setlist.items[0])
		})

		await page.goto('/#/library/1/setlists')
		await page.getByRole('button', { name: 'Sunday Mass' }).click()
		await expect(page.getByRole('heading', { name: 'Sunday Mass' })).toBeVisible()

		// Inline version switcher on Lobe den Herren row
		const versionPicker = page.locator('[data-test="setlist-item-version-picker"]')
		await expect(versionPicker).toBeVisible()
		await versionPicker.locator('button').first().click()
		await page.locator('[data-test="version-option-102"]').click()

		await expect.poll(() => switchedSongId).toBe(102)
		await expect(page.getByRole('button', { name: 'Lobe den Herren – Choralvorspiel (Bach)', exact: true })).toBeVisible()

		// Open Add to setlist dialog and search by book number "201"
		await page.getByRole('button', { name: 'Add Song / Bookmark' }).click()
		const searchInput = page.getByPlaceholder('Filter by title, book number (e.g. 201), or catalog…')
		await searchInput.fill('201')
		await expect(page.getByText('Lobe den Herren').first()).toBeVisible()
		await expect(page.getByText('Adagio')).toHaveCount(0)
	})
})
