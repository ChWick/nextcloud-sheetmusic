import { expect, test } from '@playwright/test'
import { setupMockApi } from './helpers/mock-api'
import { fulfillOcs } from './helpers/ocs'

test.describe('Song Hub Add to setlist picker', () => {
	test('opens the setlist picker from the song actions menu and adds the song to a setlist', async ({ page }) => {
		await setupMockApi(page)

		const setlists = [
			{ id: 10, libraryId: 1, name: 'Summer Concert', itemCount: 1 },
			{ id: 11, libraryId: 1, name: 'Weekly Rehearsal', itemCount: 0 },
		]
		let addedPayload: Record<string, unknown> | null = null

		await page.route('**/api/libraries/*/setlists', (route) => fulfillOcs(route, setlists))
		await page.route('**/api/setlists/10/items', async (route) => {
			addedPayload = route.request().postDataJSON() as Record<string, unknown>
			await fulfillOcs(route, { id: 201, setlistId: 10, songId: 5, position: 1 })
		})

		await page.goto('/#/library/1/songs?song=5')
		await expect(page.getByRole('heading', { name: 'Symphony No. 5' })).toBeVisible()

		// Open Song actions menu and click "Add to setlist"
		await page.locator('[data-test="song-actions-menu"] button').first().click()
		await page.getByRole('button', { name: 'Add to setlist' }).click()

		const dialog = page.locator('[data-test="add-to-setlist-dialog"]')
		await expect(dialog).toBeVisible()

		// Confirm adding to the default selected setlist
		await dialog.getByRole('button', { name: 'Add to setlist' }).click()
		await expect(dialog).toBeHidden()
		expect(addedPayload).toMatchObject({ songId: 5 })
	})
})
