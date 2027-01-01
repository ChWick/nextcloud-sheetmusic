import type { Page } from '@playwright/test'

export interface HorizontalPaperSpan {
	startX: number
	endX: number
	width: number
}

export interface ScreenshotScanResult {
	width: number
	height: number
	paperSpans: HorizontalPaperSpan[]
	darkInkPixels: number
	redPixels: number
	bluePixels: number
}

export interface ScreenshotDiffResult {
	width: number
	height: number
	mae: number
	changedPixelRatio: number
}

/**
 * Decodes a Playwright PNG screenshot buffer in the browser and inspects its
 * actual composited pixels: horizontal page spans separated by dark stage
 * background/spine gaps, plus dark and colored ink pixel counts.
 */
export async function analyzeScreenshot(
	page: Page,
	pngBuffer: Buffer,
	options: {
		paperLumaThreshold?: number
		minSpanWidth?: number
	} = {},
): Promise<ScreenshotScanResult> {
	const base64 = pngBuffer.toString('base64')
	return page.evaluate(async ({ base64, paperLumaThreshold, minSpanWidth }) => {
		const bin = atob(base64)
		const bytes = new Uint8Array(bin.length)
		for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
		const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
		const canvas = document.createElement('canvas')
		canvas.width = bitmap.width
		canvas.height = bitmap.height
		const ctx = canvas.getContext('2d')!
		ctx.drawImage(bitmap, 0, 0)
		bitmap.close()

		const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height)

		// Classify each x column as page vs dark stage background (#1e1e1e + subtle box-shadow).
		// A column belongs to a rendered page if any sampled row along the column has bright paper
		// (luma >= paperLumaThreshold), saturated ink, or pure black ink (luma < 12).
		const isPageCol = new Uint8Array(width)
		const rowStep = Math.max(1, Math.floor(height / 40))
		for (let x = 0; x < width; x++) {
			let hasPagePixel = false
			for (let y = 0; y < height; y += rowStep) {
				const idx = (y * width + x) * 4
				const r = data[idx]
				const g = data[idx + 1]
				const b = data[idx + 2]
				const luma = 0.299 * r + 0.587 * g + 0.114 * b
				const chroma = Math.max(r, g, b) - Math.min(r, g, b)
				if (luma >= paperLumaThreshold || chroma > 30 || luma < 12) {
					hasPagePixel = true
					break
				}
			}
			isPageCol[x] = hasPagePixel ? 1 : 0
		}

		const paperSpans: HorizontalPaperSpan[] = []
		let spanStart = -1
		for (let x = 0; x <= width; x++) {
			const onPaper = x < width && isPageCol[x] === 1
			if (onPaper && spanStart < 0) {
				spanStart = x
			} else if (!onPaper && spanStart >= 0) {
				const spanWidth = x - spanStart
				if (spanWidth >= minSpanWidth) {
					paperSpans.push({ startX: spanStart, endX: x, width: spanWidth })
				}
				spanStart = -1
			}
		}

		let darkInkPixels = 0
		let redPixels = 0
		let bluePixels = 0
		for (let y = 0; y < height; y += 2) {
			for (let x = 0; x < width; x += 2) {
				const idx = (y * width + x) * 4
				const r = data[idx]
				const g = data[idx + 1]
				const b = data[idx + 2]
				if (r < 25 && g < 25 && b < 25) {
					darkInkPixels++
				} else if (r > 180 && g < 70 && b < 70) {
					redPixels++
				} else if (b > 180 && r < 70 && g < 90) {
					bluePixels++
				}
			}
		}

		return { width, height, paperSpans, darkInkPixels, redPixels, bluePixels }
	}, {
		base64,
		paperLumaThreshold: options.paperLumaThreshold ?? 140,
		minSpanWidth: options.minSpanWidth ?? 40,
	})
}

/**
 * Computes pixel-level Mean Absolute Error (0..255) and fraction of pixels
 * differing by > `pixelDiffThreshold` between two equal-dimension PNG screenshots.
 */
export async function compareScreenshots(
	page: Page,
	pngA: Buffer,
	pngB: Buffer,
	pixelDiffThreshold = 32,
): Promise<ScreenshotDiffResult> {
	const base64A = pngA.toString('base64')
	const base64B = pngB.toString('base64')
	return page.evaluate(async ({ base64A, base64B, pixelDiffThreshold }) => {
		const decode = async (b64: string) => {
			const bin = atob(b64)
			const bytes = new Uint8Array(bin.length)
			for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
			const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
			const canvas = document.createElement('canvas')
			canvas.width = bitmap.width
			canvas.height = bitmap.height
			const ctx = canvas.getContext('2d')!
			ctx.drawImage(bitmap, 0, 0)
			bitmap.close()
			return ctx.getImageData(0, 0, canvas.width, canvas.height)
		}

		const [imgA, imgB] = await Promise.all([decode(base64A), decode(base64B)])
		const width = Math.min(imgA.width, imgB.width)
		const height = Math.min(imgA.height, imgB.height)
		let totalDiff = 0
		let changedPixels = 0
		const totalPixels = Math.max(1, width * height)

		for (let y = 0; y < height; y++) {
			for (let x = 0; x < width; x++) {
				const idxA = (y * imgA.width + x) * 4
				const idxB = (y * imgB.width + x) * 4
				const d = (
					Math.abs(imgA.data[idxA] - imgB.data[idxB])
					+ Math.abs(imgA.data[idxA + 1] - imgB.data[idxB + 1])
					+ Math.abs(imgA.data[idxA + 2] - imgB.data[idxB + 2])
				) / 3
				totalDiff += d
				if (d > pixelDiffThreshold) {
					changedPixels++
				}
			}
		}

		return {
			width,
			height,
			mae: +(totalDiff / totalPixels).toFixed(2),
			changedPixelRatio: +(changedPixels / totalPixels).toFixed(4),
		}
	}, { base64A, base64B, pixelDiffThreshold })
}
