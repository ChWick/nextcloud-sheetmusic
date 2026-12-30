import { mount } from '@vue/test-utils'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import { describe, expect, it, vi } from 'vitest'
import SongMetadataFields from '../../../src/components/song-editor/SongMetadataFields.vue'

vi.mock('@nextcloud/l10n', () => ({
	translate: (_app: string, text: string, vars?: Record<string, string>) =>
		vars ? text.replace(/\{(\w+)\}/g, (_m, k) => vars[k] ?? '') : text,
	getLanguage: () => 'en',
	isRTL: () => false,
}))

describe('SongMetadataFields.vue', () => {
	const props = {
		selectedComposers: [],
		selectedBooks: [],
		selectedWorks: [],
		selectedArtists: [],
		selectedGenres: [],
		selectedKeys: [],
		selectedTags: [],
		selectedYears: [],
		selectedSignatures: [],
		selectedVersionLabels: [],
		stars: null,
		difficulty: null,
		duration: null,
		keywords: '',
		custom: '',
		custom2: '',
		tempo: 0,
		composers: [{ id: 1, name: 'Bach' }],
		books: [],
		works: [],
		artists: [],
		genres: [],
		keys: [],
		tags: [],
		years: [],
		signatures: [],
		versionLabels: [],
		createComposerTag: vi.fn((name: string) => ({ name })),
		createBookTag: vi.fn((title: string) => ({ title })),
		createWorkTag: vi.fn((name: string) => ({ name })),
		createArtistTag: vi.fn((name: string) => ({ name })),
		createGenreTag: vi.fn((name: string) => ({ name })),
		createKeyTag: vi.fn((name: string) => ({ name })),
		createTagOption: vi.fn((name: string) => ({ name })),
		createYearTag: vi.fn((name: string) => ({ name })),
		createSignatureTag: vi.fn((name: string) => ({ name })),
		createVersionLabelTag: vi.fn((name: string) => ({ name })),
	}

	it('renders grouped sections with all entity, scalar, and interactive rating/difficulty controls', async () => {
		const wrapper = mount(SongMetadataFields, {
			props,
		})

		expect(wrapper.find('[data-test="metadata-section-core"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="metadata-section-work"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="metadata-section-books"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="metadata-section-musical"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="metadata-section-catalog"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="metadata-section-additional"]').exists()).toBe(true)

		// Work and Books sections initially show empty states and "+" buttons (no inline pickers)
		expect(wrapper.find('[data-test="work-empty-state"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="add-work-btn"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="books-empty-state"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="add-book-btn"]').exists()).toBe(true)

		// Advanced sections collapse by default when empty
		expect(wrapper.find('[data-test="toggle-section-catalog"]').attributes('aria-expanded')).toBe('false')
		expect(wrapper.find('[data-test="toggle-section-additional"]').attributes('aria-expanded')).toBe('false')

		expect(wrapper.find('[data-test="musical-key-picker"]').exists()).toBe(true)

		expect(wrapper.findAllComponents(NcSelect).map(select => select.props('inputLabel'))).toEqual([
			'Composers',
			'Arrangers',
			'Time Signatures',
			'Genres',
			'Tags',
			'Years',
			'Artists',
			'Version Labels',
		])
		for (const fieldId of [
			'song-opus-input',
			'song-catalog-number-input',
			'song-duration-input',
			'song-keywords-input',
			'song-custom-input',
			'song-custom2-input',
			'song-tempo-input',
		]) {
			expect(wrapper.find(`#${fieldId}`).exists()).toBe(true)
		}
		expect(wrapper.find('#song-song-number-input').exists()).toBe(false)
		expect((wrapper.find('#song-duration-input').element as HTMLInputElement).value).toBe('00')

		// Interactive 5-star rating & 5-level difficulty pickers
		await wrapper.find('[data-test="rating-star-4"]').trigger('click')
		expect(wrapper.emitted('update:stars')?.at(-1)).toEqual([4])
		await wrapper.setProps({ stars: 4 })
		await wrapper.find('[data-test="rating-star-4"]').trigger('click')
		expect(wrapper.emitted('update:stars')?.at(-1)).toEqual([null])

		await wrapper.find('[data-test="difficulty-level-3"]').trigger('click')
		expect(wrapper.emitted('update:difficulty')?.at(-1)).toEqual([3])
		await wrapper.setProps({ difficulty: 3 })
		expect(wrapper.find('[data-test="difficulty-picker"]').text()).toContain('Medium')
		await wrapper.find('[data-test="difficulty-clear"]').trigger('click')
		expect(wrapper.emitted('update:difficulty')?.at(-1)).toEqual([null])
	})

	it('emits newly tagged entity selections back to the editor model', async () => {
		const wrapper = mount(SongMetadataFields, {
			props,
		})

		const composersSelect = wrapper.findAllComponents(NcSelect).find(select => select.props('inputLabel') === 'Composers')!
		const createOption = composersSelect.props('createOption') as (label: string) => unknown
		composersSelect.vm.$emit('update:modelValue', [createOption('New tag')])
		await wrapper.vm.$nextTick()

		expect(props.createComposerTag).toHaveBeenCalledWith('New tag')
		expect(wrapper.emitted('update:selectedComposers')).toEqual([[[{ name: 'New tag' }]]])
	})

	it('displays and edits duration in hh:mm:ss selector while keeping model value in seconds', async () => {
		const wrapper = mount(SongMetadataFields, {
			props: {
				...props,
				duration: 240,
			},
		})

		const hoursInput = wrapper.find('[data-test="duration-hours"]')
		const minutesInput = wrapper.find('[data-test="duration-minutes"]')
		const secondsInput = wrapper.find('[data-test="duration-seconds"]')
		expect((hoursInput.element as HTMLInputElement).value).toBe('00')
		expect((minutesInput.element as HTMLInputElement).value).toBe('04')
		expect((secondsInput.element as HTMLInputElement).value).toBe('00')

		await hoursInput.setValue('1')
		await wrapper.setProps({ duration: 3840 })
		await minutesInput.setValue('2')
		await wrapper.setProps({ duration: 3720 })
		await secondsInput.setValue('3')
		expect(wrapper.emitted('update:duration')?.at(-1)).toEqual([3723])

		// Also test picker popover selection and ArrowUp stepping
		await wrapper.setProps({ duration: 3723 })
		await secondsInput.trigger('keydown', { key: 'ArrowUp' })
		expect(wrapper.emitted('update:duration')?.at(-1)).toEqual([3724])

		await wrapper.setProps({ duration: 3724 })
		await wrapper.find('[data-test="duration-picker-toggle"]').trigger('click')
		expect(document.body.querySelector('[data-test="duration-picker-popover"]')).toBeTruthy()
		;(document.body.querySelector('[data-test="duration-pick-minutes-15"]') as HTMLButtonElement).click()
		await wrapper.vm.$nextTick()
		expect(wrapper.emitted('update:duration')?.at(-1)).toEqual([4504])

		await wrapper.setProps({ duration: 3723 })
		await wrapper.find('[data-test="duration-clear"]').trigger('click')
		expect(wrapper.emitted('update:duration')?.at(-1)).toEqual([null])
	})

	it('adds a work via the Add work dialog, auto-fills default composers, and tracks part number', async () => {
		const mozart = { id: 2, name: 'W. A. Mozart' }
		const rossini = { id: 3, name: 'Rossini' }
		const opera = { id: 10, name: 'Die Zauberflöte', workType: 'opera' as const, catalogNumber: 'K. 620', composerIds: [2] }
		const dialogStubs = {
			NcDialog: {
				template: '<div class="nc-dialog-stub"><slot /><slot name="actions" /></div>',
				props: ['name'],
			},
			teleport: true,
		}
		const wrapper = mount(SongMetadataFields, {
			props: {
				...props,
				composers: [mozart, rossini],
				works: [opera],
				selectedComposers: [],
				selectedWorks: [],
				workNumbers: {},
			},
			global: { stubs: dialogStubs },
		})

		await wrapper.find('[data-test="add-work-btn"]').trigger('click')
		expect(wrapper.find('[data-test="add-work-dialog"]').exists()).toBe(true)
		const workSelect = wrapper.find('[data-test="add-work-dialog"]').findComponent(NcSelect)
		workSelect.vm.$emit('update:modelValue', opera)
		await wrapper.vm.$nextTick()
		await wrapper.find('[data-test="add-work-confirm-btn"]').trigger('click')
		await wrapper.vm.$nextTick()

		expect(wrapper.emitted('update:selectedWorks')).toEqual([[[opera]]])
		expect(wrapper.emitted('update:selectedComposers')).toEqual([[[mozart]]])

		// Update props as parent would and verify work row title/subtitle, autofill hint & part number input
		await wrapper.setProps({ selectedWorks: [opera], selectedComposers: [mozart] })
		expect(wrapper.find('[data-test="work-selected-label"]').text()).toBe('Die Zauberflöte')
		expect(wrapper.find('[data-test="work-selected-subtitle"]').text()).toContain('Opera · W. A. Mozart · K. 620')
		expect(wrapper.find('[data-test="composer-autofill-hint"]').text()).toContain('Die Zauberflöte')

		const partInput = wrapper.find('#song-work-part-number-input')
		await partInput.setValue('Act II, No. 14')
		expect(wrapper.emitted('update:workNumbers')?.at(-1)).toEqual([{ 10: 'Act II, No. 14' }])

		// Selecting a work when a different custom composer is already chosen does NOT overwrite it
		const wrapperCustom = mount(SongMetadataFields, {
			props: {
				...props,
				composers: [mozart, rossini],
				works: [opera],
				selectedComposers: [rossini],
				selectedWorks: [],
			},
			global: { stubs: dialogStubs },
		})
		await wrapperCustom.find('[data-test="add-work-btn"]').trigger('click')
		const workSelectCustom = wrapperCustom.find('[data-test="add-work-dialog"]').findComponent(NcSelect)
		workSelectCustom.vm.$emit('update:modelValue', opera)
		await wrapperCustom.vm.$nextTick()
		await wrapperCustom.find('[data-test="add-work-confirm-btn"]').trigger('click')
		await wrapperCustom.vm.$nextTick()
		expect(wrapperCustom.emitted('update:selectedComposers')).toBeUndefined()
	})

	it('shows inherited work opus/catalog placeholders and warns when song duplicates work catalog', async () => {
		const schubert = { id: 2, name: 'Franz Schubert' }
		const cycle = {
			id: 11,
			name: 'Winterreise',
			workType: 'song_cycle' as const,
			opus: 'Op. 89',
			catalogNumber: 'D. 911',
			altTitles: 'Winter Journey',
			composerIds: [2],
		}
		const wrapper = mount(SongMetadataFields, {
			props: {
				...props,
				composers: [schubert],
				works: [cycle],
				selectedComposers: [schubert],
				selectedWorks: [cycle],
				opus: '',
				catalogNumber: '',
			},
		})

		// Work row subtitle includes badge + altTitles (no redundant summary strip)
		expect(wrapper.find('[data-test="work-context-strip"]').exists()).toBe(false)
		expect(wrapper.find('[data-test="work-selected-subtitle"]').text()).toContain('Winter Journey')
		expect(wrapper.find('[data-test="catalog-inherited-pill"]').text()).toContain('Op. 89 · D. 911')
		expect(wrapper.find('#song-opus-input').attributes('placeholder')).toContain('From work: Op. 89')
		expect(wrapper.find('#song-catalog-number-input').attributes('placeholder')).toContain('From work: D. 911')
		expect(wrapper.find('[data-test="scalar-duplicate-hint-opus"]').exists()).toBe(false)

		await wrapper.setProps({ opus: 'op. 89', catalogNumber: 'D. 911' })
		expect(wrapper.find('[data-test="toggle-section-catalog"]').attributes('aria-expanded')).toBe('true')
		expect(wrapper.find('[data-test="scalar-duplicate-hint-opus"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="scalar-duplicate-hint-catalogNumber"]').exists()).toBe(true)

		// One-click Clear duplicate button clears redundant song value
		await wrapper.find('[data-test="clear-duplicate-opus"]').trigger('click')
		expect(wrapper.emitted('update:opus')?.at(-1)).toEqual([''])
	})

	it('emits edit-work and edit-book events and shows inline book metadata + publisher inheritance', async () => {
		const book = { id: 7, title: '24 Italian Songs', publisher: 'G. Schirmer', edition: 'Medium High' }
		const opera = { id: 10, name: 'Carmen', workType: 'opera' as const, catalogNumber: 'WD 31' }
		const wrapper = mount(SongMetadataFields, {
			props: {
				...props,
				books: [book],
				works: [opera],
				selectedBooks: [book],
				selectedWorks: [opera],
				canEditEntities: true,
				publisher: '',
			},
		})

		expect(wrapper.find('[data-test="book-row-7"]').text()).toContain('24 Italian Songs')
		expect(wrapper.find('[data-test="book-row-7"]').text()).toContain('G. Schirmer · Medium High')
		expect(wrapper.find('#song-publisher-input').attributes('placeholder')).toContain('From book: G. Schirmer')

		// Clicking the work title itself opens the work side pane
		const workEntryBtn = wrapper.find('[data-test="edit-selected-work-btn"]')
		expect(workEntryBtn.text()).toContain('Carmen')
		expect(workEntryBtn.attributes('aria-label')).toContain('Open work details for Carmen')
		await workEntryBtn.trigger('click')
		expect(wrapper.emitted('edit-work')?.[0]).toEqual([opera])

		// Clicking the book title itself opens the book side pane (no separate pencil button in row actions)
		const bookEntryBtn = wrapper.find('[data-test="edit-book-7"]')
		expect(bookEntryBtn.text()).toContain('24 Italian Songs')
		expect(bookEntryBtn.attributes('aria-label')).toContain('Open book details for 24 Italian Songs')
		await bookEntryBtn.trigger('click')
		expect(wrapper.emitted('edit-book')?.[0]).toEqual([book])

		await wrapper.setProps({ publisher: 'g. schirmer' })
		expect(wrapper.find('[data-test="scalar-duplicate-hint-publisher"]').exists()).toBe(true)

		// Brand-new / metadata-less work is also clickable with accessible "Open work details" label
		await wrapper.setProps({ selectedWorks: [{ name: 'Brand New Opera' }] })
		const newWorkBtn = wrapper.find('[data-test="edit-selected-work-btn"]')
		expect(newWorkBtn.attributes('aria-label')).toBe('Open work details for Brand New Opera')
		expect(newWorkBtn.text()).toContain('Brand New Opera')
	})

	it('adds a book with optional number through the Add book dialog and lists only added books', async () => {
		const book1 = { id: 7, title: '24 Italian Songs', publisher: 'G. Schirmer', edition: 'Medium High' }
		const book2 = { id: 8, title: 'Real Book Vol. 1', publisher: 'Hal Leonard' }
		const wrapper = mount(SongMetadataFields, {
			props: {
				...props,
				books: [book1, book2],
				selectedBooks: [],
				bookNumbers: {},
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

		expect(wrapper.find('[data-test="books-empty-state"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="book-numbers-list"]').exists()).toBe(false)
		expect(wrapper.find('[data-test="add-book-dialog"]').exists()).toBe(false)

		// Click "+" button in Books section header to open dialog
		await wrapper.find('[data-test="add-book-btn"]').trigger('click')
		expect(wrapper.find('[data-test="add-book-dialog"]').exists()).toBe(true)

		// Confirm button disabled until a book is selected
		expect(wrapper.find('[data-test="add-book-confirm-btn"]').attributes('disabled')).toBeDefined()

		// Select book1 and enter optional No. in book
		const dialogSelect = wrapper.find('[data-test="add-book-dialog"]').findComponent(NcSelect)
		dialogSelect.vm.$emit('update:modelValue', book1)
		await wrapper.vm.$nextTick()

		const numberInput = wrapper.find('[data-test="add-book-number-input"]')
		await numberInput.setValue('14')

		await wrapper.find('[data-test="add-book-confirm-btn"]').trigger('click')
		await wrapper.vm.$nextTick()

		expect(wrapper.emitted('update:selectedBooks')?.at(-1)).toEqual([[book1]])
		expect(wrapper.emitted('update:bookNumbers')?.at(-1)).toEqual([{ 7: '14' }])
		expect(wrapper.find('[data-test="add-book-dialog"]').exists()).toBe(false)

		// Reflect updated props and verify only the added book is listed
		await wrapper.setProps({ selectedBooks: [book1], bookNumbers: { 7: '14' } })
		expect(wrapper.find('[data-test="books-empty-state"]').exists()).toBe(false)
		expect(wrapper.find('[data-test="books-count-pill"]').text()).toBe('1')
		expect(wrapper.find('[data-test="book-row-7"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="book-row-8"]').exists()).toBe(false)
	})
})
