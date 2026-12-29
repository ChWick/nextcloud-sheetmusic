import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import BookMetaDialog from '../../../src/components/entities/BookMetaDialog.vue'
import type { Book } from '../../../src/types/song'

vi.mock('@nextcloud/l10n', () => ({
	translate: (_app: string, text: string) => text,
	getLanguage: () => 'en',
	isRTL: () => false,
}))

describe('BookMetaDialog.vue', () => {
	const book: Book = {
		id: 5,
		title: 'Real Book Vol. 1',
		publisher: 'Hal Leonard',
		edition: '6th Edition',
		editor: '',
		isbn: '978-0634060380',
	}

	it('hydrates existing book metadata, supports rename, and emits updated payload on save', async () => {
		const wrapper = mount(BookMetaDialog, {
			props: { open: true, book },
			global: { stubs: { teleport: true } },
		})

		expect(wrapper.find('[data-test="book-meta-dialog"]').exists()).toBe(true)
		await wrapper.find('[data-test="book-meta-title-input"]').setValue('The Real Book Vol. 1')
		await wrapper.find('[data-test="book-meta-editor-input"]').setValue('Hal Leonard Corp.')
		await wrapper.find('[data-test="book-meta-save-btn"]').trigger('click')

		expect(wrapper.emitted('save')?.[0][0]).toEqual({
			title: 'The Real Book Vol. 1',
			publisher: 'Hal Leonard',
			edition: '6th Edition',
			editor: 'Hal Leonard Corp.',
			isbn: '978-0634060380',
		})
	})

	it('omits title from payload when title is unchanged', async () => {
		const wrapper = mount(BookMetaDialog, {
			props: { open: true, book },
			global: { stubs: { teleport: true } },
		})

		await wrapper.find('[data-test="book-meta-edition-input"]').setValue('7th Edition')
		await wrapper.find('[data-test="book-meta-save-btn"]').trigger('click')

		expect(wrapper.emitted('save')?.[0][0]).toEqual({
			publisher: 'Hal Leonard',
			edition: '7th Edition',
			editor: '',
			isbn: '978-0634060380',
		})
	})

	it('supports create mode with suggested publisher from the song and clears song publisher when moved', async () => {
		const wrapper = mount(BookMetaDialog, {
			props: {
				open: true,
				book: { id: 0, title: 'The Real Book' },
				suggestedPublisher: 'Hal Leonard',
			},
			global: { stubs: { teleport: true } },
		})

		expect(wrapper.find('[data-test="book-meta-save-btn"]').text()).toContain('Create book')
		expect(wrapper.find('[data-test="book-meta-move-publisher-checkbox"]').exists()).toBe(true)

		await wrapper.find('[data-test="book-meta-edition-input"]').setValue('6th Edition')
		await wrapper.find('[data-test="book-meta-save-btn"]').trigger('click')

		expect(wrapper.emitted('save')?.[0][0]).toEqual({
			title: 'The Real Book',
			publisher: 'Hal Leonard',
			edition: '6th Edition',
			editor: '',
			isbn: '',
			clearSongPublisher: true,
		})
	})
})
