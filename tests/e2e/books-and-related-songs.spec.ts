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
			keys: [keys[0]],
			files: [{ id: 1001, path: '/dav/files/admin/Noten/lobe-den-herren.pdf', category: 'score' }],
			parentSongId: null,
		},
		{
			id: 102,
			title: 'Lobe den Herren – Choralvorspiel (Bach)',
			books: [{ id: 12, title: 'Schübler-Choräle', songNumber: '6' }],
			composers: [composers[0]],
			collections: [collections[0]],
			keys: [keys[0]],
			catalogNumber: 'BWV 650',
			files: [{ id: 1002, path: '/dav/files/admin/Noten/bach-bwv650.pdf', category: 'score' }],
			parentSongId: 101,
		},
		{
			id: 103,
			title: 'Lobe den Herren – Orgelchoral (Pachelbel)',
			books: [],
			composers: [composers[1]],
			collections: [collections[0]],
			keys: [keys[0]],
			files: [{ id: 1003, path: '/dav/files/admin/Noten/pachelbel-lobe.pdf', category: 'score' }],
			parentSongId: null, // Unlinked so it appears as an automatic suggestion
		},
		{
			id: 104,
			title: 'Adagio',
			books: [],
			composers: [],
			collections: [],
			keys: [],
			files: [{ id: 1004, path: '/dav/files/admin/Noten/adagio1.pdf', category: 'score' }],
			parentSongId: null,
		},
		{
			id: 105,
			title: 'Adagio in D Minor',
			books: [],
			composers: [],
			collections: [],
			keys: [keys[1]],
			files: [{ id: 1005, path: '/dav/files/admin/Noten/adagio2.pdf', category: 'score' }],
			parentSongId: null,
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

	test('shows Parent/Child/Sibling badges, accepts magic-wand suggestion, and removes relation', async ({ page }) => {
		const libData = buildChurchLibraryData()
		await setupMockApi(page)

		const parentCalls: Array<{ songId: number, parentSongId: number | null }> = []
		await page.route(/\/api\/songs(\/\d+\/parent)?(\?|$)/, async (route) => {
			const req = route.request()
			if (req.method() === 'GET' && !req.url().includes('/annotations')) {
				return fulfillOcs(route, libData)
			}
			const parentMatch = req.url().match(/\/api\/songs\/(\d+)\/parent/)
			if (req.method() === 'POST' && parentMatch) {
				const targetId = Number(parentMatch[1])
				const body = req.postDataJSON()
				const nextParent = body?.parentSongId ? Number(body.parentSongId) : null
				parentCalls.push({ songId: targetId, parentSongId: nextParent })
				const target = libData.songs.find((s) => s.id === targetId)
				if (target) {
					target.parentSongId = nextParent
				}
				return fulfillOcs(route, libData)
			}
			return route.fallback()
		})

		// 1. Open parent song (Lobe den Herren): sees permanent Child (Bach) + automatic Suggestion (Pachelbel)
		await page.goto('/#/library/1/songs?song=101')
		const card = page.locator('[data-test="hub-related-songs-card"]')
		await expect(card).toBeVisible()
		await expect(page.locator('[data-test="hub-child-song-102"]')).toContainText('Child')
		await expect(page.locator('[data-test="hub-child-song-102"]')).toContainText('Lobe den Herren – Choralvorspiel (Bach)')

		// Suggestion for Pachelbel appears
		await expect(page.locator('[data-test="hub-suggestion-103"]')).toBeVisible()
		await expect(page.locator('[data-test="hub-suggestion-103"]')).toContainText('Lobe den Herren – Orgelchoral (Pachelbel)')

		// Accept suggestion -> becomes permanent Child
		await page.locator('[data-test="hub-accept-suggestion-103"]').click()
		await expect.poll(() => parentCalls.length).toBe(1)
		expect(parentCalls[0]).toEqual({ songId: 103, parentSongId: 101 })
		await expect(page.locator('[data-test="hub-child-song-103"]')).toContainText('Child')

		// Navigate to Bach child song -> sees Parent (Lobe den Herren) and Sibling (Pachelbel)
		await page.locator('[data-test="hub-child-song-102"] button').first().click()
		await expect(page.locator('[data-test="hub-parent-song-link"]')).toContainText('Parent')
		await expect(page.locator('[data-test="hub-sibling-song-103"]')).toContainText('Sibling')

		// Remove sibling relation
		await page.locator('[data-test="hub-remove-sibling-103"]').click()
		await expect.poll(() => parentCalls.length).toBe(2)
		expect(parentCalls[1]).toEqual({ songId: 103, parentSongId: null })

		// Short generic title "Adagio" must NOT suggest "Adagio in D Minor" (< 3 base words)
		await page.goto('/#/library/1/songs?song=104')
		await expect(page.locator('[data-test="hub-related-suggestions"]')).toHaveCount(0)
	})

	test('searches by book number when adding to setlist and switches parent/child version inline', async ({ page }) => {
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
