/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/**
 * Convert an arbitrary title into a lowercase ASCII slug suitable for filenames.
 *
 * @param name Raw title or label
 * @param fallback Fallback stem when the input has no alphanumeric characters
 */
export function sanitizeFileStem(name: string, fallback = 'export'): string {
	return (name || '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '') || fallback
}

/**
 * Trigger a browser file download for a Blob, Uint8Array, string, or array of BlobParts,
 * and revoke the temporary object URL after the click completes.
 *
 * @param data Payload to download
 * @param filename Target download filename
 * @param mimeType Optional MIME type (ignored when `data` is already a Blob)
 */
export function triggerBlobDownload(
	data: Blob | Uint8Array | string | BlobPart[],
	filename: string,
	mimeType = 'application/octet-stream',
): void {
	if (typeof document === 'undefined' || typeof URL === 'undefined') return
	let blob: Blob
	if (data instanceof Blob) {
		blob = data
	} else if (data instanceof Uint8Array) {
		blob = new Blob([data.slice().buffer], { type: mimeType })
	} else if (Array.isArray(data)) {
		blob = new Blob(data, { type: mimeType })
	} else {
		blob = new Blob([data], { type: mimeType })
	}

	const url = URL.createObjectURL(blob)
	const anchor = document.createElement('a')
	anchor.href = url
	anchor.download = filename
	document.body.appendChild(anchor)
	anchor.click()
	document.body.removeChild(anchor)
	setTimeout(() => URL.revokeObjectURL(url), 1000)
}
