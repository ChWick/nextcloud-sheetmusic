import { expect, test, type Page } from '@playwright/test'
import MidiPkg from '@tonejs/midi'
import JSZip from 'jszip'
import { PDFDocument } from 'pdf-lib'
import { mockSongs, setupMockApi } from './helpers/mock-api'
import { fulfillOcs } from './helpers/ocs'

const { Midi } = MidiPkg

/**
 * In standalone Vite dev mode (without Nextcloud core CSS), give the app content
 * container full viewport height and hide collapsed nav overlays so SongsView rows
 * are hit-testable just like inside Nextcloud.
 */
async function ensureSongsViewViewport(page: Page) {
	await page.addStyleTag({
		content: 'html, body { height: 100%; margin: 0; } main.app-content { height: 100vh !important; } .app-navigation--closed { display: none !important; }',
	})
}

async function buildMultiPagePdf(pageCount: number): Promise<Buffer> {
	const doc = await PDFDocument.create()
	for (let i = 0; i < pageCount; i++) {
		doc.addPage([400, 560])
	}
	return Buffer.from(await doc.save())
}

function buildTestMidi(): Buffer {
	const midi = new Midi()
	midi.header.setTempo(120)
	const soprano = midi.addTrack()
	soprano.name = 'Soprano'
	soprano.addNote({ midi: 67, time: 0, duration: 0.5 })
	soprano.addNote({ midi: 69, time: 0.5, duration: 0.5 })
	const bass = midi.addTrack()
	bass.name = 'Bass'
	bass.addNote({ midi: 48, time: 0, duration: 1.0 })
	return Buffer.from(midi.toArray())
}

async function buildMinimalDocx(paragraphText: string): Promise<Buffer> {
	const zip = new JSZip()
	zip.file(
		'[Content_Types].xml',
		'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
		+ '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
		+ '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
		+ '<Default Extension="xml" ContentType="application/xml"/>'
		+ '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
		+ '</Types>',
	)
	zip.file(
		'_rels/.rels',
		'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
		+ '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
		+ '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
		+ '</Relationships>',
	)
	zip.file(
		'word/document.xml',
		'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
		+ '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
		+ `<w:body><w:p><w:r><w:t>${paragraphText}</w:t></w:r></w:p></w:body>`
		+ '</w:document>',
	)
	return zip.generateAsync({ type: 'nodebuffer' })
}

test.describe('Unified file preview sidebar (setlists, bookmarks, MIDI, DOCX, and all formats)', () => {
	test('opens setlist song in sidebar at bookmark page with visible header/close and jumps to full song view', async ({ page }) => {
		await setupMockApi(page)
		const pdfBytes = await buildMultiPagePdf(6)

		await page.route('**/dav/files/admin/Noten/Beethoven*', async (route) => {
			await route.fulfill({
				status: 200,
				contentType: 'application/pdf',
				body: pdfBytes,
			})
		})

		const setlist = {
			id: 10,
			libraryId: 1,
			name: 'Sunday Service',
			itemCount: 1,
			items: [
				{
					id: 101,
					songId: 5,
					songTitle: 'Symphony No. 5',
					bookmarkId: 2,
					bookmarkName: 'II. Andante con moto',
					duration: 360,
					position: 0,
				},
			],
		}

		await page.route('**/api/libraries/*/setlists', (route) => fulfillOcs(route, [setlist]))
		await page.route('**/api/libraries/*/setlists/**', async (route) => {
			if (new URL(route.request().url()).pathname.endsWith('/files')) {
				return fulfillOcs(route, [])
			}
			return fulfillOcs(route, setlist)
		})

		await page.goto('/#/library/1/setlists')
		await page.getByRole('button', { name: 'Sunday Service' }).click()
		await expect(page.getByRole('heading', { name: 'Sunday Service' })).toBeVisible()

		// Click song title in the setlist table -> opens inline preview sidebar at bookmark page 5
		await page.getByRole('button', { name: 'Symphony No. 5' }).click()

		const sidebar = page.locator('[data-test="song-file-preview-sidebar"]')
		await expect(sidebar).toBeVisible()

		// Sidebar header title and close button must be visible (not squished to 0 height)
		const header = sidebar.locator('.app-sidebar-header')
		await expect(header).toBeVisible()
		const headerBox = await header.boundingBox()
		expect(headerBox).not.toBeNull()
		expect(headerBox!.height).toBeGreaterThan(20)
		await expect(header).toContainText('Beethoven - Symphony 5.pdf')

		const closeBtn = sidebar.getByRole('button', { name: 'Close sidebar' })
		await expect(closeBtn).toBeVisible()
		const closeBox = await closeBtn.boundingBox()
		expect(closeBox).not.toBeNull()
		expect(closeBox!.height).toBeGreaterThan(16)

		// Opens at bookmark page 5 of 6
		const previewBar = sidebar.locator('[data-test="song-file-preview-bar"]')
		await expect(previewBar).toContainText('5 / 6')

		// Click "Open song" to jump to the full song view at page 5
		const openSongBtn = sidebar.locator('[data-test="preview-open-song-btn"]')
		await expect(openSongBtn).toBeVisible()
		await openSongBtn.click()

		await expect(page).toHaveURL(/#\/library\/1\/songs\?song=5&page=5/)
	})

	test('renders DOCX supplemental file from extensionless setlist content URL in sidebar', async ({ page }) => {
		await setupMockApi(page)
		const docxBytes = await buildMinimalDocx('Concert Program Notes 2026')

		const docxFile = {
			id: 502,
			setlistId: 10,
			filename: 'Program Notes.docx',
			mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
			fileSize: docxBytes.byteLength,
			ocFileId: 9002,
			updatedAt: 1700000001,
		}
		const setlist = {
			id: 10,
			libraryId: 1,
			name: 'Spring Gala',
			itemCount: 0,
			items: [],
			files: [docxFile],
		}

		await page.route('**/api/libraries/*/setlists', (route) => fulfillOcs(route, [setlist]))
		await page.route('**/api/libraries/*/setlists/**', async (route) => {
			const parsed = new URL(route.request().url())
			if (parsed.pathname.includes('/files/502/content')) {
				return route.fulfill({
					status: 200,
					contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
					body: docxBytes,
				})
			}
			if (parsed.pathname.endsWith('/files')) {
				return fulfillOcs(route, [docxFile])
			}
			return fulfillOcs(route, setlist)
		})

		await page.goto('/#/library/1/setlists')
		await page.getByRole('button', { name: 'Spring Gala' }).click()
		await page.getByText('Program Notes.docx').click()

		const sidebar = page.locator('[data-test="song-file-preview-sidebar"]')
		await expect(sidebar).toBeVisible()
		await expect(sidebar).toContainText('Concert Program Notes 2026')
		await expect(sidebar).not.toContainText('Preview is not available for this file type.')
	})

	test('renders MIDI, audio, ChordPro, CSV spreadsheet, and source notation files via unified previewer in sidebar', async ({ page }) => {
		await setupMockApi(page)
		const pdfBytes = await buildMultiPagePdf(1)
		const midiBytes = buildTestMidi()
		const docxBytes = await buildMinimalDocx('Rehearsal Instructions')

		const multiFormatSong = {
			...mockSongs[0],
			files: [
				{ id: 50, path: '/dav/files/admin/Noten/Score.pdf', category: 'score' },
				{ id: 51, path: '/dav/files/admin/Noten/Quartet.mid', category: 'audio', audioRole: 'midi' },
				{ id: 52, path: '/dav/files/admin/Noten/Backing.mp3', category: 'audio' },
				{ id: 53, path: '/dav/files/admin/Noten/Lyrics.cho', category: 'score' },
				{ id: 54, path: '/dav/files/admin/Noten/Notes.docx', category: 'supplemental' },
				{ id: 55, path: '/dav/files/admin/Noten/Schedule.csv', category: 'supplemental' },
				{ id: 56, path: '/dav/files/admin/Noten/Master.dorico', category: 'source' },
			],
		}

		await page.route('**/api/songs**', async (route) => {
			await route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({
					ocs: {
						meta: { status: 'ok', statuscode: 200 },
						data: {
							songs: [multiFormatSong],
							composers: [],
							books: [],
							collections: [],
							artists: [],
							genres: [],
							keys: [],
							customGroups: [],
							years: [],
							signatures: [],
							sourceTypes: [],
							voices: [],
							arrangers: [],
						},
					},
				}),
			})
		})

		await page.route('**/dav/files/admin/Noten/**', async (route) => {
			const url = route.request().url()
			if (url.includes('Score.pdf')) {
				return route.fulfill({ status: 200, contentType: 'application/pdf', body: pdfBytes })
			}
			if (url.includes('Quartet.mid')) {
				return route.fulfill({ status: 200, contentType: 'audio/midi', body: midiBytes })
			}
			if (url.includes('Lyrics.cho')) {
				return route.fulfill({
					status: 200,
					contentType: 'text/plain',
					body: '{title: Symphony Lyrics}\n[C]Sing alle[G]luia',
				})
			}
			if (url.includes('Notes.docx')) {
				return route.fulfill({
					status: 200,
					contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
					body: docxBytes,
				})
			}
			if (url.includes('Schedule.csv')) {
				return route.fulfill({
					status: 200,
					contentType: 'text/csv',
					body: 'Voice,Rehearsal\nSoprano,Monday\nBass,Tuesday',
				})
			}
			return route.fulfill({ status: 200, contentType: 'application/octet-stream', body: Buffer.from('stub') })
		})

		await page.goto('/#/library/1/songs')
		await ensureSongsViewViewport(page)
		await page.locator('[data-test="song-row-preview-button"]').first().click()

		const sidebar = page.locator('[data-test="song-file-preview-sidebar"]')
		await expect(sidebar).toBeVisible()

		async function switchFile(name: string) {
			const switcher = sidebar.locator('[data-test="preview-file-switcher"] .action-item__menutoggle').first()
			await switcher.click()
			await page.getByRole('menuitem', { name }).click()
		}

		// 1. MIDI (.mid)
		await switchFile('Quartet.mid')
		const midiPane = sidebar.locator('[data-test="audio-midi-preview-pane"][data-kind="midi"]')
		await expect(midiPane).toBeVisible()
		await expect(midiPane.locator('[data-test="midi-bpm-badge"]')).toContainText('120 BPM')
		await expect(midiPane.locator('[data-test="midi-track-row"]')).toHaveCount(2)
		await expect(midiPane).toContainText('Soprano')
		await expect(midiPane).toContainText('Bass')
		await midiPane.locator('[data-test="audio-midi-speed-0.75"]').click()
		await expect(midiPane.locator('[data-test="midi-bpm-badge"]')).toContainText('90 BPM')

		// 2. Audio (.mp3)
		await switchFile('Backing.mp3')
		const audioPane = sidebar.locator('[data-test="audio-midi-preview-pane"][data-kind="audio"]')
		await expect(audioPane).toBeVisible()
		const stereoBtn = audioPane.locator('[data-test="audio-midi-stereo-btn"]')
		await expect(stereoBtn).toContainText('L+R')
		await stereoBtn.click()
		await expect(stereoBtn).toContainText('L')

		// 3. ChordPro (.cho)
		await switchFile('Lyrics.cho')
		await expect(sidebar).toContainText('Sing alle')

		// 4. DOCX (.docx)
		await switchFile('Notes.docx')
		await expect(sidebar).toContainText('Rehearsal Instructions')

		// 5. Spreadsheet (.csv)
		await switchFile('Schedule.csv')
		await expect(sidebar.locator('table')).toContainText('Soprano')
		await expect(sidebar.locator('table')).toContainText('Tuesday')

		// 6. Source notation (.dorico)
		await switchFile('Master.dorico')
		const sourceCard = sidebar.locator('[data-test="source-notation-card"]')
		await expect(sourceCard).toBeVisible()
		await expect(sourceCard).toContainText('Dorico')
	})

	test('keeps preview sidebar width stable on narrow viewports (<= 900px) without step-by-step growth', async ({ page }) => {
		await page.setViewportSize({ width: 850, height: 800 })
		await setupMockApi(page)
		const pdfBytes = await buildMultiPagePdf(2)

		await page.route('**/dav/files/admin/Noten/Beethoven*', async (route) => {
			await route.fulfill({
				status: 200,
				contentType: 'application/pdf',
				body: pdfBytes,
			})
		})

		await page.goto('/#/library/1/songs')
		await ensureSongsViewViewport(page)
		const symphonyRow = page.locator('tr', { hasText: 'Symphony No. 5' })
		const previewBtn = symphonyRow.locator('[data-test="song-row-preview-button"]')
		await expect(previewBtn).toBeVisible()
		await previewBtn.click()

		const sidebar = page.locator('[data-test="song-file-preview-sidebar"]')
		await expect(sidebar).toBeVisible()

		const canvas = sidebar.locator('[data-test="pdf-viewer-container"] canvas').first()
		await expect(canvas).toBeVisible()

		const initial = await page.evaluate(() => {
			const sb = document.querySelector('[data-test="song-file-preview-sidebar"]') as HTMLElement | null
			const shell = sb?.parentElement as HTMLElement | null
			const handle = shell?.querySelector('[data-test="song-file-preview-resize"]') as HTMLElement | null
			const c = sb?.querySelector('[data-test="pdf-viewer-container"] canvas') as HTMLElement | null
			return {
				shellW: shell ? Math.round(shell.getBoundingClientRect().width) : 0,
				sbW: sb ? Math.round(sb.getBoundingClientRect().width) : 0,
				handleW: handle ? Math.round(handle.getBoundingClientRect().width) : 0,
				canvasW: c ? Math.round(c.getBoundingClientRect().width) : 0,
			}
		})

		// Explicit fixed-mode width (~460px) and .app-sidebar fits inside shell alongside the 6px resize handle
		expect(initial.shellW).toBeGreaterThanOrEqual(455)
		expect(initial.shellW).toBeLessThanOrEqual(465)
		expect(initial.sbW + initial.handleW).toBeLessThanOrEqual(initial.shellW)

		// Wait across multiple 150ms ResizeObserver debounce cycles and confirm zero drift
		await page.waitForTimeout(800)

		const after = await page.evaluate(() => {
			const sb = document.querySelector('[data-test="song-file-preview-sidebar"]') as HTMLElement | null
			const shell = sb?.parentElement as HTMLElement | null
			const c = sb?.querySelector('[data-test="pdf-viewer-container"] canvas') as HTMLElement | null
			return {
				shellW: shell ? Math.round(shell.getBoundingClientRect().width) : 0,
				sbW: sb ? Math.round(sb.getBoundingClientRect().width) : 0,
				canvasW: c ? Math.round(c.getBoundingClientRect().width) : 0,
			}
		})

		expect(after.shellW).toBe(initial.shellW)
		expect(after.sbW).toBe(initial.sbW)
		expect(after.canvasW).toBe(initial.canvasW)
	})
})
