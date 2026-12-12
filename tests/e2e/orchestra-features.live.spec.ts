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

		// Close popover before clicking Export PDF
		await page.locator('[data-test="setlist-timing-plan-btn"]').click()

		// Export PDF and verify a real PDF file is downloaded
		await page.locator('[data-test="setlist-export-menu"] button').first().click()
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

	test('posts and deletes per-song Nextcloud comments, toggles draft setlists, exports GEMA XLSX, and updates voice variants', async ({ page }) => {
		await loginToNextcloud(page)

		// 1. Per-song Nextcloud Comments (#79)
		await page.goto(`${NC_BASE_URL}/index.php/apps/sheetmusic/#/library/1/songs?song=1`)
		const commentsCard = page.locator('[data-test="hub-song-comments-card"]')
		await expect(commentsCard).toBeVisible({ timeout: 20000 })
		const commentMsg = `Rehearsal check ${Date.now()}`
		await commentsCard.locator('[data-test="song-comment-input"]').fill(commentMsg)
		await commentsCard.locator('[data-test="song-comment-submit-btn"]').click()
		await expect(commentsCard.locator('[data-test="song-comment-message"]').first()).toContainText(commentMsg, { timeout: 10000 })

		// Reload to verify real Nextcloud ICommentsManager persistence
		await page.reload({ waitUntil: 'networkidle' })
		await expect(page.locator('[data-test="hub-song-comments-card"] [data-test="song-comment-message"]').first()).toContainText(commentMsg, { timeout: 15000 })
		await page.locator('[data-test="hub-song-comments-card"] [data-test="song-comment-delete-btn"]').first().click()
		await expect(page.locator('[data-test="hub-song-comments-card"]').getByText(commentMsg)).toHaveCount(0, { timeout: 10000 })

		// 2. Draft/Published setlist toggle (#78) + GEMA XLSX export (#76)
		await page.goto(`${NC_BASE_URL}/index.php/apps/sheetmusic/#/library/1/setlists`)
		await page.getByText('Classical & Ragtime Test Setlist').first().click()
		await page.locator('[data-test="setlist-more-actions-menu"] button').first().click()
		await expect(page.locator('[data-test="setlist-toggle-draft-btn"]')).toBeVisible({ timeout: 15000 })

		await page.locator('[data-test="setlist-toggle-draft-btn"]').click()
		await expect(page.locator('[data-test="setlist-draft-badge"]')).toBeVisible({ timeout: 10000 })
		// Toggle back to published so we leave the test library clean
		await page.locator('[data-test="setlist-more-actions-menu"] button').first().click()
		await page.locator('[data-test="setlist-toggle-draft-btn"]').click()
		await expect(page.locator('[data-test="setlist-draft-badge"]')).toHaveCount(0, { timeout: 10000 })

		// Export GEMA XLSX from setlist
		await page.locator('[data-test="setlist-export-menu"] button').first().click()
		const xlsxDownloadPromise = page.waitForEvent('download')
		await page.locator('[data-test="setlist-export-xlsx-btn"]').click()
		const xlsxDownload = await xlsxDownloadPromise
		expect(xlsxDownload.suggestedFilename()).toMatch(/\.xlsx$/i)
		const xlsxPath = await xlsxDownload.path()
		expect(xlsxPath).toBeTruthy()
		// XLSX is a ZIP archive starting with PK\x03\x04
		const xlsxBytes = readFileSync(xlsxPath!)
		expect(xlsxBytes[0]).toBe(0x50)
		expect(xlsxBytes[1]).toBe(0x4b)

		// 3. Structured voice variant metadata (#81)
		await page.goto(`${NC_BASE_URL}/index.php/apps/sheetmusic/#/library/1/voices`)
		const editVariantBtn = page.locator('[data-test="edit-voice-variant-btn"]').first()
		await expect(editVariantBtn).toBeVisible({ timeout: 15000 })
		await editVariantBtn.click()
		await expect(page.locator('[data-test="voice-variant-dialog"]')).toBeVisible()
		await page.locator('[data-test="voice-variant-transposition-input"]').fill('Bb')
		await page.locator('[data-test="voice-variant-save-btn"]').click()
		await expect(page.locator('[data-test="entity-voice-variant-badge"]').first()).toContainText('Bb', { timeout: 10000 })

		// Clean up voice variant
		await editVariantBtn.click()
		await page.locator('[data-test="voice-variant-transposition-input"]').fill('')
		await page.locator('[data-test="voice-variant-save-btn"]').click()
	})
})
