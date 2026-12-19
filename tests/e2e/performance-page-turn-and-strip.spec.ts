import { expect, test } from '@playwright/test'
import { PDFDocument, rgb } from 'pdf-lib'
import { mockSongs, setupMockApi } from './helpers/mock-api'
import { fulfillOcs } from './helpers/ocs'

async function createHeavyMultiPagePdfBytes(pageCount = 8): Promise<Buffer> {
	const doc = await PDFDocument.create()
	for (let p = 0; p < pageCount; p++) {
		const page = doc.addPage([1200, 1600])
		// Draw dense staves and noteheads to create nontrivial rasterization work
		for (let staff = 0; staff < 12; staff++) {
			const baseY = 1480 - staff * 115
			for (let line = 0; line < 5; line++) {
				page.drawLine({
					start: { x: 60, y: baseY - line * 10 },
					end: { x: 1140, y: baseY - line * 10 },
					thickness: 1.5,
					color: rgb(0, 0, 0),
				})
			}
			for (let note = 0; note < 32; note++) {
				page.drawEllipse({
					x: 80 + note * 33,
					y: baseY - ((note + staff + p) % 5) * 10,
					xScale: 6,
					yScale: 4.5,
					color: rgb(0, 0, 0),
				})
			}
		}
	}
	return Buffer.from(await doc.save())
}

test.describe('Performance Mode page-turn preloading and thumbnail caching', () => {
	test('serves preloaded page turns quickly under throttled CPU and caches page-strip thumbnails in IndexedDB', async ({ page, browserName }) => {
		await setupMockApi(page)

		const heavyPdfBytes = await createHeavyMultiPagePdfBytes(8)
		const setlist = {
			id: 88,
			libraryId: 1,
			name: 'Heavy Score Benchmark',
			itemCount: 1,
			items: [
				{ id: 1, setlistId: 88, songId: 5, position: 0, songTitle: 'Symphony No. 5', pageNum: 1 },
			],
		}

		await page.route('**/api/songs**', async (route) => {
			if (route.request().url().includes('/annotations')) {
				return fulfillOcs(route, [])
			}
			return fulfillOcs(route, { songs: mockSongs })
		})
		await page.route('**/api/libraries/*/setlists', (route) => fulfillOcs(route, [setlist]))
		await page.route('**/api/libraries/*/setlists/**', async (route) => {
			if (route.request().url().endsWith('/files')) {
				return fulfillOcs(route, [])
			}
			return fulfillOcs(route, setlist)
		})
		await page.route('**/Beethoven*', async (route) => {
			await route.fulfill({ status: 200, contentType: 'application/pdf', body: heavyPdfBytes })
		})

		await page.goto('/#/library/1/setlists')
		await page.getByRole('button', { name: 'Heavy Score Benchmark' }).click()
		await page.getByRole('button', { name: 'Play Setlist' }).click()

		const dialog = page.getByRole('dialog', { name: 'Heavy Score Benchmark' })
		await expect(dialog).toBeVisible()
		await expect(dialog.locator('canvas.sheetmusic-pdf-page').first()).toBeVisible()

		// Switch to portrait tablet viewport so auto-layout uses single-page mode
		await page.setViewportSize({ width: 820, height: 1180 })
		await expect(dialog.locator('[data-page-index="1"] canvas.sheetmusic-pdf-page')).toBeVisible()

		// Give idle preloader a brief moment to pre-render pages 2 and 3 + warm thumbnails
		await page.waitForTimeout(1500)

		// Enable 4x CPU throttle to simulate a weak tablet during page turns and page strip open
		if (browserName === 'chromium') {
			const cdp = await page.context().newCDPSession(page)
			await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
		}

		// Measure forward preloaded turn (1 -> 2) and backward cached turn (2 -> 1)
		const turnForwardMs = await page.evaluate(async () => {
			const t0 = performance.now()
			window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
			await new Promise<void>((resolve) => {
				const check = () => {
					const el = document.querySelector('[data-page-index="2"] canvas.sheetmusic-pdf-page')
					if (el) {
						resolve()
					} else {
						requestAnimationFrame(check)
					}
				}
				requestAnimationFrame(check)
			})
			return performance.now() - t0
		})

		const turnBackwardMs = await page.evaluate(async () => {
			const t0 = performance.now()
			window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
			await new Promise<void>((resolve) => {
				const check = () => {
					const el = document.querySelector('[data-page-index="1"] canvas.sheetmusic-pdf-page')
					if (el) {
						resolve()
					} else {
						requestAnimationFrame(check)
					}
				}
				requestAnimationFrame(check)
			})
			return performance.now() - t0
		})

		// Preloaded / cached turns should complete well under 400ms even at 4x CPU throttle
		expect(turnForwardMs).toBeLessThan(400)
		expect(turnBackwardMs).toBeLessThan(400)

		// Open page strip, verify thumbnails paint, then close & reopen from IndexedDB/L1 cache
		const pageStripButton = dialog.getByRole('button', { name: /Pages|Jump to page/i }).first()
		const stripFirstOpenStart = Date.now()
		await pageStripButton.click()
		const stripDialog = page.getByRole('dialog', { name: 'Jump to page' })
		await expect(stripDialog).toBeVisible()
		await expect.poll(async () => {
			return stripDialog.locator('canvas').first().evaluate((c: HTMLCanvasElement) => c.width)
		}).toBeGreaterThan(0)
		const stripFirstOpenMs = Date.now() - stripFirstOpenStart

		// Close and reopen -> should paint from L1/IndexedDB cache
		await stripDialog.getByRole('button', { name: 'Close' }).click()
		await expect(stripDialog).toBeHidden()
		const stripReopenStart = Date.now()
		await pageStripButton.click()
		await expect(stripDialog).toBeVisible()
		await expect.poll(async () => {
			return stripDialog.locator('canvas').first().evaluate((c: HTMLCanvasElement) => c.width)
		}).toBeGreaterThan(0)
		const stripReopenMs = Date.now() - stripReopenStart

		// Verify thumbnails were persisted to IndexedDB
		const idbCount = await page.evaluate(async () => {
			return new Promise<number>((resolve) => {
				const req = indexedDB.open('sheetmusic-pdf-thumbnails-v1', 1)
				req.onsuccess = () => {
					const db = req.result
					if (!db.objectStoreNames.contains('thumbnails')) {
						resolve(0)
						return
					}
					const tx = db.transaction('thumbnails', 'readonly')
					const countReq = tx.objectStore('thumbnails').count()
					countReq.onsuccess = () => resolve(countReq.result)
					countReq.onerror = () => resolve(0)
				}
				req.onerror = () => resolve(0)
			})
		})
		expect(idbCount).toBeGreaterThan(0)

		console.log(
			`[Perf Benchmark 4x CPU] preloaded forward turn: ${turnForwardMs.toFixed(1)}ms, `
			+ `cached back turn: ${turnBackwardMs.toFixed(1)}ms, `
			+ `strip first open: ${stripFirstOpenMs}ms, strip reopen: ${stripReopenMs}ms, `
			+ `IndexedDB cached thumbs: ${idbCount}`,
		)
	})
})
