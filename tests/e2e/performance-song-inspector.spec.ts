import { expect, test } from '@playwright/test'
import { setupMockApi } from './helpers/mock-api'
import { fulfillOcs } from './helpers/ocs'

test.describe('ScorePlayer title bar inspector trigger', () => {
	test.beforeEach(async ({ page }) => {
		await setupMockApi(page)
	})

	test('opens SongInspectorDrawer when clicking the song title from Songs list ScorePlayer', async ({ page }) => {
		await page.goto('/#/library/1/songs')
		await expect(page.getByText('Symphony No. 5')).toBeVisible()

		const symphonyRow = page.locator('tbody tr', { hasText: 'Symphony No. 5' })
		await symphonyRow.locator('[data-test="song-row-play-button"]').evaluate((el: HTMLElement) => el.click())

		const titleTrigger = page.locator('[data-test="player-title-inspector-trigger"]')
		await expect(titleTrigger).toBeVisible()
		await expect(titleTrigger).toContainText('Symphony No. 5')
		// Single-song playback from the Songs list should not duplicate the song title as a setlist subtitle
		await expect(page.getByRole('dialog', { name: 'Symphony No. 5' }).getByText('Symphony No. 5', { exact: true })).toHaveCount(1)
		await titleTrigger.click()

		const drawer = page.locator('[data-test="song-inspector-drawer"]')
		await expect(drawer).toBeVisible()
		await expect(drawer).toContainText('Symphony No. 5')
		await expect(drawer.locator('[data-test="inspector-tab-info"]')).toBeVisible()
	})

	test('opens SongInspectorDrawer when clicking the song title from Setlist ScorePlayer', async ({ page }) => {
		const setlist = {
			id: 10,
			libraryId: 1,
			name: 'Spring Gala',
			itemCount: 1,
			items: [{ id: 101, songId: 5, songTitle: 'Symphony No. 5', duration: 360, position: 0 }],
		}
		await page.route('**/api/libraries/*/setlists', (route) => fulfillOcs(route, [setlist]))
		await page.route('**/api/libraries/*/setlists/**', async (route) => {
			if (route.request().url().endsWith('/files')) {
				return fulfillOcs(route, [])
			}
			return fulfillOcs(route, setlist)
		})

		await page.goto('/#/library/1/setlists')
		await expect(page.getByRole('button', { name: 'Spring Gala' })).toBeVisible()
		await page.getByRole('button', { name: 'Spring Gala' }).click()

		await page.getByRole('button', { name: /Play|Perform/i }).first().click()

		const titleTrigger = page.locator('[data-test="player-title-inspector-trigger"]')
		await expect(titleTrigger).toBeVisible()
		await expect(titleTrigger).toContainText('Symphony No. 5')
		// Setlist playback shows the setlist name as the subtitle
		await expect(page.getByRole('dialog', { name: 'Spring Gala' }).getByText('Spring Gala', { exact: true })).toBeVisible()
		await titleTrigger.click()

		const drawer = page.locator('[data-test="song-inspector-drawer"]')
		await expect(drawer).toBeVisible()
		await expect(drawer).toContainText('Symphony No. 5')
		await expect(drawer.locator('[data-test="inspector-tab-info"]')).toBeVisible()
	})
})
