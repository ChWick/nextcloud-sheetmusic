import { describe, expect, it } from 'vitest'
import { convertImageBytesToPdf } from '../../../src/utils/image-to-pdf'

// Valid 1x1 transparent PNG
const TINY_PNG = Uint8Array.from(
	Buffer.from(
		'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
		'base64',
	),
)

describe('convertImageBytesToPdf', () => {
	it('converts PNG bytes into a single-page PDF File with .pdf extension', async () => {
		const pdfFile = await convertImageBytesToPdf(TINY_PNG, 'scan-page-1.png')
		expect(pdfFile).toBeInstanceOf(File)
		expect(pdfFile.name).toBe('scan-page-1.pdf')
		expect(pdfFile.type).toBe('application/pdf')
		expect(pdfFile.size).toBeGreaterThan(100)
	})

	it('appends .pdf when original filename has no extension', async () => {
		const pdfFile = await convertImageBytesToPdf(TINY_PNG, 'cover')
		expect(pdfFile.name).toBe('cover.pdf')
	})
})
