import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import BookDetailsSidebar from '../../../src/components/entities/BookDetailsSidebar.vue'
import type { Book, Song } from '../../../src/types/song'

vi.mock('@nextcloud/l10n', () => ({
	translate: (_app: string, text: string, vars?: Record<string, string>) =>
		vars ? text.replace(/\{(\w+)\}/g, (_m, k) => vars[k] ?? '') : text,
	getLanguage: () => 'en',
	isRTL: () => false,
}))

const sidebarStub = {
	NcAppSidebar: {
		name: 'NcAppSidebar',
		props: ['name', 'subname'],
		emits: ['close'],
		template: '<aside class="nc-app-sidebar-stub"><h2>{{ name }}</h2><slot name="header" /><slot /></aside>',
	},
}

describe('BookDetailsSidebar.vue', () => {
	const choralvorspiele: Book = {
		id: 12,
		title: 'Choralvorspiele',
		publisher: 'Bärenreiter',
		edition: 'Band 1',
		editor: 'J. S. Bach',
		isbn: 'BA 1234',
	}

	const allSongs: Song[] = [
		{ id: 1, title: 'Nun komm, der Heiden Heiland', books: [{ id: 12, title: 'Choralvorspiele', songNumber: '10' }], files: [] },
		{ id: 2, title: 'Wachet auf', books: [{ id: 12, title: 'Choralvorspiele', songNumber: '2' }], files: [] },
		{ id: 3, title: 'Other Book Piece', books: [{ id: 99, title: 'Other', songNumber: '1' }], files: [] },
	]

	it('renders editable book fields in NcAppSidebar, lists songs sorted naturally by book number, and emits save', async () => {
		const wrapper = mount(BookDetailsSidebar, {
			props: {
				open: true,
				book: choralvorspiele,
				allSongs,
				currentSongId: 2,
				docked: true,
			},
			global: { stubs: sidebarStub },
		})

		expect(wrapper.find('[data-test="book-details-sidebar"]').exists()).toBe(true)
		expect(wrapper.text()).toContain('Choralvorspiele')

		// Songs list shows only songs linked to book 12, naturally sorted (#2 before #10) with Current badge on song 2
		const items = wrapper.findAll('[data-test="book-sidebar-songs-list"] li')
		expect(items).toHaveLength(2)
		expect(items[0].text()).toContain('#2')
		expect(items[0].text()).toContain('Wachet auf')
		expect(items[0].text()).toContain('Current')
		expect(items[1].text()).toContain('#10')
		expect(items[1].text()).toContain('Nun komm, der Heiden Heiland')

		// Edit publisher and edition, then submit
		await wrapper.find('[data-test="book-sidebar-publisher-input"]').setValue('Breitkopf & Härtel')
		await wrapper.find('[data-test="book-sidebar-edition-input"]').setValue('Band 2')
		await wrapper.find('form').trigger('submit.prevent')

		expect(wrapper.emitted('save')?.[0]).toEqual([{
			publisher: 'Breitkopf & Härtel',
			edition: 'Band 2',
			editor: 'J. S. Bach',
			isbn: 'BA 1234',
		}])
	})

	it('prefills suggestedPublisher and emits clearSongPublisher when creating a new book', async () => {
		const wrapper = mount(BookDetailsSidebar, {
			props: {
				open: true,
				book: { id: 0, title: 'New Binder' },
				suggestedPublisher: 'Schott',
				docked: false,
			},
			global: { stubs: sidebarStub },
		})

		expect((wrapper.find('[data-test="book-sidebar-publisher-input"]').element as HTMLInputElement).value).toBe('Schott')
		expect(wrapper.find('[data-test="book-sidebar-move-publisher-checkbox"]').exists()).toBe(true)

		await wrapper.find('form').trigger('submit.prevent')
		expect(wrapper.emitted('save')?.[0]).toEqual([{
			title: 'New Binder',
			publisher: 'Schott',
			edition: '',
			editor: '',
			isbn: '',
			clearSongPublisher: true,
		}])

		// Cancel emits close
		await wrapper.find('[data-test="book-sidebar-cancel-btn"]').trigger('click')
		expect(wrapper.emitted('close')).toHaveLength(1)

		// Convert button is hidden in create mode even when canConvert is true
		const createWithConvert = mount(BookDetailsSidebar, {
			props: {
				open: true,
				book: { id: 0, title: 'New Binder' },
				canConvert: true,
			},
			global: { stubs: sidebarStub },
		})
		expect(createWithConvert.find('[data-test="book-sidebar-convert-btn"]').exists()).toBe(false)
	})

	it('renders Convert to work action clickable even on work conflicts so the dialog can resolve them', async () => {
		const cleanWrapper = mount(BookDetailsSidebar, {
			props: {
				open: true,
				book: choralvorspiele,
				allSongs,
				canConvert: true,
			},
			global: { stubs: sidebarStub },
		})
		const cleanBtn = cleanWrapper.find('[data-test="book-sidebar-convert-btn"]')
		expect(cleanBtn.exists()).toBe(true)
		expect(cleanBtn.attributes('disabled')).toBeUndefined()
		await cleanBtn.trigger('click')
		expect(cleanWrapper.emitted('convert')).toHaveLength(1)

		// Still clickable when a linked song in allSongs already has a work, with informative tooltip
		const conflictingSongs: Song[] = [
			{
				id: 1,
				title: 'Wachet auf',
				books: [{ id: 12, title: 'Choralvorspiele', songNumber: '2' }],
				works: [{ id: 50, name: 'Schübler Chorales' }],
				files: [],
			},
		]
		const conflictSidebar = mount(BookDetailsSidebar, {
			props: {
				open: true,
				book: choralvorspiele,
				allSongs: conflictingSongs,
				canConvert: true,
			},
			global: { stubs: sidebarStub },
		})
		const conflictBtn = conflictSidebar.find('[data-test="book-sidebar-convert-btn"]')
		expect(conflictBtn.attributes('disabled')).toBeUndefined()
		expect(conflictBtn.text()).toContain('Convert to work')
		expect(conflictBtn.text()).not.toContain('already has a work')
		await conflictBtn.trigger('click')
		expect(conflictSidebar.emitted('convert')).toHaveLength(1)
	})
})
