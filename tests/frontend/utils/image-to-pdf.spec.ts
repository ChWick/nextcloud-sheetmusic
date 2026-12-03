import { describe, expect, it } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { convertImageBytesToPdf } from '../../../src/utils/image-to-pdf'

// Minimal valid 1x1 red PNG
const MINIMAL_PNG = Uint8Array.from(atob(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
), (c) => c.charCodeAt(0))

describe('convertImageBytesToPdf', () => {
	it('converts a PNG image into a valid 1-page PDF File with .pdf extension', async () => {
		const pdfFile = await convertImageBytesToPdf(MINIMAL_PNG, 'MyScore.png')

		expect(pdfFile.name).toBe('MyScore.pdf')
		expect(pdfFile.type).toBe('application/pdf')

		const bytes = new Uint8Array(await pdfFile.arrayBuffer())
		const doc = await PDFDocument.load(bytes)
		expect(doc.getPageCount()).toBe(1)
		const page = doc.getPage(0)
		expect(page.getWidth()).toBeCloseTo(595.28, 1)
		expect(page.getHeight()).toBeCloseTo(595.28, 1)
	})
})
