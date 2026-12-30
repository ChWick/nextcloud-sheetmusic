/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Real, zero-mock end-to-end tests against a live Nextcloud instance
 * (no page.route() API mocks). Run with:
 *   NC_BASE_URL=http://localhost npx playwright test tests/e2e/structured-keys-and-editor.live.spec.ts --project=chromium
 */

import { expect, test, type Page } from '@playwright/test'

const NC_BASE_URL = process.env.NC_BASE_URL || 'http://localhost'
const NC_USER = process.env.NC_USER || 'admin'
const NC_PASS = process.env.NC_PASS || 'admin'

interface CreatedTestSong {
	libraryId: number
	songId: number
	title: string
}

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
	const libraries: Array<{ id: number, path?: string, canWrite?: boolean }> = libJson?.ocs?.data?.libraries ?? []
	const writable = libraries.filter((l) => l.canWrite !== false)
	expect(writable.length).toBeGreaterThan(0)

	const preferred = writable.find((l) => l.path === '/SheetMusicTest') ?? writable[0]
	return preferred.id
}

async function createRealTestSong(page: Page, libraryId: number, suffix: string): Promise<CreatedTestSong> {
	const title = `E2E Key Test ${suffix} ${Date.now()}`
	const headers = await getOcsHeaders(page)
	const resp = await page.request.post(`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/songs?format=json`, {
		headers,
		data: { libraryId, title },
	})
	expect(resp.ok()).toBe(true)
	const json = await resp.json()
	const songId = Number(json?.ocs?.data?.createdSongId)
	expect(songId).toBeGreaterThan(0)
	return { libraryId, songId, title }
}

async function deleteRealTestSong(page: Page, song: CreatedTestSong): Promise<void> {
	const headers = await getOcsHeaders(page)
	await page.request.delete(
		`${NC_BASE_URL}/ocs/v2.php/apps/sheetmusic/api/songs/${song.songId}?libraryId=${song.libraryId}&format=json`,
		{ headers },
	)
}

test.describe('Structured Musical Keys & Song Editor live E2E (no mocks)', () => {
	test.skip(!process.env.NC_BASE_URL, 'Set NC_BASE_URL (e.g. http://localhost) to run live Nextcloud E2E tests')

	test('persists structured main + secondary keys across reload, toggles notation live, and matches smart search', async ({ page }) => {
		const pageErrors: Error[] = []
		page.on('pageerror', (err) => pageErrors.push(err))

		await loginToNextcloud(page)
		await page.goto(`${NC_BASE_URL}/index.php/apps/sheetmusic/`)
		const libraryId = await discoverWritableLibraryId(page)
		const target = await createRealTestSong(page, libraryId, 'Structured')

		try {
			await page.goto(`${NC_BASE_URL}/index.php/apps/sheetmusic/#/library/${target.libraryId}/songs?song=${target.songId}`)
			const editBtn = page.locator('[data-test="song-hub-edit-button"]')
			await expect(editBtn).toBeVisible({ timeout: 20000 })
			await editBtn.click()

			// Verify streamlined Song Editor layout (Title input, Work section, Books section, MusicalKeyPicker)
			await expect(page.locator('#song-title-input')).toBeVisible({ timeout: 10000 })
			await expect(page.locator('[data-test="metadata-section-work"]')).toBeVisible()
			await expect(page.locator('[data-test="metadata-section-books"]')).toBeVisible()
			await expect(page.locator('[data-test="musical-key-picker"]')).toBeVisible()

			// Open MusicalKeyPicker popover
			await page.locator('[data-test="key-picker-trigger"]').click()
			const popover = page.locator('[data-test="key-picker-popover"]')
			await expect(popover).toBeVisible()

			// Select 1 flat -> verify SVG treble staff renders and church modes update
			await popover.locator('[data-test="key-sig--1"]').click()
			await expect(popover.locator('[data-test="key-signature-staff"]')).toBeVisible()
			await expect(popover.locator('[data-test="key-signature-desc"]')).toContainText('1 flat')
			await expect(popover.locator('[data-test="key-mode-dorian"]')).toHaveText('G Dorian')

			// Switch notation live to German, then back to English compact
			await popover.locator('[data-test="key-notation-german"]').click()
			await expect(popover.locator('[data-test="key-mode-dorian"]')).toHaveText('g-Dorisch')
			await popover.locator('[data-test="key-notation-english"]').click()
			await expect(popover.locator('[data-test="key-mode-dorian"]')).toHaveText('G Dorian')

			// Choose G Dorian as Main Key
			await popover.locator('[data-test="key-mode-dorian"]').click()
			await expect(popover).toBeHidden()
			await expect(page.locator('[data-test="main-key-display"]')).toHaveText('G Dorian')
			await expect(page.locator('[data-test="main-key-accidentals"]')).toHaveText('1♭')

			// Add optional Secondary Key: 3 sharps -> A major
			await page.locator('[data-test="add-secondary-key-btn"]').click()
			await expect(popover).toBeVisible()
			await popover.locator('[data-test="key-sig-3"]').click()
			await popover.locator('[data-test="key-mode-major"]').click()
			await expect(page.locator('[data-test="secondary-key-chip-0"]')).toContainText('A')

			// Clicking the secondary key opens the edit popover (does NOT swap with Main Key) and edits it to 2 sharps -> D major
			await page.locator('[data-test="edit-secondary-key-0"]').click()
			await expect(popover).toBeVisible()
			await expect(popover.locator('[data-test="key-signature-desc"]')).toContainText('3 sharps')
			await popover.locator('[data-test="key-sig-2"]').click()
			await popover.locator('[data-test="key-mode-major"]').click()
			await expect(page.locator('[data-test="main-key-display"]')).toHaveText('G Dorian')
			await expect(page.locator('[data-test="secondary-key-chip-0"]')).toContainText('D')

			// Save and Close -> persists to real oc_sheetmusic_song_keys table
			await page.getByRole('button', { name: 'Save and Close' }).click()
			await expect(editBtn).toBeVisible({ timeout: 15000 })

			// Full page reload to prove real database persistence (zero mocks)
			await page.reload({ waitUntil: 'networkidle' })
			await expect(editBtn).toBeVisible({ timeout: 20000 })

			// Verify SongViewerMetadata renders structured Main & Secondary keys + Play Tonic button
			await expect(page.locator('[data-test^="meta-chip-keys-"]').first()).toContainText('G Dorian')
			await expect(page.locator('[data-test^="meta-badge-keys-"]').first()).toHaveText('1♭')
			await expect(page.locator('[data-test^="meta-chip-keys-"]').nth(1)).toContainText('D')
			await expect(page.locator('[data-test^="meta-badge-keys-"]').nth(1)).toContainText('2♯')
			await expect(page.locator('[data-test^="meta-badge-keys-"]').nth(1)).toContainText('secondary')
			await expect(page.locator('[data-test="play-key-tonic-btn"]')).toBeVisible()

			// Verify smart search in Songs view matches church mode ("dorian")
			await page.goto(`${NC_BASE_URL}/index.php/apps/sheetmusic/#/library/${target.libraryId}/songs`)
			const searchInput = page.getByPlaceholder('Search title, composer, book, key, catalog…')
			await expect(searchInput).toBeVisible({ timeout: 15000 })
			await searchInput.fill('dorian')
			await expect(page.getByText(target.title).first()).toBeVisible({ timeout: 10000 })

			expect(pageErrors).toEqual([])
		} finally {
			await deleteRealTestSong(page, target)
		}
	})

	test('persists freeform custom keys via quick input and opens Work/Book add dialogs cleanly', async ({ page }) => {
		const pageErrors: Error[] = []
		page.on('pageerror', (err) => pageErrors.push(err))

		await loginToNextcloud(page)
		await page.goto(`${NC_BASE_URL}/index.php/apps/sheetmusic/`)
		const libraryId = await discoverWritableLibraryId(page)
		const target = await createRealTestSong(page, libraryId, 'Custom')

		try {
			await page.goto(`${NC_BASE_URL}/index.php/apps/sheetmusic/#/library/${target.libraryId}/songs?song=${target.songId}`)
			const editBtn = page.locator('[data-test="song-hub-edit-button"]')
			await expect(editBtn).toBeVisible({ timeout: 20000 })
			await editBtn.click()

			// Enter freeform custom key "Atonal" via quick input
			await page.locator('[data-test="key-picker-trigger"]').click()
			const popover = page.locator('[data-test="key-picker-popover"]')
			await expect(popover).toBeVisible()

			const quickInput = popover.locator('[data-test="key-picker-quick-input"] input, input[data-test="key-picker-quick-input"]').first()
			await quickInput.fill('Atonal')
			const applyBtn = popover.locator('[data-test="key-picker-quick-apply"]')
			await expect(applyBtn).toContainText('Atonal')
			await applyBtn.click()
			await expect(page.locator('[data-test="main-key-display"]')).toHaveText('Atonal')

			// Verify Work "+" dialog opens and closes cleanly
			await page.locator('[data-test="add-work-btn"]').click()
			await expect(page.locator('[data-test="add-work-dialog"]')).toBeVisible()
			await page.locator('[data-test="add-work-cancel-btn"]').click()
			await expect(page.locator('[data-test="add-work-dialog"]')).toBeHidden()

			// Verify Books "+" dialog opens and closes cleanly
			await page.locator('[data-test="add-book-btn"]').click()
			await expect(page.locator('[data-test="add-book-dialog"]')).toBeVisible()
			await page.locator('[data-test="add-book-cancel-btn"]').click()
			await expect(page.locator('[data-test="add-book-dialog"]')).toBeHidden()

			// Save and reload to verify custom key persistence in real DB
			await page.getByRole('button', { name: 'Save and Close' }).click()
			await expect(editBtn).toBeVisible({ timeout: 15000 })

			await page.reload({ waitUntil: 'networkidle' })
			await expect(page.locator('[data-test^="meta-chip-keys-"]').first()).toContainText('Atonal', { timeout: 15000 })

			expect(pageErrors).toEqual([])
		} finally {
			await deleteRealTestSong(page, target)
		}
	})
})
