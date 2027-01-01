import { expect, test, type Locator, type Page } from '@playwright/test'
import { PDFDocument, rgb } from 'pdf-lib'
import { mockSongs, setupMockApi } from './helpers/mock-api'
import { fulfillOcs } from './helpers/ocs'
import { analyzeScreenshot, compareScreenshots } from './helpers/screenshot-pixels'

const STAGE_CLIP = { x: 0, y: 100, width: 1280, height: 600 }

async function createStaffScorePdf(pageCount = 4, dims: [number, number] = [1200, 1600]): Promise<Buffer> {
	const [width, height] = dims
	const doc = await PDFDocument.create()
	for (let p = 0; p < pageCount; p++) {
		const page = doc.addPage([width, height])
		const staffCount = 12
		const topY = height - Math.round(height * 0.08)
		const spacing = Math.round((height * 0.82) / staffCount)
		const marginX = Math.round(width * 0.06)
		const lineStep = Math.max(8, Math.round(spacing * 0.1))
		for (let staff = 0; staff < staffCount; staff++) {
			const baseY = topY - staff * spacing
			for (let line = 0; line < 5; line++) {
				page.drawLine({
					start: { x: marginX, y: baseY - line * lineStep },
					end: { x: width - marginX, y: baseY - line * lineStep },
					thickness: 2,
					color: rgb(0, 0, 0),
				})
			}
			for (let bar = 0; bar <= 4; bar++) {
				const bx = marginX + Math.round(((width - marginX * 2) * bar) / 4)
				page.drawLine({
					start: { x: bx, y: baseY },
					end: { x: bx, y: baseY - lineStep * 4 },
					thickness: 2,
					color: rgb(0, 0, 0),
				})
			}
			for (let note = 0; note < 18; note++) {
				const nx = marginX + 24 + Math.round(((width - marginX * 2 - 48) * note) / 18)
				page.drawEllipse({
					x: nx,
					y: baseY - ((note + staff + p) % 5) * lineStep,
					xScale: Math.max(6, Math.round(width * 0.006)),
					yScale: Math.max(4.5, Math.round(lineStep * 0.48)),
					color: rgb(0, 0, 0),
				})
			}
		}
	}
	return Buffer.from(await doc.save())
}

async function createColorMarkedScrollPdf(pageCount = 8): Promise<Buffer> {
	const doc = await PDFDocument.create()
	for (let p = 0; p < pageCount; p++) {
		const pg = doc.addPage([1200, 1600])
		pg.drawRectangle({ x: 40, y: 40, width: 1120, height: 1520, borderColor: rgb(0, 0, 0), borderWidth: 4 })
		if (p === 0) {
			pg.drawRectangle({ x: 100, y: 500, width: 1000, height: 600, color: rgb(0.92, 0.08, 0.08) })
		} else if (p === pageCount - 1) {
			pg.drawRectangle({ x: 100, y: 500, width: 1000, height: 600, color: rgb(0.08, 0.16, 0.92) })
		}
	}
	return Buffer.from(await doc.save())
}

async function openScorePlayerWithPdf(
	page: Page,
	opts: {
		setlistId: number
		setlistName: string
		pdfBytes: Buffer
		layoutChoice?: 'auto' | 'single' | 'double' | 'continuous'
		backgroundColor?: string
		expectedCanvases?: number
	},
): Promise<Locator> {
	await setupMockApi(page)
	const setlist = {
		id: opts.setlistId,
		libraryId: 1,
		name: opts.setlistName,
		itemCount: 1,
		items: [
			{ id: 1, setlistId: opts.setlistId, songId: 5, position: 0, songTitle: 'Symphony No. 5', pageNum: 1 },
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
		await route.fulfill({ status: 200, contentType: 'application/pdf', body: opts.pdfBytes })
	})

	if (opts.layoutChoice || opts.backgroundColor !== undefined) {
		await page.addInitScript(({ layoutChoice, backgroundColor }) => {
			localStorage.setItem('sheetmusic:performance-viewer:library:1', JSON.stringify({
				layoutChoice: layoutChoice ?? 'auto',
				doublePageTurnMode: 'half',
				zoomChoice: 'fit-page',
				showAnnotations: true,
				interleaveSongs: false,
				...(backgroundColor !== undefined ? { backgroundColor } : {}),
			}))
		}, { layoutChoice: opts.layoutChoice, backgroundColor: opts.backgroundColor })
	}

	await page.setViewportSize({ width: 1280, height: 800 })
	await page.goto('/#/library/1/setlists')
	await page.getByRole('button', { name: opts.setlistName }).click()
	await page.getByRole('button', { name: 'Play Setlist' }).click()

	const dialog = page.getByRole('dialog', { name: opts.setlistName })
	await expect(dialog).toBeVisible()
	if (opts.expectedCanvases !== undefined) {
		await expect(dialog.locator('canvas.sheetmusic-pdf-page')).toHaveCount(opts.expectedCanvases)
	} else {
		await expect(dialog.locator('canvas.sheetmusic-pdf-page').first()).toBeVisible()
	}
	return dialog
}

async function performPinchSteps(
	page: Page,
	p0Start: [number, number],
	p1Start: [number, number],
	p0End: [number, number],
	p1End: [number, number],
	steps = 5,
): Promise<void> {
	await page.evaluate(async ({ p0Start, p1Start, p0End, p1End, steps }) => {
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
		container.dispatchEvent(mkEvt('touchstart', [mkTouch(1, p0Start[0], p0Start[1]), mkTouch(2, p1Start[0], p1Start[1])]))
		for (let s = 1; s <= steps; s++) {
			const f = s / steps
			const x0 = p0Start[0] + (p0End[0] - p0Start[0]) * f
			const y0 = p0Start[1] + (p0End[1] - p0Start[1]) * f
			const x1 = p1Start[0] + (p1End[0] - p1Start[0]) * f
			const y1 = p1Start[1] + (p1End[1] - p1Start[1]) * f
			container.dispatchEvent(mkEvt('touchmove', [mkTouch(1, x0, y0), mkTouch(2, x1, y1)]))
			await new Promise((r) => setTimeout(r, 16))
		}
	}, { p0Start, p1Start, p0End, p1End, steps })
}

async function releasePinch(
	page: Page,
	staggeredFinger2?: { x: number; y: number; driftX: number; driftY: number },
): Promise<{ leftoverPrevented: boolean }> {
	return page.evaluate(({ staggeredFinger2 }) => {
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
		let leftoverPrevented = false
		if (staggeredFinger2) {
			container.dispatchEvent(mkEvt('touchend', [mkTouch(2, staggeredFinger2.x, staggeredFinger2.y)]))
			const leftoverMove = mkEvt('touchmove', [
				mkTouch(2, staggeredFinger2.x + staggeredFinger2.driftX, staggeredFinger2.y + staggeredFinger2.driftY),
			])
			container.dispatchEvent(leftoverMove)
			leftoverPrevented = leftoverMove.defaultPrevented
		}
		container.dispatchEvent(mkEvt('touchend', []))
		return { leftoverPrevented }
	}, { staggeredFinger2 })
}

async function scrollToContinuousPage(page: Page, pageIndex: number): Promise<void> {
	await expect.poll(async () => {
		return page.evaluate((idx) => {
			const el = document.querySelector<HTMLElement>(`[data-page-index="${idx}"]`)
			el?.scrollIntoView({ behavior: 'auto', block: 'center' })
			return Boolean(el?.querySelector('canvas.sheetmusic-pdf-page'))
		}, pageIndex)
	}).toBe(true)
	await page.evaluate((idx) => {
		document.querySelector<HTMLElement>(`[data-page-index="${idx}"]`)?.scrollIntoView({ behavior: 'auto', block: 'center' })
	}, pageIndex)
	await page.waitForTimeout(200)
}

test.describe('ScorePlayer zoom stability and rendering fidelity', () => {
	test.use({ deviceScaleFactor: 2 })

	test('zooming in via overlapping Ctrl+wheel bursts and Zoom+ button stays smooth with zero preview flash, size regression, or page overlap', async ({ page, browserName }) => {
		const dialog = await openScorePlayerWithPdf(page, {
			setlistId: 88,
			setlistName: 'Zoom Test Setlist',
			pdfBytes: await createStaffScorePdf(4),
			expectedCanvases: 2,
		})

		await dialog.getByRole('button', { name: /Pin/i }).click().catch(() => {})

		// Warm L1 thumbnail cache via page strip to verify jump previews never fire on same-page zoom
		await dialog.getByRole('button', { name: /Pages|Jump to page/i }).first().click()
		const stripDialog = page.getByRole('dialog', { name: 'Jump to page' })
		await expect(stripDialog).toBeVisible()
		await expect.poll(async () =>
			stripDialog.locator('canvas').evaluateAll((els: HTMLCanvasElement[]) =>
				els.length >= 1 && els.every((c) => c.width > 0),
			),
		).toBe(true)
		await stripDialog.getByRole('button', { name: 'Close' }).click()
		await expect(stripDialog).toBeHidden()

		if (browserName === 'chromium') {
			const cdp = await page.context().newCDPSession(page)
			await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
		}

		await page.evaluate(() => {
			const container = document.querySelector<HTMLElement>('[data-test="pdf-viewer-container"]')!
			const stage = container.firstElementChild as HTMLElement
			const log: Array<any> = []
			;(window as any).__zoomLog = log

			const snap = (tag: string) => {
				const canvases = Array.from(stage.querySelectorAll<HTMLCanvasElement>('canvas'))
				const rects = canvases.map((c) => c.getBoundingClientRect())
				log.push({
					tag,
					sw: container.scrollWidth,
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
			;(window as any).__stopObservers = () => mo.disconnect()
		})

		// 1. Overlapping Ctrl+Wheel zoom in (2nd notch arrives while 1st commit is still rendering)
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

		expect(wheelLog.some((e: any) => e.hasPreview)).toBe(false)
		expect(btnLog.some((e: any) => e.hasPreview)).toBe(false)
		expect(wheelLog.every((e: any) => e.count === 2 && e.pixelWidths.every((w: number) => w > 0))).toBe(true)
		expect(btnLog.every((e: any) => e.count === 2 && e.pixelWidths.every((w: number) => w > 0))).toBe(true)

		// Monotonic visual growth across overlapping wheel zoom-in
		const wheelMutations = wheelLog.slice(1).filter((e: any) => e.tag === 'mutation')
		expect(wheelMutations.length).toBeGreaterThanOrEqual(2)
		for (let i = 1; i < wheelMutations.length; i++) {
			expect(wheelMutations[i].widths[0]).toBeGreaterThanOrEqual(wheelMutations[i - 1].widths[0] - 2)
		}

		// Proportionally scaled spine gap and non-overlapping full-width scroll area
		const initialGap = wheelLog[0].lefts[1] - wheelLog[0].rights[0]
		const initWidth = wheelLog[0].widths[0]
		const finalWheel = wheelLog[wheelLog.length - 1]
		expect(finalWheel.rights[0]).toBeLessThanOrEqual(finalWheel.lefts[1] + 1)
		expect(Math.abs((finalWheel.lefts[1] - finalWheel.rights[0]) - Math.round(initialGap * (finalWheel.widths[0] / initWidth)))).toBeLessThanOrEqual(2)
		expect(finalWheel.sw).toBeGreaterThanOrEqual(finalWheel.widths[0] + finalWheel.widths[1])

		const finalBtn = btnLog[btnLog.length - 1]
		expect(finalBtn.rights[0]).toBeLessThanOrEqual(finalBtn.lefts[1] + 1)
		expect(Math.abs((finalBtn.lefts[1] - finalBtn.rights[0]) - Math.round(initialGap * (finalBtn.widths[0] / initWidth)))).toBeLessThanOrEqual(2)
		expect(finalBtn.widths[0]).toBeGreaterThan(finalWheel.widths[0])
		expect(finalBtn.sw).toBeGreaterThanOrEqual(finalBtn.widths[0] + finalBtn.widths[1])
	})

	test('pinch-zoom release on high-DPI scanned PDFs and right-hand pages keeps both pages and scaled spine gap stationary', async ({ page }) => {
		// 300-DPI A4 scanned score (2480x3508) whose fit-page scale is < 0.25
		await openScorePlayerWithPdf(page, {
			setlistId: 89,
			setlistName: 'Pinch Release Setlist',
			pdfBytes: await createStaffScorePdf(4, [2480, 3508]),
			expectedCanvases: 2,
		})
		await page.waitForTimeout(300)

		const snapCanvases = () => page.evaluate(() => {
			const container = document.querySelector<HTMLElement>('[data-test="pdf-viewer-container"]')!
			const stage = container.firstElementChild as HTMLElement
			const cRect = container.getBoundingClientRect()
			return {
				transform: stage.style.transform,
				canvases: Array.from(stage.querySelectorAll<HTMLCanvasElement>('canvas.sheetmusic-pdf-page')).map((c) => {
					const r = c.getBoundingClientRect()
					return {
						l: Math.round(r.left - cRect.left),
						t: Math.round(r.top - cRect.top),
						w: Math.round(r.width),
						h: Math.round(r.height),
					}
				}),
			}
		})

		const runPinchCheck = async (
			p0Start: [number, number],
			p1Start: [number, number],
			p0End: [number, number],
			p1End: [number, number],
		) => {
			await performPinchSteps(page, p0Start, p1Start, p0End, p1End)
			const beforeRelease = await snapCanvases()
			const { leftoverPrevented } = await releasePinch(page, { x: p1End[0], y: p1End[1], driftX: 40, driftY: 25 })
			await page.waitForTimeout(500)
			const afterCommit = await snapCanvases()
			return { beforeRelease, afterCommit, leftoverPrevented }
		}

		// 1. Pinch-in on Page 2 + pan, 2. Pinch-in again while zoomed, 3. Pinch-out
		const pinch1 = await runPinchCheck([860, 400], [1060, 400], [790, 430], [1150, 430])
		expect(pinch1.leftoverPrevented).toBe(true)
		expect(pinch1.afterCommit.transform).toBe('')

		const pinch2 = await runPinchCheck([750, 350], [950, 350], [670, 310], [1050, 310])
		expect(pinch2.afterCommit.transform).toBe('')

		const pinch3 = await runPinchCheck([600, 400], [1050, 400], [740, 400], [910, 400])

		for (const pinch of [pinch1, pinch2, pinch3]) {
			const gapBefore = pinch.beforeRelease.canvases[1].l - (pinch.beforeRelease.canvases[0].l + pinch.beforeRelease.canvases[0].w)
			const gapAfter = pinch.afterCommit.canvases[1].l - (pinch.afterCommit.canvases[0].l + pinch.afterCommit.canvases[0].w)
			expect(Math.abs(gapAfter - gapBefore)).toBeLessThanOrEqual(2)
			expect(Math.abs(pinch.afterCommit.canvases[0].l - pinch.beforeRelease.canvases[0].l)).toBeLessThanOrEqual(4)
			expect(Math.abs(pinch.afterCommit.canvases[1].l - pinch.beforeRelease.canvases[1].l)).toBeLessThanOrEqual(4)
			expect(Math.abs(pinch.afterCommit.canvases[1].t - pinch.beforeRelease.canvases[1].t)).toBeLessThanOrEqual(4)
			expect(Math.abs(pinch.afterCommit.canvases[1].w - pinch.beforeRelease.canvases[1].w)).toBeLessThanOrEqual(4)
			expect(Math.abs(pinch.afterCommit.canvases[1].h - pinch.beforeRelease.canvases[1].h)).toBeLessThanOrEqual(4)
		}
	})

	test('tablet two-page SxS zoom renders crisp pages, proportionally scaled spine gap, and pixel-continuous frames across pinch release', async ({ page }) => {
		await openScorePlayerWithPdf(page, {
			setlistId: 91,
			setlistName: 'Tablet Render Fidelity Setlist',
			pdfBytes: await createStaffScorePdf(4),
			layoutChoice: 'auto',
			backgroundColor: '#1e1e1e',
			expectedCanvases: 2,
		})
		await page.waitForTimeout(300)

		// Start rAF painted-frame audit across the entire zoom sequence
		await page.evaluate(() => {
			const stage = document.querySelector<HTMLElement>('[data-test="pdf-viewer-container"]')?.firstElementChild as HTMLElement
			const frames: Array<{ count: number; hasPreview: boolean; zeroPixels: boolean }> = []
			let active = true
			const tick = () => {
				if (!active) return
				const canvases = Array.from(stage.querySelectorAll<HTMLCanvasElement>('canvas'))
				frames.push({
					count: canvases.length,
					hasPreview: canvases.some((c) => c.classList.contains('sheetmusic-pdf-page-preview')),
					zeroPixels: canvases.some((c) => c.width === 0 || c.height === 0),
				})
				requestAnimationFrame(tick)
			}
			requestAnimationFrame(tick)
			;(window as any).__stopRafAudit = () => {
				active = false
				return frames
			}
		})

		// Initial fit-page screenshot pixels: 2 crisp pages with ~8 device px (4 CSS px) spine gap
		const fitShot = await page.screenshot({ clip: STAGE_CLIP })
		const fitScan = await analyzeScreenshot(page, fitShot)
		expect(fitScan.paperSpans).toHaveLength(2)
		expect(fitScan.darkInkPixels).toBeGreaterThan(200)
		const fitPixelGap = fitScan.paperSpans[1].startX - fitScan.paperSpans[0].endX
		expect(fitPixelGap).toBeGreaterThanOrEqual(4)
		expect(fitPixelGap).toBeLessThanOrEqual(12)

		const verifyPinchScreenshotTransition = async (
			p0Start: [number, number],
			p1Start: [number, number],
			p0End: [number, number],
			p1End: [number, number],
		) => {
			await performPinchSteps(page, p0Start, p1Start, p0End, p1End)
			const beforeReleaseShot = await page.screenshot({ clip: STAGE_CLIP })
			await releasePinch(page)
			await page.waitForTimeout(550)
			const afterCommitShot = await page.screenshot({ clip: STAGE_CLIP })

			const beforeScan = await analyzeScreenshot(page, beforeReleaseShot)
			const afterScan = await analyzeScreenshot(page, afterCommitShot)
			const diff = await compareScreenshots(page, beforeReleaseShot, afterCommitShot)
			return { beforeScan, afterScan, diff }
		}

		// 1. Pinch-in (~1.8x): rendered pixel gap scales up and stays locked on release
		const step1 = await verifyPinchScreenshotTransition([540, 400], [740, 400], [460, 400], [820, 400])
		expect(step1.beforeScan.paperSpans).toHaveLength(2)
		expect(step1.afterScan.paperSpans).toHaveLength(2)
		expect(step1.afterScan.darkInkPixels).toBeGreaterThan(200)
		const gap1Before = step1.beforeScan.paperSpans[1].startX - step1.beforeScan.paperSpans[0].endX
		const gap1After = step1.afterScan.paperSpans[1].startX - step1.afterScan.paperSpans[0].endX
		expect(gap1After).toBeGreaterThan(fitPixelGap + 2)
		expect(Math.abs(gap1After - gap1Before)).toBeLessThanOrEqual(4)
		expect(Math.abs(step1.afterScan.paperSpans[0].endX - step1.beforeScan.paperSpans[0].endX)).toBeLessThanOrEqual(6)
		expect(Math.abs(step1.afterScan.paperSpans[1].startX - step1.beforeScan.paperSpans[1].startX)).toBeLessThanOrEqual(6)
		expect(step1.diff.mae).toBeLessThan(10)

		// 2. Pinch-in further (~1.5x more): gap scales up again seamlessly
		const step2 = await verifyPinchScreenshotTransition([540, 400], [740, 400], [490, 400], [790, 400])
		expect(step2.beforeScan.paperSpans).toHaveLength(2)
		expect(step2.afterScan.paperSpans).toHaveLength(2)
		const gap2Before = step2.beforeScan.paperSpans[1].startX - step2.beforeScan.paperSpans[0].endX
		const gap2After = step2.afterScan.paperSpans[1].startX - step2.afterScan.paperSpans[0].endX
		expect(gap2After).toBeGreaterThan(gap1After + 2)
		expect(Math.abs(gap2After - gap2Before)).toBeLessThanOrEqual(4)
		expect(step2.diff.mae).toBeLessThan(10)

		// 3. Pinch-out: gap shrinks proportionally with zero release jump
		const step3 = await verifyPinchScreenshotTransition([440, 400], [840, 400], [540, 400], [740, 400])
		expect(step3.beforeScan.paperSpans).toHaveLength(2)
		expect(step3.afterScan.paperSpans).toHaveLength(2)
		const gap3Before = step3.beforeScan.paperSpans[1].startX - step3.beforeScan.paperSpans[0].endX
		const gap3After = step3.afterScan.paperSpans[1].startX - step3.afterScan.paperSpans[0].endX
		expect(gap3After).toBeLessThan(gap2After - 2)
		expect(Math.abs(gap3After - gap3Before)).toBeLessThanOrEqual(4)
		expect(step3.diff.mae).toBeLessThan(10)

		// Every painted frame stayed non-blank and preview-free
		const rafFrames = await page.evaluate(() => (window as any).__stopRafAudit())
		expect(rafFrames.length).toBeGreaterThan(10)
		expect(rafFrames.every((f: any) => f.count === 2 && !f.hasPreview && !f.zeroPixels)).toBe(true)
	})

	test('scroll mode last-page zoom visually keeps rendering the last page across pinch, Ctrl+wheel, and Zoom+ button', async ({ page }) => {
		const dialog = await openScorePlayerWithPdf(page, {
			setlistId: 92,
			setlistName: 'Scroll Visual Identity Setlist',
			pdfBytes: await createColorMarkedScrollPdf(8),
			layoutChoice: 'continuous',
			backgroundColor: '#1e1e1e',
		})
		await expect(dialog.locator('[data-page-index="1"] canvas.sheetmusic-pdf-page')).toBeVisible()
		await dialog.getByRole('button', { name: /Pin/i }).click().catch(() => {})

		// Confirm Page 1 initially renders red marker pixels
		const page1Scan = await analyzeScreenshot(page, await page.screenshot({ clip: STAGE_CLIP }))
		expect(page1Scan.redPixels).toBeGreaterThan(5000)
		expect(page1Scan.bluePixels).toBe(0)

		// Scroll to Page 8 (last page) and confirm rendered pixels are BLUE (0 red)
		await scrollToContinuousPage(page, 8)
		const page8BeforeScan = await analyzeScreenshot(page, await page.screenshot({ clip: STAGE_CLIP }))
		expect(page8BeforeScan.bluePixels).toBeGreaterThan(5000)
		expect(page8BeforeScan.redPixels).toBe(0)
		expect(page8BeforeScan.paperSpans).toHaveLength(1)

		// 1. Pinch-zoom in on Page 8 -> rendered pixels stay BLUE and paper widens
		await performPinchSteps(page, [560, 400], [720, 400], [480, 400], [800, 400], 4)
		await releasePinch(page)
		await page.waitForTimeout(600)

		const page8AfterPinch = await analyzeScreenshot(page, await page.screenshot({ clip: STAGE_CLIP }))
		expect(page8AfterPinch.bluePixels).toBeGreaterThan(page8BeforeScan.bluePixels)
		expect(page8AfterPinch.redPixels).toBe(0)
		expect(page8AfterPinch.paperSpans[0].width).toBeGreaterThan(page8BeforeScan.paperSpans[0].width)

		// 2. Ctrl+Wheel zoom-in on Page 8 -> stays BLUE and grows again
		await page.evaluate(() => {
			const container = document.querySelector<HTMLElement>('[data-test="pdf-viewer-container"]')!
			container.dispatchEvent(new WheelEvent('wheel', {
				deltaY: -180, ctrlKey: true, clientX: 640, clientY: 400, bubbles: true, cancelable: true,
			}))
		})
		await page.waitForTimeout(600)

		const page8AfterWheel = await analyzeScreenshot(page, await page.screenshot({ clip: STAGE_CLIP }))
		expect(page8AfterWheel.bluePixels).toBeGreaterThan(page8AfterPinch.bluePixels)
		expect(page8AfterWheel.redPixels).toBe(0)

		// 3. Bottom-bar Zoom+ button on Page 8 -> stays BLUE and grows again
		const zoomBtn = dialog.locator('[data-test="performance-zoom-button"]')
		if (!(await zoomBtn.isVisible())) {
			await page.mouse.click(640, 400)
		}
		await zoomBtn.click()
		await dialog.locator('[data-test="performance-zoom-in"]').click()
		await page.waitForTimeout(600)

		const page8AfterBtn = await analyzeScreenshot(page, await page.screenshot({ clip: STAGE_CLIP }))
		expect(page8AfterBtn.bluePixels).toBeGreaterThan(5000)
		expect(page8AfterBtn.redPixels).toBe(0)
	})
})
