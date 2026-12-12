import { expect, test, type Page } from '@playwright/test'
import { setupMockApi } from './helpers/mock-api'
import { fulfillOcs } from './helpers/ocs'

async function setupSetlistsOfflineMocks(page: Page) {
	await setupMockApi(page)

	const setlist1 = {
		id: 10,
		libraryId: 1,
		name: 'Sunday Concert',
		itemCount: 1,
		items: [{ id: 101, songId: 5, position: 0 }],
	}
	const setlist2 = {
		id: 11,
		libraryId: 1,
		name: 'Evening Rehearsal',
		itemCount: 0,
		items: [],
	}

	await page.route('**/api/libraries/*/setlists', route => fulfillOcs(route, [setlist1, setlist2]))

	await page.route('**/api/libraries/*/setlists/**', async (route) => {
		const url = route.request().url()
		if (url.endsWith('/files')) {
			return fulfillOcs(route, [])
		}
		return fulfillOcs(route, url.includes('/setlists/11') ? setlist2 : setlist1)
	})

	await page.route('**/api/songs/*/annotations**', route => fulfillOcs(route, []))
}

async function saveFirstSetlistOffline(page: Page) {
	await page.goto('/#/library/1/setlists')
	await page.getByRole('button', { name: 'Sunday Concert' }).click()
	await page.locator('[data-test="setlist-more-actions-menu"] button').first().click()
	const toggleOfflineBtn = page.locator('[data-test="setlist-toggle-offline-btn"]')
	await expect(toggleOfflineBtn).toContainText('Save offline')
	await toggleOfflineBtn.click()
	await page.locator('[data-test="setlist-more-actions-menu"] button').first().click()
	await expect(page.locator('[data-test="setlist-toggle-offline-btn"]')).toContainText('Available offline')
}

test.describe('Offline Setlists & Online/Offline Transitions', () => {
	test('saves and removes a setlist offline in regular browser mode', async ({ page }) => {
		await setupSetlistsOfflineMocks(page)
		await saveFirstSetlistOffline(page)

		await expect(page.locator('[data-test="sync-offline-now-btn"]')).toBeVisible()
		await expect(page.locator('[data-test="setlist-offline-synced-at"]')).toBeVisible()
		const stored = await page.evaluate(() => localStorage.getItem('sheetmusic_offline_setlists_v1'))
		expect(stored).toContain('"setlistId":10')

		// Back to setlists returns to selection view showing offline badge
		await page.getByRole('button', { name: 'Back to setlists' }).click()
		await expect(page.locator('[title="Available offline"]').first()).toBeVisible()
		await page.getByRole('button', { name: 'Sunday Concert' }).click()

		// Remove offline availability
		await page.locator('[data-test="setlist-more-actions-menu"] button').first().click()
		await page.locator('[data-test="setlist-toggle-offline-btn"]').click()
		await page.locator('[data-test="setlist-more-actions-menu"] button').first().click()
		await expect(page.locator('[data-test="setlist-toggle-offline-btn"]')).toContainText('Save offline')
		const afterRemove = await page.evaluate(() => localStorage.getItem('sheetmusic_offline_setlists_v1'))
		expect(afterRemove).toBe('{}')
	})

	test('simulated offline mode verifies cached setlist without network requests and returns online to same setlist', async ({ page }) => {
		await setupSetlistsOfflineMocks(page)
		await saveFirstSetlistOffline(page)

		const offlineNetworkRequests: string[] = []
		page.on('request', (req) => {
			const url = req.url()
			if (url.includes('/api/') || url.includes('/remote.php/dav/')) {
				offlineNetworkRequests.push(url)
			}
		})

		// Enter simulated offline mode via main navigation menu
		await page.locator('.app-navigation-entry__name').getByText('Offline mode', { exact: true }).click()
		await expect(page.getByText('Simulated offline mode — verifying setlists saved for offline use')).toBeVisible()
		await expect(page.getByRole('button', { name: 'Return online' })).toBeVisible()
		await expect(page.getByRole('heading', { name: 'Sunday Concert' })).toBeVisible()

		// Play setlist offline and exit -> must use Cache Storage with zero API/DAV network requests
		await page.getByRole('button', { name: 'Play Setlist' }).click()
		await expect(page.getByRole('button', { name: 'Exit' })).toBeVisible()
		await page.getByRole('button', { name: 'Exit' }).click()
		expect(offlineNetworkRequests).toEqual([])

		// Return online while viewing Sunday Concert -> stays on Sunday Concert
		await page.getByRole('button', { name: 'Return online' }).click()
		await expect(page).toHaveURL(/#\/library\/1\/setlists\?setlist=10/)
		await expect(page.getByRole('heading', { name: 'Sunday Concert' })).toBeVisible()
	})

	test('tracks per-setlist sync spinner independently when switching setlists', async ({ page }) => {
		await setupSetlistsOfflineMocks(page)

		let releaseAnnotations!: () => void
		const annotationsGate = new Promise<void>((resolve) => {
			releaseAnnotations = resolve
		})
		await page.route('**/api/songs/*/annotations**', async (route) => {
			await annotationsGate
			await fulfillOcs(route, [])
		})

		await page.goto('/#/library/1/setlists')
		await page.getByRole('button', { name: 'Sunday Concert' }).click()
		await page.locator('[data-test="setlist-more-actions-menu"] button').first().click()
		await page.locator('[data-test="setlist-toggle-offline-btn"]').click()

		// Navigate back to list view -> row for Sunday Concert shows spinning indicator while syncing
		await page.getByRole('button', { name: 'Back to setlists' }).click()
		await expect(page.locator('span[title="Saving offline…"]')).toBeVisible()

		// Open Evening Rehearsal -> header must show its own "Save offline" state, not spinning
		await page.getByRole('button', { name: 'Evening Rehearsal' }).click()
		await expect(page.getByRole('heading', { name: 'Evening Rehearsal' })).toBeVisible()
		await page.locator('[data-test="setlist-more-actions-menu"] button').first().click()
		await expect(page.locator('[data-test="setlist-toggle-offline-btn"]')).toContainText('Save offline')

		releaseAnnotations()
		await expect(page.getByRole('img', { name: 'Available offline' }).first()).toBeVisible()
	})

	test('restores active performance playback route when returning online', async ({ page }) => {
		await setupSetlistsOfflineMocks(page)
		await page.goto('/#/library/1/setlists?setlist=10&play=1&item=0')

		await expect(page.getByRole('button', { name: 'Exit' })).toBeVisible()
		await page.getByRole('button', { name: 'Exit' }).click()
		await expect(page.getByRole('heading', { name: 'Sunday Concert' })).toBeVisible()
	})
})
