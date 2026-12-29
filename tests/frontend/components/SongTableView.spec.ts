import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import SongTableView from '../../../src/components/songs/SongTableView.vue'
import type { Song } from '../../../src/types/song'
import { buildSongGroupVisuals } from '../../../src/utils/song-group-visuals'
import { setTouchPrimaryForTest } from '../../../src/utils/touch-device'
import SongInlineEditableCell from '../../../src/components/songs/SongInlineEditableCell.vue'

vi.mock('@nextcloud/l10n', () => ({
	translate: (_app: string, text: string) => text,
	getLanguage: () => 'en',
	isRTL: () => false,
}))

describe('SongTableView.vue', () => {
	const songs: Song[] = [
		{
			id: 1,
			title: 'Symphony No. 5',
			composers: [{ id: 1, name: 'Beethoven' }],
			books: [{ id: 10, title: 'Classics Vol 1' }],
			works: [{ id: 100, name: 'Symphonies' }],
			artists: [{ id: 5, name: 'Berlin Phil' }],
			genres: [{ id: 7, name: 'Classical' }],
			keys: [{ id: 4, name: 'C Minor' }],
			tags: [{ id: 9, name: 'Main Choir' }],
		},
		{
			id: 2,
			title: 'Air on the G String',
			composers: [{ id: 2, name: 'Bach' }],
		},
	]

	it('renders table headers and rows with formatted metadata', () => {
		const wrapper = mount(SongTableView, {
			props: { songs },
		})

		expect(wrapper.text()).toContain('Title')
		expect(wrapper.text()).toContain('Composer')
		expect(wrapper.text()).toContain('Book')
		expect(wrapper.text()).toContain('Work')
		expect(wrapper.text()).toContain('Artist')
		expect(wrapper.text()).toContain('Genre')
		expect(wrapper.text()).toContain('Key')
		expect(wrapper.text()).toContain('Tag')

		expect(wrapper.text()).toContain('Symphony No. 5')
		expect(wrapper.text()).toContain('Beethoven')
		expect(wrapper.text()).toContain('Classics Vol 1')
		expect(wrapper.text()).toContain('Symphonies')
		expect(wrapper.text()).toContain('Berlin Phil')
		expect(wrapper.text()).toContain('Classical')
		expect(wrapper.text()).toContain('C Minor')
		expect(wrapper.text()).toContain('Main Choir')
	})

	it('emits view-song and edit-song events when buttons are clicked', async () => {
		const wrapper = mount(SongTableView, {
			props: { songs },
		})

		// Sorted by title asc: 'Air on the G String' (songs[1]) is first row
		const row = wrapper.findAll('tbody tr')[0]
		await row.trigger('click')
		expect(wrapper.emitted('view-song')).toBeUndefined()

		await row.find('[data-test="song-row-preview-button"]').trigger('click')
		expect(wrapper.emitted('preview-song')?.[0]).toEqual([songs[1]])

		await row.find('[data-test="song-row-open-button"]').trigger('click')
		expect(wrapper.emitted('view-song')?.[0]).toEqual([songs[1]])
	})

	it('sorts rows when column headers are clicked', async () => {
		const wrapper = mount(SongTableView, {
			props: { songs },
		})

		// Initially sorted by title asc: Air on the G String, Symphony No. 5
		const initialRows = wrapper.findAll('tbody tr')
		expect(initialRows[0].text()).toContain('Air on the G String')

		// Click Title header to toggle desc
		const titleHeader = wrapper.findAll('th').find((th) => th.text().includes('Title'))
		await titleHeader?.trigger('click')

		const toggledRows = wrapper.findAll('tbody tr')
		expect(toggledRows[0].text()).toContain('Symphony No. 5')
	})

	it('emits filter-entity when metadata chip is clicked and applies active class', async () => {
		const isFilteredMock = vi.fn((type: string, id: number) => type === 'composers' && id === 1)
		const wrapper = mount(SongTableView, {
			props: { songs, isFiltered: isFilteredMock },
		})

		const beethovenBtn = wrapper.findAll('button').find((btn) => btn.text() === 'Beethoven')
		const bachBtn = wrapper.findAll('button').find((btn) => btn.text() === 'Bach')

		expect(beethovenBtn?.classes().some((c) => c.includes('activeChip'))).toBe(true)
		expect(bachBtn?.classes().some((c) => c.includes('activeChip'))).toBe(false)

		await beethovenBtn?.trigger('click')
		expect(wrapper.emitted('filter-entity')?.[0]).toEqual(['composers', { id: 1, name: 'Beethoven' }])
	})

	it('supports inline editing of song title via inline edit button or double-click and emits inline-update-song', async () => {
		const wrapper = mount(SongTableView, {
			props: { songs },
		})

		// First row is Air on the G String (songs[1])
		const firstRow = wrapper.findAll('tbody tr')[0]
		const inlineBtn = firstRow.find('[data-test="inline-edit-title-btn"]')
		expect(inlineBtn.exists()).toBe(true)

		await inlineBtn.trigger('click')
		expect(wrapper.emitted('view-song')).toBeFalsy()

		const input = firstRow.find('[data-test="inline-edit-input"]')
		expect(input.exists()).toBe(true)
		expect((input.element as HTMLInputElement).value).toBe('Air on the G String')

		await input.setValue('Air on the G String (BWV 1068)')
		await input.trigger('keydown.enter')

		expect(wrapper.emitted('inline-update-song')?.[0]).toEqual([
			songs[1],
			{ title: 'Air on the G String (BWV 1068)' },
		])
		expect(firstRow.find('[data-test="inline-edit-input"]').exists()).toBe(false)
	})

	it('supports cancelling inline edit with Escape or cancel button without emitting inline-update-song', async () => {
		const wrapper = mount(SongTableView, {
			props: { songs },
		})

		const secondRow = wrapper.findAll('tbody tr')[1]
		const titleCell = secondRow.findAll('td')[1]
		await titleCell.trigger('dblclick')

		const input = secondRow.find('[data-test="inline-edit-input"]')
		expect(input.exists()).toBe(true)
		await input.setValue('Changed Title')
		await input.trigger('keydown.esc')

		expect(wrapper.emitted('inline-update-song')).toBeFalsy()
		expect(secondRow.find('[data-test="inline-edit-input"]').exists()).toBe(false)
	})

	it('supports inline editing of scalar fields such as opus and stars', async () => {
		const wrapper = mount(SongTableView, {
			props: { songs },
		})

		const firstRow = wrapper.findAll('tbody tr')[0]
		const opusBtn = firstRow.find('[data-test="inline-edit-opus-btn"]')
		await opusBtn.trigger('click')

		const opusInput = firstRow.find('[data-test="inline-edit-input"]')
		await opusInput.setValue('BWV 1068')
		const saveBtn = firstRow.find('[data-test="inline-edit-save"]')
		await saveBtn.trigger('click')

		expect(wrapper.emitted('inline-update-song')?.[0]).toEqual([
			songs[1],
			{ opus: 'BWV 1068' },
		])

		const starsBtn = firstRow.find('[data-test="inline-edit-stars-btn"]')
		await starsBtn.trigger('click')
		const starsSelect = firstRow.findComponent(NcSelect)
		expect(starsSelect.exists()).toBe(true)
		starsSelect.vm.$emit('update:modelValue', { value: 4, label: '4' })
		await wrapper.vm.$nextTick()

		expect(wrapper.emitted('inline-update-song')?.[1]).toEqual([
			songs[1],
			{ stars: 4 },
		])
	})

	it('supports inline editing of entity columns with proposals (composer, collection, book) and duration', async () => {
		const libraryComposers = [
			{ id: 1, name: 'Beethoven' },
			{ id: 2, name: 'Bach' },
			{ id: 3, name: 'Mozart' },
		]
		const libraryCollections = [
			{ id: 100, name: 'Symphonies' },
			{ id: 101, name: 'Concertos' },
		]
		const wrapper = mount(SongTableView, {
			props: {
				songs,
				composers: libraryComposers,
				works: libraryCollections,
			},
		})

		const firstRow = wrapper.findAll('tbody tr')[0]

		// Edit composer inline - should have proposals from props
		const composerBtn = firstRow.find('[data-test="inline-edit-composer-btn"]')
		expect(composerBtn.exists()).toBe(true)
		await composerBtn.trigger('click')

		const composerSelect = firstRow.findComponent({ name: 'NcSelect' })
		expect(composerSelect.exists()).toBe(true)
		expect(composerSelect.props('options')).toEqual(libraryComposers)

		// Add an existing composer (Mozart) and a new one (Vivaldi)
		const createComposer = composerSelect.props('createOption')
		const vivaldi = createComposer('Vivaldi')
		expect(vivaldi).toEqual({ name: 'Vivaldi' })

		// Existing composer resolves to option with ID
		const mozart = createComposer('Mozart')
		expect(mozart).toEqual({ id: 3, name: 'Mozart' })

		await composerSelect.vm.$emit('update:modelValue', [
			{ id: 2, name: 'Bach' },
			mozart,
			vivaldi,
		])

		const composerSaveBtn = firstRow.find('[data-test="inline-edit-save"]')
		await composerSaveBtn.trigger('click')

		expect(wrapper.emitted('inline-update-song')?.[0]).toEqual([
			songs[1],
			{
				composers: [
					{ id: 2, name: 'Bach' },
					{ id: 3, name: 'Mozart' },
					{ name: 'Vivaldi' },
				],
			},
		])

		// Edit work inline - proposals from props
		const collectionBtn = firstRow.find('[data-test="inline-edit-work-btn"]')
		expect(collectionBtn.exists()).toBe(true)
		await collectionBtn.trigger('click')

		const collectionSelect = firstRow.findComponent({ name: 'NcSelect' })
		expect(collectionSelect.exists()).toBe(true)
		expect(collectionSelect.props('options')).toEqual(libraryCollections)

		const createCollection = collectionSelect.props('createOption')
		const baroqueCol = createCollection('Baroque Gems')
		expect(baroqueCol).toEqual({ name: 'Baroque Gems' })

		await collectionSelect.vm.$emit('update:modelValue', [
			libraryCollections[1],
			baroqueCol,
		])

		const collectionSaveBtn = firstRow.find('[data-test="inline-edit-save"]')
		await collectionSaveBtn.trigger('click')

		expect(wrapper.emitted('inline-update-song')?.[1]).toEqual([
			songs[1],
			{
				works: [
					{ id: 101, name: 'Concertos' },
					{ name: 'Baroque Gems' },
				],
			},
		])

		// Edit book inline - fallback proposals gathered from songs
		const bookBtn = firstRow.find('[data-test="inline-edit-book-btn"]')
		await bookBtn.trigger('click')
		const bookSelect = firstRow.findComponent({ name: 'NcSelect' })
		expect(bookSelect.props('options')).toEqual([
			{ id: 10, title: 'Classics Vol 1' },
		])

		const createBookOption = bookSelect.props('createOption')
		const baroqueBook = createBookOption('Baroque Favorites')
		expect(baroqueBook).toEqual({ title: 'Baroque Favorites' })

		await bookSelect.vm.$emit('update:modelValue', [baroqueBook])
		const bookSaveBtn = firstRow.find('[data-test="inline-edit-save"]')
		await bookSaveBtn.trigger('click')

		expect(wrapper.emitted('inline-update-song')?.[2]).toEqual([
			songs[1],
			{ books: [{ title: 'Baroque Favorites' }] },
		])

		// Edit duration inline using DurationInput (hh:mm:ss -> seconds)
		const durationBtn = firstRow.find('[data-test="inline-edit-duration-btn"]')
		await durationBtn.trigger('click')
		await firstRow.find('[data-test="duration-hours"]').setValue('01')
		await firstRow.find('[data-test="duration-minutes"]').setValue('03')
		const secondsInput = firstRow.find('[data-test="duration-seconds"]')
		await secondsInput.setValue('15')
		await secondsInput.trigger('keydown.enter')

		expect(wrapper.emitted('inline-update-song')?.[3]).toEqual([
			songs[1],
			{ duration: 3795 },
		])
	})

	it('renders group accent bars, group badges, and keeps grouped songs adjacent when enabled', () => {
		const groupedSongs: Song[] = [
			{ id: 1, title: 'Alpha', clusterIds: ['g1'] },
			{ id: 2, title: 'Bravo' },
			{ id: 3, title: 'Charlie', clusterIds: ['g1'] },
		]
		const groupVisuals = buildSongGroupVisuals(groupedSongs)

		const wrapper = mount(SongTableView, {
			props: {
				songs: groupedSongs,
				groupVisuals,
				groupRelatedSongs: true,
			},
		})

		const rows = wrapper.findAll('tbody tr')
		expect(rows).toHaveLength(3)
		// Alpha and Charlie should be pulled adjacent before Bravo
		expect(rows[0].text()).toContain('Alpha')
		expect(rows[1].text()).toContain('Charlie')
		expect(rows[2].text()).toContain('Bravo')

		// Grouped rows render color accent bar & group pill; standalone row does not
		expect(rows[0].attributes('style')).toContain('inset 4px 0 0')
		expect(rows[0].find('[data-test="song-group-badge-g1"]').text()).toBe('2')
		expect(rows[1].find('[data-test="song-group-badge-g1"]').text()).toBe('2')
		expect(rows[2].attributes('style')).toBeUndefined()
		expect(rows[2].find('[data-test="song-group-badges"]').exists()).toBe(false)
	})

	it('preserves parent-provided order without re-sorting when preSorted is true', () => {
		const preOrderedSongs: Song[] = [
			{ id: 1, title: 'Zebra Song' },
			{ id: 2, title: 'Alpha Song' },
		]
		const wrapper = mount(SongTableView, {
			props: {
				songs: preOrderedSongs,
				sortKey: 'title',
				sortOrder: 'asc',
				preSorted: true,
			},
		})

		const rows = wrapper.findAll('tbody tr')
		expect(rows[0].text()).toContain('Zebra Song')
		expect(rows[1].text()).toContain('Alpha Song')
	})

	it('skips mounting SongInlineEditableCell on touch-primary devices while keeping filter chips clickable', async () => {
		setTouchPrimaryForTest(true)
		try {
			const wrapper = mount(SongTableView, {
				props: { songs },
			})

			expect(wrapper.findAllComponents(SongInlineEditableCell)).toHaveLength(0)

			// Composer chip still renders and emits filter-entity when tapped
			const bachBtn = wrapper.findAll('button').find((b) => b.text().trim() === 'Bach')
			expect(bachBtn).toBeDefined()
			await bachBtn!.trigger('click')
			expect(wrapper.emitted('filter-entity')?.[0]).toEqual(['composers', { id: 2, name: 'Bach' }])
		} finally {
			setTouchPrimaryForTest(false)
		}
	})

	it('displays work partNumber and inherits work opus/catalogNumber when song leaves them blank', () => {
		const wrapper = mount(SongTableView, {
			props: {
				songs: [
					{
						id: 50,
						title: 'Der Hölle Rache',
						composers: [{ id: 1, name: 'Mozart' }],
						works: [{ id: 10, name: 'Die Zauberflöte', opus: 'Op. 99', catalogNumber: 'K. 620', partNumber: 'Act II, No. 14' }],
						opus: '',
						catalogNumber: '',
					},
				],
				visibleColumns: ['title', 'work', 'opus', 'catalogNumber'],
			},
		})

		expect(wrapper.text()).toContain('Die Zauberflöte (Act II, No. 14)')
		expect(wrapper.text()).toContain('Op. 99')
		expect(wrapper.text()).toContain('K. 620')
	})
})
