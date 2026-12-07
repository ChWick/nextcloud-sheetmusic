import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import axios from '@nextcloud/axios'
import SetlistsView from '../../../src/components/SetlistsView.vue'

vi.mock('@nextcloud/axios')
vi.mock('@nextcloud/dialogs', () => ({
	showError: vi.fn(),
	showSuccess: vi.fn(),
}))
vi.mock('@nextcloud/router', () => ({
	generateOcsUrl: (path: string) => path,
}))
vi.mock('@nextcloud/l10n', () => ({
	translate: (_app: string, text: string, vars?: Record<string, any>) => {
		if (!vars) return text
		let res = text
		for (const [k, v] of Object.entries(vars)) {
			res = res.replace(`{${k}}`, String(v))
		}
		return res
	},
	getLanguage: () => 'en',
	isRTL: () => false,
}))
vi.mock('vue-router', async (importOriginal) => {
	const actual = await importOriginal<typeof import('vue-router')>()
	return {
		...actual,
		useRouter: () => ({
			push: vi.fn(),
		}),
		useRoute: () => ({
			query: {},
			params: {},
		}),
	}
})

describe('SetlistsView.vue', () => {
	beforeEach(() => {
		vi.restoreAllMocks()
		document.body.innerHTML = ''
	})

	it('renders empty setlists state when no setlists exist', async () => {
		vi.mocked(axios.get).mockImplementation((url: string) => {
			if (url.includes('/api/songs')) {
				return Promise.resolve({ data: { ocs: { data: { songs: [] } } } }) as any
			}
			return Promise.resolve({ data: { ocs: { data: [] } } }) as any
		})

		const wrapper = mount(SetlistsView, {
			props: {
				selectedLibrary: 1,
			},
			global: {
				stubs: {
					NcActions: {
						template: '<div><slot /></div>',
					},
					NcActionButton: {
						emits: ['click'],
						template: '<button @click="$emit(\'click\')"><slot /></button>',
					},
				},
			},
		})

		await flushPromises()

		expect(wrapper.text()).toContain('Setlists')
		expect(wrapper.text()).toContain('No setlists yet')
	})

	it('renders list of setlists and displays selected setlist items', async () => {
		const mockSetlists = [
			{ id: 10, name: 'Concert Gig', itemCount: 2 },
			{ id: 20, name: 'Sunday Service', itemCount: 0 },
		]
		const mockSetlistDetails = {
			id: 10,
			name: 'Concert Gig',
			itemCount: 2,
			items: [
				{
					id: 101,
					setlistId: 10,
					songId: 1,
					songTitle: 'First Song',
					bookmarkId: null,
					bookmarkName: null,
					position: 0,
					duration: 180,
				},
				{
					id: 102,
					setlistId: 10,
					songId: 2,
					songTitle: 'Second Song',
					bookmarkId: 5,
					bookmarkName: 'Movement II',
					pageNum: 4,
					position: 1,
					duration: 240,
				},
			],
		}

		vi.mocked(axios.get).mockImplementation((url: string) => {
			if (url.includes('/api/songs')) {
				return Promise.resolve({ data: { ocs: { data: { songs: [] } } } }) as any
			}
			if (url.includes('/api/libraries/1/setlists/10')) {
				return Promise.resolve({ data: { ocs: { data: mockSetlistDetails } } }) as any
			}
			if (url.includes('/api/libraries/1/setlists')) {
				return Promise.resolve({ data: { ocs: { data: mockSetlists } } }) as any
			}
			return Promise.resolve({ data: { ocs: { data: [] } } }) as any
		})

		const wrapper = mount(SetlistsView, {
			props: {
				selectedLibrary: 1,
			},
			global: {
				stubs: {
					NcActions: {
						template: '<div><slot /></div>',
					},
					NcActionButton: {
						emits: ['click'],
						template: '<button @click="$emit(\'click\')"><slot /></button>',
					},
				},
			},
		})

		await flushPromises()

		expect(wrapper.text()).toContain('Concert Gig')
		expect(wrapper.text()).toContain('Sunday Service')
		expect(wrapper.text()).not.toContain('First Song')

		// Open setlist detail view
		await wrapper.find('button[title="Open setlist Concert Gig"]').trigger('click')
		await flushPromises()

		// Items in detail view
		expect(wrapper.text()).toContain('First Song')
		expect(wrapper.text()).toContain('Second Song')
		expect(wrapper.text()).toContain('Movement II')
		expect(wrapper.text()).toContain('(p. 4)')

		// Back returns to list view
		await wrapper.find('button[title="Back to setlists"]').trigger('click')
		await flushPromises()
		expect(wrapper.text()).toContain('Sunday Service')
		expect(wrapper.text()).not.toContain('First Song')
	})

	it('reorders items when move button is clicked', async () => {
		const mockSetlists = [{ id: 10, name: 'Concert Gig', itemCount: 2 }]
		const mockSetlistDetails = {
			id: 10,
			name: 'Concert Gig',
			itemCount: 2,
			items: [
				{ id: 101, setlistId: 10, songId: 1, songTitle: 'Song A', position: 0 },
				{ id: 102, setlistId: 10, songId: 2, songTitle: 'Song B', position: 1 },
			],
		}

		vi.mocked(axios.get).mockImplementation((url: string) => {
			if (url.includes('/api/libraries/1/setlists/10')) {
				return Promise.resolve({ data: { ocs: { data: mockSetlistDetails } } }) as any
			}
			if (url.includes('/api/libraries/1/setlists')) {
				return Promise.resolve({ data: { ocs: { data: mockSetlists } } }) as any
			}
			return Promise.resolve({ data: { ocs: { data: { songs: [] } } } }) as any
		})
		vi.mocked(axios.post).mockResolvedValue({ data: { ocs: { data: { success: true } } } } as any)

		const wrapper = mount(SetlistsView, {
			props: {
				selectedLibrary: 1,
			},
			global: {
				stubs: {
					NcActions: {
						template: '<div><slot /></div>',
					},
					NcActionButton: {
						emits: ['click'],
						template: '<button @click="$emit(\'click\')"><slot /></button>',
					},
				},
			},
		})

		await flushPromises()

		await wrapper.find('button[title="Open setlist Concert Gig"]').trigger('click')
		await flushPromises()

		// Click Move Down on the first item
		const moveDownButtons = wrapper.findAll('button[title="Move down"]')
		expect(moveDownButtons.length).toBeGreaterThan(0)
		await moveDownButtons[0].trigger('click')
		await flushPromises()

		expect(axios.post).toHaveBeenCalledWith(
			'/apps/sheetmusic/api/setlists/10/reorder',
			expect.objectContaining({
				itemIds: [102, 101],
			}),
		)
	})

	it('opens create dialog and creates new setlist', async () => {
		vi.mocked(axios.get).mockResolvedValue({ data: { ocs: { data: [] } } } as any)
		vi.mocked(axios.post).mockResolvedValue({
			data: { ocs: { data: { id: 99, name: 'Brand New Setlist' } } },
		} as any)

		const wrapper = mount(SetlistsView, {
			props: {
				selectedLibrary: 1,
			},
			global: {
				stubs: {
					NcActions: {
						template: '<div><slot /></div>',
					},
					NcActionButton: {
						emits: ['click'],
						template: '<button @click="$emit(\'click\')"><slot /></button>',
					},
				},
			},
		})

		await flushPromises()

		// Click Create button in ViewHeader
		const header = wrapper.findComponent({ name: 'ViewHeader' })
		header.vm.$emit('create')
		await flushPromises()

		expect(document.body.textContent).toContain('Enter a name for the new setlist:')

		const textFields = wrapper.findAllComponents({ name: 'NcTextField' })
		const dialogField = textFields.find(c => c.props('placeholder')?.includes('Recital'))
		expect(dialogField).toBeDefined()
		dialogField!.vm.$emit('update:modelValue', 'Brand New Setlist')
		await wrapper.vm.$nextTick()

		const createBtn = Array.from(document.body.querySelectorAll('button')).find(b => b.textContent?.includes('Create setlist'))
		expect(createBtn).toBeDefined()
		createBtn!.click()
		await flushPromises()

		expect(axios.post).toHaveBeenCalledWith(
			'/apps/sheetmusic/api/setlists',
			expect.objectContaining({
				libraryId: 1,
				name: 'Brand New Setlist',
			}),
		)
	})

	it('renders inline bookmark select and updates bookmark on selection', async () => {
		const mockSongs = [
			{
				id: 1,
				title: 'First Song',
				bookmarks: [
					{ id: 10, name: 'Allegro', pageNum: 1 },
					{ id: 11, name: 'Adagio', pageNum: 3 },
				],
			},
		]
		const mockSetlists = [
			{ id: 10, name: 'Concert Gig', itemCount: 1 },
		]
		const mockSetlistDetails = {
			id: 10,
			name: 'Concert Gig',
			itemCount: 1,
			items: [
				{
					id: 101,
					setlistId: 10,
					songId: 1,
					songTitle: 'First Song',
					bookmarkId: null,
					bookmarkName: null,
					position: 0,
					duration: 180,
				},
			],
		}

		vi.mocked(axios.get).mockImplementation((url: string) => {
			if (url.includes('/api/songs')) {
				return Promise.resolve({ data: { ocs: { data: { songs: mockSongs } } } }) as any
			}
			if (url.includes('/api/libraries/1/setlists/10')) {
				return Promise.resolve({ data: { ocs: { data: mockSetlistDetails } } }) as any
			}
			return Promise.resolve({ data: { ocs: { data: mockSetlists } } }) as any
		})

		vi.mocked(axios.post).mockResolvedValue({
			data: {
				ocs: {
					data: {
						id: 101,
						setlistId: 10,
						songId: 1,
						songTitle: 'First Song',
						bookmarkId: 11,
						bookmarkName: 'Adagio',
						pageNum: 3,
						position: 0,
					},
				},
			},
		} as any)

		const wrapper = mount(SetlistsView, {
			props: {
				selectedLibrary: 1,
			},
			global: {
				stubs: {
					NcActions: {
						template: '<div><slot /></div>',
					},
					NcActionButton: {
						emits: ['click'],
						template: '<button @click="$emit(\'click\')"><slot /></button>',
					},
				},
			},
		})

		await flushPromises()

		await wrapper.find('button[title="Open setlist Concert Gig"]').trigger('click')
		await flushPromises()

		const picker = wrapper.find('[data-test="setlist-item-bookmark-picker"]')
		expect(picker.exists()).toBe(true)

		// Open NcActions menu and select Adagio (id: 11)
		await picker.find('button').trigger('click')
		await flushPromises()

		const adagioItem = wrapper.find('[data-test="bookmark-option-11"]')
		if (adagioItem.exists()) {
			const innerBtn = adagioItem.find('button')
			await (innerBtn.exists() ? innerBtn : adagioItem).trigger('click')
		} else {
			const bodyEl = document.body.querySelector('[data-test="bookmark-option-11"] button, [data-test="bookmark-option-11"]') as HTMLElement | null
			expect(bodyEl).not.toBeNull()
			bodyEl!.click()
		}
		await flushPromises()

		expect(axios.post).toHaveBeenCalledWith(
			'/apps/sheetmusic/api/setlists/10/items/101',
			expect.objectContaining({
				libraryId: 1,
				bookmarkId: 11,
			}),
		)
	})

	it('opens SongFilePreviewSidebar at the item bookmark page when clicking a song in the setlist', async () => {
		const mockSongs = [
			{
				id: 1,
				title: 'Sonata No. 1',
				files: [
					{ id: 50, path: '/remote.php/dav/files/admin/SheetMusic/Songs/Sonata/Score.pdf' },
				],
				bookmarks: [
					{ id: 10, name: 'Allegro', pageNum: 1 },
					{ id: 11, name: 'Adagio', pageNum: 4 },
				],
			},
		]
		const mockSetlists = [
			{ id: 10, name: 'Concert Gig', itemCount: 1 },
		]
		const mockSetlistDetails = {
			id: 10,
			name: 'Concert Gig',
			itemCount: 1,
			items: [
				{
					id: 101,
					setlistId: 10,
					songId: 1,
					songTitle: 'Sonata No. 1',
					bookmarkId: 11,
					bookmarkName: 'Adagio',
					pageNum: 4,
					position: 0,
				},
			],
		}

		vi.mocked(axios.get).mockImplementation((url: string) => {
			if (url.includes('/api/songs')) {
				return Promise.resolve({ data: { ocs: { data: { songs: mockSongs } } } }) as any
			}
			if (url.includes('/api/libraries/1/setlists/10')) {
				return Promise.resolve({ data: { ocs: { data: mockSetlistDetails } } }) as any
			}
			return Promise.resolve({ data: { ocs: { data: mockSetlists } } }) as any
		})

		const wrapper = mount(SetlistsView, {
			props: {
				selectedLibrary: 1,
			},
			global: {
				stubs: {
					SongFilePreviewSidebar: {
						props: ['open', 'song', 'file', 'targetPage', 'subname', 'bookmarks', 'showOpenSong'],
						emits: ['openSong', 'close'],
						template: '<div data-test="stub-preview-sidebar" :data-target-page="targetPage" :data-subname="subname" :data-show-open-song="showOpenSong"><button data-test="stub-open-song-btn" @click="$emit(\'openSong\')">Open song</button></div>',
					},
				},
			},
		})

		await flushPromises()

		await wrapper.find('button[title="Open setlist Concert Gig"]').trigger('click')
		await flushPromises()

		const songBtn = wrapper.findAll('button').find((b) => b.text().includes('Sonata No. 1'))
		expect(songBtn).toBeDefined()
		await songBtn!.trigger('click')
		await flushPromises()

		const sidebar = wrapper.find('[data-test="stub-preview-sidebar"]')
		expect(sidebar.exists()).toBe(true)
		expect(sidebar.attributes('data-target-page')).toBe('4')
		expect(sidebar.attributes('data-subname')).toBe('Sonata No. 1 · Adagio')
		expect(sidebar.attributes('data-show-open-song')).toBe('true')

		await sidebar.find('[data-test="stub-open-song-btn"]').trigger('click')
		await flushPromises()
		expect(wrapper.find('[data-test="stub-preview-sidebar"]').exists()).toBe(false)
	})
})
