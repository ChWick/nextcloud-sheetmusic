import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import SongFilterBar from '../../../src/components/SongFilterBar.vue'

vi.mock('@nextcloud/l10n', () => ({
	translate: (_app: string, text: string) => text,
	getLanguage: () => 'en',
	isRTL: () => false,
}))

describe('SongFilterBar.vue', () => {
	it('renders select dropdowns with keepOpen dynamically controlled by Control key', async () => {
		const wrapper = mount(SongFilterBar, {
			props: {
				composers: [{ id: 1, name: 'Bach' }],
			},
		})

		const composerSelect = wrapper.findComponent({ name: 'NcSelect' })
		expect(composerSelect.exists()).toBe(true)

		// Initially without Control, keepOpen should be false
		expect(composerSelect.props('keepOpen')).toBe(false)

		// Trigger keydown with Control
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Control', ctrlKey: true }))
		await wrapper.vm.$nextTick()
		expect(composerSelect.props('keepOpen')).toBe(true)

		// Trigger keyup
		window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Control', ctrlKey: false }))
		await wrapper.vm.$nextTick()
		expect(composerSelect.props('keepOpen')).toBe(false)
	})

	it('renders sub-library select dropdown when sublibraries are present', async () => {
		const mockSub = {
			id: 10,
			libraryId: 1,
			name: 'Organ Repertoire',
			slug: 'organ',
			filters: { instrument: ['Orgel'] },
		}

		const wrapper = mount(SongFilterBar, {
			props: {
				sublibraries: [mockSub],
				selectedSublibraries: [],
			},
		})

		const selects = wrapper.findAllComponents({ name: 'NcSelect' })
		const subSelect = selects.find(s => s.props('inputLabel') === 'Sub-Libraries')
		expect(subSelect).toBeDefined()
		expect(subSelect!.props('options')).toEqual([mockSub])

		await subSelect!.vm.$emit('update:modelValue', [mockSub])
		expect(wrapper.emitted('update:selectedSublibraries')?.[0]).toEqual([[mockSub]])
	})

	it('does not render sub-library select dropdown when sublibraries list is empty', () => {
		const wrapper = mount(SongFilterBar, {
			props: {
				sublibraries: [],
			},
		})

		const selects = wrapper.findAllComponents({ name: 'NcSelect' })
		const subSelect = selects.find(s => s.props('inputLabel') === 'Sub-Libraries')
		expect(subSelect).toBeUndefined()
	})

	it('hides secondary filters by default and toggles them with More filters button', async () => {
		const wrapper = mount(SongFilterBar, {
			props: {
				composers: [{ id: 1, name: 'Bach' }],
				arrangers: [{ id: 2, name: 'Busoni' }],
			},
		})

		const initialSelects = wrapper.findAllComponents({ name: 'NcSelect' })
		expect(initialSelects.some(s => s.props('inputLabel') === 'Composers')).toBe(true)
		expect(initialSelects.some(s => s.props('inputLabel') === 'Arrangers')).toBe(false)

		const toggleBtn = wrapper.find('[data-test="toggle-more-filters"]')
		expect(toggleBtn.exists()).toBe(true)
		await toggleBtn.trigger('click')

		const expandedSelects = wrapper.findAllComponents({ name: 'NcSelect' })
		expect(expandedSelects.some(s => s.props('inputLabel') === 'Arrangers')).toBe(true)
	})

	it('preserves options array references for unchanged dropdowns when another filter changes', async () => {
		const composers = [{ id: 1, name: 'Bach' }, { id: 2, name: 'Mozart' }]
		const books = [{ id: 10, title: 'Real Book' }]
		const wrapper = mount(SongFilterBar, {
			props: {
				composers,
				books,
				selectedComposers: [],
				selectedBooks: [],
			},
		})

		const getBooksOptions = () =>
			wrapper.findAllComponents({ name: 'NcSelect' }).find(s => s.props('inputLabel') === 'Books')?.props('options')

		const initialBooksOptions = getBooksOptions()
		await wrapper.setProps({ selectedComposers: [composers[0]] })
		expect(getBooksOptions()).toBe(initialBooksOptions)
	})

	it('debounces rapid title search updates and flushes immediately when cleared', async () => {
		vi.useFakeTimers()
		try {
			const wrapper = mount(SongFilterBar, {
				props: { searchTitle: '' },
			})

			const textField = wrapper.findComponent({ name: 'NcTextField' })
			await textField.vm.$emit('update:modelValue', 'b')
			await textField.vm.$emit('update:modelValue', 'ba')
			await textField.vm.$emit('update:modelValue', 'bach')

			expect(wrapper.emitted('update:searchTitle')).toBeUndefined()

			vi.advanceTimersByTime(180)
			expect(wrapper.emitted('update:searchTitle')).toEqual([['bach']])

			// Clearing emits immediately without waiting for debounce
			await textField.vm.$emit('update:modelValue', '')
			expect(wrapper.emitted('update:searchTitle')).toEqual([['bach'], ['']])
		} finally {
			vi.useRealTimers()
		}
	})

	it('caps rendered options for large entity lists and filters via search event', async () => {
		const manyComposers = Array.from({ length: 220 }, (_, i) => ({
			id: i + 1,
			name: i === 205 ? 'Antonio Vivaldi' : `Composer ${i + 1}`,
		}))

		const wrapper = mount(SongFilterBar, {
			props: {
				composers: manyComposers,
				selectedComposers: [],
			},
		})

		const composerSelect = wrapper.findAllComponents({ name: 'NcSelect' }).find(s => s.props('inputLabel') === 'Composers')!
		expect(composerSelect.props('filterable')).toBe(false)
		expect((composerSelect.props('options') as unknown[]).length).toBe(100)

		await composerSelect.vm.$emit('search', 'vivaldi')
		const narrowed = composerSelect.props('options') as Array<{ id: number; name: string }>
		expect(narrowed.map(c => c.name)).toEqual(['Antonio Vivaldi'])
	})
})
