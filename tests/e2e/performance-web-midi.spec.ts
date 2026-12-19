import { expect, test } from '@playwright/test'
import { PDFDocument } from 'pdf-lib'
import { mockSongs, setupMockApi } from './helpers/mock-api'
import { fulfillOcs } from './helpers/ocs'
import {
	clearVirtualMidiSentPackets,
	emitVirtualMidiInput,
	getVirtualMidiSentPackets,
	installVirtualMidiDevice,
} from './helpers/mock-midi'

async function createThreePagePdfBytes(): Promise<Buffer> {
	const doc = await PDFDocument.create()
	doc.addPage([600, 800])
	doc.addPage([600, 800])
	doc.addPage([600, 800])
	return Buffer.from(await doc.save())
}

test.describe('Web MIDI integration with virtual MIDI test device', () => {
	test('sends automatic on_load and on_page MIDI commands, manual commands, and respects output port selection', async ({ page }) => {
		await installVirtualMidiDevice(page)
		await setupMockApi(page)
		const pdfBytes = await createThreePagePdfBytes()

		const songsWithMidi = [
			{
				...mockSongs[0],
				midiCommands: [
					{
						id: 'cmd-load',
						label: 'Rhodes Patch',
						type: 'pc',
						channel: 2,
						data1: 12,
						bankMsb: 1,
						bankLsb: 3,
						trigger: 'on_load',
					},
					{
						id: 'cmd-page-2',
						label: 'Solo Boost',
						type: 'cc',
						channel: 1,
						data1: 7,
						data2: 120,
						trigger: 'on_page',
						pageNum: 2,
					},
					{
						id: 'cmd-page-any',
						label: 'Turn Cue',
						type: 'note',
						channel: 1,
						data1: 60,
						data2: 100,
						trigger: 'on_page',
						pageNum: null,
					},
					{
						id: 'cmd-manual',
						label: 'Manual Preset',
						type: 'raw',
						channel: 1,
						data1: 0,
						rawHex: 'C0 09',
						trigger: 'manual',
					},
				],
			},
			mockSongs[1],
		]

		await page.route('**/api/songs**', async (route) => {
			if (route.request().url().includes('/annotations')) {
				return fulfillOcs(route, [])
			}
			return fulfillOcs(route, { songs: songsWithMidi })
		})
		await page.route('**/Beethoven*', async (route) => {
			await route.fulfill({ status: 200, contentType: 'application/pdf', body: pdfBytes })
		})

		await page.goto('/#/library/1/songs?song=5')
		await expect(page.getByRole('heading', { name: 'Symphony No. 5' })).toBeVisible()
		await expect(page.locator('[data-test="hub-midi-card"]')).toContainText('On Page 2')
		await expect(page.locator('[data-test="hub-midi-card"]')).toContainText('On Page Turn')

		// Enter Performance Mode -> on_load command is automatically sent to both outputs
		await page.locator('[data-test="play-score-file-50"]').evaluate((el: HTMLElement) => el.click())
		const dialog = page.getByRole('dialog', { name: 'Symphony No. 5' })
		await expect(dialog).toBeVisible()

		await expect.poll(async () => {
			const pkts = await getVirtualMidiSentPackets(page)
			return pkts.filter((p) => p.portId === 'virtual-out-synth').map((p) => p.bytes)
		}).toEqual([
			[0xb1, 0x00, 1],
			[0xb1, 0x20, 3],
			[0xc1, 12],
		])

		// Pin HUD and switch to Single page layout
		await dialog.getByRole('button', { name: /Pin toolbar/i }).click()
		await dialog.locator('[data-test="performance-layout-select"]').click()
		await page.locator('[data-test="performance-layout-option-single"]').click()
		await expect(dialog.locator('footer')).toContainText('Page 1 of 3')

		// Turn to Page 2 -> fires page-2 CC + every-page Note
		await clearVirtualMidiSentPackets(page)
		await dialog.getByRole('button', { name: 'Next page' }).click()
		await expect(dialog.locator('footer')).toContainText('Page 2 of 3')

		await expect.poll(async () => {
			const pkts = await getVirtualMidiSentPackets(page)
			return pkts.filter((p) => p.portId === 'virtual-out-synth').map((p) => p.bytes)
		}).toEqual([
			[0xb0, 7, 120],
			[0x90, 60, 100],
		])

		// Turn to Page 3 -> fires ONLY every-page Note (not page-2 CC)
		await clearVirtualMidiSentPackets(page)
		await dialog.getByRole('button', { name: 'Next page' }).click()
		await expect(dialog.locator('footer')).toContainText('Page 3 of 3')

		await expect.poll(async () => {
			const pkts = await getVirtualMidiSentPackets(page)
			return pkts.filter((p) => p.portId === 'virtual-out-synth').map((p) => p.bytes)
		}).toEqual([[0x90, 60, 100]])

		// Restrict MIDI output to Virtual Rig only
		await dialog.getByRole('button', { name: 'More player tools' }).click()
		await page.locator('[data-test="performance-menu-settings"]').click()
		const outputSelect = dialog.locator('[data-test="midi-output-port-select"]')
		await expect(outputSelect).toBeVisible()
		await outputSelect.locator('.vs__dropdown-toggle').click()
		await page.locator('[role="option"]').filter({ hasText: 'Virtual Rig' }).click()
		await dialog.getByRole('button', { name: 'Close' }).click()

		// Trigger manual MIDI command from top bar -> sent ONLY to Virtual Rig
		await clearVirtualMidiSentPackets(page)
		await dialog.locator('[data-test="player-midi-commands-button"]').click()
		await dialog.locator('[data-test="player-midi-command-cmd-manual"]').click()

		await expect.poll(async () => getVirtualMidiSentPackets(page)).toEqual([
			{ portId: 'virtual-out-rig', portName: 'Virtual Rig', bytes: [0xc0, 0x09] },
		])
	})

	test('learns incoming MIDI triggers for page turns & song navigation and selects setlist songs via Program Change', async ({ page }) => {
		await installVirtualMidiDevice(page)
		await setupMockApi(page)
		const pdfBytes = await createThreePagePdfBytes()

		const songsForSetlist = [
			{
				...mockSongs[0],
				midiCommands: [
					{ id: 's1-load', label: 'Song 1 Patch', type: 'pc', channel: 1, data1: 1, trigger: 'on_load' },
				],
			},
			{
				...mockSongs[1],
				midiCommands: [
					{ id: 's2-load', label: 'Song 2 Patch', type: 'pc', channel: 1, data1: 2, trigger: 'on_load' },
				],
			},
			{
				...mockSongs[1],
				id: 7,
				title: 'Brandenburg Concerto',
				files: [{ id: 52, path: '/dav/files/admin/Noten/Bach - Brandenburg.pdf' }],
				midiCommands: [
					{ id: 's3-load', label: 'Song 3 Patch', type: 'pc', channel: 1, data1: 3, trigger: 'on_load' },
				],
			},
		]

		const setlist = {
			id: 88,
			libraryId: 1,
			name: 'MIDI Live Set',
			itemCount: 3,
			items: [
				{ id: 1, setlistId: 88, songId: 5, position: 0, songTitle: 'Symphony No. 5', pageNum: 1 },
				{ id: 2, setlistId: 88, songId: 6, position: 1, songTitle: 'Requiem in D minor', pageNum: 1 },
				{ id: 3, setlistId: 88, songId: 7, position: 2, songTitle: 'Brandenburg Concerto', pageNum: 1 },
			],
		}

		await page.route('**/api/songs**', async (route) => {
			if (route.request().url().includes('/annotations')) {
				return fulfillOcs(route, [])
			}
			return fulfillOcs(route, { songs: songsForSetlist })
		})
		await page.route('**/api/libraries/*/setlists', (route) => fulfillOcs(route, [setlist]))
		await page.route('**/api/libraries/*/setlists/**', async (route) => {
			if (route.request().url().endsWith('/files')) {
				return fulfillOcs(route, [])
			}
			return fulfillOcs(route, setlist)
		})
		await page.route('**/*.pdf*', async (route) => {
			await route.fulfill({ status: 200, contentType: 'application/pdf', body: pdfBytes })
		})

		await page.goto('/#/library/1/setlists?setlist=88')
		await expect(page.getByRole('heading', { name: 'MIDI Live Set' })).toBeVisible()
		await page.getByRole('button', { name: 'Play Setlist' }).click()

		const dialog = page.getByRole('dialog', { name: 'MIDI Live Set' })
		await expect(dialog).toBeVisible()
		await expect(dialog).toContainText('Symphony No. 5')

		// Pin HUD and switch to Single page layout
		await dialog.getByRole('button', { name: /Pin toolbar/i }).click()
		await dialog.locator('[data-test="performance-layout-select"]').click()
		await page.locator('[data-test="performance-layout-option-single"]').click()
		await expect(dialog.locator('footer')).toContainText('Page 1 of 3')

		// Open Viewer Settings -> MIDI Learn Next page, Prev page, Next song + enable PC song select on Ch 1
		await dialog.getByRole('button', { name: 'More player tools' }).click()
		await page.locator('[data-test="performance-menu-settings"]').click()
		await expect(dialog.locator('[data-test="midi-trigger-mapping"]')).toBeVisible()

		await dialog.locator('[data-test="midi-slot-midiNextTrigger"]').getByRole('button', { name: 'Learn' }).click()
		await emitVirtualMidiInput(page, [0xb0, 64, 127])
		await expect(dialog.locator('[data-test="midi-slot-midiNextTrigger"]')).toContainText('Ch1 CC 64')

		await dialog.locator('[data-test="midi-slot-midiPrevTrigger"]').getByRole('button', { name: 'Learn' }).click()
		await emitVirtualMidiInput(page, [0xb0, 65, 127])
		await expect(dialog.locator('[data-test="midi-slot-midiPrevTrigger"]')).toContainText('Ch1 CC 65')

		await dialog.locator('[data-test="midi-slot-midiNextSongTrigger"]').getByRole('button', { name: 'Learn' }).click()
		await emitVirtualMidiInput(page, [0xb0, 70, 127])
		await expect(dialog.locator('[data-test="midi-slot-midiNextSongTrigger"]')).toContainText('Ch1 CC 70')

		await dialog.locator('[data-test="midi-song-select-channel"] .vs__dropdown-toggle').click()
		await page.locator('[role="option"]').filter({ hasText: /^Channel 1$/ }).click()
		await dialog.getByRole('button', { name: 'Close' }).click()

		// Virtual Foot Controller turns pages forward and backward
		await emitVirtualMidiInput(page, [0xb0, 64, 127])
		await expect(dialog.locator('footer')).toContainText('Page 2 of 3')
		await emitVirtualMidiInput(page, [0xb0, 65, 127])
		await expect(dialog.locator('footer')).toContainText('Page 1 of 3')

		// Virtual Foot Controller advances to next song -> switches to Song 2 and sends Song 2's on_load PC
		await clearVirtualMidiSentPackets(page)
		await emitVirtualMidiInput(page, [0xb0, 70, 127])
		await expect(dialog).toContainText('Requiem in D minor')
		await expect.poll(async () => {
			const pkts = await getVirtualMidiSentPackets(page)
			return pkts.filter((p) => p.portId === 'virtual-out-synth').map((p) => p.bytes)
		}).toEqual([[0xc0, 2]])

		// Program Change 2 on Ch 1 -> jumps directly to 3rd song (Brandenburg Concerto) and sends its PC 3
		await clearVirtualMidiSentPackets(page)
		await emitVirtualMidiInput(page, [0xc0, 2])
		await expect(dialog).toContainText('Brandenburg Concerto')
		await expect.poll(async () => {
			const pkts = await getVirtualMidiSentPackets(page)
			return pkts.filter((p) => p.portId === 'virtual-out-synth').map((p) => p.bytes)
		}).toEqual([[0xc0, 3]])

		// Program Change 0 on Ch 2 -> ignored because channel filter is Channel 1
		await emitVirtualMidiInput(page, [0xc1, 0])
		await expect(dialog).toContainText('Brandenburg Concerto')

		// Program Change 0 on Ch 1 -> jumps back to 1st song (Symphony No. 5)
		await emitVirtualMidiInput(page, [0xc0, 0])
		await expect(dialog).toContainText('Symphony No. 5')
	})

	test('renders MIDI tab in Song Editor cleanly with MIDI Learn, Test Send, and collapsible Bank & Scope', async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 1100 })
		await installVirtualMidiDevice(page)
		await setupMockApi(page)
		await page.goto('/#/library/1/songs?song=5&edit=1')
		await page.locator('[data-test="editor-tab-midi"]').click()

		const editor = page.locator('[data-test="song-midi-commands-editor"]')
		await expect(editor).toBeVisible()

		// Command 0: Learn Bank MSB + Bank LSB + PC from Virtual Foot Controller, then Test Send!
		await editor.locator('[data-test="add-midi-command-btn"]').click()
		await editor.locator('[data-test="midi-command-label-0"]').fill('Rhodes Patch')
		await editor.locator('[data-test="midi-command-learn-0"]').click()
		await emitVirtualMidiInput(page, [0xb1, 0x00, 1])
		await emitVirtualMidiInput(page, [0xb1, 0x20, 3])
		await emitVirtualMidiInput(page, [0xc1, 12])

		await expect(editor.locator('[data-test="midi-command-row-0"]')).toContainText('Ch 2 · PC 12 (Bank 1/3)')
		await expect(editor.locator('[data-test="midi-command-advanced-0"]')).toContainText('Bank 1/3')

		// Save learned command as a reusable MIDI preset
		await editor.locator('[data-test="midi-command-save-preset-0"]').click()
		await expect(editor.locator('[data-test="midi-preset-select"]')).toBeVisible()

		// Verify Add from preset dropdown and Add MIDI Command button do not overlap
		const headerOverlap = await editor.evaluate((el) => {
			const presetEl = el.querySelector('[data-test="midi-preset-select"] .v-select') ?? el.querySelector('[data-test="midi-preset-select"]')
			const addBtn = el.querySelector('[data-test="add-midi-command-btn"]')
			if (!presetEl || !addBtn) return { ok: false, reason: 'missing header controls' }
			const a = presetEl.getBoundingClientRect()
			const b = addBtn.getBoundingClientRect()
			const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left)
			const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
			return { ok: !(overlapX > 1 && overlapY > 1), overlapX, overlapY }
		})
		expect(headerOverlap.ok).toBe(true)

		await clearVirtualMidiSentPackets(page)
		await editor.locator('[data-test="midi-command-test-0"]').click()
		await expect.poll(async () => {
			const pkts = await getVirtualMidiSentPackets(page)
			return pkts.filter((p) => p.portId === 'virtual-out-synth').map((p) => p.bytes)
		}).toEqual([
			[0xb1, 0x00, 1],
			[0xb1, 0x20, 3],
			[0xc1, 12],
		])

		// Collapse Command 0 to verify compact summary mode
		await editor.locator('[data-test="midi-command-toggle-0"]').click()
		await expect(editor.locator('[data-test="midi-command-label-0"]')).toBeHidden()

		// Command 1: on_page CC with Page # and human-readable CC hint
		await editor.locator('[data-test="add-midi-command-btn"]').click()
		await editor.locator('[data-test="midi-command-label-1"]').fill('Solo Boost')
		await editor.locator('[data-test="midi-command-trigger-1"] .vs__dropdown-toggle').click()
		await page.locator('[role="option"]').filter({ hasText: 'On Page Turn' }).click()
		await editor.locator('[data-test="midi-command-page-1"]').fill('2')
		await editor.locator('[data-test="midi-command-type-1"] .vs__dropdown-toggle').click()
		await page.locator('[role="option"]').filter({ hasText: 'Control Change (CC)' }).click()
		await editor.locator('[data-test="midi-command-data1-1"]').fill('7')
		await expect(editor.locator('[data-test="midi-command-row-1"]')).toContainText('CC 7 (Volume)')

		// Expand Bank & Scope on Command 1 and verify zero overlaps/overflows
		await editor.locator('[data-test="midi-command-advanced-1"]').click()
		const card1 = editor.locator('[data-test="midi-command-row-1"]')
		const layoutCheck = await card1.evaluate((cardEl) => {
			const cardRect = cardEl.getBoundingClientRect()
			const controls = Array.from(cardEl.querySelectorAll('label > input, .v-select, button[data-test^="midi-command-delete"]'))
			const rects = controls.map((el) => {
				const r = el.getBoundingClientRect()
				return { tag: el.tagName, top: r.top, left: r.left, right: r.right, bottom: r.bottom, width: r.width, height: r.height }
			})
			const overflows: string[] = []
			const overlaps: string[] = []
			for (const r of rects) {
				if (r.width <= 0 || r.height <= 0) {
					overflows.push(`${r.tag} has zero size`)
				}
				if (r.left < cardRect.left - 1 || r.right > cardRect.right + 1 || r.top < cardRect.top - 1 || r.bottom > cardRect.bottom + 1) {
					overflows.push(`${r.tag} overflows card`)
				}
			}
			for (let i = 0; i < rects.length; i++) {
				for (let j = i + 1; j < rects.length; j++) {
					const a = rects[i]
					const b = rects[j]
					const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left)
					const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
					if (overlapX > 1 && overlapY > 1) {
						overlaps.push(`${a.tag}#${i} overlaps ${b.tag}#${j}`)
					}
				}
			}
			return { count: rects.length, overflows, overlaps }
		})
		expect(layoutCheck.count).toBeGreaterThanOrEqual(5)
		expect(layoutCheck.overflows).toEqual([])
		expect(layoutCheck.overlaps).toEqual([])

		// Reuse saved preset on another song (Song 6) — first edit it via Manage presets dialog!
		await page.goto('/#/library/1/songs?song=6&edit=1')
		await page.locator('[data-test="editor-tab-midi"]').click()
		const song6Editor = page.locator('[data-test="song-midi-commands-editor"]')
		await song6Editor.locator('[data-test="manage-midi-presets-btn"]').click()

		const presetsDialog = page.locator('[data-test="midi-presets-dialog"]')
		await expect(presetsDialog).toBeVisible()
		await presetsDialog.locator('[data-test="midi-command-toggle-0"]').click()
		await presetsDialog.locator('[data-test="midi-command-label-0"]').fill('Nord Rhodes')
		await presetsDialog.locator('[data-test="midi-command-data1-0"]').fill('15')
		await presetsDialog.locator('[data-test="midi-presets-save-btn"]').click()
		await expect(presetsDialog).toBeHidden()

		await song6Editor.locator('[data-test="midi-preset-select"] .vs__dropdown-toggle').click()
		await page.locator('[role="option"]').filter({ hasText: 'Nord Rhodes' }).click()
		await expect(song6Editor.locator('[data-test="midi-command-row-0"]')).toContainText('Ch 2 · PC 15 (Bank 1/3)')

		// Also verify the inline Hardware MIDI Commands card on the Song Hub view allows editing
		await page.goto('/#/library/1/songs?song=5')
		const midiCard = page.locator('[data-test="hub-midi-card"]')
		await expect(midiCard).toBeVisible()
		await midiCard.locator('[data-test="song-hub-midi-edit-button"]').evaluate((el: HTMLElement) => el.click())
		await expect(midiCard.locator('[data-test="song-midi-commands-editor"]')).toBeVisible()
		await midiCard.locator('[data-test="add-midi-command-btn"]').evaluate((el: HTMLElement) => el.click())
		await expect(midiCard.locator('[data-test="midi-command-row-0"]')).toBeVisible()
		await midiCard.locator('[data-test="song-hub-midi-cancel-button"]').evaluate((el: HTMLElement) => el.click())
		await expect(midiCard.locator('[data-test="song-midi-commands-editor"]')).toBeHidden()
	})
})
