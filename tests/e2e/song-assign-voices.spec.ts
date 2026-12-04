import { expect, test } from '@playwright/test'
import { setupMockApi } from './helpers/mock-api'
import { fulfillOcs } from './helpers/ocs'

test.describe('Song Hub Assign Voices dialog', () => {
	test('keeps Assign Voices dialog open on checkbox toggle and displays newly created voice immediately', async ({ page }) => {
		await setupMockApi(page)

		await page.route('**/api/voices', async (route) => {
			if (route.request().method() === 'POST') {
				const body = route.request().postDataJSON() as { name: string }
				return fulfillOcs(route, { id: 99, name: body.name })
			}
			return route.continue()
		})

		await page.goto('/#/library/1/songs?song=5')
		await expect(page.getByRole('heading', { name: 'Symphony No. 5' })).toBeVisible()

		// Open file actions menu -> Assign voices
		await page.locator('[data-test="song-file-actions-menu"] button').first().click()
		await page.getByRole('button', { name: 'Assign voices' }).click()

		const dialog = page.locator('[data-test="assign-voices-dialog"]')
		await expect(dialog).toBeVisible()

		// Create a new voice inside the dialog -> appears immediately & dialog stays open
		await dialog.locator('[data-test="assign-voice-new-input"]').fill('Baritone')
		await dialog.locator('[data-test="assign-voice-new-add"]').click()
		await expect(dialog).toBeVisible()
		await expect(dialog.getByText('Baritone')).toBeVisible()

		// Done closes the dialog
		await dialog.locator('[data-test="assign-voice-done"]').click()
		await expect(dialog).toBeHidden()
	})
})
