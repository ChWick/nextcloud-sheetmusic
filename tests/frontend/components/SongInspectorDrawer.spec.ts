import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import axios from '@nextcloud/axios'
import SongInspectorDrawer from '../../../src/components/song-editor/SongInspectorDrawer.vue'
import type { Book, Composer, Song, Work } from '../../../src/types/song'

vi.mock('@nextcloud/axios', () => ({
	default: {
		post: vi.fn(),
	},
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
}))

vi.mock('@nextcloud/l10n', () => ({
	translate: (_app: string, text: string, vars?: Record<string, string>) =>
		vars ? text.replace(/\{(\w+)\}/g, (_m, k) => vars[k] ?? '') : text,
	getLanguage: () => 'en',
	isRTL: () => false,
}))

vi.mock('@nextcloud/dialogs', () => ({
	showSuccess: vi.fn(),
	showError: vi.fn(),
}))

describe('SongInspectorDrawer.vue', () => {
	const mozart: Composer = { id: 1, name: 'W. A. Mozart' }
	const opera: Work = { id: 10, name: 'Die Zauberflöte', catalogNumber: 'K. 620', composerIds: [1] }
	const book1: Book = { id: 20, title: 'Opera Arias Vol. 1', songNumber: '14' }
	const book2: Book = { id: 21, title: 'Mozart Anthology' }

	const songA: Song = {
		id: 5,
		title: 'Der Hölle Rache',
		composers: [mozart],
		works: [{ ...opera, partNumber: 'Act II, No. 14' }],
		books: [book1],
		files: [{ id: 100, path: '/Songs/aria.pdf' }],
		notes: [{ id: 1, note: 'Watch high F' }],
		bookmarks: [{ id: 2, songId: 5, name: 'Coloratura', pageNum: 2 }],
		midiCommands: [{ id: 'm1', label: 'Patch 1', type: 'pc', channel: 1, data1: 0, data2: 0, trigger: 'on_load' }],
	}

	const songB: Song = {
		id: 6,
		title: 'Dies Bildnis',
		composers: [mozart],
		works: [{ ...opera, partNumber: 'Act I, No. 3' }],
		books: [],
		files: [],
	}

	const stubs = {
		Teleport: true,
		SongVoiceFilesMatrix: { template: '<div data-test="voice-matrix-stub" />' },
		SongNotesBookmarksEditor: { template: '<div data-test="notes-editor-stub" />' },
		SongMidiCommandsEditor: { template: '<div data-test="midi-editor-stub" />' },
	}

	beforeEach(() => {
		vi.resetAllMocks()
	})

	it('renders tab count badges, preserves unsaved edits & active tab on same-song refresh, and re-hydrates when switching songs', async () => {
		const wrapper = mount(SongInspectorDrawer, {
			props: {
				open: true,
				song: songA,
				libraryId: 1,
				composers: [mozart],
				works: [opera],
				books: [book1, book2],
				canWrite: true,
			},
			global: { stubs },
		})

		// Tab count badges reflect files (1), notes+bookmarks (2), MIDI (1)
		expect(wrapper.find('[data-test="inspector-tab-files"]').text()).toContain('1')
		expect(wrapper.find('[data-test="inspector-tab-notes"]').text()).toContain('2')
		expect(wrapper.find('[data-test="inspector-tab-midi"]').text()).toContain('1')

		// Add unsaved book2 via SongMetadataFields and switch to Files tab
		const metaFields = wrapper.findComponent({ name: 'SongMetadataFields' })
		metaFields.vm.$emit('update:selectedBooks', [book1, book2])
		await wrapper.vm.$nextTick()
		expect(wrapper.find('[data-test="book-row-21"]').exists()).toBe(true)

		await wrapper.find('[data-test="inspector-tab-files"]').trigger('click')
		expect(wrapper.find('[data-test="voice-matrix-stub"]').exists()).toBe(true)

		// Refreshing props.song with a new object reference for the SAME song ID must NOT reset activeTab or drop book2
		await wrapper.setProps({
			song: { ...songA, books: [book1] },
		})
		await wrapper.vm.$nextTick()
		expect(wrapper.find('[data-test="voice-matrix-stub"]').exists()).toBe(true)

		await wrapper.find('[data-test="inspector-tab-info"]').trigger('click')
		expect(wrapper.find('[data-test="book-row-21"]').exists()).toBe(true)

		// Saving submits BOTH book1 and book2 plus workNumbers
		vi.mocked(axios.post).mockResolvedValueOnce({ data: { ocs: { data: { songs: [songA] } } } })
		await wrapper.find('[data-test="inspector-save-btn"]').trigger('click')
		await flushPromises()

		expect(axios.post).toHaveBeenCalledWith(
			'/ocs/v2.php/apps/sheetmusic/api/songs/5',
			expect.objectContaining({
				bookIds: [20, 21],
				workIds: [10],
				workNumbers: { 10: 'Act II, No. 14' },
			}),
		)

		// Switching to a different song ID re-hydrates cleanly
		await wrapper.setProps({ song: songB })
		await wrapper.vm.$nextTick()
		expect(wrapper.find('[data-test="book-row-21"]').exists()).toBe(false)
		expect((wrapper.find('#song-work-part-number-input').element as HTMLInputElement).value).toBe('Act I, No. 3')
	})
})
