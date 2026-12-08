import { expect, test } from '@playwright/test'
import { setupMockApi } from './helpers/mock-api'
import { fulfillOcs } from './helpers/ocs'

test.describe('Setlist drag-and-drop reordering', () => {
	test('reorders songs via drag-and-drop and persists new order to API', async ({ page }) => {
		await setupMockApi(page)

		const reorderPayloads: Array<{ libraryId: number; itemIds: number[] }> = []
		const setlist = {
			id: 10,
			libraryId: 1,
			name: 'Concert Order',
			itemCount: 3,
			items: [
				{ id: 101, songId: 5, songTitle: 'First Piece', duration: 180, position: 0 },
				{ id: 102, songId: 6, songTitle: 'Second Piece', duration: 240, position: 1 },
				{ id: 103, songId: 7, songTitle: 'Third Piece', duration: 200, position: 2 },
			],
			files: [],
		}

		await page.route('**/api/libraries/*/setlists', (route) => fulfillOcs(route, [setlist]))
		await page.route('**/api/libraries/*/setlists/**', (route) => fulfillOcs(route, setlist))
		await page.route('**/api/setlists/*/reorder**', async (route) => {
			reorderPayloads.push(route.request().postDataJSON())
			return fulfillOcs(route, { ok: true })
		})

		await page.goto('/#/library/1/setlists')
		await page.getByRole('button', { name: 'Concert Order' }).click()

		const rows = page.locator('[data-test="setlist-item-row"]')
		await expect(rows).toHaveCount(3)
		await expect(rows.nth(0)).toContainText('First Piece')
		await expect(rows.nth(2)).toContainText('Third Piece')

		// Drag row 0 ("First Piece") onto the bottom half of row 2 ("Third Piece")
		const targetBox = await rows.nth(2).boundingBox()
		expect(targetBox).not.toBeNull()
		await rows.nth(0).dragTo(rows.nth(2), {
			targetPosition: {
				x: Math.round(targetBox!.width / 2),
				y: Math.round(targetBox!.height * 0.8),
			},
		})

		// Verify new visual order
		await expect(rows.nth(0)).toContainText('Second Piece')
		await expect(rows.nth(1)).toContainText('Third Piece')
		await expect(rows.nth(2)).toContainText('First Piece')

		// Verify reorder API payload
		expect(reorderPayloads).toHaveLength(1)
		expect(reorderPayloads[0].itemIds).toEqual([102, 103, 101])
	})
})
