/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { PDFDocument } from 'pdf-lib'
import { setupMockApi } from './helpers/mock-api'
import { fulfillOcs } from './helpers/ocs'

async function makePdfBuffer(pageCount: number): Promise<Buffer> {
	const doc = await PDFDocument.create()
	for (let i = 0; i < pageCount; i++) {
		doc.addPage([595.28, 841.89])
	}
	return Buffer.from(await doc.save())
}

const sampleLayers = [
	{ id: 0, name: 'Default', visible: true, order: 0 },
	{ id: 1, name: 'Bowings', visible: true, order: 1 },
]

const sampleAnnotations = [
	{
		id: 1,
		uuid: 'e2e-ann-1',
		songId: 5,
		fileId: 50,
		pageNumber: 0,
		layerIndex: 0,
		type: 'text',
		x: 0.12,
		y: 0.1,
		width: 0.3,
		height: 0.06,
		style: { color: '#d32f2f', fontSize: 20, fontWeight: 'bold' },
		data: { text: 'Watch tempo', layerIds: [0] },
	},
	{
		id: 2,
		uuid: 'e2e-ann-2',
		songId: 5,
		fileId: 50,
		pageNumber: 1,
		layerIndex: 1,
		type: 'drawing',
		x: 0.15,
		y: 0.25,
		width: 0.3,
		height: 0.1,
		style: { stroke: '#1976d2', strokeWidth: 3 },
		data: {
			points: [
				{ x: 0.15, y: 0.25 },
				{ x: 0.3, y: 0.3 },
				{ x: 0.45, y: 0.28 },
			],
			layerIds: [1],
		},
	},
]

test.describe('Annotated PDF export and setlist booklets (#62)', () => {
	test('exports a single song PDF with selected annotation layers and cover page', async ({ page }) => {
		await setupMockApi(page)
		const twoPagePdf = await makePdfBuffer(2)

		await page.route('**/*.pdf*', async (route) => {
			await route.fulfill({ status: 200, contentType: 'application/pdf', body: twoPagePdf })
		})
		await page.route('**/api/songs/*/annotations**', (route) => fulfillOcs(route, sampleAnnotations))
		await page.route('**/api/files/*/annotation-layers**', (route) => fulfillOcs(route, { layers: sampleLayers }))

		await page.goto('/#/library/1/songs?song=5')
		await expect(page.getByRole('heading', { name: 'Symphony No. 5' })).toBeVisible()

		// Open More song actions -> Export / Print PDF
		await page.getByRole('button', { name: 'More song actions' }).click()
		await page.locator('[data-test="song-export-pdf-action"]').click()

		const dialog = page.locator('[data-test="pdf-export-dialog"]')
		await expect(dialog).toBeVisible()
		await expect(dialog.locator('[data-test="pdf-export-layer-0"]')).toContainText('Default')
		await expect(dialog.locator('[data-test="pdf-export-layer-1"]')).toContainText('Bowings')

		// Enable cover page and page numbers
		await dialog.getByRole('checkbox', { name: 'Include cover page' }).check({ force: true })
		await expect(dialog.locator('[data-test="pdf-export-cover-subtitle"]')).toBeVisible()
		await dialog.getByRole('checkbox', { name: 'Add page numbers in footer' }).check({ force: true })

		// Download and inspect the resulting PDF
		const downloadPromise = page.waitForEvent('download')
		await page.locator('[data-test="pdf-export-download-btn"]').click()
		const download = await downloadPromise

		expect(download.suggestedFilename()).toBe('symphony-no-5.pdf')
		const filePath = await download.path()
		expect(filePath).toBeTruthy()
		const exportedPdf = await PDFDocument.load(readFileSync(filePath!))
		// 1 cover page + 2 song pages = 3 pages
		expect(exportedPdf.getPageCount()).toBe(3)
		expect(exportedPdf.getTitle()).toBe('Symphony No. 5')
	})

	test('exports a combined setlist booklet PDF with cover page, TOC, and flattened annotations', async ({ page }) => {
		await setupMockApi(page)
		const twoPagePdf = await makePdfBuffer(2)

		const setlist = {
			id: 10,
			libraryId: 1,
			name: 'Spring Gala',
			itemCount: 2,
			items: [
				{ id: 101, setlistId: 10, songId: 5, title: 'Symphony No. 5', duration: 360, sortOrder: 0 },
				{ id: 102, setlistId: 10, songId: 5, title: 'Symphony No. 5', duration: 360, sortOrder: 1 },
			],
		}

		await page.route('**/*.pdf*', async (route) => {
			await route.fulfill({ status: 200, contentType: 'application/pdf', body: twoPagePdf })
		})
		await page.route('**/api/songs/*/annotations**', (route) => fulfillOcs(route, sampleAnnotations))
		await page.route('**/api/files/*/annotation-layers**', (route) => fulfillOcs(route, { layers: sampleLayers }))
		await page.route('**/api/libraries/*/setlists', (route) => fulfillOcs(route, [setlist]))
		await page.route('**/api/libraries/*/setlists/**', async (route) => {
			if (route.request().url().endsWith('/files')) {
				return fulfillOcs(route, [])
			}
			return fulfillOcs(route, setlist)
		})

		await page.goto('/#/library/1/setlists')
		await page.getByRole('button', { name: 'Spring Gala' }).click()
		await expect(page.getByRole('heading', { name: 'Spring Gala' })).toBeVisible()

		// Open unified Export menu and verify all export options are grouped cleanly
		await page.locator('[data-test="setlist-export-menu"] button').first().click()
		await expect(page.locator('[data-test="setlist-export-pdf-btn"]')).toBeVisible()
		await expect(page.locator('[data-test="setlist-export-xlsx-btn"]')).toBeVisible()
		await expect(page.locator('[data-test="setlist-export-csv-btn"]')).toBeVisible()

		// Open Export Booklet dialog
		await page.locator('[data-test="setlist-export-booklet-btn"]').click()
		const dialog = page.locator('[data-test="pdf-export-dialog"]')
		await expect(dialog).toBeVisible()
		await expect(dialog.locator('[data-test="pdf-export-include-toc"]')).toBeVisible()
		await expect(dialog.locator('[data-test="pdf-export-layer-1"]')).toContainText('Bowings')

		// Download booklet PDF and verify combined page count
		const downloadPromise = page.waitForEvent('download')
		await page.locator('[data-test="pdf-export-download-btn"]').click()
		const download = await downloadPromise

		expect(download.suggestedFilename()).toBe('spring-gala-booklet.pdf')
		const filePath = await download.path()
		expect(filePath).toBeTruthy()
		const bookletPdf = await PDFDocument.load(readFileSync(filePath!))
		// 1 cover + 1 TOC + 2 pages (song 1) + 2 pages (song 2) = 6 pages
		expect(bookletPdf.getPageCount()).toBe(6)
		expect(bookletPdf.getTitle()).toBe('Spring Gala')
	})

	test('mounts hidden print iframe when Print is clicked in export dialog', async ({ page }) => {
		await setupMockApi(page)
		const onePagePdf = await makePdfBuffer(1)

		await page.route('**/*.pdf*', async (route) => {
			await route.fulfill({ status: 200, contentType: 'application/pdf', body: onePagePdf })
		})
		await page.route('**/api/songs/*/annotations**', (route) => fulfillOcs(route, sampleAnnotations))
		await page.route('**/api/files/*/annotation-layers**', (route) => fulfillOcs(route, { layers: sampleLayers }))

		await page.goto('/#/library/1/songs?song=5')
		await page.getByRole('button', { name: 'More song actions' }).click()
		await page.locator('[data-test="song-export-pdf-action"]').click()
		await expect(page.locator('[data-test="pdf-export-dialog"]')).toBeVisible()

		await page.locator('[data-test="pdf-export-print-btn"]').click()
		const printIframe = page.locator('iframe[data-test="pdf-print-iframe"]')
		await expect(printIframe).toBeAttached()
		const src = await printIframe.getAttribute('src')
		expect(src).toMatch(/^blob:/)
	})
})
