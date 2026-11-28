import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { degrees, PDFDocument } from 'pdf-lib'
import {
	computeExactPageScale,
	executeEnhancePage,
	formatByteSize,
	getPdfPageImageResolution,
	inspectPdfPageResolution,
	inspectRasterScanPage,
	pruneUnreferencedPdfObjects,
	resolvePageRenderScale,
} from '../../../src/components/song-pdf/pdf-enhance-engine'
import { encodeImageBufferToJpeg } from '../../../src/components/song-pdf/jpeg-encoder'
import { applyPipeline, createImageBuffer } from '../../../src/components/song-pdf/scan-enhance-engine'
import { encodeImageBufferToPng } from '../../../src/components/song-pdf/png-encoder'
import type { GaussianOp, GrayLevelMappingOp } from '../../../src/components/song-pdf/scan-types'

const fixturePdfPath = path.resolve(__dirname, '../../fixtures/sample.pdf')
const samplePdfBytes = fs.readFileSync(fixturePdfPath)

describe('pdf-enhance-engine', () => {
	describe('encodeImageBufferToPng', () => {
		it('encodes grayscale ImageBuffer into a valid PNG byte array', async () => {
			const img = createImageBuffer(4, 4, 1, 128)
			const pngBytes = await encodeImageBufferToPng(img)

			// PNG signature check: 137, 80, 78, 71, 13, 10, 26, 10
			expect(pngBytes.length).toBeGreaterThan(30)
			expect(Array.from(pngBytes.subarray(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10])

			// Embed into PDF to verify validity
			const doc = await PDFDocument.create()
			const embedded = await doc.embedPng(pngBytes)
			expect(embedded.width).toBe(4)
			expect(embedded.height).toBe(4)
		})

		it('encodes RGBA ImageBuffer into a valid PNG byte array', async () => {
			const img = createImageBuffer(4, 4, 4, 255)
			const pngBytes = await encodeImageBufferToPng(img)

			const doc = await PDFDocument.create()
			const embedded = await doc.embedPng(pngBytes)
			expect(embedded.width).toBe(4)
			expect(embedded.height).toBe(4)
		})
	})

	describe('executeEnhancePage', () => {
		it('replaces a PDF page with the enhanced image without mocks on real sample.pdf', async () => {
			const doc = await PDFDocument.load(samplePdfBytes)
			const origCount = doc.getPageCount()
			const origSize = doc.getPage(0).getSize()
			const origRotation = doc.getPage(0).getRotation()

			// Create a synthetic scan page and run enhancement pipeline
			const sourceScan = createImageBuffer(20, 30, 1, 150)
			// Add some music staves/notes
			sourceScan.data[5 * 20 + 10] = 20
			sourceScan.data[15 * 20 + 10] = 20

			const ops: (GaussianOp | GrayLevelMappingOp)[] = [
				{ id: '1', type: 'gaussian', size: 3, enabled: true },
				{ id: '2', type: 'grayLevelMapping', lowerCutoff: 30, upperCutoff: 200, enabled: true },
			]
			const enhanced = applyPipeline(sourceScan, ops)

			await executeEnhancePage(doc, {
				pageIndex: 0,
				enhancedImageBuffer: enhanced,
			})

			// Page count must be preserved
			expect(doc.getPageCount()).toBe(origCount)

			// Page dimensions must be preserved
			const newPage = doc.getPage(0)
			expect(newPage.getSize().width).toBeCloseTo(origSize.width, 1)
			expect(newPage.getSize().height).toBeCloseTo(origSize.height, 1)
			expect(newPage.getRotation().angle).toBe(origRotation.angle)

			// Save and reload to verify PDF document integrity
			const savedBytes = await doc.save()
			const reloadedDoc = await PDFDocument.load(savedBytes)
			expect(reloadedDoc.getPageCount()).toBe(origCount)
			expect(reloadedDoc.getPage(0).getSize().width).toBeCloseTo(origSize.width, 1)
		})

		it('preserves identical PDF DPI and pixel resolution before and after enhancement for portrait and landscape scans', async () => {
			const doc = await PDFDocument.create()
			// Create a 300 DPI portrait page (144x216 pt = 2x3 inches -> 600x900 px at 300 DPI)
			const portraitScan = createImageBuffer(600, 900, 1, 200)
			const portraitPng = await encodeImageBufferToPng(portraitScan)
			const embPortrait = await doc.embedPng(portraitPng)
			const page0 = doc.addPage([144, 216])
			page0.drawImage(embPortrait, { x: 0, y: 0, width: 144, height: 216 })

			// Create a 300 DPI landscape page (216x144 pt = 3x2 inches -> 900x600 px at 300 DPI)
			const landscapeScan = createImageBuffer(900, 600, 1, 200)
			const landscapePng = await encodeImageBufferToPng(landscapeScan)
			const embLandscape = await doc.embedPng(landscapePng)
			const page1 = doc.addPage([216, 144])
			page1.drawImage(embLandscape, { x: 0, y: 0, width: 216, height: 144 })

			// Verify initial DPI is 300 DPI on both pages
			const before0 = getPdfPageImageResolution(doc.getPage(0))
			const before1 = getPdfPageImageResolution(doc.getPage(1))
			expect(before0).not.toBeNull()
			expect(before0!.dpiX).toBeCloseTo(300, 1)
			expect(before0!.dpiY).toBeCloseTo(300, 1)
			expect(before0!.width).toBe(600)
			expect(before0!.height).toBe(900)

			expect(before1).not.toBeNull()
			expect(before1!.dpiX).toBeCloseTo(300, 1)
			expect(before1!.dpiY).toBeCloseTo(300, 1)
			expect(before1!.width).toBe(900)
			expect(before1!.height).toBe(600)

			// Resolve render scales for both pages
			const scale0 = await resolvePageRenderScale(undefined, doc.getPage(0))
			const scale1 = await resolvePageRenderScale(undefined, doc.getPage(1))
			expect(Math.round(144 * scale0)).toBe(600)
			expect(Math.round(216 * scale0)).toBe(900)
			expect(Math.round(216 * scale1)).toBe(900)
			expect(Math.round(144 * scale1)).toBe(600)

			// Apply enhancement at resolved scale and replace pages
			const enhanced0 = applyPipeline(
				createImageBuffer(Math.round(144 * scale0), Math.round(216 * scale0), 1, 180),
				[{ id: '1', type: 'grayLevelMapping', lowerCutoff: 30, upperCutoff: 210, enabled: true }],
			)
			await executeEnhancePage(doc, { pageIndex: 0, enhancedImageBuffer: enhanced0 })

			const enhanced1 = applyPipeline(
				createImageBuffer(Math.round(216 * scale1), Math.round(144 * scale1), 1, 180),
				[{ id: '1', type: 'grayLevelMapping', lowerCutoff: 30, upperCutoff: 210, enabled: true }],
			)
			await executeEnhancePage(doc, { pageIndex: 1, enhancedImageBuffer: enhanced1 })

			// Save, reload, and verify that the PDF DPI and pixel resolution are 100% identical
			const savedBytes = await doc.save()
			const reloaded = await PDFDocument.load(savedBytes)

			const after0 = getPdfPageImageResolution(reloaded.getPage(0))
			const after1 = getPdfPageImageResolution(reloaded.getPage(1))
			expect(after0!.width).toBe(before0!.width)
			expect(after0!.height).toBe(before0!.height)
			expect(after0!.dpiX).toBeCloseTo(before0!.dpiX, 3)
			expect(after0!.dpiY).toBeCloseTo(before0!.dpiY, 3)

			expect(after1!.width).toBe(before1!.width)
			expect(after1!.height).toBe(before1!.height)
			expect(after1!.dpiX).toBeCloseTo(before1!.dpiX, 3)
			expect(after1!.dpiY).toBeCloseTo(before1!.dpiY, 3)
		})

		it('resolves exact native scale from pdfjs operatorList with CTM transforms', async () => {
			const mockPdfjsPage = {
				getViewport: ({ scale = 1 }: { scale?: number } = {}) => ({
					width: 841.89 * scale,
					height: 595.28 * scale,
				}),
				getOperatorList: async () => ({
					// save (10), transform (12), paintImageXObject (85), restore (11)
					fnArray: [10, 12, 85, 11],
					argsArray: [
						null,
						[841.89, 0, 0, 595.28, 0, 0],
						['img_landscape_300dpi', 3508, 2480],
						null,
					],
				}),
			}

			const scale = await resolvePageRenderScale(mockPdfjsPage)
			expect(Math.round(841.89 * scale)).toBe(3508)
			expect(Math.round(595.28 * scale)).toBe(2480)
			expect(scale * 72).toBeCloseTo(300, 0)
		})

		it('computes exact page scale reproducing integer pixel dimensions', () => {
			const s = computeExactPageScale(595.276, 841.89, 829, 1173)
			expect(Math.round(595.276 * s)).toBe(829)
			expect(Math.round(841.89 * s)).toBe(1173)
		})

		it('throws an error for out of bounds page index', async () => {
			const doc = await PDFDocument.load(samplePdfBytes)
			const img = createImageBuffer(10, 10, 1, 255)

			await expect(
				executeEnhancePage(doc, {
					pageIndex: 999,
					enhancedImageBuffer: img,
				}),
			).rejects.toThrow('out of bounds')
		})

		it('embeds JPEG and 8-bit/1-bit Grayscale compressed streams when a compression operation is active', async () => {
			const img = createImageBuffer(32, 32, 4, 255)
			for (let i = 0; i < 32 * 32; i++) {
				const v = (i * 7) % 256
				img.data[i * 4] = v
				img.data[i * 4 + 1] = v
				img.data[i * 4 + 2] = v
				img.data[i * 4 + 3] = 255
			}

			// 1. JPEG Grayscale compression
			const docJpg = await PDFDocument.load(samplePdfBytes)
			await executeEnhancePage(docJpg, {
				pageIndex: 0,
				enhancedImageBuffer: img,
				operations: [
					{ id: 'c-jpg', type: 'compression', format: 'jpeg', quality: 60, colorMode: 'grayscale', enabled: true },
				],
			})
			const savedJpgPdf = await docJpg.save()
			const reloadedJpg = await PDFDocument.load(savedJpgPdf)
			expect(reloadedJpg.getPageCount()).toBe(8)
			const infoJpg = getPdfPageImageResolution(reloadedJpg.getPage(0))
			expect(infoJpg).not.toBeNull()

			// 2. 8-bit Grayscale (/DeviceGray) compression
			const docGray8 = await PDFDocument.load(samplePdfBytes)
			await executeEnhancePage(docGray8, {
				pageIndex: 0,
				enhancedImageBuffer: img,
				operations: [
					{ id: 'c-g8', type: 'compression', format: 'grayscale-8bit', quality: 75, enabled: true },
				],
			})
			const savedGray8Pdf = await docGray8.save()
			const reloadedGray8 = await PDFDocument.load(savedGray8Pdf)
			expect(reloadedGray8.getPageCount()).toBe(8)
			const infoGray8 = getPdfPageImageResolution(reloadedGray8.getPage(0))
			expect(infoGray8).not.toBeNull()
		})

		it('prunes unreferenced old pages and image streams so file size does not explode', async () => {
			const doc = await PDFDocument.load(samplePdfBytes)
			const initialObjectCount = doc.context.enumerateIndirectObjects().length

			// Remove 7 of 8 pages and prune unreferenced objects
			while (doc.getPageCount() > 1) {
				doc.removePage(1)
			}
			const deletedCount = await pruneUnreferencedPdfObjects(doc)
			expect(deletedCount).toBeGreaterThan(80)
			expect(doc.context.enumerateIndirectObjects().length).toBeLessThan(initialObjectCount / 2)

			const savedBytes = await doc.save()
			// Saved 1-page PDF is drastically smaller than the 8-page 792 KB original
			expect(savedBytes.byteLength).toBeLessThan(samplePdfBytes.byteLength * 0.2)
		})

		it('preserves cropped horizontal aspect ratio when enhancing a portrait PDF cropped to landscape', async () => {
			const doc = await PDFDocument.create()
			// Original portrait page (595x842 pt) cropped to horizontal layout (595x360 pt)
			const page = doc.addPage([595, 842])
			page.setCropBox(0, 240, 595, 360)

			// Enhanced image rendered from the cropped horizontal viewport (e.g. 2x scale -> 1190x720)
			const enhancedLandscape = createImageBuffer(1190, 720, 1, 220)
			await executeEnhancePage(doc, {
				pageIndex: 0,
				enhancedImageBuffer: enhancedLandscape,
			})

			const savedBytes = await doc.save()
			const reloaded = await PDFDocument.load(savedBytes)
			const newPage = reloaded.getPage(0)

			// Must preserve the cropped horizontal dimensions (595x360), NOT revert to portrait 595x842
			expect(newPage.getSize().width).toBeCloseTo(595, 1)
			expect(newPage.getSize().height).toBeCloseTo(360, 1)
			expect(newPage.getCropBox().width).toBeCloseTo(595, 1)
			expect(newPage.getCropBox().height).toBeCloseTo(360, 1)
		})

		it('preserves native scan DPI without inflating resolution when inspecting a cropped scan page', async () => {
			const doc = await PDFDocument.create()
			// 300 DPI portrait scan: 144x216 pt -> 600x900 px
			const portraitScan = createImageBuffer(600, 900, 1, 200)
			const portraitPng = await encodeImageBufferToPng(portraitScan)
			const embPortrait = await doc.embedPng(portraitPng)
			const page = doc.addPage([144, 216])
			page.drawImage(embPortrait, { x: 0, y: 0, width: 144, height: 216 })

			// Crop vertically from portrait (144x216) to horizontal (144x96)
			page.setCropBox(0, 60, 144, 96)

			const info = getPdfPageImageResolution(page)
			expect(info).not.toBeNull()
			// Native DPI stays 300 DPI, and visible pixel dimensions match the 144x96 cropped region (600x400 px)
			expect(info!.dpiX).toBeCloseTo(300, 1)
			expect(info!.dpiY).toBeCloseTo(300, 1)
			expect(info!.width).toBe(600)
			expect(info!.height).toBe(400)

			// Operator list CTM reports the full drawn image (144x216) while viewport is cropped (144x96)
			const mockCroppedPdfjsPage = {
				getViewport: ({ scale = 1 }: { scale?: number } = {}) => ({
					width: 144 * scale,
					height: 96 * scale,
				}),
				getOperatorList: async () => ({
					fnArray: [10, 12, 85, 11],
					argsArray: [
						null,
						[144, 0, 0, 216, 0, 0],
						['img_portrait_300dpi', 600, 900],
						null,
					],
				}),
			}

			const scale = await resolvePageRenderScale(mockCroppedPdfjsPage, page)
			expect(scale * 72).toBeCloseTo(300, 1)
			expect(Math.round(144 * scale)).toBe(600)
			expect(Math.round(96 * scale)).toBe(400)

			const summary = await inspectPdfPageResolution(undefined, 1, page)
			expect(summary.widthPt).toBeCloseTo(144, 1)
			expect(summary.heightPt).toBeCloseTo(96, 1)
			expect(summary.dpi).toBe(300)
			expect(summary.pixelWidth).toBe(600)
			expect(summary.pixelHeight).toBe(400)
		})

		it('preserves rotation and cropped dimensions together during enhancement', async () => {
			const doc = await PDFDocument.create()
			const page = doc.addPage([600, 800])
			page.setRotation(degrees(90))
			page.setCropBox(100, 50, 300, 600)

			const enhanced = createImageBuffer(300, 600, 1, 200)
			await executeEnhancePage(doc, {
				pageIndex: 0,
				enhancedImageBuffer: enhanced,
			})

			const reloaded = await PDFDocument.load(await doc.save())
			const p = reloaded.getPage(0)
			expect(p.getRotation().angle).toBe(90)
			expect(p.getSize().width).toBeCloseTo(300, 1)
			expect(p.getSize().height).toBeCloseTo(600, 1)
		})

		it('detects pure raster scan pages vs vector text pages accurately', async () => {
			// 1. Pure JPEG grayscale scan page (no fonts)
			const jpgDoc = await PDFDocument.create()
			const jpgBytes = encodeImageBufferToJpeg(createImageBuffer(100, 120, 1, 200), 85, true)
			const embJpg = await jpgDoc.embedJpg(jpgBytes)
			const jpgPage = jpgDoc.addPage([100, 120])
			jpgPage.drawImage(embJpg, { x: 0, y: 0, width: 100, height: 120 })
			const reloadedJpg = await PDFDocument.load(await jpgDoc.save())
			expect(inspectRasterScanPage(reloadedJpg.getPage(0))).toEqual({
				isRasterOnly: true,
				preferJpeg: true,
				isGrayscale: true,
			})

			// 2. Pure PNG scan page (no fonts)
			const pngDoc = await PDFDocument.create()
			const pngBytes = await encodeImageBufferToPng(createImageBuffer(80, 100, 4, 255))
			const embPng = await pngDoc.embedPng(pngBytes)
			const pngPage = pngDoc.addPage([80, 100])
			pngPage.drawImage(embPng, { x: 0, y: 0, width: 80, height: 100 })
			const reloadedPng = await PDFDocument.load(await pngDoc.save())
			expect(inspectRasterScanPage(reloadedPng.getPage(0)).isRasterOnly).toBe(true)
			expect(inspectRasterScanPage(reloadedPng.getPage(0)).preferJpeg).toBe(false)

			// 3. Vector page with text (has /Font)
			const vecDoc = await PDFDocument.create()
			const vecPage = vecDoc.addPage([595, 842])
			vecPage.drawText('Allegro ma non troppo', { x: 50, y: 750 })
			const reloadedVec = await PDFDocument.load(await vecDoc.save())
			expect(inspectRasterScanPage(reloadedVec.getPage(0)).isRasterOnly).toBe(false)
		})

		it('formats byte sizes and inspects page resolution accurately', async () => {
			expect(formatByteSize(512)).toBe('512 B')
			expect(formatByteSize(35384)).toBe('34.6 KB')
			expect(formatByteSize(1678584)).toBe('1.60 MB')

			const doc = await PDFDocument.load(samplePdfBytes)
			const summary = await inspectPdfPageResolution(undefined, 1, doc.getPage(0))
			expect(summary.pageNum).toBe(1)
			expect(summary.pixelWidth).toBe(829)
			expect(summary.pixelHeight).toBe(1173)
			expect(summary.dpi).toBe(100)
			expect(summary.widthMm).toBe(210)
			expect(summary.heightMm).toBe(297)
		})
	})
})
