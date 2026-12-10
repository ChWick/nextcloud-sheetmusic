/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Real, zero-mock end-to-end tests against a live Nextcloud instance
 * (no page.route() API mocks). Run with:
 *   NC_BASE_URL=http://localhost npx playwright test tests/e2e/orchestra-features.live.spec.ts --project=chromium
 */

import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'fs'

const NC_BASE_URL = process.env.NC_BASE_URL || 'http://localhost'
const NC_USER = process.env.NC_USER || 'admin'
const NC_PASS = process.env.NC_PASS || 'admin'

async function loginToNextcloud(page: Page) {
	await page.goto(`${NC_BASE_URL}/index.php/login`)
	if (page.url().includes('/login')) {
		await page.locator('#user').fill(NC_USER)
		await page.locator('#password').fill(NC_PASS)
		await page.locator('button[type="submit"]').click()
		await page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 20000 })
	}
}

test.describe('Orchestra features live E2E (no mocks)', () => {
	test.skip(!process.env.NC_BASE_URL, 'Set NC_BASE_URL (e.g. http://localhost) to run live Nextcloud E2E tests')

	test('persists external reference audio links and orchestra metadata across full page reload', async ({ page }) => {
		await loginToNextcloud(page)
		await page.goto(`${NC_BASE_URL}/index.php/apps/sheetmusic/#/library/1/songs?song=1`)

		// 1. Add a YouTube reference recording link (Issue #73)
		const refCard = page.locator('[data-test="hub-reference-audio-card"]')
		await expect(refCard).toBeVisible({ timeout: 20000 })
		await refCard.locator('[data-test="reference-audio-add-toggle"]').click()
		await refCard.locator('[data-test="reference-audio-url-input"]').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
		await refCard.locator('[data-test="reference-audio-comment-input"]').fill('Live orchestra reference')
		await refCard.locator('[data-test="reference-audio-save-btn"]').click()

		await expect(refCard.locator('[data-test="reference-audio-provider"]').first()).toContainText('YouTube')
		await expect(refCard.locator('[data-test="reference-audio-link"]').first()).toContainText('Live orchestra reference')

		// 2. Edit Publisher, PRO/GEMA ID, and Medley Contents in SongEditor (Issue #74)
		await page.getByRole('button', { name: 'Edit' }).first().click()
		await expect(page.locator('#song-publisher-input')).toBeVisible({ timeout: 10000 })
		await page.locator('#song-publisher-input').fill('Breitkopf & Härtel')
		await page.locator('#song-pro-id-input').fill('GEMA-846001')
		await page.locator('#song-medley-contents-input').fill('Prelude I, Ave Maria')
		await page.getByRole('button', { name: /Save/i }).first().click()

		// Reload the page completely to verify real DB persistence (zero mocks)
		await page.reload({ waitUntil: 'networkidle' })
		await expect(page.getByText('Breitkopf & Härtel')).toBeVisible({ timeout: 15000 })
		await expect(page.getByText('GEMA-846001')).toBeVisible()
		await expect(page.getByText('Prelude I, Ave Maria')).toBeVisible()
		await expect(page.locator('[data-test="hub-reference-audio-card"] [data-test="reference-audio-link"]').first()).toContainText('Live orchestra reference')

		// Clean up: remove the test reference link and clear the test metadata
		await page.locator('[data-test="hub-reference-audio-card"] [data-test="reference-audio-remove-btn"]').first().click()
		await expect(page.locator('[data-test="hub-reference-audio-card"] [data-test="reference-audio-row"]')).toHaveCount(0, { timeout: 10000 })

		await page.getByRole('button', { name: 'Edit' }).first().click()
		await expect(page.locator('#song-publisher-input')).toBeVisible({ timeout: 10000 })
		await page.locator('#song-publisher-input').fill('')
		await page.locator('#song-pro-id-input').fill('')
		await page.locator('#song-medley-contents-input').fill('')
		await page.getByRole('button', { name: /Save/i }).first().click()
	})

	test('plans concert timing with overtime warning and exports a real printable setlist PDF', async ({ page }) => {
		await loginToNextcloud(page)
		await page.goto(`${NC_BASE_URL}/index.php/apps/sheetmusic/#/library/1/setlists`)

		const setlistBtn = page.getByText('Classical & Ragtime Test Setlist').first()
		await expect(setlistBtn).toBeVisible({ timeout: 20000 })
		await setlistBtn.click()

		await expect(page.locator('[data-test="setlist-timing-subtitle"]')).toBeVisible({ timeout: 15000 })

		// Open Concert Timing popover and set target = 5 min (well below ~15 min total) + 30s moderation
		await page.locator('[data-test="setlist-timing-plan-btn"]').click()
		await expect(page.locator('[data-test="setlist-timing-plan-popover"]')).toBeVisible()
		await page.locator('[data-test="setlist-target-minutes-input"]').fill('5')
		await page.locator('[data-test="setlist-moderation-seconds-input"]').fill('30')

		// Verify overtime badge appears
		await expect(page.locator('[data-test="setlist-overtime-badge"]')).toBeVisible()
		await expect(page.locator('[data-test="setlist-overtime-badge"]')).toContainText('Overtime +')

		// Export PDF and verify a real PDF file is downloaded
		const downloadPromise = page.waitForEvent('download')
		await page.locator('[data-test="setlist-export-pdf-btn"]').click()
		const download = await downloadPromise
		expect(download.suggestedFilename()).toMatch(/\.pdf$/i)
		const filePath = await download.path()
		expect(filePath).toBeTruthy()
		const pdfBytes = readFileSync(filePath!)
		expect(pdfBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-')
		expect(pdfBytes.byteLength).toBeGreaterThan(800)

		// Clean up timing plan
		await page.locator('[data-test="setlist-timing-plan-btn"]').click()
		await page.locator('[data-test="setlist-target-minutes-input"]').fill('0')
		await page.locator('[data-test="setlist-moderation-seconds-input"]').fill('0')
	})
})
