import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import SelectSongDialog from '../../../src/components/song-editor/SelectSongDialog.vue'

describe('SelectSongDialog.vue', () => {
	const mockLibraryData = {
		songs: [
			{ id: 101, title: 'Joshua', composers: [{ id: 1, name: 'Händel' }], files: [] },
			{ id: 102, title: 'Messiah', composers: [{ id: 1, name: 'Händel' }], files: [] },
			{ id: 103, title: 'Toccata', composers: [{ id: 2, name: 'Bach' }], files: [] },
		],
		composers: [
			{ id: 1, name: 'Händel' },
			{ id: 2, name: 'Bach' },
		],
		books: [],
		collections: [],
		artists: [],
		genres: [],
		keys: [],
	}

	const globalStubs = {
		global: {
			stubs: {
				NcDialog: {
					template: '<div class="nc-dialog-stub"><h2>{{ name }}</h2><slot /><slot name="actions" /></div>',
					props: ['name', 'open'],
				},
				NcButton: {
					template: '<button :disabled="disabled" :aria-expanded="ariaExpanded" :aria-controls="ariaControls" @click="$emit(\'click\')"><slot /></button>',
					props: ['disabled', 'variant', 'ariaExpanded', 'ariaControls'],
					emits: ['click'],
				},
				NcTextField: {
					template: '<input :value="value" @input="$emit(\'update:value\', $event.target.value)" />',
					props: ['value'],
				},
				SongFilterBar: {
					template: '<div class="song-filter-bar-stub"><input :value="searchTitle" aria-label="Search title" @input="$emit(\'update:searchTitle\', $event.target.value)" /></div>',
					props: ['searchTitle'],
				},
			},
		},
	}

	it('renders songs list and filters by search text', async () => {
		const wrapper = mount(SelectSongDialog, {
			props: {
				open: true,
				orphanPath: '/MobileSheets/Joshua.pdf',
				filename: 'Joshua.pdf',
				libraryId: 1,
				libraryData: mockLibraryData as any,
			},
			...globalStubs,
		})

		const songList = wrapper.find('ul')
		expect(wrapper.find('.song-filter-bar-stub').exists()).toBe(true)
		expect(wrapper.findAll('input')).toHaveLength(1)
		expect(songList.text()).toContain('Joshua')
		expect(songList.text()).toContain('Messiah')
		expect(songList.text()).toContain('Toccata')

		const searchInput = wrapper.find('input')
		await searchInput.setValue('Toccata')

		expect(songList.text()).not.toContain('Joshua')
		expect(songList.text()).toContain('Toccata')
	})

	it('allows mobile users to expand and collapse the filters', async () => {
		const wrapper = mount(SelectSongDialog, {
			props: {
				open: true,
				orphanPath: '/MobileSheets/Joshua.pdf',
				filename: 'Joshua.pdf',
				libraryId: 1,
				libraryData: mockLibraryData as any,
			},
			...globalStubs,
		})

		const filterPanel = wrapper.find('#select-song-filter-panel')
		const toggle = wrapper.find('[aria-controls="select-song-filter-panel"]')

		expect(toggle.attributes('aria-expanded')).toBe('false')
		expect(filterPanel.classes().some(className => className.includes('filtersCollapsed'))).toBe(true)

		await toggle.trigger('click')
		expect(toggle.attributes('aria-expanded')).toBe('true')
		expect(filterPanel.classes().some(className => className.includes('filtersCollapsed'))).toBe(false)

		await toggle.trigger('click')
		expect(toggle.attributes('aria-expanded')).toBe('false')
		expect(filterPanel.classes().some(className => className.includes('filtersCollapsed'))).toBe(true)
	})

	it('emits selectSong when Select & Attach is clicked', async () => {
		const wrapper = mount(SelectSongDialog, {
			props: {
				open: true,
				orphanPath: '/MobileSheets/Joshua.pdf',
				filename: 'Joshua.pdf',
				libraryId: 1,
				libraryData: mockLibraryData as any,
			},
			...globalStubs,
		})

		const attachButtons = wrapper.findAll('button').filter(b => b.text().includes('Select & Attach'))
		expect(attachButtons.length).toBe(3)

		await attachButtons[0].trigger('click')
		expect(wrapper.emitted('selectSong')?.[0]).toEqual([101])
	})

	it('caps rendered songs to 50 initially and reveals more on demand', async () => {
		const manySongs = Array.from({ length: 120 }, (_, i) => ({
			id: i + 1,
			title: `Song ${i + 1}`,
			composers: [],
			files: [],
		}))
		const wrapper = mount(SelectSongDialog, {
			props: {
				open: true,
				filename: 'score.pdf',
				libraryData: { ...mockLibraryData, songs: manySongs } as any,
			},
			...globalStubs,
		})

		expect(wrapper.findAll('button').filter(b => b.text().includes('Select & Attach'))).toHaveLength(50)
		const showMoreBtn = wrapper.find('[data-test="select-song-show-more"]')
		expect(showMoreBtn.exists()).toBe(true)
		expect(showMoreBtn.text()).toContain('70')

		await showMoreBtn.trigger('click')
		expect(wrapper.findAll('button').filter(b => b.text().includes('Select & Attach'))).toHaveLength(100)

		await wrapper.find('[data-test="select-song-show-more"]').trigger('click')
		expect(wrapper.findAll('button').filter(b => b.text().includes('Select & Attach'))).toHaveLength(120)
		expect(wrapper.find('[data-test="select-song-show-more"]').exists()).toBe(false)
	})

	it('combines title search and entity filter using real SongFilterBar and NcSelect components', async () => {
		const wrapper = mount(SelectSongDialog, {
			props: {
				open: true,
				filename: 'messiah.pdf',
				libraryData: mockLibraryData as any,
			},
			global: {
				stubs: {
					NcDialog: {
						template: '<div class="nc-dialog-stub"><slot /><slot name="actions" /></div>',
						props: ['name'],
					},
					teleport: true,
				},
			},
		})

		await wrapper.find('[data-test="toggle-more-filters"]').trigger('click')
		const composerSelect = wrapper.findAllComponents({ name: 'NcSelect' }).find(s => s.props('inputLabel') === 'Composers')!
		expect(composerSelect).toBeDefined()

		// Filter by composer Händel -> Joshua & Messiah match
		await composerSelect.vm.$emit('update:modelValue', [mockLibraryData.composers[0]])
		expect(wrapper.text()).toContain('Joshua')
		expect(wrapper.text()).toContain('Messiah')
		expect(wrapper.text()).not.toContain('Toccata')

		// Add second filter: smart search "messiah" -> only Messiah matches
		const titleInput = wrapper.findComponent({ name: 'NcTextField' })
		await titleInput.vm.$emit('update:modelValue', 'messiah')
		await new Promise((r) => setTimeout(r, 200))
		await wrapper.vm.$nextTick()
		expect(wrapper.text()).toContain('Messiah')
		expect(wrapper.text()).not.toContain('Joshua')
	})

	it('supports smart multi-field search (composer + title) in SelectSongDialog', async () => {
		const wrapper = mount(SelectSongDialog, {
			props: {
				open: true,
				filename: 'messiah.pdf',
				libraryData: mockLibraryData as any,
			},
			global: {
				stubs: {
					NcDialog: {
						template: '<div class="nc-dialog-stub"><slot /><slot name="actions" /></div>',
						props: ['name'],
					},
					teleport: true,
				},
			},
		})

		const searchInput = wrapper.findComponent({ name: 'NcTextField' })
		await searchInput.vm.$emit('update:modelValue', 'handel joshua')
		await new Promise((r) => setTimeout(r, 200))
		await wrapper.vm.$nextTick()

		expect(wrapper.text()).toContain('Joshua')
		expect(wrapper.text()).not.toContain('Messiah')
		expect(wrapper.text()).not.toContain('Toccata')
	})

	it('matches songs via OR across song and linked Work/Book metadata in both search and composer filter', async () => {
		const mozart = { id: 10, name: 'Wolfgang Amadeus Mozart' }
		const salieri = { id: 11, name: 'Antonio Salieri' }
		const figaro = { id: 50, name: 'Le nozze di Figaro', catalogNumber: 'K. 492', composerIds: [10] }
		const book = { id: 60, title: 'Mozart Arias', publisher: 'Bärenreiter' }
		const workLibraryData = {
			...mockLibraryData,
			composers: [mozart, salieri],
			works: [figaro],
			books: [book],
			songs: [
				{ id: 1, title: 'Insertion Aria', composers: [salieri], works: [figaro], books: [book], files: [] },
				{ id: 2, title: 'Unrelated Piece', composers: [], works: [], books: [], files: [] },
			],
		}

		const wrapper = mount(SelectSongDialog, {
			props: {
				open: true,
				filename: 'aria.pdf',
				libraryData: workLibraryData as any,
			},
			global: {
				stubs: {
					NcDialog: {
						template: '<div class="nc-dialog-stub"><slot /><slot name="actions" /></div>',
						props: ['name'],
					},
					teleport: true,
				},
			},
		})

		// Smart search by Work's composer (Mozart) + Work's catalog (K. 492) + Book's publisher (Bärenreiter) finds Salieri's insertion aria
		const searchInput = wrapper.findComponent({ name: 'NcTextField' })
		await searchInput.vm.$emit('update:modelValue', 'mozart k. 492 barenreiter')
		await new Promise((r) => setTimeout(r, 200))
		await wrapper.vm.$nextTick()
		expect(wrapper.text()).toContain('Insertion Aria')
		expect(wrapper.text()).not.toContain('Unrelated Piece')

		// Clear search, expand filters, and filter by Composer=Mozart -> STILL finds Salieri's insertion aria via Work OR!
		await searchInput.vm.$emit('update:modelValue', '')
		await new Promise((r) => setTimeout(r, 200))
		await wrapper.find('[data-test="toggle-more-filters"]').trigger('click')
		await wrapper.vm.$nextTick()
		const composerSelect = wrapper.findAllComponents({ name: 'NcSelect' }).find((s) => s.props('inputLabel') === 'Composers')!
		await composerSelect.vm.$emit('update:modelValue', [mozart])
		await wrapper.vm.$nextTick()
		expect(wrapper.text()).toContain('Insertion Aria')
		expect(wrapper.text()).not.toContain('Unrelated Piece')
	})
})
