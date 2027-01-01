import { expect, test } from '@playwright/test'
import { PDFDocument, rgb } from 'pdf-lib'
import { mockSongs, setupMockApi } from './helpers/mock-api'
import { fulfillOcs } from './helpers/ocs'

async function createHeavyPdfBytes(pageCount = 4): Promise<Buffer> {
	const doc = await PDFDocument.create()
	for (let p = 0; p < pageCount; p++) {
		const page = doc.addPage([1200, 1600])
		for (let staff = 0; staff < 18; staff++) {
			const baseY = 1520 - staff * 82
			for (let line = 0; line < 5; line++) {
				page.drawLine({
					start: { x: 60, y: baseY - line * 8 },
					end: { x: 1140, y: baseY - line * 8 },
					thickness: 1.5,
					color: rgb(0, 0, 0),
				})
			}
			for (let note = 0; note < 40; note++) {
				page.drawEllipse({
					x: 80 + note * 26,
					y: baseY - ((note + staff + p) % 5) * 8,
					xScale: 5.5,
					yScale: 4,
					color: rgb(0, 0, 0),
				})
			}
		}
	}
	return Buffer.from(await doc.save())
}

test.describe('ScorePlayer zoom stability (no flicker)', () => {
	test.use({ deviceScaleFactor: 2 })

	test('zooming in via overlapping Ctrl+wheel bursts and Zoom+ button stays smooth with zero preview flash, size regression, or page overlap', async ({ page, browserName }) => {
		await setupMockApi(page)
		const pdfBytes = await createHeavyPdfBytes(4)
		const setlist = {
			id: 88,
			libraryId: 1,
			name: 'Zoom Test Setlist',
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
			await route.fulfill({ status: 200, contentType: 'application/pdf', body: pdfBytes })
		})

		await page.setViewportSize({ width: 1280, height: 800 })
		await page.goto('/#/library/1/setlists')
		await page.getByRole('button', { name: 'Zoom Test Setlist' }).click()
		await page.getByRole('button', { name: 'Play Setlist' }).click()

		const dialog = page.getByRole('dialog', { name: 'Zoom Test Setlist' })
		await expect(dialog).toBeVisible()
		await expect(dialog.locator('canvas.sheetmusic-pdf-page')).toHaveCount(2)

		// Pin HUD so bottom bar stays visible
		await dialog.getByRole('button', { name: /Pin/i }).click().catch(() => {})

		// Open & close page strip so L1 thumbnail cache is populated for BOTH pages 1 & 2
		const pageStripBtn = dialog.getByRole('button', { name: /Pages|Jump to page/i }).first()
		await pageStripBtn.click()
		const stripDialog = page.getByRole('dialog', { name: 'Jump to page' })
		await expect(stripDialog).toBeVisible()
		await expect.poll(async () => {
			return stripDialog.locator('canvas').evaluateAll((els: HTMLCanvasElement[]) =>
				els.length >= 1 && els.every((c) => c.width > 0),
			)
		}).toBe(true)
		await stripDialog.getByRole('button', { name: 'Close' }).click()
		await expect(stripDialog).toBeHidden()

		if (browserName === 'chromium') {
			const cdp = await page.context().newCDPSession(page)
			await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
		}

		await page.evaluate(() => {
			const container = document.querySelector<HTMLElement>('[data-test="pdf-viewer-container"]')!
			const stage = container.firstElementChild as HTMLElement
			const t0 = performance.now()
			const log: Array<any> = []
			;(window as any).__zoomLog = log

			const snap = (tag: string) => {
				const canvases = Array.from(stage.querySelectorAll<HTMLCanvasElement>('canvas'))
				const rects = canvases.map((c) => c.getBoundingClientRect())
				log.push({
					t: +(performance.now() - t0).toFixed(1),
					tag,
					cw: container.clientWidth,
					ch: container.clientHeight,
					sw: container.scrollWidth,
					sh: container.scrollHeight,
					sl: container.scrollLeft,
					st: container.scrollTop,
					transform: stage.style.transform,
					hasPreview: canvases.some((c) => c.classList.contains('sheetmusic-pdf-page-preview')),
					count: canvases.length,
					widths: rects.map((r) => Math.round(r.width)),
					lefts: rects.map((r) => Math.round(r.left)),
					rights: rects.map((r) => Math.round(r.right)),
					pixelWidths: canvases.map((c) => c.width),
				})
			}

			snap('init')
			const mo = new MutationObserver(() => snap('mutation'))
			mo.observe(stage, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] })
			const ro = new ResizeObserver(() => snap('resize'))
			ro.observe(container)
			;(window as any).__stopObservers = () => {
				mo.disconnect()
				ro.disconnect()
			}
		})

		// 1. Overlapping Ctrl+Wheel zoom in (two notches separated by 160ms, so 2nd arrives while 1st commit is rendering)
		await page.evaluate(async () => {
			const container = document.querySelector<HTMLElement>('[data-test="pdf-viewer-container"]')!
			container.dispatchEvent(new WheelEvent('wheel', { deltaY: -180, ctrlKey: true, clientX: 640, clientY: 400, bubbles: true, cancelable: true }))
			await new Promise((r) => setTimeout(r, 160))
			container.dispatchEvent(new WheelEvent('wheel', { deltaY: -180, ctrlKey: true, clientX: 640, clientY: 400, bubbles: true, cancelable: true }))
		})
		await page.waitForTimeout(1800)

		const wheelLog = await page.evaluate(() => (window as any).__zoomLog.splice(0))

		// 2. Bottom bar Zoom+ button
		const zoomBtn = dialog.locator('[data-test="performance-zoom-button"]')
		if (!(await zoomBtn.isVisible())) {
			await page.mouse.click(640, 400)
		}
		await zoomBtn.click()
		await dialog.locator('[data-test="performance-zoom-in"]').click()
		await page.waitForTimeout(1800)

		const btnLog = await page.evaluate(() => {
			;(window as any).__stopObservers?.()
			return (window as any).__zoomLog.splice(0)
		})

		// Never flash a low-res preview canvas while zooming the same pages
		expect(wheelLog.some((e: any) => e.hasPreview)).toBe(false)
		expect(btnLog.some((e: any) => e.hasPreview)).toBe(false)

		// Never drop canvases or zero out backing buffers
		expect(wheelLog.every((e: any) => e.count === 2 && e.pixelWidths.every((w: number) => w > 0))).toBe(true)
		expect(btnLog.every((e: any) => e.count === 2 && e.pixelWidths.every((w: number) => w > 0))).toBe(true)

		// Visual width must grow monotonically across overlapping wheel zoom-in (no snap-back flicker)
		const wheelMutations = wheelLog.slice(1).filter((e: any) => e.tag === 'mutation')
		expect(wheelMutations.length).toBeGreaterThanOrEqual(2)
		for (let i = 1; i < wheelMutations.length; i++) {
			expect(wheelMutations[i].widths[0]).toBeGreaterThanOrEqual(wheelMutations[i - 1].widths[0] - 2)
		}

		// Final zoomed double-page spread must never overlap, must scale the inter-page
		// spine gap proportionally with zoom, and scrollWidth must cover both full zoomed pages
		const initialGap = wheelLog[0].lefts[1] - wheelLog[0].rights[0]
		const initWidth = wheelLog[0].widths[0]
		const finalWheel = wheelLog[wheelLog.length - 1]
		const wheelGap = finalWheel.lefts[1] - finalWheel.rights[0]
		const expectedWheelGap = Math.round(initialGap * (finalWheel.widths[0] / initWidth))
		expect(finalWheel.rights[0]).toBeLessThanOrEqual(finalWheel.lefts[1] + 1)
		expect(Math.abs(wheelGap - expectedWheelGap)).toBeLessThanOrEqual(2)
		expect(finalWheel.sw).toBeGreaterThanOrEqual(finalWheel.widths[0] + finalWheel.widths[1])

		const finalBtn = btnLog[btnLog.length - 1]
		const btnGap = finalBtn.lefts[1] - finalBtn.rights[0]
		const expectedBtnGap = Math.round(initialGap * (finalBtn.widths[0] / initWidth))
		expect(finalBtn.rights[0]).toBeLessThanOrEqual(finalBtn.lefts[1] + 1)
		expect(Math.abs(btnGap - expectedBtnGap)).toBeLessThanOrEqual(2)
		expect(finalBtn.widths[0]).toBeGreaterThan(finalWheel.widths[0])
		expect(finalBtn.sw).toBeGreaterThanOrEqual(finalBtn.widths[0] + finalBtn.widths[1])
	})

	test('pinch-zoom release on high-DPI PDFs and right-hand pages keeps the pinched measure stationary with zero jump', async ({ page }) => {
		await setupMockApi(page)
		// 300-DPI A4 scanned score (2480x3508) whose fit-page scale is < 0.25
		const doc = await PDFDocument.create()
		for (let p = 0; p < 4; p++) {
			const pg = doc.addPage([2480, 3508])
			pg.drawRectangle({ x: 80, y: 80, width: 2320, height: 3348, borderColor: rgb(0, 0, 0), borderWidth: 3 })
		}
		const scannedPdfBytes = Buffer.from(await doc.save())

		const setlist = {
			id: 89,
			libraryId: 1,
			name: 'Pinch Release Setlist',
			itemCount: 1,
			items: [
				{ id: 1, setlistId: 89, songId: 5, position: 0, songTitle: 'Symphony No. 5', pageNum: 1 },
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
			await route.fulfill({ status: 200, contentType: 'application/pdf', body: scannedPdfBytes })
		})

		await page.setViewportSize({ width: 1280, height: 800 })
		await page.goto('/#/library/1/setlists')
		await page.getByRole('button', { name: 'Pinch Release Setlist' }).click()
		await page.getByRole('button', { name: 'Play Setlist' }).click()

		const dialog = page.getByRole('dialog', { name: 'Pinch Release Setlist' })
		await expect(dialog).toBeVisible()
		await expect(dialog.locator('canvas.sheetmusic-pdf-page')).toHaveCount(2)
		await page.waitForTimeout(300)

		const runPinch = (
			p0Start: [number, number],
			p1Start: [number, number],
			p0End: [number, number],
			p1End: [number, number],
		) => page.evaluate(async ({ p0Start, p1Start, p0End, p1End }) => {
			const container = document.querySelector<HTMLElement>('[data-test="pdf-viewer-container"]')!
			const stage = container.firstElementChild as HTMLElement
			const mkTouch = (id: number, x: number, y: number) => ({
				identifier: id, clientX: x, clientY: y, pageX: x, pageY: y, screenX: x, screenY: y, target: container,
			} as any)
			const mkEvt = (type: string, touches: any[]) => {
				const e = new Event(type, { bubbles: true, cancelable: true }) as any
				Object.defineProperty(e, 'touches', { value: touches })
				Object.defineProperty(e, 'changedTouches', { value: touches })
				Object.defineProperty(e, 'targetTouches', { value: touches })
				return e
			}
			const snap = () => {
				const canvases = Array.from(stage.querySelectorAll<HTMLCanvasElement>('canvas.sheetmusic-pdf-page'))
				const cRect = container.getBoundingClientRect()
				return {
					sl: container.scrollLeft,
					st: container.scrollTop,
					transform: stage.style.transform,
					canvases: canvases.map((c) => {
						const r = c.getBoundingClientRect()
						return {
							l: Math.round(r.left - cRect.left),
							t: Math.round(r.top - cRect.top),
							w: Math.round(r.width),
							h: Math.round(r.height),
						}
					}),
				}
			}

			container.dispatchEvent(mkEvt('touchstart', [mkTouch(1, p0Start[0], p0Start[1]), mkTouch(2, p1Start[0], p1Start[1])]))
			for (let s = 1; s <= 5; s++) {
				const f = s / 5
				const x0 = p0Start[0] + (p0End[0] - p0Start[0]) * f
				const y0 = p0Start[1] + (p0End[1] - p0Start[1]) * f
				const x1 = p1Start[0] + (p1End[0] - p1Start[0]) * f
				const y1 = p1Start[1] + (p1End[1] - p1Start[1]) * f
				container.dispatchEvent(mkEvt('touchmove', [mkTouch(1, x0, y0), mkTouch(2, x1, y1)]))
				await new Promise((r) => setTimeout(r, 16))
			}
			const beforeRelease = snap()

			// Staggered finger lift: Finger 1 lifts first, Finger 2 drifts briefly before lifting
			container.dispatchEvent(mkEvt('touchend', [mkTouch(2, p1End[0], p1End[1])]))
			const leftoverMove = mkEvt('touchmove', [mkTouch(2, p1End[0] + 40, p1End[1] + 25)])
			container.dispatchEvent(leftoverMove)
			const leftoverPrevented = leftoverMove.defaultPrevented
			container.dispatchEvent(mkEvt('touchend', []))

			await new Promise((r) => setTimeout(r, 500))
			const afterCommit = snap()
			return { beforeRelease, afterCommit, leftoverPrevented }
		}, { p0Start, p1Start, p0End, p1End })

		// 1. Pinch zoom-in on Page 2 (right half of screen) + pan
		const pinch1 = await runPinch([860, 400], [1060, 400], [790, 430], [1150, 430])
		// Leftover finger move after lifting first finger MUST be prevented
		expect(pinch1.leftoverPrevented).toBe(true)
		// Page 2 width, height, and position must match beforeRelease within <= 4px (no scale explosion or horizontal jump!)
		expect(Math.abs(pinch1.afterCommit.canvases[1].w - pinch1.beforeRelease.canvases[1].w)).toBeLessThanOrEqual(4)
		expect(Math.abs(pinch1.afterCommit.canvases[1].h - pinch1.beforeRelease.canvases[1].h)).toBeLessThanOrEqual(4)
		expect(Math.abs(pinch1.afterCommit.canvases[1].l - pinch1.beforeRelease.canvases[1].l)).toBeLessThanOrEqual(4)
		expect(Math.abs(pinch1.afterCommit.canvases[1].t - pinch1.beforeRelease.canvases[1].t)).toBeLessThanOrEqual(4)
		// Transform must be clean (no stuck translate offset when content is scrollable)
		expect(pinch1.afterCommit.transform).toBe('')

		// 2. Pinch zoom-in again while already zoomed & scrolled
		const pinch2 = await runPinch([750, 350], [950, 350], [670, 310], [1050, 310])
		expect(Math.abs(pinch2.afterCommit.canvases[1].w - pinch2.beforeRelease.canvases[1].w)).toBeLessThanOrEqual(4)
		expect(Math.abs(pinch2.afterCommit.canvases[1].l - pinch2.beforeRelease.canvases[1].l)).toBeLessThanOrEqual(4)
		expect(Math.abs(pinch2.afterCommit.canvases[1].t - pinch2.beforeRelease.canvases[1].t)).toBeLessThanOrEqual(4)
		expect(pinch2.afterCommit.transform).toBe('')

		// 3. Pinch zoom-out back toward smaller scale (keeping BOTH pages and the scaled spine gap stationary on release!)
		const pinch3 = await runPinch([600, 400], [1050, 400], [740, 400], [910, 400])
		for (const pinch of [pinch1, pinch2, pinch3]) {
			const gapBefore = pinch.beforeRelease.canvases[1].l - (pinch.beforeRelease.canvases[0].l + pinch.beforeRelease.canvases[0].w)
			const gapAfter = pinch.afterCommit.canvases[1].l - (pinch.afterCommit.canvases[0].l + pinch.afterCommit.canvases[0].w)
			expect(Math.abs(gapAfter - gapBefore)).toBeLessThanOrEqual(2)
			expect(Math.abs(pinch.afterCommit.canvases[0].l - pinch.beforeRelease.canvases[0].l)).toBeLessThanOrEqual(4)
			expect(Math.abs(pinch.afterCommit.canvases[1].l - pinch.beforeRelease.canvases[1].l)).toBeLessThanOrEqual(4)
			expect(Math.abs(pinch.afterCommit.canvases[1].t - pinch.beforeRelease.canvases[1].t)).toBeLessThanOrEqual(4)
			expect(Math.abs(pinch.afterCommit.canvases[1].w - pinch.beforeRelease.canvases[1].w)).toBeLessThanOrEqual(4)
		}
	})

	test('zooming in on the last page in Scroll (continuous) mode stays on the last page instead of jumping to page 1', async ({ page }) => {
		await setupMockApi(page)
		const pdfBytes = await createHeavyPdfBytes(8)
		const setlist = {
			id: 90,
			libraryId: 1,
			name: 'Scroll Zoom Setlist',
			itemCount: 1,
			items: [
				{ id: 1, setlistId: 90, songId: 5, position: 0, songTitle: 'Symphony No. 5', pageNum: 1 },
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
			await route.fulfill({ status: 200, contentType: 'application/pdf', body: pdfBytes })
		})
		await page.addInitScript(() => {
			localStorage.setItem('sheetmusic:performance-viewer:library:1', JSON.stringify({
				layoutChoice: 'continuous',
				doublePageTurnMode: 'half',
				zoomChoice: 'fit-page',
				showAnnotations: true,
				interleaveSongs: false,
			}))
		})

		await page.setViewportSize({ width: 1280, height: 800 })
		await page.goto('/#/library/1/setlists')
		await page.getByRole('button', { name: 'Scroll Zoom Setlist' }).click()
		await page.getByRole('button', { name: 'Play Setlist' }).click()

		const dialog = page.getByRole('dialog', { name: 'Scroll Zoom Setlist' })
		await expect(dialog).toBeVisible()
		await expect(dialog.locator('[data-page-index="1"] canvas.sheetmusic-pdf-page')).toBeVisible()

		// Pin HUD so bottom bar Zoom+ stays reachable
		await dialog.getByRole('button', { name: /Pin/i }).click().catch(() => {})

		// Scroll all the way down to page 8 (last page), wait for it to render, and keep it scrolled in view
		await page.evaluate(() => {
			const p8 = document.querySelector<HTMLElement>('[data-page-index="8"]')
			p8?.scrollIntoView({ behavior: 'auto', block: 'end' })
		})
		await expect(dialog.locator('[data-page-index="8"] canvas.sheetmusic-pdf-page')).toBeVisible()
		await page.evaluate(() => {
			const p8 = document.querySelector<HTMLElement>('[data-page-index="8"]')
			p8?.scrollIntoView({ behavior: 'auto', block: 'center' })
		})
		await page.waitForTimeout(200)

		const isPage8VisibleInViewport = () => page.evaluate(() => {
			const container = document.querySelector<HTMLElement>('[data-test="pdf-viewer-container"]')!
			const p8 = container.querySelector<HTMLElement>('[data-page-index="8"] canvas.sheetmusic-pdf-page')
			if (!p8) return { visible: false, scrollTop: container.scrollTop, p8Top: null, p8Bottom: null }
			const cRect = container.getBoundingClientRect()
			const r = p8.getBoundingClientRect()
			return {
				visible: r.bottom > cRect.top + 50 && r.top < cRect.bottom - 50,
				scrollTop: container.scrollTop,
				p8Top: Math.round(r.top - cRect.top),
				p8Bottom: Math.round(r.bottom - cRect.top),
				p8Width: Math.round(r.width),
			}
		})

		const beforeZoom = await isPage8VisibleInViewport()
		expect(beforeZoom.visible).toBe(true)

		// 1. Pinch zoom-in on Page 8
		await page.evaluate(async () => {
			const container = document.querySelector<HTMLElement>('[data-test="pdf-viewer-container"]')!
			const mkTouch = (id: number, x: number, y: number) => ({
				identifier: id, clientX: x, clientY: y, pageX: x, pageY: y, screenX: x, screenY: y, target: container,
			} as any)
			const mkEvt = (type: string, touches: any[]) => {
				const e = new Event(type, { bubbles: true, cancelable: true }) as any
				Object.defineProperty(e, 'touches', { value: touches })
				Object.defineProperty(e, 'changedTouches', { value: touches })
				Object.defineProperty(e, 'targetTouches', { value: touches })
				return e
			}
			container.dispatchEvent(mkEvt('touchstart', [mkTouch(1, 560, 400), mkTouch(2, 720, 400)]))
			for (let s = 1; s <= 4; s++) {
				const d = s * 20
				container.dispatchEvent(mkEvt('touchmove', [mkTouch(1, 560 - d, 400), mkTouch(2, 720 + d, 400)]))
				await new Promise((r) => setTimeout(r, 16))
			}
			container.dispatchEvent(mkEvt('touchend', []))
		})
		await page.waitForTimeout(600)

		const afterPinch = await isPage8VisibleInViewport()
		expect(afterPinch.visible).toBe(true)
		expect(afterPinch.p8Width!).toBeGreaterThan(beforeZoom.p8Width!)

		// 2. Ctrl+Wheel zoom-in on Page 8
		await page.evaluate(() => {
			const container = document.querySelector<HTMLElement>('[data-test="pdf-viewer-container"]')!
			container.dispatchEvent(new WheelEvent('wheel', {
				deltaY: -180, ctrlKey: true, clientX: 640, clientY: 400, bubbles: true, cancelable: true,
			}))
		})
		await page.waitForTimeout(600)

		const afterWheel = await isPage8VisibleInViewport()
		expect(afterWheel.visible).toBe(true)
		expect(afterWheel.p8Width!).toBeGreaterThan(afterPinch.p8Width!)

		// 3. Bottom-bar Zoom+ button on Page 8
		const zoomBtn = dialog.locator('[data-test="performance-zoom-button"]')
		if (!(await zoomBtn.isVisible())) {
			await page.mouse.click(640, 400)
		}
		await zoomBtn.click()
		await dialog.locator('[data-test="performance-zoom-in"]').click()
		await page.waitForTimeout(600)

		const afterButton = await isPage8VisibleInViewport()
		expect(afterButton.visible).toBe(true)
		expect(afterButton.p8Width!).toBeGreaterThan(afterWheel.p8Width!)
	})
})
