import { describe, expect, it, vi, beforeEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import SongBookmarksDialog from '../../../src/components/song-viewer/SongBookmarksDialog.vue'
import type { LibraryData, Song, Voice } from '../../../src/types/song'
import { apiPost } from '../../../src/api/client'
import { fetchCachedBinaryFile } from '../../../src/utils/file-binary'
import { loadPdfJsDocument } from '../../../src/utils/pdfjs'

vi.mock('../../../src/api/client', () => ({
	apiPost: vi.fn(),
}))

vi.mock('../../../src/utils/file-binary', () => ({
	fetchCachedBinaryFile: vi.fn(),
}))

vi.mock('../../../src/utils/pdfjs', async (importOriginal) => {
	const actual = await importOriginal<typeof import('../../../src/utils/pdfjs')>()
	return {
		...actual,
		loadPdfJsDocument: vi.fn(),
		destroyPdfJsDocument: vi.fn(async () => {}),
		cleanupPdfJsPage: vi.fn(),
		releaseCanvas: vi.fn(),
	}
})

vi.mock('@nextcloud/dialogs', () => ({
	showSuccess: vi.fn(),
	showError: vi.fn(),
}))

describe('SongBookmarksDialog.vue', () => {
	const voices: Voice[] = [
		{ id: 1, name: 'Violin 1' },
		{ id: 2, name: 'Cello' },
	]

	const mockSong: Song = {
		id: 10,
		title: 'Eine kleine Nachtmusik',
		composers: [{ id: 5, name: 'Mozart' }],
		books: [],
		collections: [],
		artists: [],
		files: [
			{ id: 101, path: '/Songs/Mozart/Violin 1.pdf', category: 'score', pageCount: 6, voiceIds: [1] },
			{ id: 102, path: '/Songs/Mozart/Cello.pdf', category: 'score', pageCount: 6, voiceIds: [2] },
		],
		bookmarks: [
			{
				id: 201,
				name: 'I. Allegro',
				pageNum: 1,
				endPage: 2,
				filePages: {
					'101': { pageNum: 1, endPage: 2 },
					'102': { pageNum: 1, endPage: 2 },
				},
			},
			{
				id: 202,
				name: 'II. Romanze',
				pageNum: 3,
				endPage: 4,
				filePages: {
					'101': { pageNum: 3, endPage: 4 },
				},
			},
		],
	}

	const globalOptions = {
		stubs: {
			Teleport: true,
			NcButton: {
				template: '<button :disabled="disabled" @click="$emit(\'click\', $event)"><slot /><slot name="icon" /></button>',
				props: ['disabled', 'variant', 'size'],
				emits: ['click'],
			},
			NcLoadingIcon: {
				template: '<div class="nc-loading-stub" />',
			},
			SongPdfPageGrid: {
				name: 'SongPdfPageGrid',
				props: ['totalPages', 'activeMode', 'selectedPages', 'getPageBookmarksSummary'],
				emits: ['card-click', 'card-range-select', 'zoom-page', 'set-container-ref'],
				template: `
					<div data-test="mock-pdf-grid" :data-total-pages="totalPages">
						<div v-for="p in totalPages" :key="p">
							<button
								type="button"
								:data-test="'mock-page-' + p"
								:data-selected="selectedPages.includes(p) ? 'true' : 'false'"
								@click="$emit('card-click', p)"
								@contextmenu.prevent="$emit('card-range-select', p)">
								Page {{ p }}
							</button>
							<button
								type="button"
								:data-test="'mock-zoom-' + p"
								@click="$emit('zoom-page', p)">
								Zoom {{ p }}
							</button>
						</div>
					</div>
				`,
			},
			SongPageOrderZoomModal: {
				name: 'SongPageOrderZoomModal',
				props: ['open', 'pageNum', 'totalPages', 'highResUrl', 'thumbnailUrl', 'isLoadingHighRes', 'showAppendAction'],
				emits: ['update:open', 'prev', 'next'],
				template: '<div v-if="open" data-test="mock-zoom-modal" :data-page="pageNum" />',
			},
		},
	}

	beforeEach(() => {
		vi.clearAllMocks()
		vi.mocked(fetchCachedBinaryFile).mockResolvedValue(new Uint8Array([0x25, 0x50, 0x44, 0x46]))
		vi.mocked(loadPdfJsDocument).mockResolvedValue({
			numPages: 6,
			getPage: vi.fn(),
			destroy: vi.fn(async () => {}),
		})
	})

	async function settle() {
		await flushPromises()
		await nextTick()
		await flushPromises()
		await nextTick()
	}

	it('colors complete voices green (data-complete=true) and incomplete voices as incomplete', async () => {
		const wrapper = mount(SongBookmarksDialog, {
			props: {
				open: true,
				song: mockSong,
				libraryId: 3,
				voices,
				initialFileId: 102,
			},
			global: globalOptions,
		})
		await settle()

		const partSelect = wrapper.findComponent({ name: 'NcSelect' })
		expect(partSelect.exists()).toBe(true)
		const options = partSelect.props('options') as Array<{ id: number; label: string; mapped: number; total: number; isComplete: boolean }>
		// Sorted alphabetically: Cello before Violin 1
		expect(options.map((o) => o.label)).toEqual(['Cello', 'Violin 1'])
		expect(options[0]).toMatchObject({ id: 102, mapped: 1, total: 2, isComplete: false })
		expect(options[1]).toMatchObject({ id: 101, mapped: 2, total: 2, isComplete: true })

		// Initial fileId 102 (Cello) is loaded and rendered
		expect(wrapper.find('[data-test="mock-pdf-grid"]').attributes('data-total-pages')).toBe('6')
	})

	it('assigns bookmark pages by clicking rendered PDF pages and turns the voice green', async () => {
		const wrapper = mount(SongBookmarksDialog, {
			props: {
				open: true,
				song: mockSong,
				libraryId: 3,
				voices,
				initialFileId: 102,
			},
			global: globalOptions,
		})
		await settle()

		// Select the unmapped bookmark "II. Romanze" (index 1)
		await wrapper.find('[data-test="bm-dialog-bookmark-1"]').trigger('click')
		expect(wrapper.find('[data-test="bm-dialog-unmapped-1"]').exists()).toBe(true)

		// Click page 3 in the PDF grid to set Start = 3, End = 3
		await wrapper.find('[data-test="mock-page-3"]').trigger('click')
		await nextTick()

		// Shift+click (simulated via card-range-select) on page 5 to set End = 5
		await wrapper.find('[data-test="mock-page-5"]').trigger('contextmenu')
		await nextTick()

		const partSelect = wrapper.findComponent({ name: 'NcSelect' })
		const options = partSelect.props('options') as Array<{ id: number; mapped: number; total: number; isComplete: boolean }>
		const celloOpt = options.find((o) => o.id === 102)
		expect(celloOpt).toMatchObject({ mapped: 2, total: 2, isComplete: true })
		expect(wrapper.find('[data-test="bm-dialog-unmapped-1"]').exists()).toBe(false)
		expect((wrapper.find('[data-test="bm-dialog-start-1"]').element as HTMLInputElement).value).toBe('3')
		expect((wrapper.find('[data-test="bm-dialog-end-1"]').element as HTMLInputElement).value).toBe('5')
	})

	it('adds a new bookmark, maps it on a page, and saves via POST /api/songs/{id}', async () => {
		const updatedLibrary: LibraryData = {
			songs: [mockSong],
			composers: [],
			books: [],
			collections: [],
			artists: [],
			voices,
		} as LibraryData

		vi.mocked(apiPost).mockResolvedValue({
			data: { ocs: { data: updatedLibrary } },
		} as any)

		const wrapper = mount(SongBookmarksDialog, {
			props: {
				open: true,
				song: mockSong,
				libraryId: 3,
				voices,
				initialFileId: 101,
			},
			global: globalOptions,
		})
		await settle()

		await wrapper.find('[data-test="bm-dialog-add"]').trigger('click')
		await nextTick()

		await wrapper.find('[data-test="bm-dialog-name-2"]').setValue('III. Menuetto')
		await wrapper.find('[data-test="mock-page-5"]').trigger('click')
		await nextTick()

		await wrapper.find('[data-test="bm-dialog-save"]').trigger('click')
		await settle()

		expect(apiPost).toHaveBeenCalledTimes(1)
		const [url, payload] = vi.mocked(apiPost).mock.calls[0] as [string, any]
		expect(url).toBe('/api/songs/10')
		expect(payload.bookmarks).toHaveLength(3)
		expect(payload.bookmarks[2]).toEqual(expect.objectContaining({
			name: 'III. Menuetto',
			pageNum: 5,
			endPage: 5,
			filePages: {
				'101': { pageNum: 5, endPage: 5 },
			},
		}))
		expect(wrapper.emitted('updated')?.[0]?.[0]).toEqual(updatedLibrary)
		expect(wrapper.emitted('close')).toBeTruthy()
	})

	it('opens the page zoom lightbox when zoom-page is emitted from the PDF grid', async () => {
		const wrapper = mount(SongBookmarksDialog, {
			props: {
				open: true,
				song: mockSong,
				libraryId: 3,
				voices,
				initialFileId: 101,
			},
			global: globalOptions,
		})
		await settle()

		expect(wrapper.find('[data-test="mock-zoom-modal"]').exists()).toBe(false)
		await wrapper.find('[data-test="mock-zoom-4"]').trigger('click')
		await nextTick()

		const zoomModal = wrapper.find('[data-test="mock-zoom-modal"]')
		expect(zoomModal.exists()).toBe(true)
		expect(zoomModal.attributes('data-page')).toBe('4')
	})
})
