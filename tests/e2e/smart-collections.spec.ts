import { expect, test } from '@playwright/test'
import { setupMockApi } from './helpers/mock-api'

test.describe('Smart collections and saved filter presets (#64)', () => {
	test('filters by built-in smart collections, creates a custom smart collection, and saves/applies a filter preset', async ({ page }) => {
		await setupMockApi(page)
		await page.goto('/#/library/1/songs')

		await expect(page.getByText('Symphony No. 5')).toBeVisible()
		await expect(page.getByText('Requiem in D minor')).toBeVisible()

		const smartBar = page.locator('[data-test="smart-collections-bar"]')
		await expect(smartBar).toBeVisible()

		// Built-in Top Rated (4+ ★) matches both Symphony No. 5 (5★) and Requiem (4★)
		await smartBar.locator('[data-test="smart-collection-chip-builtin-top-rated"]').click()
		await expect(page).toHaveURL(/smart=builtin-top-rated/)
		await expect(page.getByText('Symphony No. 5')).toBeVisible()

		// Create a custom Smart Collection: Rating >= 5 (matches only Symphony No. 5)
		await smartBar.locator('[data-test="new-smart-collection-button"]').click()
		await expect(page.locator('[data-test="smart-collection-editor-form"]')).toBeVisible()
		await page.locator('[data-test="smart-collection-name-input"]').fill('Five Star Only')
		await page.locator('[data-test="smart-rule-value-0"]').fill('5')
		await expect(page.locator('[data-test="smart-collection-preview-count"]')).toContainText('1')
		await page.locator('[data-test="smart-collection-save-button"]').click()

		await expect(page.getByText('Symphony No. 5')).toBeVisible()
		await expect(page.getByText('Requiem in D minor')).toBeHidden()

		// Play the active Smart Collection directly in Performance Mode
		await smartBar.locator('[data-test="smart-collection-play-button"]').click()
		await expect(page.getByRole('dialog', { name: 'Five Star Only' })).toBeVisible()
		await page.keyboard.press('Escape')
		await expect(page.getByRole('dialog', { name: 'Five Star Only' })).toBeHidden()

		// Reset to All -> both songs visible again
		await smartBar.locator('[data-test="smart-collection-all"]').click()
		await expect(page.getByText('Requiem in D minor')).toBeVisible()

		// Type a title filter and save it as a named filter preset
		const searchInput = page.getByPlaceholder('Search by title…')
		await searchInput.fill('Requiem')
		await expect(page.getByText('Symphony No. 5')).toBeHidden()
		await expect(page.getByText('Requiem in D minor')).toBeVisible()

		await smartBar.locator('[data-test="save-filter-preset-button"]').click()
		await smartBar.locator('[data-test="save-preset-name-input"]').fill('Mozart Filter')
		await smartBar.locator('[data-test="save-preset-confirm"]').click()

		// Clear to All, then reload and re-apply the persisted filter preset
		await smartBar.locator('[data-test="smart-collection-all"]').click()
		await expect(page.getByText('Symphony No. 5')).toBeVisible()

		await page.reload()
		const presetChip = smartBar.getByRole('button', { name: 'Mozart Filter', exact: true })
		await expect(presetChip).toBeVisible()
		await presetChip.click()
		await expect(page.getByText('Requiem in D minor')).toBeVisible()
		await expect(page.getByText('Symphony No. 5')).toBeHidden()
	})
})
