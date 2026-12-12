import { expect, test } from '@playwright/test'
import { mockComposers, mockSongs, setupMockApi } from './helpers/mock-api'

const composersWithBach = [
	...mockComposers,
	{ id: 3, name: 'Johann Sebastian Bach' },
]

test.describe('Songs View Inline Editing (Keyboard Enter & Escape)', () => {
	test.beforeEach(async ({ page }) => {
		await setupMockApi(page)
	})

	test('table view: selects composer on first Enter and saves & closes on second Enter when search is empty', async ({ page }) => {
		let songsState = structuredClone(mockSongs)
		const saveRequests: Array<{ url: string, body: any }> = []

		await page.route('**/api/songs**', async (route) => {
			const req = route.request()
			const url = new URL(req.url())
			const songUpdateMatch = url.pathname.match(/\/api\/songs\/(\d+)$/)

			if (req.method() === 'POST' && songUpdateMatch) {
				const songId = Number(songUpdateMatch[1])
				const body = req.postDataJSON()
				saveRequests.push({ url: url.pathname, body })
				songsState = songsState.map((s) => {
					if (s.id !== songId) return s
					const updatedComposers = Array.isArray(body.composerIds)
						? body.composerIds
							.map((id: number) => composersWithBach.find((c) => c.id === id))
							.filter(Boolean)
						: s.composers
					return {
						...s,
						title: body.title ?? s.title,
						composers: updatedComposers,
					}
				})
				await route.fulfill({
					status: 200,
					contentType: 'application/json',
					body: JSON.stringify({
						ocs: {
							meta: { status: 'ok', statuscode: 200 },
							data: {
								songs: songsState,
								composers: composersWithBach,
							},
						},
					}),
				})
				return
			}

			await route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({
					ocs: {
						meta: { status: 'ok', statuscode: 200 },
						data: {
							songs: songsState,
							composers: composersWithBach,
						},
					},
				}),
			})
		})

		await page.goto('/#/library/1/songs')
		const row = page.locator('tbody tr', { hasText: 'Symphony No. 5' })
		await expect(row).toBeVisible()

		// Open inline composer editor
		const composerEditBtn = row.locator('[data-test="inline-edit-composer-btn"]')
		await composerEditBtn.dispatchEvent('click')

		const entityContainer = row.locator('[data-test="inline-edit-entity-container"]')
		await expect(entityContainer).toBeVisible()

		const searchInput = entityContainer.locator('input')
		await expect(searchInput).toBeFocused()

		// Type "Sebastian bach", highlight "Johann Sebastian Bach", press Enter to select it
		await searchInput.fill('Sebastian bach')
		await page.keyboard.press('ArrowDown')
		await page.keyboard.press('Enter')

		// Editor stays open with the newly selected composer chip and empty search input; not saved yet
		await expect(entityContainer).toBeVisible()
		await expect(entityContainer).toContainText('Johann Sebastian Bach')
		await expect(searchInput).toHaveValue('')
		expect(saveRequests).toHaveLength(0)

		// Press Enter again with empty search -> saves and closes inline editor
		await page.keyboard.press('Enter')

		await expect(entityContainer).not.toBeVisible()
		expect(saveRequests).toHaveLength(1)
		expect(saveRequests[0].body.composerIds).toContain(3)
		await expect(row).toContainText('Johann Sebastian Bach')
	})

	test('table view: Escape cancels inline composer edit both after selection and while typing', async ({ page }) => {
		const saveRequests: any[] = []

		await page.route('**/api/songs**', async (route) => {
			const req = route.request()
			if (req.method() === 'POST') {
				saveRequests.push(req.postDataJSON())
			}
			await route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({
					ocs: {
						meta: { status: 'ok', statuscode: 200 },
						data: {
							songs: mockSongs,
							composers: composersWithBach,
						},
					},
				}),
			})
		})

		await page.goto('/#/library/1/songs')
		const row = page.locator('tbody tr', { hasText: 'Symphony No. 5' })
		await expect(row).toBeVisible()

		// 1. Select a composer, then press Escape -> cancels without saving
		await row.locator('[data-test="inline-edit-composer-btn"]').dispatchEvent('click')
		const entityContainer = row.locator('[data-test="inline-edit-entity-container"]')
		const searchInput = entityContainer.locator('input')

		await searchInput.fill('Sebastian bach')
		await page.keyboard.press('ArrowDown')
		await page.keyboard.press('Enter')
		await expect(entityContainer).toContainText('Johann Sebastian Bach')

		await page.keyboard.press('Escape')
		await expect(entityContainer).not.toBeVisible()
		expect(saveRequests).toHaveLength(0)
		await expect(row).not.toContainText('Johann Sebastian Bach')

		// 2. Type text with dropdown open, then press Escape -> cancels immediately without saving
		await row.locator('[data-test="inline-edit-composer-btn"]').dispatchEvent('click')
		await expect(entityContainer).toBeVisible()
		await entityContainer.locator('input').fill('Sebastian')
		await page.keyboard.press('Escape')

		await expect(entityContainer).not.toBeVisible()
		expect(saveRequests).toHaveLength(0)
	})

	test('card view: inline title edit saves on Enter and cancels on Escape', async ({ page }) => {
		let songsState = structuredClone(mockSongs)
		const saveRequests: any[] = []

		await page.route('**/api/songs**', async (route) => {
			const req = route.request()
			const url = new URL(req.url())
			const songUpdateMatch = url.pathname.match(/\/api\/songs\/(\d+)$/)

			if (req.method() === 'POST' && songUpdateMatch) {
				const songId = Number(songUpdateMatch[1])
				const body = req.postDataJSON()
				saveRequests.push(body)
				songsState = songsState.map((s) => (s.id === songId ? { ...s, title: body.title ?? s.title } : s))
			}

			await route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({
					ocs: {
						meta: { status: 'ok', statuscode: 200 },
						data: {
							songs: songsState,
							composers: composersWithBach,
						},
					},
				}),
			})
		})

		await page.goto('/#/library/1/songs')
		await expect(page.getByText('Symphony No. 5')).toBeVisible()

		// Switch to Card view and close the view options popover
		await page.locator('[data-test="song-list-display-trigger"]').click()
		await page.getByRole('button', { name: 'Cards' }).click()
		await page.keyboard.press('Escape')
		await expect(page.locator('table')).not.toBeVisible()

		// Cancel inline title edit on Escape
		const titleEditBtn = page.locator('[data-test="inline-edit-title-btn"]').nth(1)
		await titleEditBtn.dispatchEvent('click')
		const input = page.locator('[data-test="inline-edit-input"]')
		await expect(input).toBeVisible()
		await input.fill('Temporary Title')
		await page.keyboard.press('Escape')

		await expect(input).not.toBeVisible()
		expect(saveRequests).toHaveLength(0)
		await expect(page.getByText('Symphony No. 5')).toBeVisible()

		// Save inline title edit on Enter
		await titleEditBtn.dispatchEvent('click')
		await expect(input).toBeVisible()
		await input.fill('Symphony No. 5 (Revised)')
		await page.keyboard.press('Enter')

		await expect(input).not.toBeVisible()
		expect(saveRequests).toHaveLength(1)
		expect(saveRequests[0].title).toBe('Symphony No. 5 (Revised)')
		await expect(page.getByText('Symphony No. 5 (Revised)', { exact: true })).toBeVisible()
	})
})
