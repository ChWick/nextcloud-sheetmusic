import { readFile } from 'node:fs/promises'
import { expect, test, type Route } from '@playwright/test'
import { PDFDocument } from 'pdf-lib'
import { setupMockApi } from './helpers/mock-api'

async function fulfillOcs(route: Route, data: unknown) {
	await route.fulfill({
		status: 200,
		contentType: 'application/json',
		body: JSON.stringify({
			ocs: { meta: { status: 'ok', statuscode: 200 }, data },
		}),
	})
}

test.describe('Per-song practice timer, setlist readiness analytics, and smart collection integration (#50 + #64)', () => {
	test('runs per-song practice timer in SongViewer, shows setlist readiness in Tools, and updates Not Practiced (30d)', async ({ page }) => {
		await setupMockApi(page)

		const doc = await PDFDocument.create()
		doc.addPage([600, 800])
		const pdfBytes = Buffer.from(await doc.save())

		const setlist = {
			id: 10,
			libraryId: 1,
			name: 'Concert Program',
			itemCount: 2,
			items: [
				{ id: 1, setlistId: 10, songId: 5, position: 0, songTitle: 'Symphony No. 5' },
				{ id: 2, setlistId: 10, songId: 6, position: 1, songTitle: 'Requiem in D minor' },
			],
		}

		await page.route('**/Beethoven*', (route) => route.fulfill({ status: 200, contentType: 'application/pdf', body: pdfBytes }))
		await page.route('**/api/libraries/*/setlists', (route) => fulfillOcs(route, [setlist]))
		await page.route('**/api/libraries/*/setlists/**', (route) => fulfillOcs(route, setlist))

		// 1. Open Symphony No. 5 and run the per-song Practice button timer
		await page.goto('/#/library/1/songs?song=5')
		await expect(page.getByRole('heading', { name: 'Symphony No. 5' })).toBeVisible()

		await page.locator('[data-test="song-practice-button"]').click()
		const popover = page.locator('[data-test="song-practice-popover"]')
		await expect(popover).toBeVisible()

		// Verify popover stays strictly within [0, viewportWidth]
		const vp = page.viewportSize()!
		const popBox = await popover.boundingBox()
		expect(popBox).not.toBeNull()
		expect(popBox!.x).toBeGreaterThanOrEqual(0)
		expect(popBox!.x + popBox!.width).toBeLessThanOrEqual(vp.width)

		await popover.locator('[data-test="song-practice-bpm-input"]').fill('92')
		await popover.locator('[data-test="song-practice-note-input"]').fill('Coda dynamics')
		await popover.locator('[data-test="song-practice-start"]').click()
		await expect(popover.locator('[data-test="song-practice-timer-display"]')).not.toHaveText('00:00')
		await popover.locator('[data-test="song-practice-stop"]').click()
		await expect(popover).toContainText('1 sessions')
		await expect(popover.locator('[data-test="song-practice-history"]')).toContainText('92 BPM')
		await expect(popover.locator('[data-test="song-practice-history"]')).toContainText('Coda dynamics')

		// Log an offline manual practice session at a faster tempo -> Tempo Progression chart appears
		await popover.locator('[data-test="song-practice-bpm-input"]').fill('108')
		await popover.locator('[data-test="song-practice-manual-toggle"]').click()
		await popover.locator('[data-test="song-practice-manual-minutes"]').fill('15')
		await popover.locator('[data-test="song-practice-note-input"]').fill('Acoustic run-through')
		await popover.locator('[data-test="song-practice-manual-submit"]').click()
		await expect(popover).toContainText('2 sessions')
		await expect(popover.locator('[data-test="tempo-progression-chart"]')).toBeVisible()
		await expect(popover.locator('[data-test="tempo-progression-summary"]')).toContainText('92 → 108 BPM')
		await expect(popover.locator('[data-test="tempo-progression-delta"]')).toHaveText('+16 BPM')

		// 2. Open Tools -> Practice Tracker and verify Setlist Readiness, Tempo Progression, Journal & Delete
		await page.goto('/#/library/1/tools?tool=practice-tracker')
		const tool = page.locator('[data-test="practice-tracker-tool"]')
		await expect(tool).toBeVisible()

		await expect(tool.locator('[data-test="practice-streak-badge"]')).toContainText('1d streak')
		await expect(tool.locator('[data-test="practice-setlist-progress"]')).toContainText('Concert Program')
		await expect(tool.locator('[data-test="practice-setlist-progress"]')).toContainText('1/2')
		await expect(tool.locator('[data-test="practice-recent-list"]')).toContainText('Symphony No. 5')
		await expect(tool.locator('[data-test="practice-least-list"]')).toContainText('Requiem in D minor')

		const tempoCard = tool.locator('[data-test="practice-tempo-progression"]')
		await expect(tempoCard).toBeVisible()
		await expect(tempoCard.locator('[data-test="practice-tempo-song-5"]')).toContainText('92 → 108 BPM')
		await expect(tempoCard.locator('[data-test="practice-tempo-song-5"]')).toContainText('+16 BPM')

		// Verify Practice Activity Heatmap (90d -> 30d toggle) & Daily Goal Reminder
		const heatmap = tool.locator('[data-test="practice-heatmap-card"]')
		await expect(heatmap).toBeVisible()
		await expect(heatmap.locator('[data-test="practice-heatmap-cell"]')).toHaveCount(84)
		await expect(heatmap.locator('[data-test="practice-goal-status"]')).toContainText('15 min left')
		await heatmap.locator('[data-test="practice-heatmap-range-30"]').click()
		await expect(heatmap.locator('[data-test="practice-heatmap-cell"]')).toHaveCount(28)
		const reminderSwitch = heatmap.locator('[data-test="practice-reminder-toggle"]')
		await heatmap.getByText('Daily reminder').click()
		await expect(reminderSwitch).toBeChecked()

		const journal = tool.locator('[data-test="practice-session-log"]')
		await expect(journal).toContainText('92 BPM')
		await expect(journal).toContainText('108 BPM')
		await expect(journal).toContainText('Coda dynamics')
		await expect(journal).toContainText('Acoustic run-through')

		// Export practice log as CSV and JSON and verify downloaded file contents
		const [csvDownload] = await Promise.all([
			page.waitForEvent('download'),
			journal.locator('[data-test="practice-export-csv"]').click(),
		])
		expect(csvDownload.suggestedFilename()).toMatch(/^practice-log-concert-program-.*\.csv$/)
		const csvContent = await readFile((await csvDownload.path())!, 'utf-8')
		expect(csvContent).toContain('date,song,setlist,duration_seconds,duration,tempo_bpm,notes')
		expect(csvContent).toContain('Symphony No. 5')
		expect(csvContent).toContain('Coda dynamics')

		const [jsonDownload] = await Promise.all([
			page.waitForEvent('download'),
			journal.locator('[data-test="practice-export-json"]').click(),
		])
		expect(jsonDownload.suggestedFilename()).toMatch(/^practice-log-concert-program-.*\.json$/)
		const jsonParsed = JSON.parse(await readFile((await jsonDownload.path())!, 'utf-8'))
		expect(jsonParsed.summary.sessionCount).toBe(2)
		expect(jsonParsed.sessions.map((s: { tempoBpm: number }) => s.tempoBpm)).toContain(108)

		// Delete the manual ("Acoustic run-through") session from the Practice Journal
		await journal.locator('li', { hasText: 'Acoustic run-through' }).getByRole('button', { name: 'Delete session' }).click()
		await expect(journal).not.toContainText('Acoustic run-through')
		await expect(journal).toContainText('Coda dynamics')

		// 3. Open Songs -> click "Not Practiced (30d)" smart collection:
		// Symphony No. 5 was just practiced so ONLY Requiem in D minor should match
		await page.goto('/#/library/1/songs')
		const smartBar = page.locator('[data-test="smart-collections-bar"]')
		await expect(smartBar).toBeVisible()
		await smartBar.locator('[data-test="smart-collection-chip-builtin-needs-practice"]').click()
		await expect(page.getByText('Requiem in D minor')).toBeVisible()
		await expect(page.getByText('Symphony No. 5')).toBeHidden()
	})

	test('shows Practice button in Performance Mode and syncs BPM two-way with Metronome', async ({ page }) => {
		await setupMockApi(page)

		const doc = await PDFDocument.create()
		doc.addPage([600, 800])
		const pdfBytes = Buffer.from(await doc.save())
		await page.route('**/Beethoven*', (route) => route.fulfill({ status: 200, contentType: 'application/pdf', body: pdfBytes }))

		await page.goto('/#/library/1/songs?song=5')
		await expect(page.getByRole('heading', { name: 'Symphony No. 5' })).toBeVisible()

		// Launch Performance Mode (song player)
		await page.locator('[data-test="play-song-button"]').click()
		const dialog = page.getByRole('dialog', { name: 'Symphony No. 5' })
		await expect(dialog).toBeVisible()

		// Open Practice popover inside Performance Mode and check initial BPM synced from Metronome (120)
		await dialog.locator('[data-test="song-practice-button"]').click()
		const practicePopover = page.locator('[data-test="song-practice-popover"]')
		await expect(practicePopover).toBeVisible()
		const practiceBpm = practicePopover.locator('[data-test="song-practice-bpm-input"]')
		await expect(practiceBpm).toHaveValue('120')

		// Change BPM in Practice popover -> verify Metronome updates to 104
		await practiceBpm.fill('104')
		await dialog.locator('[data-test="performance-metronome-button"]').click()
		const metronomePopover = page.locator('[data-test="performance-metronome-popover"]')
		await expect(metronomePopover).toBeVisible()
		await expect(metronomePopover).toContainText('104')
	})
})
