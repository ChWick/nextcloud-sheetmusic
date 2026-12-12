/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { flushPromises, mount } from '@vue/test-utils'
import { PDFDocument } from 'pdf-lib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AnnotationLayer, SheetAnnotation } from '../../../src/types/annotation'
import type { SetlistItem, Song } from '../../../src/types/song'
import PdfExportDialog from '../../../src/components/PdfExportDialog.vue'

const mockFetchSongAnnotations = vi.fn<() => Promise<SheetAnnotation[]>>()
const mockLoadFileAnnotationLayers = vi.fn<() => Promise<AnnotationLayer[]>>()
const mockTriggerPdfDownload = vi.fn()
const mockTriggerPdfPrint = vi.fn()

vi.mock('../../../src/api/annotations', () => ({
	fetchSongAnnotations: (...args: unknown[]) => mockFetchSongAnnotations(...(args as [])),
}))

vi.mock('../../../src/utils/annotationLayers', async (importOriginal) => {
	const actual = await importOriginal<typeof import('../../../src/utils/annotationLayers')>()
	return {
		...actual,
		loadFileAnnotationLayers: (...args: unknown[]) => mockLoadFileAnnotationLayers(...(args as [])),
	}
})

vi.mock('../../../src/utils/annotated-pdf-export', async (importOriginal) => {
	const actual = await importOriginal<typeof import('../../../src/utils/annotated-pdf-export')>()
	return {
		...actual,
		triggerPdfDownload: (...args: unknown[]) => mockTriggerPdfDownload(...args),
		triggerPdfPrint: (...args: unknown[]) => mockTriggerPdfPrint(...args),
	}
})

vi.mock('@nextcloud/dialogs', () => ({
	showSuccess: vi.fn(),
	showError: vi.fn(),
}))

async function createSamplePdfBytes(pageCount = 2): Promise<Uint8Array> {
	const doc = await PDFDocument.create()
	for (let i = 0; i < pageCount; i++) {
		doc.addPage([595.28, 841.89])
	}
	return doc.save()
}

function makeSong(): Song {
	return {
		id: 5,
		title: 'Symphony No. 5',
		composers: [{ id: 1, name: 'Ludwig van Beethoven' }],
		arrangers: [],
		keys: [{ id: 1, name: 'C minor' }],
		signatures: [],
		files: [
			{ id: 50, path: '/dav/files/admin/Noten/Beethoven - Symphony 5.pdf' },
		],
		bookmarks: [],
	} as unknown as Song
}

describe('PdfExportDialog', () => {
	let samplePdfBytes: Uint8Array

	beforeEach(async () => {
		samplePdfBytes = await createSamplePdfBytes(2)
		mockFetchSongAnnotations.mockReset()
		mockLoadFileAnnotationLayers.mockReset()
		mockTriggerPdfDownload.mockReset()
		mockTriggerPdfPrint.mockReset()

		mockLoadFileAnnotationLayers.mockResolvedValue([
			{ id: 0, name: 'Default', visible: true, order: 0 },
			{ id: 1, name: 'Bowings', visible: true, order: 1 },
			{ id: 2, name: 'Hidden Notes', visible: false, order: 2 },
		])
		mockFetchSongAnnotations.mockResolvedValue([
			{
				uuid: 'ann-1',
				songId: 5,
				fileId: 50,
				pageNumber: 0,
				layerIndex: 0,
				type: 'text',
				x: 0.1,
				y: 0.1,
				width: 0.2,
				height: 0.05,
				style: { color: '#000000', fontSize: 16 },
				data: { text: 'Forte', layerIds: [0] },
			},
			{
				uuid: 'ann-2',
				songId: 5,
				fileId: 50,
				pageNumber: 1,
				layerIndex: 1,
				type: 'drawing',
				x: 0.2,
				y: 0.2,
				width: 0.2,
				height: 0.1,
				style: { stroke: '#e53935', strokeWidth: 3 },
				data: { points: [{ x: 0.2, y: 0.2 }, { x: 0.4, y: 0.3 }], layerIds: [1] },
			},
		])

		vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
			ok: true,
			status: 200,
			arrayBuffer: async () => samplePdfBytes.slice().buffer,
		}))
	})

	afterEach(() => {
		vi.unstubAllGlobals()
	})

	it('loads annotation layers in song mode and exports a flattened PDF with optional cover page', async () => {
		const wrapper = mount(PdfExportDialog, {
			props: {
				open: false,
				mode: 'song',
				song: makeSong(),
			},
			global: {
				stubs: { teleport: true },
			},
		})

		await wrapper.setProps({ open: true })
		await flushPromises()

		expect(wrapper.find('[data-test="pdf-export-dialog"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="pdf-export-layer-0"]').text()).toContain('Default')
		expect(wrapper.find('[data-test="pdf-export-layer-1"]').text()).toContain('Bowings')
		expect(wrapper.find('[data-test="pdf-export-layer-2"]').text()).toContain('Hidden Notes')

		// Enable cover page via real NcCheckboxRadioSwitch
		const coverSwitch = wrapper.find('[data-test="pdf-export-include-cover"] input')
		await coverSwitch.setValue(true)
		await flushPromises()

		await wrapper.find('[data-test="pdf-export-download-btn"]').trigger('click')
		await vi.waitFor(() => {
			const err = wrapper.find('[data-test="pdf-export-error"]')
			if (err.exists()) {
				throw new Error(`Unexpected export error: ${err.text()}`)
			}
			expect(mockTriggerPdfDownload).toHaveBeenCalledTimes(1)
		})
		const [bytes, filename] = mockTriggerPdfDownload.mock.calls[0] as [Uint8Array, string]
		expect(filename).toBe('symphony-no-5.pdf')
		const pdf = await PDFDocument.load(bytes)
		// 1 cover page + 2 song pages = 3 pages
		expect(pdf.getPageCount()).toBe(3)
	})

	it('triggers print flow in song mode', async () => {
		const wrapper = mount(PdfExportDialog, {
			props: {
				open: false,
				mode: 'song',
				song: makeSong(),
			},
			global: {
				stubs: { teleport: true },
			},
		})

		await wrapper.setProps({ open: true })
		await flushPromises()

		await wrapper.find('[data-test="pdf-export-print-btn"]').trigger('click')
		await flushPromises()

		expect(mockTriggerPdfPrint).toHaveBeenCalledTimes(1)
		const [bytes] = mockTriggerPdfPrint.mock.calls[0] as [Uint8Array]
		const pdf = await PDFDocument.load(bytes)
		expect(pdf.getPageCount()).toBe(2)
	})

	it('builds a combined setlist booklet with cover and TOC in setlist mode', async () => {
		const song = makeSong()
		const items: SetlistItem[] = [
			{ id: 101, setlistId: 10, songId: 5, sortOrder: 0, title: 'Symphony No. 5', duration: 360 } as SetlistItem,
		]

		const wrapper = mount(PdfExportDialog, {
			props: {
				open: false,
				mode: 'setlist',
				setlistTitle: 'Spring Gala',
				setlistItems: items,
				songsById: new Map([[song.id, song]]),
			},
			global: {
				stubs: { teleport: true },
			},
		})

		await wrapper.setProps({ open: true })
		await flushPromises()

		expect(wrapper.find('[data-test="pdf-export-include-toc"]').exists()).toBe(true)

		await wrapper.find('[data-test="pdf-export-download-btn"]').trigger('click')
		await vi.waitFor(() => {
			const err = wrapper.find('[data-test="pdf-export-error"]')
			if (err.exists()) {
				throw new Error(`Unexpected export error: ${err.text()}`)
			}
			expect(mockTriggerPdfDownload).toHaveBeenCalledTimes(1)
		})
		const [bytes, filename] = mockTriggerPdfDownload.mock.calls[0] as [Uint8Array, string]
		expect(filename).toBe('spring-gala-booklet.pdf')
		const pdf = await PDFDocument.load(bytes)
		// 1 cover + 1 TOC + 2 song pages = 4 pages
		expect(pdf.getPageCount()).toBe(4)
	})
})
