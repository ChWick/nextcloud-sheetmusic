import { expect, test } from '@playwright/test'
import { setupMockApi } from './helpers/mock-api'

test.describe('Entities Views (Composers, Books, Collections, Artists)', () => {
	test.beforeEach(async ({ page }) => {
		await setupMockApi(page)
	})

	test('renders Composers view list and opens create composer dialog', async ({ page }) => {
		await page.goto('/#/library/1/composers')
		await expect(page.getByRole('heading', { name: 'Composers' })).toBeVisible()

		// Verify list contains mock composers
		await expect(page.getByRole('button', { name: 'Ludwig van Beethoven' })).toBeVisible()
		await expect(page.getByRole('button', { name: 'Wolfgang Amadeus Mozart' })).toBeVisible()

		// Open New Composer dialog
		await page.getByRole('button', { name: /New composer/i }).click()
		await expect(page.getByPlaceholder(/Enter a name/i)).toBeVisible()

		// Fill name input
		await page.getByPlaceholder(/Enter a name/i).fill('Johann Sebastian Bach')
		await page.getByRole('button', { name: 'Cancel' }).click()
	})

	test('clicking composer item filters songs by composer in Songs view', async ({ page }) => {
		await page.goto('/#/library/1/composers')

		// Click Ludwig van Beethoven
		await page.getByRole('button', { name: 'Ludwig van Beethoven' }).dispatchEvent('click')

		// Should navigate to songs view with composer query parameter
		await expect(page).toHaveURL(/#\/library\/1\/songs\?composers=1/)
		await expect(page.getByRole('heading', { name: 'Songs' })).toBeVisible()
	})

	test('renders Books view and list items', async ({ page }) => {
		await page.goto('/#/library/1/books')
		await expect(page.getByRole('heading', { name: 'Books' })).toBeVisible()

		// Verify list contains mock books
		await expect(page.getByRole('button', { name: 'Real Book Vol 1' })).toBeVisible()
		await expect(page.getByRole('button', { name: 'Classical Masters' })).toBeVisible()
	})

	test('renders Time Signatures view and list items', async ({ page }) => {
		await page.goto('/#/library/1/signatures')
		await expect(page.getByRole('heading', { name: 'Time Signatures' })).toBeVisible()

		// Verify list contains mock signatures
		await expect(page.getByRole('button', { name: '4/4' })).toBeVisible()
		await expect(page.getByRole('button', { name: '3/4' })).toBeVisible()
	})

	test('renders Version Labels view and list items', async ({ page }) => {
		await page.goto('/#/library/1/versionlabels')
		await expect(page.getByRole('heading', { name: 'Version Labels' })).toBeVisible()

		// Verify list contains mock version labels
		await expect(page.getByRole('button', { name: 'Lead Sheet' })).toBeVisible()
		await expect(page.getByRole('button', { name: 'Score' })).toBeVisible()
	})

	test('converts books to works (only when no song has a work) and works to books', async ({ page }) => {
		const state = {
			songs: [
				{
					id: 1,
					title: 'Gute Nacht',
					books: [{ id: 10, title: 'Winterreise', songNumber: '1' }],
					works: [],
				},
				{
					id: 2,
					title: 'Der Hölle Rache',
					books: [{ id: 11, title: 'Opera Anthology' }],
					works: [{ id: 20, name: 'Die Zauberflöte', partNumber: '14' }],
				},
			],
			books: [
				{ id: 10, title: 'Winterreise', publisher: 'Peters' },
				{ id: 11, title: 'Opera Anthology' },
			],
			works: [
				{ id: 20, name: 'Die Zauberflöte', workType: 'opera', catalogNumber: 'K. 620' },
			],
		}

		await page.route('**/api/songs**', async (route) => {
			await route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({
					ocs: {
						meta: { status: 'ok', statuscode: 200 },
						data: { ...state },
					},
				}),
			})
		})

		await page.route('**/api/entities/*/convert', async (route) => {
			const url = route.request().url()
			const match = url.match(/\/api\/entities\/(\d+)\/convert/)
			const id = Number(match?.[1] ?? 0)
			const body = route.request().postDataJSON() as {
				targetType: 'book' | 'work'
				name?: string
				title?: string
				opus?: string
				publisher?: string
			}

			if (body.targetType === 'work') {
				const idx = state.books.findIndex((b) => b.id === id)
				const [book] = state.books.splice(idx, 1)
				const nextName = body.name?.trim() || book.title
				state.works.push({ id: book.id, name: nextName, opus: body.opus } as any)
				for (const s of state.songs) {
					const bMatch = s.books.find((b) => b.id === id)
					if (bMatch) {
						s.books = s.books.filter((b) => b.id !== id)
						s.works = [{ id: book.id, name: nextName, partNumber: bMatch.songNumber ?? '' }]
					}
				}
			} else {
				const idx = state.works.findIndex((w) => w.id === id)
				const [work] = state.works.splice(idx, 1)
				const nextTitle = body.title?.trim() || work.name
				state.books.push({ id: work.id, title: nextTitle, publisher: body.publisher } as any)
				for (const s of state.songs) {
					const wMatch = s.works.find((w) => w.id === id)
					if (wMatch) {
						s.works = s.works.filter((w) => w.id !== id)
						s.books.push({ id: work.id, title: nextTitle, songNumber: wMatch.partNumber ?? '' })
					}
				}
			}

			await route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({
					ocs: {
						meta: { status: 'ok', statuscode: 200 },
						data: { ...state },
					},
				}),
			})
		})

		// Books view: Opera Anthology has a conflicting song -> ellipsis menu convert item is clickable and shows conflicts in dialog
		await page.goto('/#/library/1/books')
		await expect(page.getByRole('heading', { name: 'Books' })).toBeVisible()

		const blockedRow = page.locator('main li', { hasText: 'Opera Anthology' })
		await expect(blockedRow.locator('[data-test="edit-book-meta-btn"]')).toBeVisible()
		await blockedRow.locator('[data-test="entity-actions-menu"] button').first().click()
		const blockedBtn = page.locator('[data-test="convert-book-to-work-btn"]').filter({ visible: true })
		await expect(blockedBtn).toBeVisible()
		await expect(blockedBtn).toContainText(/1 song already has a work assigned/)
		await blockedBtn.click()

		const dialog = page.locator('[data-test="convert-entity-dialog"]')
		await expect(dialog).toBeVisible()
		await expect(dialog.locator('[data-test="convert-conflicts-box"]')).toContainText('Der Hölle Rache')
		await expect(dialog.locator('[data-test="convert-conflicts-box"]')).toContainText('Die Zauberflöte')
		await expect(dialog.locator('[data-test="convert-entity-confirm-btn"]')).toBeDisabled()
		await dialog.locator('[data-test="convert-overwrite-all-checkbox"]').check({ force: true })
		await expect(dialog.locator('[data-test="convert-entity-confirm-btn"]')).toBeEnabled()
		await dialog.locator('[data-test="convert-entity-cancel-btn"]').click()
		await expect(dialog).toBeHidden()

		const cleanRow = page.locator('main li', { hasText: 'Winterreise' })
		await cleanRow.locator('[data-test="entity-actions-menu"] button').first().click()
		const cleanConvertBtn = page.locator('[data-test="convert-book-to-work-btn"]').filter({ visible: true })
		await expect(cleanConvertBtn).toBeVisible()
		await cleanConvertBtn.click()

		await expect(dialog).toBeVisible()
		await expect(dialog.locator('[data-test="convert-source-info"]')).toContainText('Peters')
		await expect(dialog.locator('[data-test="convert-metadata-warning"]')).toContainText('Book-specific details above will be cleared')
		await dialog.locator('[data-test="convert-target-opus-input"]').fill('Op. 89')
		await dialog.locator('[data-test="convert-entity-confirm-btn"]').click()
		await expect(dialog).toBeHidden()
		await expect(cleanRow).toHaveCount(0)

		// Works view: Winterreise now appears with edited Opus; convert Die Zauberflöte to a book
		await page.goto('/#/library/1/works')
		await expect(page.getByRole('heading', { name: 'Works' })).toBeVisible()
		await expect(page.locator('main li', { hasText: 'Winterreise' })).toContainText('Op. 89')

		const workRow = page.locator('main li', { hasText: 'Die Zauberflöte' })
		await expect(workRow.locator('[data-test="edit-work-meta-btn"]')).toBeVisible()
		await workRow.locator('[data-test="entity-actions-menu"] button').first().click()
		await page.locator('[data-test="convert-work-to-book-btn"]').filter({ visible: true }).click()
		await expect(dialog).toBeVisible()
		await expect(dialog.locator('[data-test="convert-source-info"]')).toContainText('Opera')
		await expect(dialog.locator('[data-test="convert-source-info"]')).toContainText('K. 620')
		await dialog.locator('[data-test="convert-target-publisher-input"]').fill('Bärenreiter')
		await dialog.locator('[data-test="convert-entity-confirm-btn"]').click()
		await expect(dialog).toBeHidden()
		await expect(workRow).toHaveCount(0)
	})
})
