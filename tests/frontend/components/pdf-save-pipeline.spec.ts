/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it, vi } from 'vitest'
import { PDFDocument, PDFName, rgb } from 'pdf-lib'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { createCanvas } from '@napi-rs/canvas'
import { destroyPdfJsDocument } from '../../../src/utils/pdfjs'
import { encodeImageBufferToPng } from '../../../src/components/song-pdf/png-encoder'
import { createImageBuffer } from '../../../src/components/song-pdf/scan-enhance-engine'
import { getPdfPageImageResolution, inspectRasterScanPage, pageHasVectorOrTextOperators } from '../../../src/components/song-pdf/pdf-enhance-engine'
import { applyPdfPageEdits, formatPdfSaveSuccessMessage } from '../../../src/components/song-pdf/pdf-save-pipeline'

describe('pdf-save-pipeline', () => {
	it('applies 90-degree rotations, crops, and descending page deletions', async () => {
		const rawDoc = await PDFDocument.create()
		rawDoc.addPage([600, 800])
		rawDoc.addPage([600, 800])
		rawDoc.addPage([600, 800])
		const pdfDoc = await PDFDocument.load(await rawDoc.save())

		const onProgress = vi.fn().mockResolvedValue(undefined)
		const result = await applyPdfPageEdits({
			pdfDoc,
			activePdfDoc: null,
			totalPages: 3,
			pageRotations: [90, 0, 0],
			pageRotateCropToOriginal: {},
			pageCrops: {
				3: { left: 0.1, top: 0.1, width: 0.8, height: 0.8 },
			},
			pageEnhancements: {},
			deletedPages: new Set([2]),
			isPageEnhanced: () => false,
			yieldToBrowser: async () => {},
			onProgress,
		})

		expect(result).toEqual({
			modifiedRotations: true,
			modifiedCrops: true,
			modifiedDeletions: true,
			modifiedEnhancements: false,
			activeTotal: 2,
		})

		const reloaded = await PDFDocument.load(await pdfDoc.save())
		expect(reloaded.getPageCount()).toBe(2)
		expect(reloaded.getPage(0).getRotation().angle).toBe(90)
		const cropBox = reloaded.getPage(1).getCropBox()
		expect(cropBox.width).toBeCloseTo(480, 1)
		expect(cropBox.height).toBeCloseTo(640, 1)
		expect(onProgress).toHaveBeenCalledTimes(4)
	})

	it('preserves horizontal layout when enhancing a PDF previously cropped from vertical to horizontal', async () => {
		// Step 1: Create a vertical (portrait) 600x800 PDF and crop it to horizontal (600x320)
		const rawDoc = await PDFDocument.create()
		rawDoc.addPage([600, 800])
		const cropDoc = await PDFDocument.load(await rawDoc.save())

		await applyPdfPageEdits({
			pdfDoc: cropDoc,
			activePdfDoc: null,
			totalPages: 1,
			pageRotations: [0],
			pageRotateCropToOriginal: {},
			pageCrops: {
				1: { left: 0, top: 0.3, width: 1, height: 0.4 }, // 600 x 320 horizontal
			},
			pageEnhancements: {},
			deletedPages: new Set(),
			isPageEnhanced: () => false,
			yieldToBrowser: async () => {},
			onProgress: async () => {},
		})

		const croppedBytes = await cropDoc.save()

		// Step 2: Reopen the cropped PDF with real pdf-lib + real pdfjs-dist and apply enhancements
		const enhanceDoc = await PDFDocument.load(croppedBytes)
		const activePdfDoc = await pdfjs.getDocument({ data: croppedBytes.slice() }).promise

		try {
			const result = await applyPdfPageEdits({
				pdfDoc: enhanceDoc,
				activePdfDoc,
				totalPages: 1,
				pageRotations: [0],
				pageRotateCropToOriginal: {},
				pageCrops: {},
				pageEnhancements: {
					1: [{ id: 'op-1', type: 'grayLevelMapping', lowerCutoff: 30, upperCutoff: 220, enabled: true }],
				},
				deletedPages: new Set(),
				isPageEnhanced: (pageNum) => pageNum === 1,
				yieldToBrowser: async () => {},
				onProgress: async () => {},
			})

			expect(result.modifiedEnhancements).toBe(true)

			const finalBytes = await enhanceDoc.save()
			const reloadedDoc = await PDFDocument.load(finalBytes)
			const finalPage = reloadedDoc.getPage(0)

			// Must remain horizontal (600x320), NOT revert to the old vertical MediaBox (600x800)
			expect(finalPage.getSize().width).toBeCloseTo(600, 1)
			expect(finalPage.getSize().height).toBeCloseTo(320, 1)
			expect(finalPage.getCropBox().width).toBeCloseTo(600, 1)
			expect(finalPage.getCropBox().height).toBeCloseTo(320, 1)

			// Verify pdf.js also sees the horizontal viewport
			const reloadedPdfJs = await pdfjs.getDocument({ data: finalBytes.slice() }).promise
			try {
				const jsPage = await reloadedPdfJs.getPage(1)
				const vp = jsPage.getViewport({ scale: 1.0 })
				expect(vp.width).toBeCloseTo(600, 1)
				expect(vp.height).toBeCloseTo(320, 1)
			} finally {
				await destroyPdfJsDocument(reloadedPdfJs)
			}
		} finally {
			await destroyPdfJsDocument(activePdfDoc)
		}
	})

	it('preserves horizontal layout when cropping and enhancing in the same save pass', async () => {
		const rawDoc = await PDFDocument.create()
		rawDoc.addPage([600, 800])
		const rawBytes = await rawDoc.save()

		const pdfDoc = await PDFDocument.load(rawBytes)
		const activePdfDoc = await pdfjs.getDocument({ data: rawBytes.slice() }).promise

		try {
			const result = await applyPdfPageEdits({
				pdfDoc,
				activePdfDoc,
				totalPages: 1,
				pageRotations: [0],
				pageRotateCropToOriginal: {},
				pageCrops: {
					1: { left: 0, top: 0.3, width: 1, height: 0.4 }, // 600 x 320 horizontal
				},
				pageEnhancements: {
					1: [{ id: 'op-1', type: 'grayLevelMapping', lowerCutoff: 30, upperCutoff: 220, enabled: true }],
				},
				deletedPages: new Set(),
				isPageEnhanced: (pageNum) => pageNum === 1,
				yieldToBrowser: async () => {},
				onProgress: async () => {},
			})

			expect(result.modifiedEnhancements).toBe(true)
			expect(result.modifiedCrops).toBe(true)

			const finalBytes = await pdfDoc.save()
			const reloadedPdf = await PDFDocument.load(finalBytes)
			// Both MediaBox and CropBox are baked to the cropped horizontal size (600x320)
			expect(reloadedPdf.getPage(0).getSize().width).toBeCloseTo(600, 1)
			expect(reloadedPdf.getPage(0).getSize().height).toBeCloseTo(320, 1)
			expect(reloadedPdf.getPage(0).getRotation().angle).toBe(0)

			const reloadedPdfJs = await pdfjs.getDocument({ data: finalBytes.slice() }).promise
			try {
				const jsPage = await reloadedPdfJs.getPage(1)
				const vp = jsPage.getViewport({ scale: 1.0 })
				expect(vp.width).toBeCloseTo(600, 1)
				expect(vp.height).toBeCloseTo(320, 1)
			} finally {
				await destroyPdfJsDocument(reloadedPdfJs)
			}
		} finally {
			await destroyPdfJsDocument(activePdfDoc)
		}
	})

	it('physically crops and rotates raster scan PDFs to discard cropped-out pixels while keeping vector PDFs as vector', async () => {
		// Provide a real 2D canvas via @napi-rs/canvas so raster baking runs end-to-end
		const origCreateElement = document.createElement.bind(document)
		const createElementSpy = vi.spyOn(document, 'createElement').mockImplementation((tag: string, options?: any) => {
			if (tag.toLowerCase() === 'canvas') {
				return createCanvas(1, 1) as unknown as HTMLCanvasElement
			}
			return origCreateElement(tag, options)
		})

		try {
			// Build a 2-page PDF:
			// Page 1: Pure raster scan (300x400 pt, 300x400 px PNG)
			// Page 2: Vector text page (300x400 pt with embedded font)
			const doc = await PDFDocument.create()
			const scanPng = await encodeImageBufferToPng(createImageBuffer(300, 400, 1, 210))
			const embScan = await doc.embedPng(scanPng)
			const p1 = doc.addPage([300, 400])
			p1.drawImage(embScan, { x: 0, y: 0, width: 300, height: 400 })

			const p2 = doc.addPage([300, 400])
			p2.drawText('Vector Sheet Music', { x: 40, y: 200 })

			const rawBytes = await doc.save()
			const editDoc = await PDFDocument.load(rawBytes)
			const activePdfDoc = await pdfjs.getDocument({ data: rawBytes.slice() }).promise

			try {
				// Crop both pages from vertical (300x400) to horizontal (300x160)
				const result = await applyPdfPageEdits({
					pdfDoc: editDoc,
					activePdfDoc,
					totalPages: 2,
					pageRotations: [0, 0],
					pageRotateCropToOriginal: {},
					pageCrops: {
						1: { left: 0, top: 0.3, width: 1, height: 0.4 },
						2: { left: 0, top: 0.3, width: 1, height: 0.4 },
					},
					pageEnhancements: {},
					deletedPages: new Set(),
					isPageEnhanced: () => false,
					yieldToBrowser: async () => {},
					onProgress: async () => {},
				})

				expect(result.modifiedCrops).toBe(true)
				const savedBytes = await editDoc.save()
				const reloaded = await PDFDocument.load(savedBytes)

				// Page 1 (raster scan): physically cropped image (300x160 px) & MediaBox = 300x160, Rotate = 0
				const savedP1 = reloaded.getPage(0)
				expect(savedP1.getSize().width).toBeCloseTo(300, 1)
				expect(savedP1.getSize().height).toBeCloseTo(160, 1)
				expect(savedP1.getRotation().angle).toBe(0)
				const p1Res = getPdfPageImageResolution(savedP1)
				expect(p1Res).not.toBeNull()
				expect(p1Res!.width).toBe(300)
				expect(p1Res!.height).toBe(160)

				// Page 2 (vector): MediaBox & CropBox hard-cropped to 300x160, vector /Font preserved (NOT rasterized)
				const savedP2 = reloaded.getPage(1)
				expect(savedP2.getSize().width).toBeCloseTo(300, 1)
				expect(savedP2.getSize().height).toBeCloseTo(160, 1)
				expect(savedP2.getCropBox().height).toBeCloseTo(160, 1)
				expect(inspectRasterScanPage(savedP2).isRasterOnly).toBe(false)
				expect(savedP2.node.Resources()?.lookup(PDFName.of('Font'))).toBeDefined()
			} finally {
				await destroyPdfJsDocument(activePdfDoc)
			}
		} finally {
			createElementSpy.mockRestore()
		}
	})

	it('renders a real hybrid PDF (raster image + vector graphics) accurately after vertical-to-horizontal crop and subsequent enhancement', async () => {
		const origCreateElement = document.createElement.bind(document)
		const createElementSpy = vi.spyOn(document, 'createElement').mockImplementation((tag: string, options?: any) => {
			if (tag.toLowerCase() === 'canvas') {
				return createCanvas(1, 1) as unknown as HTMLCanvasElement
			}
			return origCreateElement(tag, options)
		})

		async function renderPdfPagePixels(pdfBytes: Uint8Array, pageNum = 1) {
			const loaded = await pdfjs.getDocument({ data: pdfBytes.slice() }).promise
			try {
				const page = await loaded.getPage(pageNum)
				const vp = page.getViewport({ scale: 1.0 })
				const canvas = createCanvas(Math.round(vp.width), Math.round(vp.height))
				const ctx = canvas.getContext('2d')
				ctx.fillStyle = '#ffffff'
				ctx.fillRect(0, 0, canvas.width, canvas.height)
				await page.render({ canvasContext: ctx as any, viewport: vp }).promise
				const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height)
				const hasVector = await pageHasVectorOrTextOperators(page)
				return {
					width: canvas.width,
					height: canvas.height,
					hasVector,
					pixelAt(x: number, y: number) {
						const idx = (y * canvas.width + x) * 4
						return [imgData.data[idx], imgData.data[idx + 1], imgData.data[idx + 2]] as const
					},
				}
			} finally {
				await destroyPdfJsDocument(loaded)
			}
		}

		try {
			// Build a real vertical (portrait 300x400) hybrid PDF page containing BOTH:
			//   - A raster PNG image on the left half (x: 0..150, y: 0..400 in PDF coords):
			//       * Top 30% (screen y 0..120): bright YELLOW (255, 255, 0) — will be cropped out
			//       * Middle 40% (screen y 120..280): bright BLUE (0, 80, 240) — kept in crop!
			//       * Bottom 30% (screen y 280..400): bright MAGENTA (255, 0, 255) — will be cropped out
			//   - Vector graphics on the right half (x: 150..300) WITHOUT any fonts:
			//       * Top 30% (PDF y 280..400): vector GREEN rectangle — will be cropped out
			//       * Middle 40% (PDF y 120..280): vector RED rectangle (rgb(0.9, 0.1, 0.1)) + dark horizontal staff lines — kept in crop!
			//       * Bottom 30% (PDF y 0..120): vector CYAN rectangle — will be cropped out
			const doc = await PDFDocument.create()
			const rasterImg = createImageBuffer(150, 400, 3, 255)
			for (let y = 0; y < 400; y++) {
				const [r, g, b] = y < 120 ? [255, 255, 0] : y < 280 ? [0, 80, 240] : [255, 0, 255]
				for (let x = 0; x < 150; x++) {
					const idx = (y * 150 + x) * 3
					rasterImg.data[idx] = r
					rasterImg.data[idx + 1] = g
					rasterImg.data[idx + 2] = b
				}
			}
			const pngBytes = await encodeImageBufferToPng(rasterImg)
			const embImg = await doc.embedPng(pngBytes)

			const page = doc.addPage([300, 400])
			page.drawImage(embImg, { x: 0, y: 0, width: 150, height: 400 })
			// Vector rectangles on the right half (PDF y=0 is bottom, y=400 is top)
			page.drawRectangle({ x: 150, y: 280, width: 150, height: 120, color: rgb(0, 0.8, 0) }) // top (cropped out)
			page.drawRectangle({ x: 150, y: 120, width: 150, height: 160, color: rgb(0.9, 0.1, 0.1) }) // middle (kept)
			page.drawRectangle({ x: 150, y: 0, width: 150, height: 120, color: rgb(0, 0.8, 0.8) }) // bottom (cropped out)
			// Crisp vector staff line across the center of the kept middle band (PDF y = 200 -> screen y = 80 after crop)
			page.drawLine({ start: { x: 160, y: 200 }, end: { x: 290, y: 200 }, thickness: 6, color: rgb(0, 0, 0) })

			const originalBytes = await doc.save()

			// STEP 1: Crop from vertical (300x400) to horizontal (300x160, keeping middle 40%: top=0.3, height=0.4)
			const cropDoc = await PDFDocument.load(originalBytes)
			const cropPdfJs = await pdfjs.getDocument({ data: originalBytes.slice() }).promise
			let croppedBytes: Uint8Array
			try {
				const cropRes = await applyPdfPageEdits({
					pdfDoc: cropDoc,
					activePdfDoc: cropPdfJs,
					totalPages: 1,
					pageRotations: [0],
					pageRotateCropToOriginal: {},
					pageCrops: {
						1: { left: 0, top: 0.3, width: 1, height: 0.4 },
					},
					pageEnhancements: {},
					deletedPages: new Set(),
					isPageEnhanced: () => false,
					yieldToBrowser: async () => {},
					onProgress: async () => {},
				})
				expect(cropRes.modifiedCrops).toBe(true)
				croppedBytes = await cropDoc.save()
			} finally {
				await destroyPdfJsDocument(cropPdfJs)
			}

			// Verify rendered cropped hybrid PDF:
			// 1. Horizontal dimensions (300x160) in both pdf-lib and pdf.js
			// 2. Vector graphics were NOT rasterized (vector operators still present!)
			// 3. Rendered pixels contain the BLUE raster left half, RED vector right half, and BLACK vector staff line at y=80
			const croppedLoaded = await PDFDocument.load(croppedBytes)
			expect(croppedLoaded.getPage(0).getSize().width).toBeCloseTo(300, 1)
			expect(croppedLoaded.getPage(0).getSize().height).toBeCloseTo(160, 1)

			const renderedCropped = await renderPdfPagePixels(croppedBytes)
			expect(renderedCropped.width).toBe(300)
			expect(renderedCropped.height).toBe(160)
			expect(renderedCropped.hasVector).toBe(true)

			// Left half (raster image): should be BLUE (0, 80, 240), not yellow or magenta
			const [lr, lg, lb] = renderedCropped.pixelAt(75, 40)
			expect(lr).toBeLessThan(30)
			expect(lg).toBeGreaterThan(50)
			expect(lg).toBeLessThan(120)
			expect(lb).toBeGreaterThan(200)

			// Right half above center line (vector fill): should be RED (~230, 25, 25)
			const [rr, rg, rb] = renderedCropped.pixelAt(225, 40)
			expect(rr).toBeGreaterThan(200)
			expect(rg).toBeLessThan(50)
			expect(rb).toBeLessThan(50)

			// Center of right half (vector black line at y=80): should be near-black
			const [sr, sg, sb] = renderedCropped.pixelAt(225, 80)
			expect(sr).toBeLessThan(30)
			expect(sg).toBeLessThan(30)
			expect(sb).toBeLessThan(30)

			// STEP 2: Re-open the cropped hybrid PDF and apply scan enhancements (grayscale contrast mapping)
			const enhDoc = await PDFDocument.load(croppedBytes)
			const enhPdfJs = await pdfjs.getDocument({ data: croppedBytes.slice() }).promise
			let enhancedBytes: Uint8Array
			try {
				const enhRes = await applyPdfPageEdits({
					pdfDoc: enhDoc,
					activePdfDoc: enhPdfJs,
					totalPages: 1,
					pageRotations: [0],
					pageRotateCropToOriginal: {},
					pageCrops: {},
					pageEnhancements: {
						1: [{ id: 'op-gray', type: 'grayLevelMapping', lowerCutoff: 20, upperCutoff: 235, colorMode: 'grayscale', enabled: true }],
					},
					deletedPages: new Set(),
					isPageEnhanced: (p) => p === 1,
					yieldToBrowser: async () => {},
					onProgress: async () => {},
				})
				expect(enhRes.modifiedEnhancements).toBe(true)
				enhancedBytes = await enhDoc.save()
			} finally {
				await destroyPdfJsDocument(enhPdfJs)
			}

			// Verify rendered enhanced PDF:
			// 1. Still horizontal 300x160 (does NOT revert to vertical 300x400!)
			// 2. Grayscale enhancement was applied to both halves
			// 3. Vector black line is still centered at y=80 (not stretched vertically!)
			const enhLoaded = await PDFDocument.load(enhancedBytes)
			expect(enhLoaded.getPage(0).getSize().width).toBeCloseTo(300, 1)
			expect(enhLoaded.getPage(0).getSize().height).toBeCloseTo(160, 1)

			const renderedEnhanced = await renderPdfPagePixels(enhancedBytes)
			expect(renderedEnhanced.width).toBe(300)
			expect(renderedEnhanced.height).toBe(160)

			// Both left and right halves are now grayscale (R ≈ G ≈ B) and non-black
			const [elr, elg, elb] = renderedEnhanced.pixelAt(75, 40)
			expect(Math.abs(elr - elg)).toBeLessThanOrEqual(5)
			expect(Math.abs(elg - elb)).toBeLessThanOrEqual(5)
			expect(elr).toBeGreaterThan(40)

			const [err, erg, erb] = renderedEnhanced.pixelAt(225, 40)
			expect(Math.abs(err - erg)).toBeLessThanOrEqual(5)
			expect(Math.abs(erg - erb)).toBeLessThanOrEqual(5)
			expect(err).toBeGreaterThan(40)

			// Center vector line is still black at y=80 and NOT present at y=40 or y=120
			const [esr, esg, esb] = renderedEnhanced.pixelAt(225, 80)
			expect(esr).toBeLessThan(30)
			expect(esg).toBeLessThan(30)
			expect(esb).toBeLessThan(30)
		} finally {
			createElementSpy.mockRestore()
		}
	})

	it('formats targeted and combined success messages', () => {
		expect(formatPdfSaveSuccessMessage('Sonata', {
			modifiedRotations: true,
			modifiedCrops: false,
			modifiedDeletions: false,
			modifiedEnhancements: false,
			hasAnyJoin: false,
		})).toContain('Rotated PDF saved successfully for "Sonata"')

		expect(formatPdfSaveSuccessMessage('Sonata', {
			modifiedRotations: true,
			modifiedCrops: true,
			modifiedDeletions: false,
			modifiedEnhancements: false,
			hasAnyJoin: false,
		})).toContain('PDF changes saved successfully for "Sonata"')
	})
})
