import { expect, test } from '@playwright/test'
import { PDFDocument, rgb } from 'pdf-lib'
import { setupMockApi } from './helpers/mock-api'

async function createSheetPdfBytes(): Promise<Buffer> {
	const doc = await PDFDocument.create()
	const page = doc.addPage([600, 800])
	for (let i = 0; i < 5; i++) {
		page.drawLine({
			start: { x: 60, y: 600 - i * 10 },
			end: { x: 540, y: 600 - i * 10 },
			thickness: 1.5,
			color: rgb(0, 0, 0),
		})
	}
	return Buffer.from(await doc.save())
}

test.describe('Custom user annotation stamps', () => {
	test('creates drawing and SVG custom stamps, checks dialog layout, organizes categories, and places stamp on score', async ({ page }) => {
		await setupMockApi(page)
		const pdfBytes = await createSheetPdfBytes()

		await page.route('**/Beethoven*', async (route) => {
			await route.fulfill({
				status: 200,
				contentType: 'application/pdf',
				body: pdfBytes,
			})
		})

		let savedStamps: Array<Record<string, unknown>> = []
		await page.route('**/api/custom-stamps**', async (route) => {
			if (route.request().method() === 'PUT') {
				const body = route.request().postDataJSON() as { stamps?: Array<Record<string, unknown>> }
				savedStamps = Array.isArray(body?.stamps) ? body.stamps : []
				await route.fulfill({
					status: 200,
					contentType: 'application/json',
					body: JSON.stringify({ ocs: { data: { stamps: savedStamps } } }),
				})
				return
			}
			await route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({ ocs: { data: { stamps: savedStamps } } }),
			})
		})

		const savedAnnotations: Array<Record<string, unknown>> = []
		await page.route('**/api/songs/5/annotations**', async (route) => {
			if (route.request().method() === 'POST') {
				const body = route.request().postDataJSON() as Record<string, unknown>
				const saved = { ...body, id: 3000 + savedAnnotations.length }
				savedAnnotations.push(saved)
				await route.fulfill({
					status: 200,
					contentType: 'application/json',
					body: JSON.stringify({ ocs: { data: saved } }),
				})
				return
			}
			await route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({ ocs: { data: savedAnnotations } }),
			})
		})

		await page.goto('/#/library/1/songs?song=5&play=1')
		await expect(page.getByRole('dialog', { name: 'Symphony No. 5' })).toBeVisible()

		// Enter annotation studio and open Stamp Picker -> Custom tab -> Manage dialog
		await page.locator('[data-test="player-annotate-studio-button"]').click()
		await page.locator('[data-test="tool-stamp"]').click()
		await page.locator('[data-test="stamp-tab-custom"]').click()
		await page.locator('[data-test="manage-custom-stamps-btn"]').click()

		const dialogBody = page.locator('[data-test="custom-stamp-dialog"]')
		await expect(dialogBody).toBeVisible()

		// Verify Name and Category inputs do not overlap or overflow the dialog
		const dialogBox = await dialogBody.boundingBox()
		const nameBox = await page.locator('[data-test="custom-stamp-name-input"]').boundingBox()
		const catBox = await page.locator('[data-test="custom-stamp-category-input"]').boundingBox()
		expect(dialogBox).not.toBeNull()
		expect(nameBox).not.toBeNull()
		expect(catBox).not.toBeNull()
		expect(nameBox!.x + nameBox!.width).toBeLessThanOrEqual(dialogBox!.x + dialogBox!.width + 4)
		expect(catBox!.x + catBox!.width).toBeLessThanOrEqual(dialogBox!.x + dialogBox!.width + 4)
		const horizontalOverlap = Math.min(nameBox!.x + nameBox!.width, catBox!.x + catBox!.width)
			- Math.max(nameBox!.x, catBox!.x)
		const verticalOverlap = Math.min(nameBox!.y + nameBox!.height, catBox!.y + catBox!.height)
			- Math.max(nameBox!.y, catBox!.y)
		expect(horizontalOverlap > 2 && verticalOverlap > 2).toBe(false)

		// 1. Draw a custom bowing stamp on the draw pad and save to library
		await page.locator('[data-test="custom-stamp-name-input"]').fill('Up Bow Custom')
		await page.locator('[data-test="custom-stamp-category-input"]').fill('Strings')
		const pad = page.locator('[data-test="custom-stamp-draw-pad"]')
		const padBox = await pad.boundingBox()
		expect(padBox).not.toBeNull()
		const drawLeft = padBox!.x + padBox!.width * 0.15
		const drawMidX = padBox!.x + padBox!.width * 0.5
		const drawRight = padBox!.x + padBox!.width * 0.85
		const drawTop = padBox!.y + padBox!.height * 0.2
		const drawBottom = padBox!.y + padBox!.height * 0.8

		await page.mouse.move(drawLeft, drawTop)
		await page.mouse.down()
		await page.mouse.move(drawMidX, drawBottom, { steps: 4 })
		await page.mouse.move(drawRight, drawTop, { steps: 4 })
		await page.mouse.up()

		// Verify rendered stroke bounding box aligns tightly with cursor coordinates (no viewBox letterbox drift)
		const strokeBox = await pad.locator('path').first().boundingBox()
		expect(strokeBox).not.toBeNull()
		expect(Math.abs(strokeBox!.x - drawLeft)).toBeLessThan(8)
		expect(Math.abs((strokeBox!.x + strokeBox!.width) - drawRight)).toBeLessThan(8)
		expect(Math.abs(strokeBox!.y - drawTop)).toBeLessThan(8)
		expect(Math.abs((strokeBox!.y + strokeBox!.height) - drawBottom)).toBeLessThan(8)

		await expect(page.locator('[data-test="custom-stamp-preview-img"]')).toBeVisible()
		await page.locator('[data-test="custom-stamp-save-btn"]').click()

		await expect.poll(() => savedStamps.length).toBe(1)
		await expect(page.locator('[data-test="custom-stamp-library"]')).toBeVisible()

		// 2. Create a second SVG stamp in a different category and click Save & Use
		await page.locator('[data-test="custom-stamp-new-btn"]').click()
		await page.locator('[data-test="custom-stamp-mode-svg"]').click()
		await page.locator('[data-test="custom-stamp-name-input"]').fill('Breath Star')
		await page.locator('[data-test="custom-stamp-category-input"]').fill('Choir')
		await page.locator('[data-test="custom-stamp-svg-input"]').fill(
			'<svg viewBox="0 0 24 24"><path d="M12 2 L15 9 L22 12 L15 15 L12 22 L9 15 L2 12 L9 9 Z" fill="currentColor"/></svg>',
		)
		await page.locator('[data-test="custom-stamp-save-use-btn"]').click()

		await expect.poll(() => savedStamps.length).toBe(2)
		await expect(dialogBody).toBeHidden()
		await expect(page.locator('[data-test="tool-stamp-custom-preview"]')).toBeVisible()

		// 3. Place the active custom stamp onto the PDF score overlay
		const overlay = page.locator('[data-test="annotation-overlay"]').first()
		await expect(overlay).toHaveClass(/is-editable/)
		const overlayBox = await overlay.boundingBox()
		expect(overlayBox).not.toBeNull()

		await page.mouse.click(overlayBox!.x + overlayBox!.width * 0.5, overlayBox!.y + overlayBox!.height * 0.35)
		await expect.poll(() => savedAnnotations.length).toBe(1)

		const customStampEl = overlay.locator('[data-test="annotation-custom-stamp"]')
		await expect(customStampEl).toHaveCount(1)
		expect((savedAnnotations[0].data as Record<string, unknown>).customStampName).toBe('Breath Star')

		// 4. Select the placed custom stamp and rotate it +15°
		await page.locator('[data-test="tool-select"]').click()
		await page.mouse.click(overlayBox!.x + overlayBox!.width * 0.5, overlayBox!.y + overlayBox!.height * 0.35)
		await expect(page.locator('[data-test="stamp-rotation-control"]')).toBeVisible()
		await page.locator('[data-test="stamp-rotate-right"]').click()
		await expect(customStampEl).toHaveAttribute('data-rotation', '15')

		// 5. Open Stamp Picker -> Custom tab -> create a Text Badge stamp and filter by category
		await page.locator('[data-test="tool-stamp"]').click()
		await page.locator('[data-test="stamp-tab-custom"]').click()
		await page.locator('[data-test="stamp-custom-cat-Strings"]').click()
		await expect(page.locator('[data-test^="custom-stamp-option-"]')).toHaveCount(1)

		await page.locator('[data-test="manage-custom-stamps-btn"]').click()
		await expect(dialogBody).toBeVisible()
		await page.locator('[data-test="custom-stamp-new-btn"]').click()
		await page.locator('[data-test="custom-stamp-mode-badge"]').click()
		await page.locator('[data-test="badge-preset-SOLO"]').click()
		await page.locator('[data-test="badge-frame-circle"]').click()
		await page.locator('[data-test="custom-stamp-save-btn"]').click()
		await expect.poll(() => savedStamps.length).toBe(3)
	})
})
