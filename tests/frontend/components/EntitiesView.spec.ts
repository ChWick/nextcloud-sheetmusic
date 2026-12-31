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
						works: [],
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
						works: [],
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
						works: [],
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
						works: [],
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
						works: [],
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
						works: [],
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
						works: [],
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
						works: [],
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
							works: [],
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
			works: [],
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
						works: [],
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
						works: [],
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
						works: [],
						artists: [],
					},
				},
			},
		})

		const wrapper = mount(EntitiesView, {
			props: { selectedLibrary: 1, entityType: 'composers' },
		})
		await new Promise((r) => setTimeout(r, 10))

		const editBtn = wrapper.find('button[aria-label="Rename composer"]')
		expect(editBtn.exists()).toBe(true)
		await editBtn.trigger('click')
		await wrapper.vm.$nextTick()

		const input = wrapper.find('input[aria-label="Rename composer"]')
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
						works: [{ id: 7, name: 'Baroque' }],
					},
				},
			},
		})
		vi.mocked(axios.post).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						songs: [],
						works: [{ id: 7, name: 'Early Baroque' }],
					},
				},
			},
		})

		const wrapper = mount(EntitiesView, {
			props: { selectedLibrary: 3, entityType: 'works', canWrite: true },
			global: { stubs: { teleport: true, NcPopover: { template: '<div><slot /></div>' } } },
		})
		await new Promise((r) => setTimeout(r, 10))

		const renameAction = wrapper.find('[data-test="entity-actions-menu"] [data-test="rename-entity-btn"]')
		expect(renameAction.exists()).toBe(true)
		await (renameAction.element.tagName === 'BUTTON' ? renameAction : renameAction.find('button')).trigger('click')
		await wrapper.vm.$nextTick()
		await wrapper.find('input[aria-label="Rename work"]').setValue('Early Baroque')
		await wrapper.find('button[aria-label="Save work"]').trigger('click')
		await new Promise((r) => setTimeout(r, 10))

		expect(axios.post).toHaveBeenCalledWith(
			'/ocs/v2.php/apps/sheetmusic/api/entities/7',
			{
				libraryId: 3,
				entityType: 'works',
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
			global: { stubs: { teleport: true, NcPopover: { template: '<div><slot /></div>' } } },
		})
		await new Promise((r) => setTimeout(r, 10))

		const renameAction = wrapper.findAll('[data-test="entity-actions-menu"] [data-test="rename-entity-btn"]')[0]
		await (renameAction.element.tagName === 'BUTTON' ? renameAction : renameAction.find('button')).trigger('click')
		await wrapper.vm.$nextTick()
		await wrapper.find('input[aria-label="Rename book"]').setValue('Real Book 2')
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
		expect(wrapper.find('input[aria-label="Rename book"]').exists()).toBe(true)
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

	it('renders work badges, searches by alt title/catalog, and saves work metadata via dialog', async () => {
		vi.mocked(axios.get).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						songs: [
							{
								id: 101,
								title: 'Der Hölle Rache',
								works: [{ id: 10, name: 'Die Zauberflöte', workType: 'opera', catalogNumber: 'K. 620', altTitles: 'The Magic Flute', composerIds: [1] }],
							},
						],
						composers: [{ id: 1, name: 'W. A. Mozart' }],
						works: [
							{ id: 10, name: 'Die Zauberflöte', workType: 'opera', catalogNumber: 'K. 620', altTitles: 'The Magic Flute', composerIds: [1] },
							{ id: 11, name: 'Carmen', workType: 'opera' },
						],
					},
				},
			},
		})
		vi.mocked(axios.post).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						songs: [],
						composers: [{ id: 1, name: 'W. A. Mozart' }],
						works: [
							{ id: 10, name: 'Die Zauberflöte', workType: 'opera', opus: 'Op. 1', catalogNumber: 'K. 620', altTitles: 'The Magic Flute', composerIds: [1] },
							{ id: 11, name: 'Carmen', workType: 'opera' },
						],
					},
				},
			},
		})

		const wrapper = mount(EntitiesView, {
			props: { selectedLibrary: 1, entityType: 'works', canWrite: true },
			global: { stubs: { teleport: true } },
		})
		await new Promise((r) => setTimeout(r, 10))

		expect(wrapper.find('[data-test="entity-work-meta-badge"]').text()).toBe('Opera · W. A. Mozart · K. 620')
		expect(wrapper.find('[data-test="entity-work-alt-titles"]').text()).toContain('The Magic Flute')

		// Searching by translated alt title finds Die Zauberflöte and filters out Carmen
		const searchInput = wrapper.find('input')
		await searchInput.setValue('Magic Flute')
		await wrapper.vm.$nextTick()
		expect(wrapper.text()).toContain('Die Zauberflöte')
		expect(wrapper.text()).not.toContain('Carmen')

		// Open WorkMetaDialog, update opus, and save
		await wrapper.find('[data-test="edit-work-meta-btn"]').trigger('click')
		await wrapper.vm.$nextTick()
		expect(wrapper.find('[data-test="work-meta-dialog"]').exists()).toBe(true)

		await wrapper.find('[data-test="work-meta-opus-input"]').setValue('Op. 1')
		await wrapper.find('[data-test="work-meta-save-btn"]').trigger('click')
		await new Promise((r) => setTimeout(r, 10))

		expect(axios.post).toHaveBeenCalledWith(
			'/ocs/v2.php/apps/sheetmusic/api/works/10/meta',
			{
				libraryId: 1,
				workType: 'opera',
				opus: 'Op. 1',
				catalogNumber: 'K. 620',
				altTitles: 'The Magic Flute',
				composerIds: [1],
				syncSongComposers: false,
			},
		)
		expect(showSuccess).toHaveBeenCalledWith('Work details updated.')
	})

	it('creates newly tagged composers when saving work metadata', async () => {
		vi.mocked(axios.get).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						songs: [],
						composers: [{ id: 1, name: 'W. A. Mozart' }],
						works: [{ id: 12, name: 'Carmen', workType: 'opera' }],
					},
				},
			},
		})
		vi.mocked(axios.post)
			.mockResolvedValueOnce({
				data: { ocs: { data: { id: 9, name: 'Georges Bizet' } } },
			})
			.mockResolvedValueOnce({
				data: {
					ocs: {
						data: {
							songs: [],
							composers: [
								{ id: 1, name: 'W. A. Mozart' },
								{ id: 9, name: 'Georges Bizet' },
							],
							works: [{ id: 12, name: 'Carmen', workType: 'opera', composerIds: [9] }],
						},
					},
				},
			})

		const wrapper = mount(EntitiesView, {
			props: { selectedLibrary: 1, entityType: 'works', canWrite: true },
			global: { stubs: { teleport: true } },
		})
		await new Promise((r) => setTimeout(r, 10))

		await wrapper.find('[data-test="edit-work-meta-btn"]').trigger('click')
		await wrapper.vm.$nextTick()

		const dialog = wrapper.findComponent({ name: 'WorkMetaDialog' })
		dialog.vm.$emit('save', {
			workType: 'opera',
			opus: '',
			catalogNumber: 'WD 31',
			altTitles: '',
			composerIds: [],
			newComposerNames: ['Georges Bizet'],
			syncSongComposers: false,
		})
		await new Promise((r) => setTimeout(r, 15))

		expect(axios.post).toHaveBeenNthCalledWith(
			1,
			'/ocs/v2.php/apps/sheetmusic/api/composers',
			{ libraryId: 1, name: 'Georges Bizet' },
		)
		expect(axios.post).toHaveBeenNthCalledWith(
			2,
			'/ocs/v2.php/apps/sheetmusic/api/works/12/meta',
			{
				libraryId: 1,
				workType: 'opera',
				opus: '',
				catalogNumber: 'WD 31',
				altTitles: '',
				composerIds: [9],
				syncSongComposers: false,
			},
		)
		expect(showSuccess).toHaveBeenCalledWith('Work details updated.')
	})

	it('renders book metadata badges, searches by publisher, and saves book details via dialog', async () => {
		vi.mocked(axios.get).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						songs: [],
						books: [
							{ id: 20, title: 'Real Book Vol. 1', publisher: 'Hal Leonard', edition: '6th Ed.' },
							{ id: 21, title: 'Gotteslob', publisher: 'Herder' },
						],
					},
				},
			},
		})
		vi.mocked(axios.post).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						songs: [],
						books: [
							{ id: 20, title: 'Real Book Vol. 1', publisher: 'Hal Leonard', edition: '7th Ed.' },
							{ id: 21, title: 'Gotteslob', publisher: 'Herder' },
						],
					},
				},
			},
		})

		const wrapper = mount(EntitiesView, {
			props: { selectedLibrary: 1, entityType: 'books', canWrite: true },
			global: { stubs: { teleport: true } },
		})
		await new Promise((r) => setTimeout(r, 10))

		expect(wrapper.find('[data-test="entity-book-meta-badge"]').text()).toBe('Hal Leonard · 6th Ed.')

		await wrapper.find('input').setValue('Hal Leonard')
		await wrapper.vm.$nextTick()
		expect(wrapper.text()).toContain('Real Book Vol. 1')
		expect(wrapper.text()).not.toContain('Gotteslob')

		await wrapper.find('[data-test="edit-book-meta-btn"]').trigger('click')
		await wrapper.vm.$nextTick()
		expect(wrapper.find('[data-test="book-meta-dialog"]').exists()).toBe(true)

		await wrapper.find('[data-test="book-meta-edition-input"]').setValue('7th Ed.')
		await wrapper.find('[data-test="book-meta-save-btn"]').trigger('click')
		await new Promise((r) => setTimeout(r, 15))

		expect(axios.post).toHaveBeenCalledWith(
			'/ocs/v2.php/apps/sheetmusic/api/books/20/meta',
			{
				libraryId: 1,
				publisher: 'Hal Leonard',
				edition: '7th Ed.',
				editor: '',
				isbn: '',
			},
		)
		expect(showSuccess).toHaveBeenCalledWith('Book details updated.')
	})

	it('opens WorkMetaDialog directly for New work and navigates to new-song with workId on Add song', async () => {
		vi.mocked(axios.get).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						songs: [],
						composers: [{ id: 1, name: 'Franz Schubert' }],
						works: [{ id: 30, name: 'Winterreise', workType: 'song_cycle', opus: 'Op. 89', composerIds: [1] }],
					},
				},
			},
		})

		const wrapper = mount(EntitiesView, {
			props: { selectedLibrary: 1, entityType: 'works', canWrite: true },
			global: { stubs: { teleport: true, NcPopover: { template: '<div><slot /></div>' } } },
		})
		await new Promise((r) => setTimeout(r, 10))

		// Clicking "New work" opens WorkMetaDialog in create mode (instead of NameInputDialog)
		wrapper.findComponent({ name: 'ViewHeader' }).vm.$emit('create')
		await wrapper.vm.$nextTick()
		expect(wrapper.find('[data-test="work-meta-dialog"]').exists()).toBe(true)

		// Clicking "Add song to this work" inside the ellipsis menu pushes new-song route with workId query
		const addSongAction = wrapper.find('[data-test="entity-actions-menu"] [data-test="add-song-to-work-btn"]')
		expect(addSongAction.exists()).toBe(true)
		await (addSongAction.element.tagName === 'BUTTON' ? addSongAction : addSongAction.find('button')).trigger('click')
		expect(mockRouter.push).toHaveBeenCalledWith({
			name: 'LibraryView',
			params: { library: 1, view: 'new-song' },
			query: { workId: '30' },
		})
	})

	it('groups secondary Book and Work row actions into an ellipsis NcActions menu alongside the primary Edit button', async () => {
		vi.mocked(axios.get).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						songs: [],
						books: [{ id: 10, title: 'Real Book' }],
					},
				},
			},
		})
		const booksWrapper = mount(EntitiesView, {
			props: { selectedLibrary: 1, entityType: 'books', canWrite: true },
			global: { stubs: { teleport: true, NcPopover: { template: '<div><slot /></div>' } } },
		})
		await new Promise((r) => setTimeout(r, 10))

		const bookRow = booksWrapper.find('li')
		expect(bookRow.find('[data-test="edit-book-meta-btn"]').exists()).toBe(true)
		const bookMenu = bookRow.find('[data-test="entity-actions-menu"]')
		expect(bookMenu.exists()).toBe(true)
		expect(bookMenu.find('[data-test="duplicate-book-version-btn"]').exists()).toBe(true)
		expect(bookMenu.find('[data-test="convert-book-to-work-btn"]').exists()).toBe(true)
		expect(bookMenu.find('[data-test="rename-entity-btn"]').exists()).toBe(true)
		expect(bookMenu.find('[data-test="merge-entity-btn"]').exists()).toBe(true)
		const bookDeleteAction = bookMenu.find('[data-test="delete-entity-btn"]')
		expect(bookDeleteAction.exists()).toBe(true)
		expect(bookDeleteAction.classes().some((c) => c.includes('deleteMenuAction'))).toBe(true)

		vi.mocked(axios.get).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						songs: [],
						works: [{ id: 20, name: 'Winterreise' }],
					},
				},
			},
		})
		const worksWrapper = mount(EntitiesView, {
			props: { selectedLibrary: 1, entityType: 'works', canWrite: true },
			global: { stubs: { teleport: true, NcPopover: { template: '<div><slot /></div>' } } },
		})
		await new Promise((r) => setTimeout(r, 10))

		const workRow = worksWrapper.find('li')
		expect(workRow.find('[data-test="edit-work-meta-btn"]').exists()).toBe(true)
		const workMenu = workRow.find('[data-test="entity-actions-menu"]')
		expect(workMenu.exists()).toBe(true)
		expect(workMenu.find('[data-test="add-song-to-work-btn"]').exists()).toBe(true)
		expect(workMenu.find('[data-test="convert-work-to-book-btn"]').exists()).toBe(true)
		expect(workMenu.find('[data-test="rename-entity-btn"]').exists()).toBe(true)
		expect(workMenu.find('[data-test="merge-entity-btn"]').exists()).toBe(true)
		const workDeleteAction = workMenu.find('[data-test="delete-entity-btn"]')
		expect(workDeleteAction.exists()).toBe(true)
		expect(workDeleteAction.classes().some((c) => c.includes('deleteMenuAction'))).toBe(true)
	})

	it('converts a book to a work only when none of its songs already have a work assigned and sends edited target work details', async () => {
		vi.mocked(axios.get).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						songs: [
							{
								id: 101,
								title: 'Gute Nacht',
								composers: [{ id: 1, name: 'Franz Schubert' }],
								books: [{ id: 10, title: 'Winterreise', songNumber: '1' }],
								works: [],
							},
							{
								id: 102,
								title: 'Der Hölle Rache',
								books: [{ id: 11, title: 'Opera Anthology' }],
								works: [{ id: 99, name: 'Die Zauberflöte' }],
							},
						],
						composers: [{ id: 1, name: 'Franz Schubert' }],
						books: [
							{ id: 10, title: 'Winterreise', publisher: 'Peters', edition: 'Urtext' },
							{ id: 11, title: 'Opera Anthology' },
						],
						works: [{ id: 99, name: 'Die Zauberflöte' }],
					},
				},
			},
		})
		vi.mocked(axios.post).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						songs: [
							{
								id: 101,
								title: 'Gute Nacht',
								composers: [{ id: 1, name: 'Franz Schubert' }],
								books: [],
								works: [{ id: 10, name: 'Winterreise', opus: 'Op. 89', catalogNumber: 'D. 911', composerIds: [1], partNumber: '1' }],
							},
							{
								id: 102,
								title: 'Der Hölle Rache',
								books: [{ id: 11, title: 'Opera Anthology' }],
								works: [{ id: 99, name: 'Die Zauberflöte' }],
							},
						],
						composers: [{ id: 1, name: 'Franz Schubert' }],
						books: [{ id: 11, title: 'Opera Anthology' }],
						works: [
							{ id: 10, name: 'Winterreise', opus: 'Op. 89', catalogNumber: 'D. 911', composerIds: [1] },
							{ id: 99, name: 'Die Zauberflöte' },
						],
					},
				},
			},
		})

		const wrapper = mount(EntitiesView, {
			props: { selectedLibrary: 1, entityType: 'books', canWrite: true },
			global: { stubs: { teleport: true, NcPopover: { template: '<div><slot /></div>' } } },
		})
		await new Promise((r) => setTimeout(r, 10))

		const convertActions = wrapper.findAll('[data-test="entity-actions-menu"] [data-test="convert-book-to-work-btn"]')
		expect(convertActions).toHaveLength(2)
		const convertBtn0 = convertActions[0].element.tagName === 'BUTTON' ? convertActions[0] : convertActions[0].find('button')
		const convertBtn1 = convertActions[1].element.tagName === 'BUTTON' ? convertActions[1] : convertActions[1].find('button')

		// First book (Winterreise) has no song with a work -> enabled
		expect(convertBtn0.attributes('disabled')).toBeUndefined()
		// Second book (Opera Anthology) is ALSO clickable with plain "Convert to work" label (conflicts shown once dialog opens)
		expect(convertBtn1.attributes('disabled')).toBeUndefined()
		expect(convertActions[1].text().trim()).toBe('Convert to work')

		// Convert Winterreise to a work, verifying source info & editing target work details
		await convertBtn0.trigger('click')
		await wrapper.vm.$nextTick()
		expect(wrapper.find('[data-test="convert-entity-dialog"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="convert-source-info"]').text()).toContain('Peters')
		expect(wrapper.find('[data-test="convert-source-info"]').text()).toContain('Urtext')

		await wrapper.find('[data-test="convert-target-opus-input"]').setValue('Op. 89')
		await wrapper.find('[data-test="convert-target-catalog-input"]').setValue('D. 911')
		await wrapper.find('[data-test="convert-entity-confirm-btn"]').trigger('click')
		await new Promise((r) => setTimeout(r, 15))

		expect(axios.post).toHaveBeenCalledWith(
			'/ocs/v2.php/apps/sheetmusic/api/entities/10/convert',
			{
				libraryId: 1,
				targetType: 'work',
				name: 'Winterreise',
				workType: '',
				opus: 'Op. 89',
				catalogNumber: 'D. 911',
				altTitles: '',
				composerIds: [1],
				syncSongComposers: false,
			},
		)
		expect(showSuccess).toHaveBeenCalledWith('Converted "Winterreise" to a work.')
		expect(wrapper.text()).not.toContain('Winterreise')
		expect(wrapper.text()).toContain('Opera Anthology')
	})

	it('converts a work to a book with edited target book details even when its songs already belong to other books', async () => {
		vi.mocked(axios.get).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						songs: [
							{
								id: 201,
								title: 'Aria',
								books: [{ id: 50, title: 'Existing Anthology' }],
								works: [{ id: 30, name: 'Mozart Arias', partNumber: '4' }],
							},
						],
						composers: [{ id: 2, name: 'W. A. Mozart' }],
						books: [{ id: 50, title: 'Existing Anthology' }],
						works: [{ id: 30, name: 'Mozart Arias', workType: 'collection', opus: 'Op. 1', composerIds: [2] }],
					},
				},
			},
		})
		vi.mocked(axios.post).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						songs: [
							{
								id: 201,
								title: 'Aria',
								books: [
									{ id: 50, title: 'Existing Anthology' },
									{ id: 30, title: 'Mozart Arias Album', publisher: 'Schott', edition: 'High Voice', songNumber: '4' },
								],
								works: [],
							},
						],
						composers: [{ id: 2, name: 'W. A. Mozart' }],
						books: [
							{ id: 50, title: 'Existing Anthology' },
							{ id: 30, title: 'Mozart Arias Album', publisher: 'Schott', edition: 'High Voice' },
						],
						works: [],
					},
				},
			},
		})

		const wrapper = mount(EntitiesView, {
			props: { selectedLibrary: 1, entityType: 'works', canWrite: true },
			global: { stubs: { teleport: true, NcPopover: { template: '<div><slot /></div>' } } },
		})
		await new Promise((r) => setTimeout(r, 10))

		const convertAction = wrapper.find('[data-test="entity-actions-menu"] [data-test="convert-work-to-book-btn"]')
		expect(convertAction.exists()).toBe(true)
		const convertBtn = convertAction.element.tagName === 'BUTTON' ? convertAction : convertAction.find('button')
		expect(convertBtn.attributes('disabled')).toBeUndefined()

		await convertBtn.trigger('click')
		await wrapper.vm.$nextTick()
		expect(wrapper.find('[data-test="convert-entity-dialog"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="convert-source-info"]').text()).toContain('Op. 1')
		expect(wrapper.find('[data-test="convert-source-info"]').text()).toContain('W. A. Mozart')

		await wrapper.find('[data-test="convert-target-name-input"]').setValue('Mozart Arias Album')
		await wrapper.find('[data-test="convert-target-publisher-input"]').setValue('Schott')
		await wrapper.find('[data-test="convert-target-edition-input"]').setValue('High Voice')
		await wrapper.find('[data-test="convert-entity-confirm-btn"]').trigger('click')
		await new Promise((r) => setTimeout(r, 15))

		expect(axios.post).toHaveBeenCalledWith(
			'/ocs/v2.php/apps/sheetmusic/api/entities/30/convert',
			{
				libraryId: 1,
				targetType: 'book',
				title: 'Mozart Arias Album',
				publisher: 'Schott',
				edition: 'High Voice',
				editor: '',
				isbn: '',
			},
		)
		expect(showSuccess).toHaveBeenCalledWith('Converted "Mozart Arias Album" to a book.')
		expect(wrapper.text()).not.toContain('Mozart Arias')
	})

	it('displays server conflict error when entity conversion fails with 409', async () => {
		vi.mocked(axios.get).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						songs: [],
						books: [{ id: 40, title: 'Carmen' }],
						works: [{ id: 41, name: 'Carmen' }],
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
							error: 'A work named "Carmen" already exists in this library. Rename one of them first.',
						},
					},
				},
			},
		})

		const wrapper = mount(EntitiesView, {
			props: { selectedLibrary: 1, entityType: 'books', canWrite: true },
			global: { stubs: { teleport: true, NcPopover: { template: '<div><slot /></div>' } } },
		})
		await new Promise((r) => setTimeout(r, 10))

		const convertAction = wrapper.find('[data-test="entity-actions-menu"] [data-test="convert-book-to-work-btn"]')
		await (convertAction.element.tagName === 'BUTTON' ? convertAction : convertAction.find('button')).trigger('click')
		await wrapper.vm.$nextTick()
		await wrapper.find('[data-test="convert-entity-confirm-btn"]').trigger('click')
		await new Promise((r) => setTimeout(r, 15))

		expect(showError).toHaveBeenCalledWith('A work named "Carmen" already exists in this library. Rename one of them first.')
		expect(wrapper.find('[data-test="convert-entity-error"]').text()).toContain('A work named "Carmen" already exists')
	})

	it('opens conflict resolution dialog for conflicting books, supports overwrite & opening songs, and hides convert controls in read-only or other views', async () => {
		vi.mocked(axios.get).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						songs: [
							{ id: 1, title: 'Aria 1', books: [{ id: 10, title: 'Mixed Book' }], works: [{ id: 99, name: 'Work A' }] },
							{ id: 2, title: 'Aria 2', books: [{ id: 10, title: 'Mixed Book' }], works: [{ id: 98, name: 'Work B' }] },
						],
						books: [{ id: 10, title: 'Mixed Book' }],
						works: [{ id: 99, name: 'Work A' }, { id: 98, name: 'Work B' }],
					},
				},
			},
		})
		vi.mocked(axios.post).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						songs: [
							{ id: 1, title: 'Aria 1', books: [], works: [{ id: 10, name: 'Mixed Book' }] },
							{ id: 2, title: 'Aria 2', books: [], works: [{ id: 10, name: 'Mixed Book' }] },
						],
						books: [],
						works: [{ id: 10, name: 'Mixed Book' }, { id: 99, name: 'Work A' }, { id: 98, name: 'Work B' }],
					},
				},
			},
		})

		const booksWrapper = mount(EntitiesView, {
			props: { selectedLibrary: 1, entityType: 'books', canWrite: true },
			global: { stubs: { teleport: true, NcPopover: { template: '<div><slot /></div>' } } },
		})
		await new Promise((r) => setTimeout(r, 10))

		const action = booksWrapper.find('[data-test="entity-actions-menu"] [data-test="convert-book-to-work-btn"]')
		const btn = action.element.tagName === 'BUTTON' ? action : action.find('button')
		expect(btn.attributes('disabled')).toBeUndefined()
		expect(action.text().trim()).toBe('Convert to work')

		// Clicking opens ConvertEntityDialog showing both conflicts and allows jumping to a song or overwriting all
		await btn.trigger('click')
		await booksWrapper.vm.$nextTick()
		expect(booksWrapper.find('[data-test="convert-conflicts-box"]').text()).toContain('Aria 1')
		expect(booksWrapper.find('[data-test="convert-conflicts-box"]').text()).toContain('Work A')
		expect(booksWrapper.find('[data-test="convert-entity-confirm-btn"]').attributes('disabled')).toBeDefined()

		await booksWrapper.find('[data-test="convert-overwrite-all-checkbox"]').setValue(true)
		await booksWrapper.vm.$nextTick()
		await booksWrapper.find('[data-test="convert-entity-confirm-btn"]').trigger('click')
		await new Promise((r) => setTimeout(r, 15))

		expect(axios.post).toHaveBeenCalledWith(
			'/ocs/v2.php/apps/sheetmusic/api/entities/10/convert',
			expect.objectContaining({
				libraryId: 1,
				targetType: 'work',
				name: 'Mixed Book',
				overwriteConflicts: true,
			}),
		)

		// Read-only Books view hides convert button
		vi.mocked(axios.get).mockResolvedValueOnce({
			data: { ocs: { data: { songs: [], books: [{ id: 10, title: 'Clean Book' }], works: [] } } },
		})
		const roBooks = mount(EntitiesView, {
			props: { selectedLibrary: 1, entityType: 'books', canWrite: false },
			global: { stubs: { teleport: true } },
		})
		await new Promise((r) => setTimeout(r, 10))
		expect(roBooks.find('[data-test="convert-book-to-work-btn"]').exists()).toBe(false)

		// Read-only Works view hides convert button
		vi.mocked(axios.get).mockResolvedValueOnce({
			data: { ocs: { data: { songs: [], books: [], works: [{ id: 20, name: 'Clean Work' }] } } },
		})
		const roWorks = mount(EntitiesView, {
			props: { selectedLibrary: 1, entityType: 'works', canWrite: false },
			global: { stubs: { teleport: true } },
		})
		await new Promise((r) => setTimeout(r, 10))
		expect(roWorks.find('[data-test="convert-work-to-book-btn"]').exists()).toBe(false)

		// Non book/work entity view (composers) does not render convert controls
		vi.mocked(axios.get).mockResolvedValueOnce({
			data: { ocs: { data: { songs: [], composers: [{ id: 1, name: 'Bach' }] } } },
		})
		const composersWrapper = mount(EntitiesView, {
			props: { selectedLibrary: 1, entityType: 'composers', canWrite: true },
			global: { stubs: { teleport: true } },
		})
		await new Promise((r) => setTimeout(r, 10))
		expect(composersWrapper.find('[data-test="convert-book-to-work-btn"]').exists()).toBe(false)
		expect(composersWrapper.find('[data-test="convert-work-to-book-btn"]').exists()).toBe(false)
	})
})
