import { expect, test } from '@playwright/test'
import { setupMockApi } from './helpers/mock-api'

test.describe('Song Filter Bar', () => {
	test.beforeEach(async ({ page }) => {
		await setupMockApi(page)
		await page.goto('/#/library/1/songs')
	})

	test('shows compact single-field smart search by default and renders expanded dropdowns without overlap', async ({ page }) => {
		const filterBar = page.locator('[role="region"][aria-label="Song filters"]')
		await expect(filterBar).toBeVisible()

		// Collapsed by default: no select dropdowns visible
		const selects = filterBar.locator('.nc-select, .v-select')
		await expect(selects).toHaveCount(0)

		// Expand structured filters
		await filterBar.locator('[data-test="toggle-more-filters"]').click()
		const count = await selects.count()
		expect(count).toBeGreaterThanOrEqual(4)

		// Check bounding boxes for adjacent selects to ensure no overlap
		for (let i = 0; i < count - 1; i++) {
			const box1 = await selects.nth(i).boundingBox()
			const box2 = await selects.nth(i + 1).boundingBox()

			if (box1 && box2 && box1.y === box2.y) {
				// If on the same row, ensure right edge of box1 does not overlap box2
				expect(box1.x + box1.width).toBeLessThanOrEqual(box2.x + 1)
			}
		}
	})

	test('filters list options when expanded dropdown is clicked', async ({ page }) => {
		const filterBar = page.locator('[role="region"][aria-label="Song filters"]')
		await expect(filterBar).toBeVisible()

		await filterBar.locator('[data-test="toggle-more-filters"]').click()

		// Click the first select (Composers)
		const composerSelect = filterBar.locator('.nc-select, .v-select').first()
		await composerSelect.click()

		// Expect dropdown list options to show mock composers
		const dropdownOption = page.locator('.vs__dropdown-menu, .multiselect__content, [role="option"]').getByText('Ludwig van Beethoven')
		await expect(dropdownOption).toBeVisible()
	})

	test('filters songs with smart multi-field search across composer and title', async ({ page }) => {
		const filterBar = page.locator('[role="region"][aria-label="Song filters"]')
		await expect(filterBar).toBeVisible()

		const searchInput = filterBar.getByPlaceholder('Search title, composer, book, key, catalog…')
		await expect(searchInput).toBeVisible()

		// Smart search combining composer ("Mozart") and title ("Requiem")
		await searchInput.fill('Mozart requiem')

		// Verify table only shows Requiem in D minor
		await expect(page.getByText('Requiem in D minor')).toBeVisible()
		await expect(page.getByText('Symphony No. 5')).not.toBeVisible()
	})

	test('expands container height while maintaining fixed selected tag chip height', async ({ page }) => {
		const filterBar = page.locator('[role="region"][aria-label="Song filters"]')
		await expect(filterBar).toBeVisible()

		await filterBar.locator('[data-test="toggle-more-filters"]').click()

		const composerSelect = filterBar.locator('.nc-select, .v-select').first()
		const initialBox = await composerSelect.locator('.vs__dropdown-toggle').boundingBox()
		expect(initialBox?.height).toBeGreaterThanOrEqual(40)

		// Click to select Ludwig van Beethoven
		await composerSelect.click()
		await page.locator('.vs__dropdown-menu, [role="option"]').getByText('Ludwig van Beethoven').click()

		// Verify tag chip height is fixed at 28px
		const tagChipBox = await composerSelect.locator('.vs__selected').first().boundingBox()
		expect(tagChipBox?.height).toBe(28)

		// Click to select Wolfgang Amadeus Mozart
		await composerSelect.click()
		await page.locator('.vs__dropdown-menu, [role="option"]').getByText('Wolfgang Amadeus Mozart').click()

		const updatedBox = await composerSelect.locator('.vs__dropdown-toggle').boundingBox()
		expect(updatedBox?.height).toBeGreaterThanOrEqual(initialBox!.height)
	})

	test('combines multiple filters on a tablet viewport with large option lists without errors or overflow', async ({ page }) => {
		const pageErrors: Error[] = []
		page.on('pageerror', (err) => pageErrors.push(err))

		// Simulate iPad-sized tablet viewport
		await page.setViewportSize({ width: 820, height: 1180 })

		const manyComposers = Array.from({ length: 220 }, (_, i) => ({
			id: i + 1,
			name: i === 200 ? 'Johann Sebastian Bach' : `Composer ${i + 1}`,
		}))
		const manyBooks = Array.from({ length: 180 }, (_, i) => ({
			id: i + 1,
			title: i === 160 ? 'Orgelbuchlein' : `Book ${i + 1}`,
		}))
		const voices = [
			{ id: 1, name: 'Organ' },
			{ id: 2, name: 'Piano' },
		]
		const largeSongs = [
			{
				id: 1,
				title: 'Toccata in D minor',
				composers: [manyComposers[200]],
				books: [manyBooks[160]],
				voices: [voices[0]],
				genres: [],
				files: [],
			},
			{
				id: 2,
				title: 'Goldberg Variations',
				composers: [manyComposers[200]],
				books: [manyBooks[0]],
				voices: [voices[1]],
				genres: [],
				files: [],
			},
			{
				id: 3,
				title: 'Unrelated Piece',
				composers: [manyComposers[0]],
				books: [manyBooks[0]],
				voices: [voices[0]],
				genres: [],
				files: [],
			},
		]

		await page.route('**/api/songs**', async (route) => {
			if (route.request().method() === 'GET') {
				await route.fulfill({
					status: 200,
					contentType: 'application/json',
					body: JSON.stringify({
						ocs: {
							data: {
								songs: largeSongs,
								composers: manyComposers,
								books: manyBooks,
								works: [],
								artists: [],
								genres: [],
								keys: [],
								tags: [],
								years: [],
								signatures: [],
								versionLabels: [],
								voices,
								arrangers: [],
							},
						},
					}),
				})
				return
			}
			await route.continue()
		})

		await page.goto('/#/library/1/songs')
		const filterBar = page.locator('[role="region"][aria-label="Song filters"]')
		await expect(filterBar).toBeVisible()

		await filterBar.locator('[data-test="toggle-more-filters"]').click()

		// Filter 1: search inside large Composers dropdown (>150 items) and select Bach
		const composerSelect = filterBar.locator('.nc-select, .v-select').filter({
			has: page.locator('label', { hasText: 'Composers' }),
		}).first()
		await composerSelect.click()
		const composerInput = composerSelect.locator('input[role="combobox"]')
		await composerInput.fill('Johann Sebastian Bach')
		const bachOption = page.locator('.vs__dropdown-menu [role="option"]').getByText('Johann Sebastian Bach')
		await expect(bachOption).toBeVisible()

		// Verify floating dropdown fits within tablet viewport width
		const menuBox = await page.locator('.vs__dropdown-menu:visible').first().boundingBox()
		expect(menuBox).not.toBeNull()
		expect(menuBox!.x).toBeGreaterThanOrEqual(0)
		expect(menuBox!.x + menuBox!.width).toBeLessThanOrEqual(820)

		await bachOption.click()
		await expect(page.getByText('Toccata in D minor')).toBeVisible()
		await expect(page.getByText('Goldberg Variations')).toBeVisible()
		await expect(page.getByText('Unrelated Piece')).not.toBeVisible()

		// Filter 2: add Voice = Organ (second filter)
		const voiceSelect = filterBar.locator('.nc-select, .v-select').filter({
			has: page.locator('label', { hasText: 'Voices' }),
		}).first()
		await voiceSelect.click()
		const organOption = page.locator('.vs__dropdown-menu [role="option"]').getByText('Organ')
		await expect(organOption).toBeVisible()
		await organOption.click()

		await expect(page.getByText('Toccata in D minor')).toBeVisible()
		await expect(page.getByText('Goldberg Variations')).not.toBeVisible()

		// Filter 3: combine with smart search
		await filterBar.getByPlaceholder('Search title, composer, book, key, catalog…').fill('toccata')
		await expect(page.getByText('Toccata in D minor')).toBeVisible()
		expect(pageErrors).toEqual([])
	})
})
