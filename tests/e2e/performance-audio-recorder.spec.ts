import { expect, test, type Page } from '@playwright/test'
import { mockBooks, mockComposers, mockSongs, setupMockApi } from './helpers/mock-api'
import { installVirtualAudioRecorder } from './helpers/mock-recorder'

async function setupStatefulRecorderUploadMock(page: Page) {
	// Deep-clone mock songs so each test gets an isolated, stateful song list
	const statefulSongs = structuredClone(mockSongs) as Array<Record<string, unknown>>
	let nextFileId = 500

	await page.route('**/api/songs**', async (route) => {
		const url = route.request().url()
		if (route.request().method() === 'GET' && !url.includes('/history') && !url.includes('/annotations')) {
			await route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({
					ocs: {
						meta: { status: 'ok', statuscode: 200 },
						data: {
							songs: statefulSongs,
							composers: mockComposers,
							books: mockBooks,
						},
					},
				}),
			})
			return
		}
		await route.fallback()
	})

	await page.route('**/api/libraries/*/songs/*/file/upload**', async (route) => {
		const match = route.request().url().match(/\/songs\/(\d+)\/file\/upload/)
		const songId = match ? Number(match[1]) : 5
		const targetSong = statefulSongs.find((s) => Number(s.id) === songId)
		const newId = nextFileId++
		if (targetSong) {
			const files = Array.isArray(targetSong.files) ? targetSong.files : []
			files.push({
				id: newId,
				path: `/dav/files/admin/Noten/Symphony No. 5 - Rehearsal Take ${newId}.webm`,
				category: 'audio',
				audioRole: 'practice',
				voiceIds: [],
			})
			targetSong.files = files
		}
		await route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({
				ocs: {
					meta: { status: 'ok', statuscode: 200 },
					data: {
						songs: statefulSongs,
						composers: mockComposers,
						books: mockBooks,
					},
				},
			}),
		})
	})

	// Serve stub audio bytes when the player loads the uploaded .webm take
	await page.route('**/*.webm**', async (route) => {
		await route.fulfill({
			status: 200,
			contentType: 'audio/webm',
			body: Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x02, 0x03, 0x04]),
		})
	})
}

async function recordAndSaveTake(page: Page, dialog: ReturnType<Page['locator']>, label: string) {
	await dialog.locator('[data-test="playback-record-btn"]').click()
	await expect(dialog.locator('[data-test="audio-recorder-stop"]')).toBeVisible()
	await dialog.locator('[data-test="audio-recorder-stop"]').click()
	await expect(dialog.locator('[data-test="audio-recorder-review"]')).toBeVisible()
	await dialog.locator('[data-test="audio-recorder-label"]').fill(label)
	await dialog.locator('[data-test="audio-recorder-save"]').click()
	await expect(dialog.locator('[data-test="audio-recorder-review"]')).toBeHidden()
}

test.describe('ScorePlayer Audio, MIDI & Recorder', () => {
	test.beforeEach(async ({ page }) => {
		await installVirtualAudioRecorder(page)
		await setupMockApi(page)
		await setupStatefulRecorderUploadMock(page)
	})

	test('immediately shows newly saved recording when opened directly from Songs list', async ({ page }) => {
		await page.goto('/#/library/1/songs')
		await expect(page.getByText('Symphony No. 5')).toBeVisible()

		// Open ScorePlayer directly from the song row Play button (playingSong path in SongsView)
		const symphonyRow = page.locator('tbody tr', { hasText: 'Symphony No. 5' })
		await symphonyRow.locator('[data-test="song-row-play-button"]').evaluate((el: HTMLElement) => el.click())

		const audioToggle = page.locator('[data-test="performance-audio-toggle"]')
		await expect(audioToggle).toBeVisible()
		await audioToggle.click()

		const audioDialog = page.locator('[data-test="performance-audio-player-dialog"]')
		await expect(audioDialog).toBeVisible()

		// Initially no recording exists -> only the record button is visible (no play/stop controls)
		await expect(audioDialog.locator('[data-test="playback-record-btn"]')).toBeVisible()
		await expect(audioDialog.locator('[data-test="playback-toggle-btn"]')).toBeHidden()

		// Record and save the first rehearsal take
		await recordAndSaveTake(page, audioDialog, 'Take 1')

		// Playback controls MUST immediately appear without reloading
		await expect(audioDialog.locator('[data-test="playback-toggle-btn"]')).toBeVisible()
		await expect(audioDialog.locator('[data-test="playback-stop-btn"]')).toBeVisible()
		await expect(audioDialog.locator('[data-test="playback-seek-slider"]')).toBeVisible()
		await expect(audioDialog.locator('[data-test="audio-dialog-selected-source"]')).toContainText('Rehearsal Take 500.webm')

		// Record and save a second take -> source selector should show both takes immediately
		await recordAndSaveTake(page, audioDialog, 'Take 2')
		const sourceSelector = audioDialog.locator('[data-test="playback-source-selector"]')
		await expect(sourceSelector).toBeVisible()
		await expect(sourceSelector.locator('[role="tab"]')).toHaveCount(2)

		// Switching to the second take updates the title bar filename
		await sourceSelector.locator('[role="tab"]').nth(1).click()
		await expect(audioDialog.locator('[data-test="audio-dialog-selected-source"]')).toContainText('Rehearsal Take 501.webm')
	})

	test('immediately shows and loads newly saved recording when opened from Song detail view', async ({ page }) => {
		await page.goto('/#/library/1/songs?song=5')
		await expect(page.getByRole('heading', { name: 'Symphony No. 5' })).toBeVisible()
		await page.locator('[data-test="play-score-file-50"]').evaluate((el: HTMLElement) => el.click())

		const audioToggle = page.locator('[data-test="performance-audio-toggle"]')
		await expect(audioToggle).toBeVisible()
		await audioToggle.click()

		const audioDialog = page.locator('[data-test="performance-audio-player-dialog"]')
		await expect(audioDialog).toBeVisible()

		// Initially no recording exists -> only record button
		await expect(audioDialog.locator('[data-test="playback-record-btn"]')).toBeVisible()
		await expect(audioDialog.locator('[data-test="playback-toggle-btn"]')).toBeHidden()

		// Record and save the first rehearsal take
		await recordAndSaveTake(page, audioDialog, 'First Take')

		// Playback controls appear immediately without reload
		await expect(audioDialog.locator('[data-test="playback-toggle-btn"]')).toBeVisible()
		await expect(audioDialog.locator('[data-test="playback-stop-btn"]')).toBeVisible()

		// Opening the Voices/Mixer popover should show the newly loaded track immediately
		await audioDialog.locator('[data-test="playback-mixer-trigger"]').click()
		const mixerPane = page.locator('[data-test="playback-mixer-popover-pane"]')
		await expect(mixerPane).toBeVisible()
		await expect(mixerPane).toContainText('Rehearsal Take')
	})
})
