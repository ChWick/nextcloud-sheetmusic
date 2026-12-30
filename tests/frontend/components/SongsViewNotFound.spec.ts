import axios from '@nextcloud/axios'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import SongsView from '../../../src/components/SongsView.vue'

const mockRoute = reactive<{ params: Record<string, any>; query: Record<string, any> }>({
	params: { library: '1', view: 'songs' },
	query: {},
})
const mockPush = vi.fn((loc: any) => {
	if (loc?.query !== undefined) {
		mockRoute.query = { ...loc.query }
	}
	return Promise.resolve()
})
const mockReplace = vi.fn((loc: any) => {
	if (loc?.query !== undefined) {
		mockRoute.query = { ...loc.query }
	}
	return Promise.resolve()
})

vi.mock('vue-router', async (importOriginal) => {
	const actual = await importOriginal<typeof import('vue-router')>()
	return {
		...actual,
		useRoute: () => mockRoute,
		useRouter: () => ({ push: mockPush, replace: mockReplace }),
	}
})

vi.mock('@nextcloud/axios', () => ({
	default: {
		get: vi.fn(),
		post: vi.fn(),
		delete: vi.fn(),
	},
}))

vi.mock('@nextcloud/dialogs', () => ({
	showError: vi.fn(),
	showSuccess: vi.fn(),
}))

describe('SongsView.vue not-found and loading states', () => {
	beforeEach(() => {
		vi.clearAllMocks()
		mockRoute.query = {}
		vi.mocked(axios.get).mockImplementation(async (url: string) => {
			if (url.includes('/sublibraries')) {
				return { data: { ocs: { data: { sublibraries: [] } } } } as any
			}
			return {
				data: {
					ocs: {
						data: {
							songs: [{ id: 1, title: 'Existing Song', files: [] }],
							composers: [],
							books: [],
							works: [],
							artists: [],
							genres: [],
							keys: [],
							tags: [],
							years: [],
							signatures: [],
							versionLabels: [],
							voices: [],
							arrangers: [],
						},
					},
				},
			} as any
		})
	})

	const stubs = {
		SongViewer: { template: '<div data-test="song-viewer-stub" />' },
		SongEditor: { template: '<div data-test="song-editor-stub" />' },
		SongPdfModifier: { template: '<div data-test="song-pdf-modifier-stub" />' },
		SongTableView: { template: '<div data-test="song-table-stub" />' },
		SongCardView: { template: '<div />' },
		SongSimpleListView: { template: '<div />' },
		SongFilterBar: { template: '<div />' },
		SongListDisplayMenu: { template: '<div />' },
		BatchSongEditorDialog: { template: '<div />' },
		BatchDeleteSongsDialog: { template: '<div />' },
		SongMergeDialog: { template: '<div />' },
		SongHistoryModal: { template: '<div />' },
	}

	it('shows loading state while library loads and then Song not found for a missing song ID', async () => {
		let resolveSongs!: (val: any) => void
		vi.mocked(axios.get).mockImplementation((url: string) => {
			if (url.includes('/sublibraries')) {
				return Promise.resolve({ data: { ocs: { data: { sublibraries: [] } } } } as any)
			}
			return new Promise((resolve) => { resolveSongs = resolve })
		})
		mockRoute.query = { song: '999' }

		const wrapper = mount(SongsView, {
			props: { selectedLibrary: 1, libraries: [{ id: 1, path: '/Noten' }] },
			global: { stubs },
		})

		expect(wrapper.find('[data-test="song-loading-state"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="song-not-found"]').exists()).toBe(false)

		resolveSongs({
			data: {
				ocs: {
					data: {
						songs: [{ id: 1, title: 'Existing Song', files: [] }],
					},
				},
			},
		})
		await flushPromises()

		expect(wrapper.find('[data-test="song-loading-state"]').exists()).toBe(false)
		expect(wrapper.find('[data-test="song-not-found"]').exists()).toBe(true)
		expect(wrapper.text()).toContain('Song not found')

		await wrapper.find('[data-test="not-found-action"]').trigger('click')
		expect(mockPush).toHaveBeenCalled()
	})

	it('shows Song not found immediately for an invalid non-numeric song query param', async () => {
		mockRoute.query = { song: 'not-a-number' }

		const wrapper = mount(SongsView, {
			props: { selectedLibrary: 1, libraries: [{ id: 1, path: '/Noten' }] },
			global: { stubs },
		})
		await flushPromises()

		expect(wrapper.find('[data-test="song-not-found"]').exists()).toBe(true)
		expect(wrapper.text()).toContain('Song not found')
	})

	it('renders real SmartCollectionsBar, SongFilterBar, and SongTableView and filters across two active filters', async () => {
		vi.mocked(axios.get).mockImplementation(async (url: string) => {
			if (url.includes('/sublibraries')) {
				return { data: { ocs: { data: { sublibraries: [] } } } } as any
			}
			return {
				data: {
					ocs: {
						data: {
							songs: [
								{
									id: 1,
									title: 'Toccata in D minor',
									composers: [{ id: 10, name: 'Bach' }],
									voices: [{ id: 20, name: 'Organ' }],
									files: [],
								},
								{
									id: 2,
									title: 'Goldberg Variations',
									composers: [{ id: 10, name: 'Bach' }],
									voices: [{ id: 21, name: 'Piano' }],
									files: [],
								},
								{
									id: 3,
									title: 'Requiem',
									composers: [{ id: 11, name: 'Mozart' }],
									voices: [{ id: 20, name: 'Organ' }],
									files: [],
								},
							],
							composers: [{ id: 10, name: 'Bach' }, { id: 11, name: 'Mozart' }],
							books: [],
							works: [],
							artists: [],
							genres: [],
							keys: [],
							tags: [],
							years: [],
							signatures: [],
							versionLabels: [],
							voices: [{ id: 20, name: 'Organ' }, { id: 21, name: 'Piano' }],
							arrangers: [],
						},
					},
				},
			} as any
		})

		const wrapper = mount(SongsView, {
			props: { selectedLibrary: 1, libraries: [{ id: 1, path: '/Noten' }] },
			global: { stubs: { teleport: true } },
		})
		await flushPromises()

		// SmartCollectionsBar receives :collections properly and renders built-in smart collection chips
		expect(wrapper.find('[data-test="smart-collection-chip-builtin-top-rated"]').exists()).toBe(true)

		// Expand structured filters in SongFilterBar, then add Composer = Bach and Voice = Organ
		await wrapper.find('[data-test="toggle-more-filters"]').trigger('click')
		const selects = wrapper.findAllComponents({ name: 'NcSelect' })
		const composerSelect = selects.find(s => s.props('inputLabel') === 'Composers')!
		const voiceSelect = selects.find(s => s.props('inputLabel') === 'Voices')!

		await composerSelect.vm.$emit('update:modelValue', [{ id: 10, name: 'Bach' }])
		await flushPromises()
		expect(wrapper.text()).toContain('Toccata in D minor')
		expect(wrapper.text()).toContain('Goldberg Variations')
		expect(wrapper.text()).not.toContain('Requiem')

		// Add second filter (Voice = Organ) -> only Toccata in D minor remains
		await voiceSelect.vm.$emit('update:modelValue', [{ id: 20, name: 'Organ' }])
		await flushPromises()
		expect(wrapper.text()).toContain('Toccata in D minor')
		expect(wrapper.text()).not.toContain('Goldberg Variations')
		expect(wrapper.text()).not.toContain('Requiem')
	})

	it('prefills SongEditor with work and its composers from workId query param in standaloneCreate mode', async () => {
		vi.mocked(axios.get).mockImplementation(async (url: string) => {
			if (url.includes('/sublibraries')) {
				return { data: { ocs: { data: { sublibraries: [] } } } } as any
			}
			return {
				data: {
					ocs: {
						data: {
							songs: [],
							composers: [{ id: 10, name: 'W. A. Mozart' }],
							works: [{ id: 30, name: 'Die Zauberflöte', composerIds: [10] }],
							books: [],
							artists: [],
							genres: [],
							keys: [],
							tags: [],
							years: [],
							signatures: [],
							versionLabels: [],
							voices: [],
							arrangers: [],
						},
					},
				},
			} as any
		})
		mockRoute.query = { workId: '30' }

		const wrapper = mount(SongsView, {
			props: { selectedLibrary: 1, libraries: [{ id: 1, path: '/Noten' }], standaloneCreate: true },
			global: {
				stubs: {
					...stubs,
					SongEditor: {
						name: 'SongEditor',
						props: ['prefill'],
						template: '<div data-test="song-editor-stub" />',
					},
				},
			},
		})
		await flushPromises()

		const editor = wrapper.findComponent({ name: 'SongEditor' })
		expect(editor.exists()).toBe(true)
		expect(editor.props('prefill')).toEqual({
			works: ['Die Zauberflöte'],
			composers: ['W. A. Mozart'],
		})
	})

	it('navigates to filtered songs view when SongViewer emits filter-entity', async () => {
		mockRoute.query = { song: '1' }

		const wrapper = mount(SongsView, {
			props: { selectedLibrary: 1, libraries: [{ id: 1, path: '/Noten' }] },
			global: {
				stubs: {
					...stubs,
					SongViewer: {
						name: 'SongViewer',
						emits: ['filter-entity'],
						template: '<div data-test="song-viewer-stub" />',
					},
				},
			},
		})
		await flushPromises()

		const viewer = wrapper.findComponent({ name: 'SongViewer' })
		expect(viewer.exists()).toBe(true)
		viewer.vm.$emit('filter-entity', 'works', 30)
		await flushPromises()

		expect(mockPush).toHaveBeenCalledWith({
			name: 'LibraryView',
			params: { library: 1, view: 'songs' },
			query: { works: '30' },
		})
	})
})
