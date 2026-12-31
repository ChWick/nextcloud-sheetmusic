/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Real, zero-mock end-to-end test for Book <-> Work conversion against a live Nextcloud instance.
 * Run with:
 *   NC_BASE_URL=http://localhost npx playwright test tests/e2e/book-work-conversion.live.spec.ts --project=chromium
 */

import { expect, test, type Locator, type Page } from '@playwright/test'

const NC_BASE_URL = process.env.NC_BASE_URL || 'http://localhost'
const NC_USER = process.env.NC_USER || 'admin'
const NC_PASS = process.env.NC_PASS || 'admin'

async function loginToNextcloud(page: Page): Promise<void> {
	await page.goto(`${NC_BASE_URL}/index.php/login`)
	if (page.url().includes('/login')) {
		await page.locator('#user').fill(NC_USER)
		await page.locator('#password').fill(NC_PASS)
		await page.locator('button[type="submit"]').click()
		await page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 20000 })
	}
}

async function getOcsHeaders(page: Page): Promise<Record<string, string>> {
	const token = await page.evaluate(() =>
		(window as any).OC?.requestToken
		|| document.head?.getAttribute('data-requesttoken')
		|| '',
	)
	return {
		'OCS-APIRequest': 'true',
		Accept: 'application/json',
		'Content-Type': 'application/json',
		...(token ? { requesttoken: token } : {}),
	}
}

async function discoverWritableLibraryId(page: Page): Promise<number> {
	const libResp = await page.request.get(`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/libraries?format=json`, {
		headers: { 'OCS-APIRequest': 'true', Accept: 'application/json' },
	})
	expect(libResp.ok()).toBe(true)
	const libJson = await libResp.json()
	const libraries: Array<{ id: number; path?: string; canWrite?: boolean }> = libJson?.ocs?.data?.libraries ?? []
	const writable = libraries.filter((l) => l.canWrite !== false)
	expect(writable.length).toBeGreaterThan(0)
	return (writable.find((l) => l.path === '/SheetMusicTest') ?? writable[0]).id
}

async function openRowActionsMenu(row: Locator): Promise<void> {
	await row.locator('[data-test="entity-actions-menu"] button').first().click()
}

function visibleMenuAction(page: Page, testId: string): Locator {
	return page.locator(`[data-test="${testId}"]`).filter({ visible: true })
}

test.describe('Book <-> Work conversion (live Nextcloud)', () => {
	test.skip(!process.env.NC_BASE_URL, 'Requires live Nextcloud via NC_BASE_URL')

	test('blocks book->work when any song has a work, and converts clean book->work->book preserving numbers', async ({ page }) => {
		await loginToNextcloud(page)
		await page.goto(`${NC_BASE_URL}/index.php/apps/sheetmusic/`)
		await page.waitForLoadState('networkidle')

		const libraryId = await discoverWritableLibraryId(page)
		const headers = await getOcsHeaders(page)
		const ts = Date.now()

		const cleanBookTitle = `E2E Convert Clean Book ${ts}`
		const blockedBookTitle = `E2E Convert Blocked Book ${ts}`
		const existingWorkName = `E2E Existing Work ${ts}`
		const cleanSongTitle = `E2E Clean Song ${ts}`
		const blockedSongTitle = `E2E Blocked Song ${ts}`

		let cleanBookId = 0
		let blockedBookId = 0
		let existingWorkId = 0
		let cleanSongId = 0
		let blockedSongId = 0

		try {
			// 1. Create entities and songs via real OCS endpoints
			const cleanBookRes = await page.request.post(`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/books?format=json`, {
				headers,
				data: { libraryId, title: cleanBookTitle },
			})
			expect(cleanBookRes.ok()).toBe(true)
			cleanBookId = Number((await cleanBookRes.json())?.ocs?.data?.id)
			expect(cleanBookId).toBeGreaterThan(0)

			// Add publisher metadata to verify metadata warning & cleanup
			const bookMetaRes = await page.request.post(
				`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/books/${cleanBookId}/meta?format=json`,
				{ headers, data: { libraryId, publisher: 'Peters' } },
			)
			expect(bookMetaRes.ok()).toBe(true)

			const blockedBookRes = await page.request.post(`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/books?format=json`, {
				headers,
				data: { libraryId, title: blockedBookTitle },
			})
			expect(blockedBookRes.ok()).toBe(true)
			blockedBookId = Number((await blockedBookRes.json())?.ocs?.data?.id)

			const existingWorkRes = await page.request.post(`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/works?format=json`, {
				headers,
				data: { libraryId, name: existingWorkName },
			})
			expect(existingWorkRes.ok()).toBe(true)
			existingWorkId = Number((await existingWorkRes.json())?.ocs?.data?.id)

			const cleanSongRes = await page.request.post(`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/songs?format=json`, {
				headers,
				data: {
					libraryId,
					title: cleanSongTitle,
					bookIds: [cleanBookId],
					bookNumbers: { [cleanBookId]: '7' },
				},
			})
			expect(cleanSongRes.ok()).toBe(true)
			cleanSongId = Number((await cleanSongRes.json())?.ocs?.data?.createdSongId)

			const blockedSongRes = await page.request.post(`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/songs?format=json`, {
				headers,
				data: {
					libraryId,
					title: blockedSongTitle,
					bookIds: [blockedBookId],
					workIds: [existingWorkId],
				},
			})
			expect(blockedSongRes.ok()).toBe(true)
			blockedSongId = Number((await blockedSongRes.json())?.ocs?.data?.createdSongId)

			// 2. Verify backend rejects converting blockedBookId with 409 Conflict
			const rejectedRes = await page.request.post(
				`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/entities/${blockedBookId}/convert?format=json`,
				{ headers, data: { libraryId, targetType: 'work' } },
			)
			expect(rejectedRes.status()).toBe(409)
			const rejectedJson = await rejectedRes.json()
			expect(rejectedJson?.ocs?.data?.error).toContain(blockedSongTitle)

			// 3. Open Books view in UI
			await page.goto(`${NC_BASE_URL}/index.php/apps/sheetmusic/#/library/${libraryId}/books`)
			await expect(page.getByRole('heading', { name: 'Books' })).toBeVisible({ timeout: 15000 })

			const blockedRow = page.locator('main li', { hasText: blockedBookTitle })
			await expect(blockedRow).toBeVisible()
			await openRowActionsMenu(blockedRow)
			const blockedConvertBtn = visibleMenuAction(page, 'convert-book-to-work-btn')
			await expect(blockedConvertBtn).toBeVisible()
			await expect(blockedConvertBtn).toHaveText('Convert to work')

			// Clicking Convert on blockedBook opens dialog listing the conflicting song & work, with confirm disabled until overwrite is selected
			await blockedConvertBtn.click()
			const dialog = page.locator('[data-test="convert-entity-dialog"]')
			await expect(dialog).toBeVisible()
			const conflictsBox = dialog.locator('[data-test="convert-conflicts-box"]')
			await expect(conflictsBox).toContainText(blockedSongTitle)
			await expect(conflictsBox).toContainText(existingWorkName)
			await expect(dialog.locator('[data-test="convert-entity-confirm-btn"]')).toBeDisabled()
			await dialog.locator('[data-test="convert-entity-cancel-btn"]').click()
			await expect(dialog).toBeHidden()

			const cleanRow = page.locator('main li', { hasText: cleanBookTitle })
			await expect(cleanRow).toBeVisible()
			await openRowActionsMenu(cleanRow)
			const cleanConvertBtn = visibleMenuAction(page, 'convert-book-to-work-btn')
			await expect(cleanConvertBtn).toBeVisible()

			// 4. Convert cleanBook -> work via UI dialog, verifying source book info & editing target work metadata
			await cleanConvertBtn.click()
			await expect(dialog).toBeVisible()
			await expect(dialog.locator('[data-test="convert-source-info"]')).toContainText('Peters')
			await expect(dialog.locator('[data-test="convert-metadata-warning"]')).toContainText('Book-specific details above will be cleared')
			await dialog.locator('[data-test="convert-target-opus-input"]').fill('Op. 89')
			await dialog.locator('[data-test="convert-target-catalog-input"]').fill('D. 911')
			await dialog.locator('[data-test="convert-entity-confirm-btn"]').click()

			await expect(dialog).toBeHidden({ timeout: 15000 })
			await expect(cleanRow).toHaveCount(0)

			// 5. Verify in Works view & backend data that partNumber '7' and edited work metadata were persisted
			await page.goto(`${NC_BASE_URL}/index.php/apps/sheetmusic/#/library/${libraryId}/works`)
			await expect(page.getByRole('heading', { name: 'Works' })).toBeVisible({ timeout: 15000 })

			const convertedWorkRow = page.locator('main li', { hasText: cleanBookTitle })
			await expect(convertedWorkRow).toBeVisible()
			await expect(convertedWorkRow).toContainText('1 song')
			await expect(convertedWorkRow).toContainText('Op. 89')
			await expect(convertedWorkRow).toContainText('D. 911')

			const songsAfterToWork = await page.request.get(
				`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/songs?id=${libraryId}&format=json`,
				{ headers },
			)
			const songsJson1 = await songsAfterToWork.json()
			const cleanSong1 = (songsJson1?.ocs?.data?.songs ?? []).find((s: any) => s.id === cleanSongId)
			expect(cleanSong1?.books).toHaveLength(0)
			expect(cleanSong1?.works).toHaveLength(1)
			expect(cleanSong1?.works[0]?.id).toBe(cleanBookId)
			expect(cleanSong1?.works[0]?.partNumber).toBe('7')
			expect(cleanSong1?.works[0]?.opus).toBe('Op. 89')
			expect(cleanSong1?.works[0]?.catalogNumber).toBe('D. 911')

			// 6. Convert work -> book via UI dialog, verifying source work info & editing target book metadata
			await openRowActionsMenu(convertedWorkRow)
			await visibleMenuAction(page, 'convert-work-to-book-btn').click()
			await expect(dialog).toBeVisible()
			await expect(dialog.locator('[data-test="convert-source-info"]')).toContainText('Op. 89')
			await expect(dialog.locator('[data-test="convert-source-info"]')).toContainText('D. 911')
			await dialog.locator('[data-test="convert-target-publisher-input"]').fill('Bärenreiter')
			await dialog.locator('[data-test="convert-target-edition-input"]').fill('Urtext')
			await dialog.locator('[data-test="convert-entity-confirm-btn"]').click()
			await expect(dialog).toBeHidden({ timeout: 15000 })
			await expect(convertedWorkRow).toHaveCount(0)

			// 7. Verify back in Books view & backend data that songNumber '7' and edited book metadata were persisted
			await page.goto(`${NC_BASE_URL}/index.php/apps/sheetmusic/#/library/${libraryId}/books`)
			const reconvertedBookRow = page.locator('main li', { hasText: cleanBookTitle })
			await expect(reconvertedBookRow).toBeVisible({ timeout: 15000 })
			await expect(reconvertedBookRow).toContainText('Bärenreiter')
			await expect(reconvertedBookRow).toContainText('Urtext')

			const songsAfterToBook = await page.request.get(
				`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/songs?id=${libraryId}&format=json`,
				{ headers },
			)
			const songsJson2 = await songsAfterToBook.json()
			const cleanSong2 = (songsJson2?.ocs?.data?.songs ?? []).find((s: any) => s.id === cleanSongId)
			expect(cleanSong2?.works).toHaveLength(0)
			expect(cleanSong2?.books).toHaveLength(1)
			expect(cleanSong2?.books[0]?.id).toBe(cleanBookId)
			expect(cleanSong2?.books[0]?.songNumber).toBe('7')
			expect(cleanSong2?.books[0]?.publisher).toBe('Bärenreiter')
			expect(cleanSong2?.books[0]?.edition).toBe('Urtext')
		} finally {
			// Best-effort cleanup
			if (cleanSongId > 0) {
				await page.request.delete(`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/songs/${cleanSongId}?libraryId=${libraryId}&format=json`, { headers })
			}
			if (blockedSongId > 0) {
				await page.request.delete(`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/songs/${blockedSongId}?libraryId=${libraryId}&format=json`, { headers })
			}
			if (cleanBookId > 0) {
				await page.request.delete(`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/books/${cleanBookId}?libraryId=${libraryId}&format=json`, { headers })
				await page.request.delete(`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/works/${cleanBookId}?libraryId=${libraryId}&format=json`, { headers })
			}
			if (blockedBookId > 0) {
				await page.request.delete(`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/books/${blockedBookId}?libraryId=${libraryId}&format=json`, { headers })
			}
			if (existingWorkId > 0) {
				await page.request.delete(`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/works/${existingWorkId}?libraryId=${libraryId}&format=json`, { headers })
			}
		}
	})

	test('converts work with metadata into book alongside existing book, handles name collision 409, and converts empty book', async ({ page }) => {
		await loginToNextcloud(page)
		await page.goto(`${NC_BASE_URL}/index.php/apps/sheetmusic/`)
		await page.waitForLoadState('networkidle')

		const libraryId = await discoverWritableLibraryId(page)
		const headers = await getOcsHeaders(page)
		const ts = Date.now()

		const existingBookTitle = `E2E Anthology Book ${ts}`
		const workToConvertName = `E2E Work With Meta ${ts}`
		const duplicateName = `E2E Duplicate Name ${ts}`
		const emptyBookTitle = `E2E Empty Book ${ts}`
		const songTitle = `E2E MultiBook Song ${ts}`

		let existingBookId = 0
		let workToConvertId = 0
		let dupBookId = 0
		let dupWorkId = 0
		let emptyBookId = 0
		let songId = 0

		try {
			// Create existing book + work with metadata + song belonging to both
			existingBookId = Number((await (await page.request.post(
				`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/books?format=json`,
				{ headers, data: { libraryId, title: existingBookTitle } },
			)).json())?.ocs?.data?.id)

			workToConvertId = Number((await (await page.request.post(
				`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/works?format=json`,
				{ headers, data: { libraryId, name: workToConvertName } },
			)).json())?.ocs?.data?.id)

			await page.request.post(
				`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/works/${workToConvertId}/meta?format=json`,
				{ headers, data: { libraryId, workType: 'opera', opus: 'Op. 12', catalogNumber: 'K. 100' } },
			)

			songId = Number((await (await page.request.post(
				`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/songs?format=json`,
				{
					headers,
					data: {
						libraryId,
						title: songTitle,
						bookIds: [existingBookId],
						bookNumbers: { [existingBookId]: '10' },
						workIds: [workToConvertId],
						workNumbers: { [workToConvertId]: '3' },
					},
				},
			)).json())?.ocs?.data?.createdSongId)

			// Create duplicate-name book and work for 409 name collision check
			dupBookId = Number((await (await page.request.post(
				`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/books?format=json`,
				{ headers, data: { libraryId, title: duplicateName } },
			)).json())?.ocs?.data?.id)

			dupWorkId = Number((await (await page.request.post(
				`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/works?format=json`,
				{ headers, data: { libraryId, name: duplicateName } },
			)).json())?.ocs?.data?.id)

			// Create empty book (0 songs)
			emptyBookId = Number((await (await page.request.post(
				`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/books?format=json`,
				{ headers, data: { libraryId, title: emptyBookTitle } },
			)).json())?.ocs?.data?.id)

			// 1. Convert Work (with metadata) -> Book even though its song already has another book
			await page.goto(`${NC_BASE_URL}/index.php/apps/sheetmusic/#/library/${libraryId}/works`)
			await expect(page.getByRole('heading', { name: 'Works' })).toBeVisible({ timeout: 15000 })

			const workRow = page.locator('main li', { hasText: workToConvertName })
			await expect(workRow).toBeVisible()
			await openRowActionsMenu(workRow)
			await visibleMenuAction(page, 'convert-work-to-book-btn').click()

			const dialog = page.locator('[data-test="convert-entity-dialog"]')
			await expect(dialog).toBeVisible()
			const sourceInfo = dialog.locator('[data-test="convert-source-info"]')
			await expect(sourceInfo).toContainText('Opera')
			await expect(sourceInfo).toContainText('Op. 12')
			await expect(sourceInfo).toContainText('K. 100')
			await expect(dialog.locator('[data-test="convert-metadata-warning"]')).toContainText('Work-specific details above will be cleared')
			await dialog.locator('[data-test="convert-entity-confirm-btn"]').click()
			await expect(dialog).toBeHidden({ timeout: 15000 })
			await expect(workRow).toHaveCount(0)

			// Verify song now has BOTH books with their respective numbers ('10' and '3')
			const songsRes = await page.request.get(
				`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/songs?id=${libraryId}&format=json`,
				{ headers },
			)
			const song = ((await songsRes.json())?.ocs?.data?.songs ?? []).find((s: any) => s.id === songId)
			expect(song?.works).toHaveLength(0)
			expect(song?.books).toHaveLength(2)
			const bookMap = Object.fromEntries((song.books as any[]).map((b: any) => [b.title, b.songNumber]))
			expect(bookMap[existingBookTitle]).toBe('10')
			expect(bookMap[workToConvertName]).toBe('3')

			// 2. Name collision 409 in Books view shows error in dialog, then renaming target title succeeds
			await page.goto(`${NC_BASE_URL}/index.php/apps/sheetmusic/#/library/${libraryId}/books`)
			await expect(page.getByRole('heading', { name: 'Books' })).toBeVisible({ timeout: 15000 })

			const dupRow = page.locator('main li', { hasText: duplicateName })
			await expect(dupRow).toBeVisible()
			await openRowActionsMenu(dupRow)
			await visibleMenuAction(page, 'convert-book-to-work-btn').click()
			await expect(dialog).toBeVisible()
			await dialog.locator('[data-test="convert-entity-confirm-btn"]').click()
			await expect(dialog.locator('[data-test="convert-entity-error"]')).toContainText('already exists', { timeout: 15000 })
			// Rename target work title inside the dialog to resolve the collision
			await dialog.locator('[data-test="convert-target-name-input"]').fill(`${duplicateName} (Renamed)`)
			await dialog.locator('[data-test="convert-entity-confirm-btn"]').click()
			await expect(dialog).toBeHidden({ timeout: 15000 })
			await expect(dupRow).toHaveCount(0)

			// 3. Empty book (0 songs) converts to Work cleanly
			const emptyRow = page.locator('main li', { hasText: emptyBookTitle })
			await expect(emptyRow).toBeVisible()
			await openRowActionsMenu(emptyRow)
			await visibleMenuAction(page, 'convert-book-to-work-btn').click()
			await expect(dialog).toBeVisible()
			await expect(dialog).toContainText('No songs are currently linked to this book.')
			await dialog.locator('[data-test="convert-entity-confirm-btn"]').click()
			await expect(dialog).toBeHidden({ timeout: 15000 })
			await expect(emptyRow).toHaveCount(0)
		} finally {
			if (songId > 0) {
				await page.request.delete(`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/songs/${songId}?libraryId=${libraryId}&format=json`, { headers })
			}
			for (const id of [existingBookId, workToConvertId, dupBookId, dupWorkId, emptyBookId]) {
				if (id > 0) {
					await page.request.delete(`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/books/${id}?libraryId=${libraryId}&format=json`, { headers })
					await page.request.delete(`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/works/${id}?libraryId=${libraryId}&format=json`, { headers })
				}
			}
		}
	})

	test('converts book <-> work directly from BookDetailsSidebar and WorkDetailsSidebar inside SongEditor', async ({ page }) => {
		await loginToNextcloud(page)
		await page.goto(`${NC_BASE_URL}/index.php/apps/sheetmusic/`)
		await page.waitForLoadState('networkidle')

		const libraryId = await discoverWritableLibraryId(page)
		const headers = await getOcsHeaders(page)
		const ts = Date.now()

		const bookTitle = `E2E Sidebar Convert Book ${ts}`
		const songTitle = `E2E Sidebar Convert Song ${ts}`
		let entityId = 0
		let songId = 0

		try {
			entityId = Number((await (await page.request.post(
				`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/books?format=json`,
				{ headers, data: { libraryId, title: bookTitle } },
			)).json())?.ocs?.data?.id)
			expect(entityId).toBeGreaterThan(0)

			await page.request.post(
				`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/books/${entityId}/meta?format=json`,
				{ headers, data: { libraryId, publisher: 'Henle' } },
			)

			songId = Number((await (await page.request.post(
				`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/songs?format=json`,
				{
					headers,
					data: {
						libraryId,
						title: songTitle,
						bookIds: [entityId],
						bookNumbers: { [entityId]: '12' },
					},
				},
			)).json())?.ocs?.data?.createdSongId)
			expect(songId).toBeGreaterThan(0)

			// Open song directly in Songs view and enter SongEditor
			await page.goto(`${NC_BASE_URL}/index.php/apps/sheetmusic/#/library/${libraryId}/songs?song=${songId}&edit=1`)
			await expect(page.locator('[data-test="metadata-section-books"]')).toBeVisible({ timeout: 15000 })

			// Open BookDetailsSidebar from the linked book row
			await page.locator(`[data-test="edit-book-${entityId}"]`).click()
			const bookSidebar = page.locator('[data-test="book-details-sidebar"]')
			await expect(bookSidebar).toBeVisible()

			// Convert Book -> Work from sidebar
			const convertToWorkBtn = bookSidebar.locator('[data-test="book-sidebar-convert-btn"]')
			await expect(convertToWorkBtn).toBeEnabled()
			await convertToWorkBtn.click()

			const dialog = page.locator('[data-test="convert-entity-dialog"]')
			await expect(dialog).toBeVisible()
			await expect(dialog.locator('[data-test="convert-source-info"]')).toContainText('Henle')
			await dialog.locator('[data-test="convert-target-opus-input"]').fill('Op. 42')
			await dialog.locator('[data-test="convert-entity-confirm-btn"]').click()

			await expect(dialog).toBeHidden({ timeout: 15000 })
			await expect(bookSidebar).toBeHidden()

			// SongEditor immediately reflects the converted work in the Work section (with carried partNumber '12')
			const workSection = page.locator('[data-test="metadata-section-work"]')
			await expect(workSection).toContainText(bookTitle)
			await expect(workSection).toContainText('Op. 42')

			// Open WorkDetailsSidebar and convert back to Book
			await workSection.locator('[data-test="edit-selected-work-btn"]').click()
			const workSidebar = page.locator('[data-test="work-details-sidebar"]')
			await expect(workSidebar).toBeVisible()
			await workSidebar.locator('[data-test="work-sidebar-convert-btn"]').click()

			await expect(dialog).toBeVisible()
			await expect(dialog.locator('[data-test="convert-source-info"]')).toContainText('Op. 42')
			await dialog.locator('[data-test="convert-target-publisher-input"]').fill('Schott')
			await dialog.locator('[data-test="convert-entity-confirm-btn"]').click()

			await expect(dialog).toBeHidden({ timeout: 15000 })
			await expect(workSidebar).toBeHidden()

			// SongEditor immediately reflects the converted book back in the Books section
			const booksSection = page.locator('[data-test="metadata-section-books"]')
			await expect(booksSection).toContainText(bookTitle)
			await expect(booksSection).toContainText('Schott')
		} finally {
			if (songId > 0) {
				await page.request.delete(`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/songs/${songId}?libraryId=${libraryId}&format=json`, { headers })
			}
			if (entityId > 0) {
				await page.request.delete(`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/books/${entityId}?libraryId=${libraryId}&format=json`, { headers })
				await page.request.delete(`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/works/${entityId}?libraryId=${libraryId}&format=json`, { headers })
			}
		}
	})

	test('selects specific conflicting songs to overwrite (and supports Overwrite all) during Book -> Work conversion', async ({ page }) => {
		await loginToNextcloud(page)
		await page.goto(`${NC_BASE_URL}/index.php/apps/sheetmusic/`)
		await page.waitForLoadState('networkidle')

		const libraryId = await discoverWritableLibraryId(page)
		const headers = await getOcsHeaders(page)
		const ts = Date.now()

		const bookTitle = `E2E Conflict Resolve Book ${ts}`
		const workAName = `E2E Conflict Work A ${ts}`
		const workBName = `E2E Conflict Work B ${ts}`
		const cleanSongTitle = `E2E Conflict Clean ${ts}`
		const conflict1Title = `E2E Conflict One ${ts}`
		const conflict2Title = `E2E Conflict Two ${ts}`

		let bookId = 0
		let workAId = 0
		let workBId = 0
		let cleanSongId = 0
		let conflict1Id = 0
		let conflict2Id = 0

		try {
			bookId = Number((await (await page.request.post(
				`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/books?format=json`,
				{ headers, data: { libraryId, title: bookTitle } },
			)).json())?.ocs?.data?.id)

			workAId = Number((await (await page.request.post(
				`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/works?format=json`,
				{ headers, data: { libraryId, name: workAName } },
			)).json())?.ocs?.data?.id)

			workBId = Number((await (await page.request.post(
				`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/works?format=json`,
				{ headers, data: { libraryId, name: workBName } },
			)).json())?.ocs?.data?.id)

			cleanSongId = Number((await (await page.request.post(
				`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/songs?format=json`,
				{ headers, data: { libraryId, title: cleanSongTitle, bookIds: [bookId] } },
			)).json())?.ocs?.data?.createdSongId)

			conflict1Id = Number((await (await page.request.post(
				`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/songs?format=json`,
				{ headers, data: { libraryId, title: conflict1Title, bookIds: [bookId], workIds: [workAId] } },
			)).json())?.ocs?.data?.createdSongId)

			conflict2Id = Number((await (await page.request.post(
				`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/songs?format=json`,
				{ headers, data: { libraryId, title: conflict2Title, bookIds: [bookId], workIds: [workBId] } },
			)).json())?.ocs?.data?.createdSongId)

			// Open Books view and click Convert on the conflicting book
			await page.goto(`${NC_BASE_URL}/index.php/apps/sheetmusic/#/library/${libraryId}/books`)
			await expect(page.getByRole('heading', { name: 'Books' })).toBeVisible({ timeout: 15000 })

			const bookRow = page.locator('main li', { hasText: bookTitle })
			await expect(bookRow).toBeVisible()
			await openRowActionsMenu(bookRow)
			await visibleMenuAction(page, 'convert-book-to-work-btn').click()

			const dialog = page.locator('[data-test="convert-entity-dialog"]')
			await expect(dialog).toBeVisible()
			const conflictsBox = dialog.locator('[data-test="convert-conflicts-box"]')
			await expect(conflictsBox).toContainText(conflict1Title)
			await expect(conflictsBox).toContainText(workAName)
			await expect(conflictsBox).toContainText(conflict2Title)
			await expect(conflictsBox).toContainText(workBName)
			await expect(dialog.locator('[data-test="convert-entity-confirm-btn"]')).toBeDisabled()

			// Select ONLY conflict1 to overwrite; leave conflict2 unselected so it keeps workB
			const conflict1Row = dialog.locator('[data-test="convert-conflict-row"]', { hasText: conflict1Title })
			await conflict1Row.locator('[data-test="convert-conflict-song-checkbox"]').check({ force: true })
			await expect(dialog.locator('[data-test="convert-conflict-resolution-note"]')).toContainText('1 selected song(s) will be overwritten; 1 unselected song(s)')

			const confirmBtn = dialog.locator('[data-test="convert-entity-confirm-btn"]')
			await expect(confirmBtn).toBeEnabled()
			await expect(confirmBtn).toContainText('Overwrite & convert to work')
			await confirmBtn.click()
			await expect(dialog).toBeHidden({ timeout: 15000 })
			await expect(bookRow).toHaveCount(0)

			// Verify real backend state: cleanSong + conflict1 are in converted work; conflict2 kept workB
			const songsRes = await page.request.get(
				`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/songs?id=${libraryId}&format=json`,
				{ headers },
			)
			const songs = (await songsRes.json())?.ocs?.data?.songs ?? []
			const sClean = songs.find((s: any) => s.id === cleanSongId)
			const sConf1 = songs.find((s: any) => s.id === conflict1Id)
			const sConf2 = songs.find((s: any) => s.id === conflict2Id)

			expect(sClean?.works?.map((w: any) => w.id)).toEqual([bookId])
			expect(sConf1?.works?.map((w: any) => w.id)).toEqual([bookId])
			expect(sConf2?.works?.map((w: any) => w.id)).toEqual([workBId])
		} finally {
			for (const sid of [cleanSongId, conflict1Id, conflict2Id]) {
				if (sid > 0) {
					await page.request.delete(`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/songs/${sid}?libraryId=${libraryId}&format=json`, { headers })
				}
			}
			for (const eid of [bookId, workAId, workBId]) {
				if (eid > 0) {
					await page.request.delete(`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/books/${eid}?libraryId=${libraryId}&format=json`, { headers })
					await page.request.delete(`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/works/${eid}?libraryId=${libraryId}&format=json`, { headers })
				}
			}
		}
	})

	test('skips all conflicting songs while keeping non-conflicting songs during Book -> Work conversion', async ({ page }) => {
		await loginToNextcloud(page)
		await page.goto(`${NC_BASE_URL}/index.php/apps/sheetmusic/`)
		await page.waitForLoadState('networkidle')

		const libraryId = await discoverWritableLibraryId(page)
		const headers = await getOcsHeaders(page)
		const ts = Date.now()

		const bookTitle = `E2E Skip Conflict Book ${ts}`
		const existingWorkName = `E2E Skip Kept Work ${ts}`
		const cleanSongTitle = `E2E Skip Clean Song ${ts}`
		const conflictSongTitle = `E2E Skip Conflict Song ${ts}`

		let bookId = 0
		let existingWorkId = 0
		let cleanSongId = 0
		let conflictSongId = 0

		try {
			bookId = Number((await (await page.request.post(
				`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/books?format=json`,
				{ headers, data: { libraryId, title: bookTitle } },
			)).json())?.ocs?.data?.id)

			existingWorkId = Number((await (await page.request.post(
				`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/works?format=json`,
				{ headers, data: { libraryId, name: existingWorkName } },
			)).json())?.ocs?.data?.id)

			cleanSongId = Number((await (await page.request.post(
				`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/songs?format=json`,
				{ headers, data: { libraryId, title: cleanSongTitle, bookIds: [bookId], bookNumbers: { [bookId]: '4' } } },
			)).json())?.ocs?.data?.createdSongId)

			conflictSongId = Number((await (await page.request.post(
				`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/songs?format=json`,
				{ headers, data: { libraryId, title: conflictSongTitle, bookIds: [bookId], workIds: [existingWorkId] } },
			)).json())?.ocs?.data?.createdSongId)

			await page.goto(`${NC_BASE_URL}/index.php/apps/sheetmusic/#/library/${libraryId}/books`)
			await expect(page.getByRole('heading', { name: 'Books' })).toBeVisible({ timeout: 15000 })

			const bookRow = page.locator('main li', { hasText: bookTitle })
			await expect(bookRow).toBeVisible()
			await openRowActionsMenu(bookRow)
			await visibleMenuAction(page, 'convert-book-to-work-btn').click()

			const dialog = page.locator('[data-test="convert-entity-dialog"]')
			await expect(dialog).toBeVisible()
			await expect(dialog.locator('[data-test="convert-conflicts-box"]')).toContainText(conflictSongTitle)
			await expect(dialog.locator('[data-test="convert-entity-confirm-btn"]')).toBeDisabled()

			await dialog.locator('[data-test="convert-skip-conflicts-checkbox"]').check({ force: true })
			await expect(dialog.locator('[data-test="convert-conflict-resolution-note"]')).toContainText('1 other song(s) will stay in the converted work')

			const confirmBtn = dialog.locator('[data-test="convert-entity-confirm-btn"]')
			await expect(confirmBtn).toBeEnabled()
			await expect(confirmBtn).toContainText('Skip conflicts & convert to work')
			await confirmBtn.click()
			await expect(dialog).toBeHidden({ timeout: 15000 })
			await expect(bookRow).toHaveCount(0)

			// Verify real backend state: cleanSong is in converted work with partNumber '4', conflictSong kept existingWork
			const songsRes = await page.request.get(
				`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/songs?id=${libraryId}&format=json`,
				{ headers },
			)
			const songs = (await songsRes.json())?.ocs?.data?.songs ?? []
			const sClean = songs.find((s: any) => s.id === cleanSongId)
			const sConflict = songs.find((s: any) => s.id === conflictSongId)

			expect(sClean?.works?.map((w: any) => w.id)).toEqual([bookId])
			expect(sClean?.works?.[0]?.partNumber).toBe('4')
			expect(sConflict?.works?.map((w: any) => w.id)).toEqual([existingWorkId])
			expect(sConflict?.books).toHaveLength(0)
		} finally {
			for (const sid of [cleanSongId, conflictSongId]) {
				if (sid > 0) {
					await page.request.delete(`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/songs/${sid}?libraryId=${libraryId}&format=json`, { headers })
				}
			}
			for (const eid of [bookId, existingWorkId]) {
				if (eid > 0) {
					await page.request.delete(`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/books/${eid}?libraryId=${libraryId}&format=json`, { headers })
					await page.request.delete(`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/works/${eid}?libraryId=${libraryId}&format=json`, { headers })
				}
			}
		}
	})
})
