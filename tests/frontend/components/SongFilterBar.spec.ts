import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import SongFilterBar from '../../../src/components/SongFilterBar.vue'

vi.mock('@nextcloud/l10n', () => ({
	translate: (_app: string, text: string, vars?: Record<string, unknown>) => {
		if (!vars) return text
		return Object.entries(vars).reduce(
			(acc, [key, val]) => acc.replace(`{${key}}`, String(val)),
			text,
		)
	},
	getLanguage: () => 'en',
	isRTL: () => false,
}))

async function expandFilters(wrapper: ReturnType<typeof mount>) {
	await wrapper.find('[data-test="toggle-more-filters"]').trigger('click')
}

describe('SongFilterBar.vue', () => {
	it('shows only the smart search field by default and expands structured filters on toggle', async () => {
		const wrapper = mount(SongFilterBar, {
			props: {
				composers: [{ id: 1, name: 'Bach' }],
				arrangers: [{ id: 2, name: 'Busoni' }],
			},
		})

		// Collapsed by default: only the smart search field is rendered, no NcSelect dropdowns
		expect(wrapper.findComponent({ name: 'NcTextField' }).exists()).toBe(true)
		expect(wrapper.findAllComponents({ name: 'NcSelect' })).toHaveLength(0)
		expect(wrapper.find('[data-test="advanced-filters-panel"]').exists()).toBe(false)

		const toggleBtn = wrapper.find('[data-test="toggle-more-filters"]')
		expect(toggleBtn.exists()).toBe(true)
		expect(toggleBtn.attributes('aria-expanded')).toBe('false')
		await toggleBtn.trigger('click')

		expect(toggleBtn.attributes('aria-expanded')).toBe('true')
		expect(wrapper.find('[data-test="advanced-filters-panel"]').exists()).toBe(true)
		const expandedSelects = wrapper.findAllComponents({ name: 'NcSelect' })
		expect(expandedSelects.some(s => s.props('inputLabel') === 'Composers')).toBe(true)
		expect(expandedSelects.some(s => s.props('inputLabel') === 'Arrangers')).toBe(true)
	})

	it('displays removable active filter chips and count badge when collapsed with active filters', async () => {
		const bach = { id: 1, name: 'Bach' }
		const organ = { id: 2, name: 'Organ' }
		const mockSub = { id: 10, libraryId: 1, name: 'Organ Repertoire', slug: 'organ', filters: { instrument: ['Organ'] } }

		const wrapper = mount(SongFilterBar, {
			props: {
				composers: [bach],
				voices: [organ],
				sublibraries: [mockSub],
				selectedComposers: [bach],
				selectedVoices: [organ],
				selectedSublibraries: [mockSub],
				withoutFiles: true,
			},
		})

		// Collapsed button displays active structured filter count
		expect(wrapper.find('[data-test="toggle-more-filters"]').text()).toContain('Filters (4)')

		// Active filter chips are visible and clickable to remove individual filters
		const chipsContainer = wrapper.find('[data-test="active-filter-chips"]')
		expect(chipsContainer.exists()).toBe(true)
		const chips = chipsContainer.findAll('button')
		expect(chips).toHaveLength(4)
		expect(chipsContainer.text()).toContain('Composer: Bach')
		expect(chipsContainer.text()).toContain('Voice: Organ')
		expect(chipsContainer.text()).toContain('Sub-Library: Organ Repertoire')
		expect(chipsContainer.text()).toContain('Without files')

		// Clicking the Composer chip emits update:selectedComposers with empty array
		const composerChip = chips.find(c => c.text().includes('Composer: Bach'))!
		await composerChip.trigger('click')
		expect(wrapper.emitted('update:selectedComposers')?.[0]).toEqual([[]])

		// Clicking the Without files chip emits update:withoutFiles = false
		const withoutFilesChip = chips.find(c => c.text().includes('Without files'))!
		await withoutFilesChip.trigger('click')
		expect(wrapper.emitted('update:withoutFiles')?.[0]).toEqual([false])

		// Expanding filters hides the summary chips (full dropdowns are visible instead)
		await expandFilters(wrapper)
		expect(wrapper.find('[data-test="active-filter-chips"]').exists()).toBe(false)

		// Toggle button aria-controls matches the expanded panel id
		const toggleBtn = wrapper.find('[data-test="toggle-more-filters"]')
		const panel = wrapper.find('[data-test="advanced-filters-panel"]')
		expect(toggleBtn.attributes('aria-controls')).toBe(panel.attributes('id'))
	})

	it('removes only the clicked entity when multiple entities are selected in the same category', async () => {
		const bach = { id: 1, name: 'Bach' }
		const mozart = { id: 2, name: 'Mozart' }

		const wrapper = mount(SongFilterBar, {
			props: {
				composers: [bach, mozart],
				selectedComposers: [bach, mozart],
			},
		})

		const bachChip = wrapper.findAll('[data-test="active-filter-chips"] button').find(c => c.text().includes('Composer: Bach'))!
		await bachChip.trigger('click')
		expect(wrapper.emitted('update:selectedComposers')?.[0]).toEqual([[mozart]])
	})

	it('clears only the search text immediately via trailing button or Escape without clearing structured filters', async () => {
		vi.useFakeTimers()
		try {
			const bach = { id: 1, name: 'Bach' }
			const wrapper = mount(SongFilterBar, {
				props: {
					searchTitle: '',
					composers: [bach],
					selectedComposers: [bach],
				},
			})

			const textField = wrapper.findComponent({ name: 'NcTextField' })
			expect(textField.props('showTrailingButton')).toBe(false)

			await textField.vm.$emit('update:modelValue', 'praludium')
			await wrapper.vm.$nextTick()
			expect(textField.props('showTrailingButton')).toBe(true)

			// Clicking trailing clear button cancels pending debounce and clears search text immediately
			await textField.vm.$emit('trailingButtonClick')
			expect(wrapper.emitted('update:searchTitle')).toEqual([['']])
			expect(wrapper.emitted('clear')).toBeUndefined()

			// Advancing timers after clear must not emit stale debounced text
			vi.advanceTimersByTime(300)
			expect(wrapper.emitted('update:searchTitle')).toEqual([['']])

			// Escape key inside the input also clears search text immediately
			await textField.vm.$emit('update:modelValue', 'bwv 846')
			await textField.find('input').trigger('keydown', { key: 'Escape' })
			expect(wrapper.emitted('update:searchTitle')).toEqual([[''], ['']])
			vi.advanceTimersByTime(300)
			expect(wrapper.emitted('update:searchTitle')).toEqual([[''], ['']])
		} finally {
			vi.useRealTimers()
		}
	})

	it('emits clear and cancels pending search debounce when Clear filters button is clicked', async () => {
		vi.useFakeTimers()
		try {
			const wrapper = mount(SongFilterBar, {
				props: { searchTitle: '' },
			})

			const textField = wrapper.findComponent({ name: 'NcTextField' })
			await textField.vm.$emit('update:modelValue', 'bach')
			await wrapper.vm.$nextTick()

			const clearBtn = wrapper.find('[data-test="clear-filters"]')
			expect(clearBtn.exists()).toBe(true)
			await clearBtn.trigger('click')

			expect(wrapper.emitted('clear')).toHaveLength(1)
			vi.advanceTimersByTime(300)
			expect(wrapper.emitted('update:searchTitle')).toBeUndefined()
		} finally {
			vi.useRealTimers()
		}
	})

	it('renders select dropdowns with keepOpen dynamically controlled by Control key', async () => {
		const wrapper = mount(SongFilterBar, {
			props: {
				composers: [{ id: 1, name: 'Bach' }],
			},
		})
		await expandFilters(wrapper)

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

	it('renders sub-library select dropdown when sublibraries are present and expanded', async () => {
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
		await expandFilters(wrapper)

		const selects = wrapper.findAllComponents({ name: 'NcSelect' })
		const subSelect = selects.find(s => s.props('inputLabel') === 'Sub-Libraries')
		expect(subSelect).toBeDefined()
		expect(subSelect!.props('options')).toEqual([mockSub])

		await subSelect!.vm.$emit('update:modelValue', [mockSub])
		expect(wrapper.emitted('update:selectedSublibraries')?.[0]).toEqual([[mockSub]])
	})

	it('does not render sub-library select dropdown when sublibraries list is empty', async () => {
		const wrapper = mount(SongFilterBar, {
			props: {
				sublibraries: [],
			},
		})
		await expandFilters(wrapper)

		const selects = wrapper.findAllComponents({ name: 'NcSelect' })
		const subSelect = selects.find(s => s.props('inputLabel') === 'Sub-Libraries')
		expect(subSelect).toBeUndefined()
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
		await expandFilters(wrapper)

		const getBooksOptions = () =>
			wrapper.findAllComponents({ name: 'NcSelect' }).find(s => s.props('inputLabel') === 'Books')?.props('options')

		const initialBooksOptions = getBooksOptions()
		await wrapper.setProps({ selectedComposers: [composers[0]] })
		expect(getBooksOptions()).toBe(initialBooksOptions)
	})

	it('debounces rapid search updates and flushes immediately when cleared', async () => {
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
		await expandFilters(wrapper)

		const composerSelect = wrapper.findAllComponents({ name: 'NcSelect' }).find(s => s.props('inputLabel') === 'Composers')!
		expect(composerSelect.props('filterable')).toBe(false)
		expect((composerSelect.props('options') as unknown[]).length).toBe(100)

		await composerSelect.vm.$emit('search', 'vivaldi')
		const narrowed = composerSelect.props('options') as Array<{ id: number; name: string }>
		expect(narrowed.map(c => c.name)).toEqual(['Antonio Vivaldi'])
	})

	it('preserves memoized options references for large lists when adding a second filter', async () => {
		const manyComposers = Array.from({ length: 220 }, (_, i) => ({
			id: i + 1,
			name: `Composer ${i + 1}`,
		}))
		const manyBooks = Array.from({ length: 200 }, (_, i) => ({
			id: i + 1,
			title: `Book ${i + 1}`,
		}))
		const voices = [{ id: 1, name: 'Soprano' }, { id: 2, name: 'Organ' }]

		const wrapper = mount(SongFilterBar, {
			props: {
				composers: manyComposers,
				books: manyBooks,
				voices,
				selectedComposers: [manyComposers[0]],
				selectedBooks: [],
				selectedVoices: [],
			},
		})
		await expandFilters(wrapper)

		const getSelect = (label: string) =>
			wrapper.findAllComponents({ name: 'NcSelect' }).find(s => s.props('inputLabel') === label)!

		const initialComposerOptions = getSelect('Composers').props('options')
		const initialBookOptions = getSelect('Books').props('options')

		// Add a second filter (voices) -> large list options for Composers and Books must keep exact identity
		await wrapper.setProps({ selectedVoices: [voices[1]] })
		expect(getSelect('Composers').props('options')).toBe(initialComposerOptions)
		expect(getSelect('Books').props('options')).toBe(initialBookOptions)

		// Typing in Books search must not recreate Composers options
		await getSelect('Books').vm.$emit('search', 'Book 199')
		expect(getSelect('Composers').props('options')).toBe(initialComposerOptions)

		// Every NcSelect receives the safe custom calculatePosition callback
		for (const select of wrapper.findAllComponents({ name: 'NcSelect' })) {
			expect(typeof select.props('calculatePosition')).toBe('function')
		}
	})

	it('throttles rapid dropdown search bursts on large lists and flushes clear immediately', async () => {
		vi.useFakeTimers()
		try {
			const manyComposers = Array.from({ length: 220 }, (_, i) => ({
				id: i + 1,
				name: i === 205 ? 'Antonio Vivaldi' : i === 206 ? 'Anton Bruckner' : `Composer ${i + 1}`,
			}))

			const wrapper = mount(SongFilterBar, {
				props: {
					composers: manyComposers,
					selectedComposers: [],
				},
			})
			await expandFilters(wrapper)

			const composerSelect = wrapper.findAllComponents({ name: 'NcSelect' }).find(s => s.props('inputLabel') === 'Composers')!

			// Leading edge fires immediately
			await composerSelect.vm.$emit('search', 'anton')
			expect((composerSelect.props('options') as Array<{ name: string }>).map(c => c.name)).toEqual([
				'Antonio Vivaldi',
				'Anton Bruckner',
			])

			// Rapid follow-up within throttle window is coalesced until 120ms elapses
			await composerSelect.vm.$emit('search', 'antonio')
			await composerSelect.vm.$emit('search', 'antonio v')
			expect((composerSelect.props('options') as Array<{ name: string }>).map(c => c.name)).toEqual([
				'Antonio Vivaldi',
				'Anton Bruckner',
			])

			vi.advanceTimersByTime(120)
			await wrapper.vm.$nextTick()
			expect((composerSelect.props('options') as Array<{ name: string }>).map(c => c.name)).toEqual([
				'Antonio Vivaldi',
			])

			// Clearing flushes immediately without waiting for throttle timer
			await composerSelect.vm.$emit('search', '')
			expect((composerSelect.props('options') as unknown[]).length).toBe(100)
		} finally {
			vi.useRealTimers()
		}
	})

	it('focuses smart search on / and Ctrl+K shortcuts, respecting editable targets, dialogs, and disableShortcut', () => {
		const wrapper = mount(SongFilterBar, {
			attachTo: document.body,
			props: { searchTitle: 'Bach' },
		})

		try {
			const input = wrapper.findComponent({ name: 'NcTextField' }).find('input').element as HTMLInputElement
			const focusSpy = vi.spyOn(input, 'focus')
			const selectSpy = vi.spyOn(input, 'select')

			// "/" from non-editable target focuses and selects existing text
			const slashEvent = new KeyboardEvent('keydown', { key: '/', cancelable: true })
			window.dispatchEvent(slashEvent)
			expect(slashEvent.defaultPrevented).toBe(true)
			expect(focusSpy).toHaveBeenCalledTimes(1)
			expect(selectSpy).toHaveBeenCalledTimes(1)

			// "/" dispatched from an editable input must NOT hijack focus
			const otherInput = document.createElement('input')
			document.body.appendChild(otherInput)
			try {
				const editableEvent = new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true })
				otherInput.dispatchEvent(editableEvent)
				expect(editableEvent.defaultPrevented).toBe(false)
				expect(focusSpy).toHaveBeenCalledTimes(1)
			} finally {
				otherInput.remove()
			}

			// Ctrl+K focuses search input
			const ctrlKEvent = new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, cancelable: true })
			window.dispatchEvent(ctrlKEvent)
			expect(ctrlKEvent.defaultPrevented).toBe(true)
			expect(focusSpy).toHaveBeenCalledTimes(2)

			// External open dialog blocks background filter bar shortcut
			const dialog = document.createElement('div')
			dialog.setAttribute('role', 'dialog')
			document.body.appendChild(dialog)
			try {
				const blockedEvent = new KeyboardEvent('keydown', { key: '/', cancelable: true })
				window.dispatchEvent(blockedEvent)
				expect(blockedEvent.defaultPrevented).toBe(false)
				expect(focusSpy).toHaveBeenCalledTimes(2)
			} finally {
				dialog.remove()
			}
		} finally {
			wrapper.unmount()
		}

		// When disableShortcut is true, neither / nor Ctrl+K focuses the input
		const disabledWrapper = mount(SongFilterBar, {
			attachTo: document.body,
			props: { disableShortcut: true },
		})
		try {
			const input = disabledWrapper.findComponent({ name: 'NcTextField' }).find('input').element as HTMLInputElement
			const focusSpy = vi.spyOn(input, 'focus')
			window.dispatchEvent(new KeyboardEvent('keydown', { key: '/', cancelable: true }))
			window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, cancelable: true }))
			expect(focusSpy).not.toHaveBeenCalled()
		} finally {
			disabledWrapper.unmount()
		}
	})
})
