/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { PDFDocument } from 'pdf-lib'

function stripExtension(filename: string): string {
	const lastDot = filename.lastIndexOf('.')
	return lastDot > 0 ? filename.slice(0, lastDot) : filename
}

function isJpegBytes(bytes: Uint8Array, lowerName: string): boolean {
	if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xD8) {
		return true
	}
	return lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')
}

function isPngBytes(bytes: Uint8Array, lowerName: string): boolean {
	if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47) {
		return true
	}
	return lowerName.endsWith('.png')
}

async function rasterizeToPngBytes(bytes: Uint8Array): Promise<Uint8Array> {
	const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer])
	const url = URL.createObjectURL(blob)
	try {
		const img = await new Promise<HTMLImageElement>((resolve, reject) => {
			const el = new Image()
			el.onload = () => resolve(el)
			el.onerror = () => reject(new Error('Failed to decode image for PDF conversion'))
			el.src = url
		})
		const canvas = document.createElement('canvas')
		canvas.width = Math.max(1, img.naturalWidth || img.width)
		canvas.height = Math.max(1, img.naturalHeight || img.height)
		const ctx = canvas.getContext('2d')
		if (!ctx) {
			throw new Error('Could not acquire 2D canvas context')
		}
		ctx.drawImage(img, 0, 0)
		const pngBlob = await new Promise<Blob>((resolve, reject) => {
			canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to encode PNG'))), 'image/png')
		})
		return new Uint8Array(await pngBlob.arrayBuffer())
	} finally {
		URL.revokeObjectURL(url)
	}
}

/**
 * Converts image bytes (JPG, PNG, or browser-decodable formats like WebP/GIF)
 * into a single-page PDF File preserving the image's aspect ratio.
 *
 * @param bytes Raw image bytes
 * @param filename Original image filename (used to derive `<stem>.pdf`)
 */
export async function convertImageBytesToPdf(bytes: Uint8Array, filename: string): Promise<File> {
	const pdfDoc = await PDFDocument.create()
	const lower = filename.toLowerCase()

	const embedded = isJpegBytes(bytes, lower)
		? await pdfDoc.embedJpg(bytes)
		: isPngBytes(bytes, lower)
			? await pdfDoc.embedPng(bytes)
			: await pdfDoc.embedPng(await rasterizeToPngBytes(bytes))

	// Scale to standard A4 width (595.28 pt) while preserving exact aspect ratio
	const targetWidth = 595.28
	const scale = embedded.width > 0 ? targetWidth / embedded.width : 1
	const pageWidth = targetWidth
	const pageHeight = Math.max(1, embedded.height * scale)

	const page = pdfDoc.addPage([pageWidth, pageHeight])
	page.drawImage(embedded, {
		x: 0,
		y: 0,
		width: pageWidth,
		height: pageHeight,
	})

	const pdfBytes = await pdfDoc.save()
	const pdfName = `${stripExtension(filename)}.pdf`
	return new File([pdfBytes.buffer.slice(pdfBytes.byteOffset, pdfBytes.byteOffset + pdfBytes.byteLength) as ArrayBuffer], pdfName, {
		type: 'application/pdf',
	})
}
