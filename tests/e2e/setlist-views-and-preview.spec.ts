import { expect, test, type Route } from '@playwright/test'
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

test.describe('Setlist separate views and inline supplemental file preview', () => {
	test('navigates between setlist selection and detail views and previews supplemental files in the resizable sidebar', async ({ page }) => {
		await setupMockApi(page)

		const setlist = {
			id: 10,
			libraryId: 1,
			name: 'Spring Gala',
			itemCount: 1,
			items: [{ id: 101, songId: 5, songTitle: 'Symphony No. 5', duration: 360, position: 0 }],
		}
		const supplementalFile = {
			id: 501,
			setlistId: 10,
			filename: 'stage-plot.pdf',
			mimeType: 'application/pdf',
			fileSize: 1024,
			ocFileId: 9001,
			updatedAt: 1700000000,
		}

		await page.route('**/api/libraries/*/setlists', (route) => fulfillOcs(route, [setlist]))
		await page.route('**/api/libraries/*/setlists/**', async (route) => {
			if (route.request().url().endsWith('/files')) {
				return fulfillOcs(route, [supplementalFile])
			}
			return fulfillOcs(route, setlist)
		})

		await page.goto('/#/library/1/setlists')

		// Selection list view
		await expect(page.getByRole('heading', { name: 'Setlists' })).toBeVisible()
		await expect(page.getByRole('button', { name: 'Spring Gala' })).toBeVisible()

		// Open detail view
		await page.getByRole('button', { name: 'Spring Gala' }).click()
		await expect(page.getByRole('heading', { name: 'Spring Gala' })).toBeVisible()
		await expect(page.getByRole('button', { name: 'Back to setlists' })).toBeVisible()

		// Open supplemental file in inline resizable sidebar
		await page.getByText('stage-plot.pdf').click()
		await expect(page.locator('[data-test="song-file-preview-sidebar"]')).toBeVisible()
		await expect(page.locator('[data-test="song-file-preview-resize"]')).toBeVisible()

		// Navigate back to selection list view
		await page.getByRole('button', { name: 'Back to setlists' }).click()
		await expect(page.getByRole('heading', { name: 'Setlists' })).toBeVisible()
		await expect(page.locator('[data-test="song-file-preview-sidebar"]')).toHaveCount(0)
	})
})
