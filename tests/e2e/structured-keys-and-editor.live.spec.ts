/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Real, zero-mock end-to-end tests against a live Nextcloud instance
 * (no page.route() API mocks). Run with:
 *   NC_BASE_URL=http://localhost npx playwright test tests/e2e/structured-keys-and-editor.live.spec.ts --project=chromium
 */

import { expect, test, type Locator, type Page } from '@playwright/test'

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

/**
 * Verifies real browser SVG geometry of the staff, vector treble clef, and accidentals:
 * - Zero <text> elements (no OS music font dependency)
 * - Clef is a non-collapsed vector <path> fully inside the SVG bounds
 * - Every accidental is a non-collapsed vector <path> inside the SVG bounds, strictly to the right of the clef and left-to-right ordered
 */
async function expectValidStaffGeometry(popover: Locator, expectedAccidentalCount: number): Promise<void> {
	const staff = popover.locator('[data-test="key-signature-staff"]')
	await expect(staff).toBeVisible()
	await expect(staff.locator('text')).toHaveCount(0)
	await expect(staff.locator('line')).toHaveCount(5)
	await expect(staff.locator('[data-test="key-signature-accidental"]')).toHaveCount(expectedAccidentalCount)

	const metrics = await staff.evaluate((svgEl) => {
		const svgRect = svgEl.getBoundingClientRect()
		const lineYs = Array.from(svgEl.querySelectorAll('line'))
			.map((el) => el.getBoundingClientRect().top)
			.sort((a, b) => a - b)
		const clefEl = svgEl.querySelector('[data-test="key-signature-clef"]')
		const clefRect = clefEl ? clefEl.getBoundingClientRect() : null
		const accRects = Array.from(svgEl.querySelectorAll('[data-test="key-signature-accidental"]'))
			.map((el) => el.getBoundingClientRect())
		return {
			svg: { left: svgRect.left, right: svgRect.right, top: svgRect.top, bottom: svgRect.bottom, width: svgRect.width, height: svgRect.height },
			topLineY: lineYs[0],
			bottomLineY: lineYs[lineYs.length - 1],
			clef: clefRect ? { left: clefRect.left, right: clefRect.right, top: clefRect.top, bottom: clefRect.bottom, width: clefRect.width, height: clefRect.height } : null,
			accidentals: accRects.map((r) => ({ left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height })),
		}
	})

	expect(metrics.clef).not.toBeNull()
	// Engraved treble clef must extend above the top staff line and below the bottom staff line, staying within the SVG viewBox
	expect(metrics.clef!.width).toBeGreaterThan(10)
	expect(metrics.clef!.height).toBeGreaterThan(32)
	expect(metrics.clef!.top).toBeLessThan(metrics.topLineY - 4)
	expect(metrics.clef!.bottom).toBeGreaterThan(metrics.bottomLineY + 4)
	expect(metrics.clef!.left).toBeGreaterThanOrEqual(metrics.svg.left - 1)
	expect(metrics.clef!.right).toBeLessThanOrEqual(metrics.svg.right + 1)
	expect(metrics.clef!.top).toBeGreaterThanOrEqual(metrics.svg.top - 1)
	expect(metrics.clef!.bottom).toBeLessThanOrEqual(metrics.svg.bottom + 1)

	expect(metrics.accidentals).toHaveLength(expectedAccidentalCount)
	for (let i = 0; i < metrics.accidentals.length; i++) {
		const acc = metrics.accidentals[i]
		expect(acc.width).toBeGreaterThan(4)
		expect(acc.height).toBeGreaterThan(10)
		expect(acc.left).toBeGreaterThan(metrics.clef!.right)
		expect(acc.right).toBeLessThanOrEqual(metrics.svg.right + 1)
		expect(acc.top).toBeGreaterThanOrEqual(metrics.svg.top - 1)
		expect(acc.bottom).toBeLessThanOrEqual(metrics.svg.bottom + 1)
		if (i > 0) {
			expect(acc.left).toBeGreaterThan(metrics.accidentals[i - 1].left)
		}
	}
}

/**
 * Verifies real WCAG contrast ratio (>= 4.0) on an active button once CSS transitions settle
 * (including while hovered/focused) so Nextcloud global button styles never wash out active text.
 */
async function expectReadableContrast(button: Locator): Promise<void> {
	await expect.poll(async () => button.evaluate((el) => {
		const parseRgb = (css: string): [number, number, number] => {
			const m = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(css)
			return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [0, 0, 0]
		}
		const relLum = ([r, g, b]: [number, number, number]): number => {
			const toLin = (c: number) => {
				const s = c / 255
				return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
			}
			return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b)
		}
		const cs = getComputedStyle(el)
		const l1 = relLum(parseRgb(cs.color))
		const l2 = relLum(parseRgb(cs.backgroundColor))
		return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
	}), { timeout: 2000 }).toBeGreaterThanOrEqual(4.0)
}

test.describe('Structured Musical Keys & Song Editor live E2E (no mocks)', () => {
	test.skip(!process.env.NC_BASE_URL, 'Set NC_BASE_URL (e.g. http://localhost) to run live Nextcloud E2E tests')

	test('verifies SVG clef/accidental geometry, button contrast, secondary key editing/promotion, DB reload, and smart search', async ({ page }) => {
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

			// Open MusicalKeyPicker popover and verify default 0-accidental vector clef geometry
			await page.locator('[data-test="key-picker-trigger"]').click()
			const popover = page.locator('[data-test="key-picker-popover"]')
			await expect(popover).toBeVisible()
			await expectValidStaffGeometry(popover, 0)

			// Verify layout order: rendered staff above mode presets above custom input, plus (?) NcPopover overlay staying inside viewport
			const keyStaffBox = await popover.locator('[data-test="key-signature-staff"]').boundingBox()
			const keyModeBox = await popover.locator('[data-test="key-mode-major"]').boundingBox()
			const keyInputBox = await popover.locator('[data-test="key-picker-quick-input"]').boundingBox()
			expect(keyStaffBox!.y).toBeLessThan(keyModeBox!.y)
			expect(keyModeBox!.y).toBeLessThan(keyInputBox!.y)
			await popover.locator('[data-test="key-picker-help-btn"]').click()
			const keyExamples = page.locator('[data-test="key-picker-examples"]')
			await expect(keyExamples).toBeVisible()
			const vp = page.viewportSize()!
			const keyExBox = await keyExamples.boundingBox()
			const keyPopAfterEx = await popover.boundingBox()
			expect(keyExBox!.y).toBeGreaterThanOrEqual(0)
			expect(keyExBox!.y + keyExBox!.height).toBeLessThanOrEqual(vp.height)
			expect(keyPopAfterEx!.y).toBeGreaterThanOrEqual(0)
			expect(keyPopAfterEx!.y + keyPopAfterEx!.height).toBeLessThanOrEqual(vp.height)
			await popover.locator('[data-test="key-picker-help-btn"]').click()
			await expect(keyExamples).toBeHidden()

			// Verify notation buttons stay single-line and all 8 sharp buttons fit inside popover without clipping
			const popBox = await popover.boundingBox()
			expect(popBox).not.toBeNull()
			for (const id of ['english', 'english_full', 'german']) {
				const btnBox = await popover.locator(`[data-test="key-notation-${id}"]`).boundingBox()
				expect(btnBox).not.toBeNull()
				expect(btnBox!.height).toBeLessThanOrEqual(34)
			}
			for (const acc of [0, 1, 2, 3, 4, 5, 6, 7, -1, -2, -3, -4, -5, -6, -7]) {
				const sigBox = await popover.locator(`[data-test="key-sig-${acc}"]`).boundingBox()
				expect(sigBox).not.toBeNull()
				expect(sigBox!.right ?? (sigBox!.x + sigBox!.width)).toBeLessThanOrEqual(popBox!.x + popBox!.width + 1)
			}

			// Select 3 sharps -> verify vector geometry & WCAG contrast while focused/hovered
			const sig3Sharp = popover.locator('[data-test="key-sig-3"]')
			await sig3Sharp.click()
			await expectValidStaffGeometry(popover, 3)
			await expectReadableContrast(sig3Sharp)

			// Select 4 flats -> verify flat vector geometry
			await popover.locator('[data-test="key-sig--4"]').click()
			await expectValidStaffGeometry(popover, 4)

			// Select 1 flat -> verify SVG staff, description, live German toggle, and pick G Dorian as Main Key
			const sig1Flat = popover.locator('[data-test="key-sig--1"]')
			await sig1Flat.click()
			await expectValidStaffGeometry(popover, 1)
			await expectReadableContrast(sig1Flat)
			await expect(popover.locator('[data-test="key-signature-desc"]')).toContainText('1 flat')
			await expect(popover.locator('[data-test="key-mode-dorian"]')).toHaveText('G Dorian')

			await popover.locator('[data-test="key-notation-german"]').click()
			await expect(popover.locator('[data-test="key-mode-dorian"]')).toHaveText('g-Dorisch')
			await popover.locator('[data-test="key-notation-english"]').click()
			await expect(popover.locator('[data-test="key-mode-dorian"]')).toHaveText('G Dorian')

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

			// Clicking the secondary key MUST open "Edit secondary key" (NOT swap with Main Key)
			await page.locator('[data-test="edit-secondary-key-0"]').click()
			await expect(popover).toBeVisible()
			await expect(popover).toContainText('Edit secondary key')
			await expect(popover.locator('[data-test="key-signature-desc"]')).toContainText('3 sharps')
			await expect(page.locator('[data-test="main-key-display"]')).toHaveText('G Dorian')

			// Edit secondary key in place to 2 sharps -> D major; Main Key remains G Dorian
			await popover.locator('[data-test="key-sig-2"]').click()
			await popover.locator('[data-test="key-mode-major"]').click()
			await expect(popover).toBeHidden()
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

			// Re-open Edit -> verify Main & Secondary key order is preserved (not reordered by catalog sort!)
			await editBtn.click()
			await expect(page.locator('[data-test="main-key-display"]')).toHaveText('G Dorian', { timeout: 10000 })
			await expect(page.locator('[data-test="secondary-key-chip-0"]')).toContainText('D')

			// Click secondary key -> explicitly promote via "Make main key" -> verify swap & reload persistence
			await page.locator('[data-test="edit-secondary-key-0"]').click()
			await expect(popover).toBeVisible()
			await popover.locator('[data-test="key-picker-promote-main"]').click()
			await expect(popover).toBeHidden()
			await expect(page.locator('[data-test="main-key-display"]')).toHaveText('D')
			await expect(page.locator('[data-test="secondary-key-chip-0"]')).toContainText('G Dorian')

			await page.getByRole('button', { name: 'Save and Close' }).click()
			await expect(editBtn).toBeVisible({ timeout: 15000 })
			await page.reload({ waitUntil: 'networkidle' })
			await expect(page.locator('[data-test^="meta-chip-keys-"]').first()).toContainText('D', { timeout: 15000 })
			await expect(page.locator('[data-test^="meta-chip-keys-"]').nth(1)).toContainText('G Dorian')

			// Verify smart search in Songs view still matches church mode ("dorian") on secondary key
			await page.goto(`${NC_BASE_URL}/index.php/apps/sheetmusic/#/library/${target.libraryId}/songs`)
			const searchInput = page.getByPlaceholder('Search title, composer, book, key, catalog…')
			await expect(searchInput).toBeVisible({ timeout: 15000 })
			await searchInput.fill('dorian')
			await expect(page.getByText(target.title).first()).toBeVisible({ timeout: 10000 })

			// Verify dedicated Keys sidebar view displays formatted keys with accidental badges and supports smart search
			await page.goto(`${NC_BASE_URL}/index.php/apps/sheetmusic/#/library/${target.libraryId}/keys`)
			const keysSearch = page.getByPlaceholder(/Search keys/i)
			await expect(keysSearch).toBeVisible({ timeout: 15000 })
			await keysSearch.fill('1b')
			await expect(page.getByRole('button', { name: /G Dorian/i }).first()).toBeVisible({ timeout: 10000 })
			await expect(page.locator('[data-test="entity-key-meta-badge"]').first()).toHaveText('1♭')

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

	test('verifies structured time signature SVG geometry, side-by-side alignment, secondary editing/promotion, DB reload, and Time Signatures view', async ({ page }) => {
		const pageErrors: Error[] = []
		page.on('pageerror', (err) => pageErrors.push(err))

		await loginToNextcloud(page)
		await page.goto(`${NC_BASE_URL}/index.php/apps/sheetmusic/`)
		const libraryId = await discoverWritableLibraryId(page)
		const target = await createRealTestSong(page, libraryId, 'TimeSig')

		try {
			await page.goto(`${NC_BASE_URL}/index.php/apps/sheetmusic/#/library/${target.libraryId}/songs?song=${target.songId}`)
			const editBtn = page.locator('[data-test="song-hub-edit-button"]')
			await expect(editBtn).toBeVisible({ timeout: 20000 })
			await editBtn.click()

			// Verify Key and Time Signature pickers align flush side-by-side (same top Y)
			const keyTrigger = page.locator('[data-test="key-picker-trigger"]')
			const sigTrigger = page.locator('[data-test="time-sig-picker-trigger"]')
			await expect(keyTrigger).toBeVisible({ timeout: 10000 })
			await expect(sigTrigger).toBeVisible()
			const keyBox = await keyTrigger.boundingBox()
			const sigBox = await sigTrigger.boundingBox()
			expect(keyBox).not.toBeNull()
			expect(sigBox).not.toBeNull()
			expect(Math.abs(keyBox!.y - sigBox!.y)).toBeLessThanOrEqual(2)

			// Open TimeSignaturePicker popover & verify engraved SVG staff + clef + digits geometry
			await sigTrigger.click()
			const popover = page.locator('[data-test="time-sig-picker-popover"]')
			await expect(popover).toBeVisible()

			const staff = popover.locator('[data-test="time-signature-staff"]')
			await expect(staff.locator('line')).toHaveCount(5)
			await expect(staff.locator('text')).toHaveCount(0)
			await expect(staff.locator('[data-test="time-signature-glyph"]')).toHaveCount(2) // default 4/4

			const metrics = await staff.evaluate((svgEl) => {
				const svgRect = svgEl.getBoundingClientRect()
				const clefRect = svgEl.querySelector('[data-test="time-signature-clef"]')!.getBoundingClientRect()
				const glyphRects = Array.from(svgEl.querySelectorAll('[data-test="time-signature-glyph"]'))
					.map((el) => el.getBoundingClientRect())
				return { svg: svgRect, clef: clefRect, glyphs: glyphRects }
			})
			expect(metrics.clef.width).toBeGreaterThan(10)
			expect(metrics.clef.height).toBeGreaterThan(32)
			for (const g of metrics.glyphs) {
				expect(g.width).toBeGreaterThan(4)
				expect(g.height).toBeGreaterThan(8)
				expect(g.left).toBeGreaterThan(metrics.clef.right)
				expect(g.top).toBeGreaterThanOrEqual(metrics.svg.top - 1)
				expect(g.bottom).toBeLessThanOrEqual(metrics.svg.bottom + 1)
			}

			// Verify layout order: rendered staff above preset buttons above custom input, plus (?) NcPopover overlay staying inside viewport
			const staffBox = await staff.boundingBox()
			const preset44Box = await popover.locator('[data-test="time-sig-preset-4/4"]').boundingBox()
			const inputBox = await popover.locator('[data-test="time-sig-quick-input"]').boundingBox()
			expect(staffBox!.y).toBeLessThan(preset44Box!.y)
			expect(preset44Box!.y).toBeLessThan(inputBox!.y)

			await popover.locator('[data-test="time-sig-help-btn"]').click()
			const sigExamples = page.locator('[data-test="time-sig-examples"]')
			await expect(sigExamples).toBeVisible()
			const sigVp = page.viewportSize()!
			const sigExBox = await sigExamples.boundingBox()
			const sigPopAfterEx = await popover.boundingBox()
			expect(sigExBox!.y).toBeGreaterThanOrEqual(0)
			expect(sigExBox!.y + sigExBox!.height).toBeLessThanOrEqual(sigVp.height)
			expect(sigPopAfterEx!.y).toBeGreaterThanOrEqual(0)
			expect(sigPopAfterEx!.y + sigPopAfterEx!.height).toBeLessThanOrEqual(sigVp.height)
			await popover.locator('[data-test="time-sig-help-btn"]').click()
			await expect(sigExamples).toBeHidden()

			// Select Main Time Signature: 6/8 (no "Compound" badge clutter)
			await popover.locator('[data-test="time-sig-preset-6/8"]').click()
			await expect(popover).toBeHidden()
			await expect(page.locator('[data-test="main-time-sig-display"]')).toHaveText('6/8')
			await expect(page.locator('[data-test="main-time-sig-badge"]')).toHaveCount(0)

			// Add Secondary Time Signature: Cut time (¢)
			await page.locator('[data-test="add-secondary-time-sig-btn"]').click()
			await expect(popover).toBeVisible()
			await popover.locator('[data-test="time-sig-preset-¢"]').click()
			await expect(page.locator('[data-test="secondary-time-sig-chip-0"]')).toContainText('¢')

			// Clicking secondary chip MUST open "Edit secondary time signature" (NOT swap with Main)
			await page.locator('[data-test="edit-secondary-time-sig-0"]').click()
			await expect(popover).toBeVisible()
			await expect(popover).toContainText('Edit secondary time signature')
			await expect(page.locator('[data-test="main-time-sig-display"]')).toHaveText('6/8')

			// Edit secondary chip in place to 3/4
			await popover.locator('[data-test="time-sig-preset-3/4"]').click()
			await expect(popover).toBeHidden()
			await expect(page.locator('[data-test="main-time-sig-display"]')).toHaveText('6/8')
			await expect(page.locator('[data-test="secondary-time-sig-chip-0"]')).toContainText('3/4')

			// Save and reload -> verify real oc_sheetmusic_song_signatures DB persistence
			await page.getByRole('button', { name: 'Save and Close' }).click()
			await expect(editBtn).toBeVisible({ timeout: 15000 })
			await page.reload({ waitUntil: 'networkidle' })
			await expect(editBtn).toBeVisible({ timeout: 20000 })

			await expect(page.locator('[data-test^="meta-chip-signatures-"]').first()).toContainText('6/8')
			await expect(page.locator('[data-test^="meta-chip-signatures-"]').first()).not.toContainText('Compound')
			await expect(page.locator('[data-test^="meta-chip-signatures-"]').nth(1)).toContainText('3/4')
			await expect(page.locator('[data-test^="meta-badge-signatures-"]').first()).toContainText('secondary')

			// Re-open Edit -> verify [6/8, 3/4] order preserved -> promote 3/4 to Main -> save & reload
			await editBtn.click()
			await expect(page.locator('[data-test="main-time-sig-display"]')).toHaveText('6/8', { timeout: 10000 })
			await expect(page.locator('[data-test="secondary-time-sig-chip-0"]')).toContainText('3/4')
			await page.locator('[data-test="edit-secondary-time-sig-0"]').click()
			await expect(popover).toBeVisible()
			await popover.locator('[data-test="time-sig-promote-main"]').click()
			await expect(popover).toBeHidden()
			await expect(page.locator('[data-test="main-time-sig-display"]')).toHaveText('3/4')
			await expect(page.locator('[data-test="secondary-time-sig-chip-0"]')).toContainText('6/8')

			await page.getByRole('button', { name: 'Save and Close' }).click()
			await expect(editBtn).toBeVisible({ timeout: 15000 })
			await page.reload({ waitUntil: 'networkidle' })
			await expect(page.locator('[data-test^="meta-chip-signatures-"]').first()).toContainText('3/4', { timeout: 15000 })
			await expect(page.locator('[data-test^="meta-chip-signatures-"]').nth(1)).toContainText('6/8')

			// Verify smart search ("waltz" / "compound") in Songs view and Time Signatures sidebar view
			await page.goto(`${NC_BASE_URL}/index.php/apps/sheetmusic/#/library/${target.libraryId}/songs`)
			const searchInput = page.getByPlaceholder('Search title, composer, book, key, catalog…')
			await expect(searchInput).toBeVisible({ timeout: 15000 })
			await searchInput.fill('waltz')
			await expect(page.getByText(target.title).first()).toBeVisible({ timeout: 10000 })

			await page.goto(`${NC_BASE_URL}/index.php/apps/sheetmusic/#/library/${target.libraryId}/signatures`)
			const sigSearch = page.getByPlaceholder(/Search time signatures/i)
			await expect(sigSearch).toBeVisible({ timeout: 15000 })
			await sigSearch.fill('compound')
			await expect(page.getByRole('button', { name: /6\/8/i }).first()).toBeVisible({ timeout: 10000 })
			await expect(page.getByRole('button', { name: /6\/8/i }).first()).not.toContainText('Compound')

			// Verify additive (3+2/8) and combined (3/2 + 2/2) engraved staff rendering, non-blank reopen input, and DB persistence
			await page.goto(`${NC_BASE_URL}/index.php/apps/sheetmusic/#/library/${target.libraryId}/songs?song=${target.songId}`)
			await expect(editBtn).toBeVisible({ timeout: 20000 })
			await editBtn.click()
			await expect(sigTrigger).toBeVisible({ timeout: 10000 })
			await sigTrigger.click()
			await expect(popover).toBeVisible()

			const sigQuickInput = popover.locator('[data-test="time-sig-quick-input"] input, input[data-test="time-sig-quick-input"]').first()
			await sigQuickInput.fill('3+2/8')
			await expect(staff.locator('text')).toHaveCount(0)
			await expect(staff.locator('[data-test="time-signature-glyph"]')).toHaveCount(4)
			await popover.locator('[data-test="time-sig-quick-apply"]').click()
			await expect(popover).toBeHidden()
			await expect(page.locator('[data-test="main-time-sig-display"]')).toHaveText('3+2/8')
			await expect(page.locator('[data-test="main-time-sig-badge"]')).toHaveText('Additive')

			// Reopen main 3+2/8 -> input must show "3+2/8" (not blank!) and engraved 4-glyph staff
			await sigTrigger.click()
			await expect(popover).toBeVisible()
			await expect(sigQuickInput).toHaveValue('3+2/8')
			await expect(staff.locator('text')).toHaveCount(0)
			await expect(staff.locator('[data-test="time-signature-glyph"]')).toHaveCount(4)

			// Edit secondary to combined meter 3/2 + 2/2 -> verify 5 engraved glyphs & non-blank reopen
			await page.locator('[data-test="edit-secondary-time-sig-0"]').click()
			await expect(popover).toBeVisible()
			await sigQuickInput.fill('3/2 + 2/2')
			await expect(staff.locator('text')).toHaveCount(0)
			await expect(staff.locator('[data-test="time-signature-glyph"]')).toHaveCount(5)
			await popover.locator('[data-test="time-sig-quick-apply"]').click()
			await expect(page.locator('[data-test="secondary-time-sig-chip-0"]')).toContainText('3/2 + 2/2')

			// Save, reload, reopen edit, and verify both 3+2/8 and 3/2 + 2/2 persist & prefill cleanly
			await page.getByRole('button', { name: 'Save and Close' }).click()
			await expect(editBtn).toBeVisible({ timeout: 15000 })
			await page.reload({ waitUntil: 'networkidle' })
			await expect(page.locator('[data-test^="meta-chip-signatures-"]').first()).toContainText('3+2/8', { timeout: 15000 })
			await expect(page.locator('[data-test^="meta-chip-signatures-"]').nth(1)).toContainText('3/2 + 2/2')

			await editBtn.click()
			await expect(page.locator('[data-test="main-time-sig-display"]')).toHaveText('3+2/8', { timeout: 10000 })
			await page.locator('[data-test="edit-secondary-time-sig-0"]').click()
			await expect(popover).toBeVisible()
			await expect(sigQuickInput).toHaveValue('3/2 + 2/2')
			await expect(staff.locator('text')).toHaveCount(0)
			await expect(staff.locator('[data-test="time-signature-glyph"]')).toHaveCount(5)

			expect(pageErrors).toEqual([])
		} finally {
			await deleteRealTestSong(page, target)
		}
	})
})
