import axios from '@nextcloud/axios'
import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import EntitiesView from '../../../src/components/EntitiesView.vue'

import { showError, showSuccess } from '@nextcloud/dialogs'

vi.mock('@nextcloud/axios', () => ({
	default: {
		get: vi.fn(),
		post: vi.fn(),
		delete: vi.fn(),
	},
}))

vi.mock('@nextcloud/dialogs', () => ({
	showSuccess: vi.fn(),
	showError: vi.fn(),
	showInfo: vi.fn(),
	showWarning: vi.fn(),
}))

vi.mock('@nextcloud/router', () => ({
	generateOcsUrl: vi.fn((path: string, params?: Record<string, any>) => {
		let res = path
		if (params) {
			for (const [k, v] of Object.entries(params)) {
				res = res.replace(`{${k}}`, String(v))
			}
		}
		return `/ocs/v2.php${res}`
	}),
	generateUrl: vi.fn((path: string) => path),
}))

vi.mock('@nextcloud/l10n', async (importOriginal) => {
	const actual = await importOriginal<typeof import('@nextcloud/l10n')>()
	return {
		...actual,
		translate: vi.fn((app: string, text: string, vars?: Record<string, any>) => {
			if (!vars) return text
			let res = text
			for (const [k, v] of Object.entries(vars)) {
				res = res.replace(`{${k}}`, String(v))
			}
			return res
		}),
	}
})

const mockRoute = { query: {} }
const mockRouter = { push: vi.fn() }

vi.mock('vue-router', async (importOriginal) => {
	const actual = await importOriginal<typeof import('vue-router')>()
	return {
		...actual,
		useRoute: () => mockRoute,
		useRouter: () => mockRouter,
	}
})

describe('EntitiesView.vue', () => {
	beforeEach(() => {
		vi.resetAllMocks()
		mockRoute.query = {}
	})

	it('loads and displays composers correctly', async () => {
		vi.mocked(axios.get).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						songs: [
							{ id: 1, title: 'Symphony', composers: [{ id: 1, name: 'Beethoven' }] },
							{ id: 2, title: 'Concerto', composers: [{ id: 2, name: 'Bach' }] },
							{ id: 3, title: 'Fugue', composers: [{ id: 2, name: 'Bach' }] },
						],
						composers: [
							{ id: 1, name: 'Beethoven' },
							{ id: 2, name: 'Bach' },
						],
						books: [],
						collections: [],
						artists: [],
					},
				},
			},
		})

		const wrapper = mount(EntitiesView, {
			props: { selectedLibrary: 1, entityType: 'composers' },
		})

		await new Promise((r) => setTimeout(r, 10))

		expect(axios.get).toHaveBeenCalledWith(
			'/ocs/v2.php/apps/sheetmusic/api/songs',
			{ params: { id: 1 } },
		)

		expect(wrapper.text()).toContain('Beethoven')
		expect(wrapper.text()).toContain('Bach')
		expect(wrapper.text()).toContain('1 song')
		expect(wrapper.text()).toContain('2 songs')
	})

	it('loads and displays books correctly', async () => {
		vi.mocked(axios.get).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						songs: [
							{ id: 1, title: 'Symphony', books: [{ id: 10, title: 'Real Book Vol 1' }] },
						],
						composers: [],
						books: [{ id: 10, title: 'Real Book Vol 1' }],
						collections: [],
						artists: [],
					},
				},
			},
		})

		const wrapper = mount(EntitiesView, {
			props: { selectedLibrary: 1, entityType: 'books' },
		})

		await new Promise((r) => setTimeout(r, 10))

		expect(wrapper.text()).toContain('Real Book Vol 1')
		expect(wrapper.text()).toContain('1 song')
	})

	it('shows zero songs for entries without attached songs', async () => {
		vi.mocked(axios.get).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						songs: [],
						composers: [{ id: 1, name: 'Beethoven' }],
						books: [],
						collections: [],
						artists: [],
					},
				},
			},
		})

		const wrapper = mount(EntitiesView, {
			props: { selectedLibrary: 1, entityType: 'composers' },
		})

		await new Promise((r) => setTimeout(r, 10))

		expect(wrapper.text()).toContain('0 songs')
	})

	it('filters entities by text search input', async () => {
		vi.mocked(axios.get).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						songs: [],
						composers: [
							{ id: 1, name: 'Georg Friedrich Händel' },
							{ id: 2, name: 'Johann Sebastian Bach' },
							{ id: 3, name: 'Wolfgang Amadeus Mozart' },
						],
						books: [],
						collections: [],
						artists: [],
					},
				},
			},
		})

		const wrapper = mount(EntitiesView, {
			props: { selectedLibrary: 1, entityType: 'composers' },
		})

		await new Promise((r) => setTimeout(r, 10))

		expect(wrapper.text()).toContain('Händel')
		expect(wrapper.text()).toContain('Bach')
		expect(wrapper.text()).toContain('Mozart')

		const searchInput = wrapper.find('input')
		expect(searchInput.exists()).toBe(true)

		await searchInput.setValue('Händel')

		expect(wrapper.text()).toContain('Händel')
		expect(wrapper.text()).not.toContain('Bach')
		expect(wrapper.text()).not.toContain('Mozart')

		// Diacritic-insensitive check 1: query without umlaut matches entity with umlaut
		await searchInput.setValue('handel')
		expect(wrapper.text()).toContain('Händel')
		expect(wrapper.text()).not.toContain('Bach')

		// Diacritic-insensitive check 2: query with accent on standard characters matches
		await searchInput.setValue('Bách')
		expect(wrapper.text()).toContain('Bach')
		expect(wrapper.text()).not.toContain('Händel')
	})

	it('creates an entity and shows success notification with entity name', async () => {
		vi.mocked(axios.get).mockResolvedValue({
			data: {
				ocs: {
					data: {
						songs: [],
						composers: [{ id: 1, name: 'Beethoven' }],
						books: [],
						collections: [],
						artists: [],
					},
				},
			},
		})
		vi.mocked(axios.post).mockResolvedValueOnce({
			data: {
				ocs: {
					data: { id: 2, name: 'Brahms' },
				},
			},
		})

		const wrapper = mount(EntitiesView, {
			props: { selectedLibrary: 1, entityType: 'composers' },
		})
		await new Promise((r) => setTimeout(r, 10))

		// Trigger create dialog
		const viewHeader = wrapper.findComponent({ name: 'ViewHeader' })
		viewHeader.vm.$emit('create')
		await wrapper.vm.$nextTick()

		// Find the text input in dialog and set value
		const dialogInput = wrapper.findAll('input').find((el) => el.attributes('placeholder')?.includes('name'))
			?? Array.from(document.body.querySelectorAll('input')).find((el) => el.getAttribute('placeholder')?.includes('name'))
		expect(dialogInput).toBeDefined()
		if ('setValue' in dialogInput!) {
			await dialogInput.setValue('Brahms')
		} else {
			(dialogInput as HTMLInputElement).value = 'Brahms'
			dialogInput.dispatchEvent(new Event('input'))
		}
		await wrapper.vm.$nextTick()

		// Click Create button
		const createButton = Array.from(document.body.querySelectorAll('button')).find((b) => b.textContent?.includes('Create composer'))
		expect(createButton).toBeDefined()
		createButton!.click()
		await new Promise((r) => setTimeout(r, 20))

		expect(axios.post).toHaveBeenCalledWith(
			'/ocs/v2.php/apps/sheetmusic/api/composers',
			{ libraryId: 1, name: 'Brahms' },
		)
		expect(showSuccess).toHaveBeenCalledWith('composer "Brahms" created successfully.')
	})

	it('deletes an entity and shows success notification with entity name', async () => {
		vi.mocked(axios.get).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						songs: [],
						composers: [{ id: 1, name: 'Beethoven' }],
						books: [],
						collections: [],
						artists: [],
					},
				},
			},
		})
		vi.mocked(axios.delete).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						songs: [],
						composers: [],
						books: [],
						collections: [],
						artists: [],
					},
				},
			},
		})

		const wrapper = mount(EntitiesView, {
			props: { selectedLibrary: 1, entityType: 'composers' },
			attachTo: document.body,
		})
		await new Promise((r) => setTimeout(r, 10))

		// Click delete button on the row
		const deleteBtn = wrapper.find('button[aria-label="Delete composer"]')
		expect(deleteBtn.exists()).toBe(true)
		await deleteBtn.trigger('click')
		await wrapper.vm.$nextTick()

		// Confirm delete dialog button
		const confirmDeleteBtn = Array.from(document.body.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Delete composer')
		expect(confirmDeleteBtn).toBeDefined()
		confirmDeleteBtn!.click()
		await new Promise((r) => setTimeout(r, 20))

		expect(axios.delete).toHaveBeenCalledWith(
			'/ocs/v2.php/apps/sheetmusic/api/composers/1',
			{ params: { libraryId: 1 } },
		)
		expect(showSuccess).toHaveBeenCalledWith('composer "Beethoven" deleted successfully.')
	})

	it('opens merge dialog from row and merges duplicates', async () => {
		vi.mocked(axios.get).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						songs: [],
						composers: [
							{ id: 1, name: 'Johann Sebastian Bach' },
							{ id: 2, name: 'J. S. Bach' },
						],
						books: [],
						collections: [],
						artists: [],
					},
				},
			},
		})
		vi.mocked(axios.post).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						mergedCount: 1,
						libraryData: {
							songs: [],
							composers: [{ id: 1, name: 'Johann Sebastian Bach' }],
							books: [],
							collections: [],
							artists: [],
						},
					},
				},
			},
		})

		const wrapper = mount(EntitiesView, {
			props: { selectedLibrary: 1, entityType: 'composers' },
			attachTo: document.body,
		})
		await new Promise((r) => setTimeout(r, 10))

		// Find merge buttons on rows
		const mergeButtons = wrapper.findAll('button[aria-label="Merge composer"]')
		expect(mergeButtons.length).toBe(2)

		// Click merge button on second row (J. S. Bach)
		await mergeButtons[1].trigger('click')
		await wrapper.vm.$nextTick()

		// Verify merge dialog is open
		const mergeDialog = wrapper.findComponent({ name: 'EntityMergeDialog' })
		expect(mergeDialog.exists()).toBe(true)
		expect(mergeDialog.props('open')).toBe(true)
		expect(mergeDialog.props('initialEntity')).toEqual({ id: 2, name: 'J. S. Bach' })

		// Emit merged event
		mergeDialog.vm.$emit('merged', {
			songs: [],
			composers: [{ id: 1, name: 'Johann Sebastian Bach' }],
			books: [],
			collections: [],
			artists: [],
		})
		await wrapper.vm.$nextTick()

		// Library data should now be updated (only 1 composer remaining)
		expect(wrapper.text()).toContain('Johann Sebastian Bach')
		expect(wrapper.text()).not.toContain('J. S. Bach')
	})

	it('opens merge dialog from header button', async () => {
		vi.mocked(axios.get).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						songs: [],
						composers: [{ id: 1, name: 'Beethoven' }],
						books: [],
						collections: [],
						artists: [],
					},
				},
			},
		})

		const wrapper = mount(EntitiesView, {
			props: { selectedLibrary: 1, entityType: 'composers' },
		})
		await new Promise((r) => setTimeout(r, 10))

		// Find header merge button
		const headerMergeBtn = wrapper.find('button[aria-label="Merge duplicates"]')
		expect(headerMergeBtn.exists()).toBe(true)
		await headerMergeBtn.trigger('click')
		await wrapper.vm.$nextTick()

		const mergeDialog = wrapper.findComponent({ name: 'EntityMergeDialog' })
		expect(mergeDialog.exists()).toBe(true)
		expect(mergeDialog.props('open')).toBe(true)
		expect(mergeDialog.props('initialEntity')).toBeNull()
	})

	it('edits an entity label inline via the pen button and saves via API', async () => {
		vi.mocked(axios.get).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						songs: [],
						composers: [{ id: 1, name: 'Beethoven' }],
						books: [],
						collections: [],
						artists: [],
					},
				},
			},
		})
		vi.mocked(axios.post).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						songs: [],
						composers: [{ id: 1, name: 'Ludwig van Beethoven' }],
						books: [],
						collections: [],
						artists: [],
					},
				},
			},
		})

		const wrapper = mount(EntitiesView, {
			props: { selectedLibrary: 1, entityType: 'composers' },
		})
		await new Promise((r) => setTimeout(r, 10))

		const editBtn = wrapper.find('button[aria-label="Edit composer"]')
		expect(editBtn.exists()).toBe(true)
		await editBtn.trigger('click')
		await wrapper.vm.$nextTick()

		const input = wrapper.find('input[aria-label="Edit composer"]')
		expect(input.exists()).toBe(true)
		await input.setValue('Ludwig van Beethoven')

		const saveBtn = wrapper.find('button[aria-label="Save composer"]')
		expect(saveBtn.exists()).toBe(true)
		await saveBtn.trigger('click')
		await new Promise((r) => setTimeout(r, 10))

		expect(axios.post).toHaveBeenCalledWith(
			'/ocs/v2.php/apps/sheetmusic/api/entities/1',
			{
				libraryId: 1,
				entityType: 'composers',
				name: 'Ludwig van Beethoven',
			},
		)
		expect(showSuccess).toHaveBeenCalledWith('Updated "Ludwig van Beethoven".')
		expect(wrapper.text()).toContain('Ludwig van Beethoven')
	})

	it('edits a collection label and sends flat body with resolved id', async () => {
		vi.mocked(axios.get).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						songs: [],
						collections: [{ id: 7, name: 'Baroque' }],
					},
				},
			},
		})
		vi.mocked(axios.post).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						songs: [],
						collections: [{ id: 7, name: 'Early Baroque' }],
					},
				},
			},
		})

		const wrapper = mount(EntitiesView, {
			props: { selectedLibrary: 3, entityType: 'collections', canWrite: true },
		})
		await new Promise((r) => setTimeout(r, 10))

		await wrapper.find('button[aria-label="Edit collection"]').trigger('click')
		await wrapper.vm.$nextTick()
		await wrapper.find('input[aria-label="Edit collection"]').setValue('Early Baroque')
		await wrapper.find('button[aria-label="Save collection"]').trigger('click')
		await new Promise((r) => setTimeout(r, 10))

		expect(axios.post).toHaveBeenCalledWith(
			'/ocs/v2.php/apps/sheetmusic/api/entities/7',
			{
				libraryId: 3,
				entityType: 'collections',
				name: 'Early Baroque',
			},
		)
		expect(showSuccess).toHaveBeenCalledWith('Updated "Early Baroque".')
		expect(wrapper.text()).toContain('Early Baroque')
	})

	it('edits a book using title key and shows server error on 409 conflict', async () => {
		vi.mocked(axios.get).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						songs: [],
						books: [
							{ id: 4, title: 'Real Book 1' },
							{ id: 5, title: 'Real Book 2' },
						],
					},
				},
			},
		})
		vi.mocked(axios.post).mockRejectedValueOnce({
			response: {
				status: 409,
				data: {
					ocs: {
						data: {
							error: 'An entry with this name already exists. Use Merge to combine them.',
						},
					},
				},
			},
		})

		const wrapper = mount(EntitiesView, {
			props: { selectedLibrary: 1, entityType: 'books', canWrite: true },
		})
		await new Promise((r) => setTimeout(r, 10))

		await wrapper.findAll('button[aria-label="Edit book"]')[0].trigger('click')
		await wrapper.vm.$nextTick()
		await wrapper.find('input[aria-label="Edit book"]').setValue('Real Book 2')
		await wrapper.find('button[aria-label="Save book"]').trigger('click')
		await new Promise((r) => setTimeout(r, 10))

		expect(axios.post).toHaveBeenCalledWith(
			'/ocs/v2.php/apps/sheetmusic/api/entities/4',
			{
				libraryId: 1,
				entityType: 'books',
				title: 'Real Book 2',
			},
		)
		expect(showError).toHaveBeenCalledWith('An entry with this name already exists. Use Merge to combine them.')
		expect(wrapper.find('input[aria-label="Edit book"]').exists()).toBe(true)
	})

	it('renders voices and counts songs from song.voices when entityType is voices', async () => {
		vi.mocked(axios.get).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						songs: [
							{
								id: 101,
								title: 'Gloria',
								voices: [{ id: 1, name: 'Soprano' }],
							},
						],
						voices: [
							{ id: 1, name: 'Soprano' },
							{ id: 2, name: 'Tenor' },
						],
					},
				},
			},
		})

		const wrapper = mount(EntitiesView, {
			props: { selectedLibrary: 1, entityType: 'voices' },
		})
		await new Promise((r) => setTimeout(r, 10))

		expect(wrapper.text()).toContain('Soprano')
		expect(wrapper.text()).toContain('Tenor')
		expect(wrapper.text()).toContain('1 song')
		expect(wrapper.text()).toContain('0 songs')
	})
})
