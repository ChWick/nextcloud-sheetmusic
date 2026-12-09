import type { Song } from '../../../src/types/song'

import axios from '@nextcloud/axios'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import SongViewer from '../../../src/components/SongViewer.vue'

vi.mock('@nextcloud/axios', () => ({
	default: {
		get: vi.fn(),
		post: vi.fn(),
	},
}))

vi.mock('@nextcloud/router', () => ({
	generateFilePath: vi.fn((_app: string, _type: string, path: string) => `/apps-extra/sheetmusic/js/${path}`),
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

vi.mock('@nextcloud/l10n', async (importOriginal) => {
	const actual = await importOriginal<typeof import('@nextcloud/l10n')>()
	return {
		...actual,
		translate: vi.fn((_app: string, text: string, vars?: Record<string, any>) => {
			if (!vars) return text
			let res = text
			for (const [k, v] of Object.entries(vars)) {
				res = res.replace(`{${k}}`, String(v))
			}
			return res
		}),
		getLanguage: vi.fn(() => 'en'),
		isRTL: vi.fn(() => false),
	}
})

vi.mock('@nextcloud/dialogs', () => ({
	FilePickerClosed: class FilePickerClosed extends Error {},
	getFilePickerBuilder: vi.fn(),
	showError: vi.fn(),
	showSuccess: vi.fn(),
}))

vi.mock('pdfjs-dist', () => ({
	getDocument: vi.fn(() => ({ promise: Promise.resolve({ numPages: 1 }) })),
	GlobalWorkerOptions: { workerSrc: '' },
}))

vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({ default: '' }))

const mockSong: Song = {
	id: 42,
	title: 'Test Sonata',
	composers: [{ id: 1, name: 'J.S. Bach' }],
	books: [],
	collections: [],
	artists: [],
	files: [{ id: 100, path: '/dav/files/admin/Noten/TestSonata.pdf', category: 'score', voiceIds: [] }],
}

const globalStubs = {
	global: {
		stubs: {
			NcButton: {
				template: '<button :disabled="disabled" :type="type" :title="title" :aria-label="ariaLabel"><slot /><slot name="icon" /></button>',
				props: ['disabled', 'type', 'variant', 'title', 'ariaLabel', 'size'],
			},
			NcActions: {
				template: '<div class="nc-actions-stub"><slot /></div>',
				props: ['ariaLabel'],
			},
			NcActionButton: {
				template: '<button type="button" class="nc-action-btn-stub" @click="$emit(\'click\', $event)"><slot /><slot name="icon" /></button>',
				props: ['closeAfterClick'],
				emits: ['click'],
			},
			NcActionCaption: {
				template: '<div class="nc-action-caption-stub">{{ name }}</div>',
				props: ['name'],
			},
			NcActionSeparator: {
				template: '<hr class="nc-action-separator-stub" />',
			},
			NcLoadingIcon: {
				template: '<div class="nc-loading-stub"></div>',
			},
			NcDialog: {
				template: '<div class="nc-dialog-stub"><slot /></div>',
			},
			SongEditor: {
				template: '<div class="song-editor-stub"><button class="cancel-btn" @click="$emit(\'cancel\')">Cancel</button><button class="save-btn" @click="$emit(\'saved\', {}, 42)">Save</button></div>',
				props: ['song', 'libraryId', 'composers', 'books', 'collections', 'artists'],
				emits: ['cancel', 'saved', 'updated'],
			},
			SongInspectorDrawer: {
				name: 'SongInspectorDrawer',
				props: ['open', 'song', 'libraryId', 'initialTab'],
				emits: ['close', 'updated'],
				template: '<div v-if="open" data-test="song-inspector-drawer-stub"><button data-test="close-inspector" @click="$emit(\'close\')" /></div>',
			},
			SongBookmarksDialog: {
				name: 'SongBookmarksDialog',
				props: ['open', 'song', 'libraryId', 'voices', 'initialFileId', 'canWrite'],
				emits: ['close', 'updated'],
				template: '<div v-if="open" data-test="song-bookmarks-dialog-stub"><button data-test="close-bookmarks-dialog" @click="$emit(\'close\')" /></div>',
			},
		},
	},
}

async function settle() {
	await flushPromises()
	await nextTick()
	await flushPromises()
	await nextTick()
}

describe('SongViewer.vue (SongView Hub)', () => {
	beforeEach(() => {
		vi.clearAllMocks()
		window.localStorage.clear()
		vi.mocked(axios.get).mockResolvedValue({ data: { ocs: { data: [] } } })
	})

	it('renders the 2-column SongView Hub with SongVoiceFilesMatrix and file-level Play, Learn, and actions menu', async () => {
		const wrapper = mount(SongViewer, {
			props: { song: mockSong, libraryId: 1 },
			...globalStubs,
		})
		await settle()

		expect(wrapper.find('[data-test="song-hub-dashboard"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="song-voice-files-matrix"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="play-song-button"]').exists()).toBe(false)
		expect(wrapper.find('[data-test="my-voice-selector"]').exists()).toBe(false)
		expect(wrapper.find('[data-test="play-score-file-100"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="practice-score-file-100"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="file-actions-menu-100"]').exists()).toBe(true)
		expect(wrapper.text()).toContain('Test Sonata')
		expect(wrapper.text()).toContain('TestSonata.pdf')
	})

	it('switches into SongEditor on Edit Song click and returns on cancel or save', async () => {
		const wrapper = mount(SongViewer, {
			props: { song: mockSong, libraryId: 1, canWrite: true },
			...globalStubs,
		})
		await settle()

		await wrapper.find('[data-test="song-hub-edit-button"]').trigger('click')
		expect(wrapper.find('.song-editor-stub').exists()).toBe(true)

		await wrapper.find('.cancel-btn').trigger('click')
		expect(wrapper.find('.song-editor-stub').exists()).toBe(false)
		expect(wrapper.find('[data-test="song-hub-dashboard"]').exists()).toBe(true)

		await wrapper.find('[data-test="song-hub-edit-button"]').trigger('click')
		await wrapper.find('.save-btn').trigger('click')
		expect(wrapper.emitted('saved')).toBeTruthy()
		expect(wrapper.find('.song-editor-stub').exists()).toBe(false)
	})

	it('renders voice-grouped files, global files, and inline PlayerPlaybackBar when audio/MIDI files exist', async () => {
		const multiModalSong: Song = {
			...mockSong,
			voices: [{ id: 2, name: 'Alto' }],
			files: [
				{ id: 101, path: '/Songs/Sonata/alto.pdf', category: 'score', voiceIds: [2] },
				{ id: 102, path: '/Songs/Sonata/score.sib', category: 'source', voiceIds: [] },
				{ id: 103, path: '/Songs/Sonata/karaoke.mp3', category: 'audio', audioRole: 'backing', voiceIds: [] },
			],
		}

		const wrapper = mount(SongViewer, {
			props: {
				song: multiModalSong,
				voices: [{ id: 2, name: 'Alto' }],
				libraryId: 1,
			},
			...globalStubs,
		})
		await settle()

		expect(wrapper.find('[data-test="voices-parts-section"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="global-files-section"]').text()).toContain('score.sib')
		expect(wrapper.find('[data-test="global-files-section"]').text()).toContain('karaoke.mp3')
		expect(wrapper.find('[data-test="voice-group-2"]').text()).toContain('Alto')
		expect(wrapper.find('[data-test="voice-group-2"]').text()).toContain('alto.pdf')
		expect(wrapper.find('[data-test="player-playback-bar"]').exists()).toBe(false)

		await wrapper.find('[data-test="play-audio-file-103"]').trigger('click')
		await nextTick()
		expect(wrapper.find('[data-test="player-playback-bar"]').exists()).toBe(true)
	})

	it('re-fetches annotations with updated fileId when switching selected file', async () => {
		const multiFileSong: Song = {
			...mockSong,
			files: [
				{ id: 101, fileId: 1701, path: '/dav/files/admin/Noten/Movement1.pdf', category: 'score' },
				{ id: 102, fileId: 1702, path: '/dav/files/admin/Noten/Movement2.pdf', category: 'score' },
			],
		}

		const wrapper = mount(SongViewer, {
			props: { song: multiFileSong, libraryId: 1 },
			...globalStubs,
		})
		await settle()

		let annCalls = vi.mocked(axios.get).mock.calls.filter((c) =>
			typeof c[0] === 'string' && c[0].includes('/annotations'),
		)
		expect(annCalls.some((c) => c[1]?.params?.fileId === 1701)).toBe(true)

		await (wrapper.vm as any).selectFile('102')
		await settle()

		annCalls = vi.mocked(axios.get).mock.calls.filter((c) =>
			typeof c[0] === 'string' && c[0].includes('/annotations'),
		)
		expect(annCalls.some((c) => c[1]?.params?.fileId === 1702)).toBe(true)
	})

	it('opens unified ScorePlayer (SetlistPerformanceViewer) with selected file and opens SongInspectorDrawer without closing player', async () => {
		const multiFileSong: Song = {
			...mockSong,
			files: [
				{ id: 101, path: '/dav/files/admin/Noten/Part1.pdf', category: 'score' },
				{ id: 102, path: '/dav/files/admin/Noten/Part2.pdf', category: 'score' },
			],
		}

		const wrapper = mount(SongViewer, {
			props: { song: multiFileSong, libraryId: 7, canWrite: true },
			global: {
				stubs: {
					...globalStubs.global.stubs,
					SetlistPerformanceViewer: {
						name: 'SetlistPerformanceViewer',
						props: ['items', 'songs', 'libraryId', 'preferredFileId', 'initialAnnotations'],
						emits: ['close', 'open-inspector'],
						template: '<div data-test="performance-viewer-stub"><button data-test="open-inspector-btn" @click="$emit(\'open-inspector\', songs[0])" /></div>',
					},
				},
			},
		})

		await settle()
		await (wrapper.vm as any).selectFile('102')
		await nextTick()

		const playBtn = wrapper.find('[data-test="play-score-file-102"]')
		expect(playBtn.exists()).toBe(true)
		await playBtn.trigger('click')
		await nextTick()

		const perfViewer = wrapper.findComponent({ name: 'SetlistPerformanceViewer' })
		expect(perfViewer.exists()).toBe(true)
		expect(perfViewer.props('libraryId')).toBe(7)
		expect(perfViewer.props('preferredFileId')).toBe(102)
		expect(perfViewer.props('initialAnnotations')).toEqual([])
		expect(perfViewer.props('songs')).toEqual([multiFileSong])
		expect(perfViewer.props('items')).toEqual([
			expect.objectContaining({ songId: 42, songTitle: 'Test Sonata', pageNum: 1 }),
		])

		// Opening SongInspectorDrawer keeps ScorePlayer open
		await wrapper.find('[data-test="open-inspector-btn"]').trigger('click')
		expect(wrapper.find('[data-test="song-inspector-drawer-stub"]').exists()).toBe(true)
		expect(wrapper.findComponent({ name: 'SetlistPerformanceViewer' }).exists()).toBe(true)

		perfViewer.vm.$emit('close')
		await nextTick()
		expect(wrapper.findComponent({ name: 'SetlistPerformanceViewer' }).exists()).toBe(false)
	})

	it('shows loading state instead of no-files notice when song is not yet loaded', async () => {
		const wrapper = mount(SongViewer, {
			props: { song: null, libraryId: 1 },
			...globalStubs,
		})
		await nextTick()

		expect(wrapper.find('[data-test="song-viewer-loading"]').exists()).toBe(true)
		expect(wrapper.text()).toContain('Loading song…')
		expect(wrapper.text()).not.toContain('No files attached to this song.')
	})

	it('shows empty files notice when song has no files', async () => {
		const wrapper = mount(SongViewer, {
			props: { song: { ...mockSong, files: [] }, libraryId: 1 },
			...globalStubs,
		})
		await settle()

		expect(wrapper.find('[data-test="song-no-files-notice"]').text()).toContain('No files attached to this song.')
	})

	it('omits hero My Voice / Play controls and omits duplicate Edit Song CTA when hideHeader is true', async () => {
		const voicedSong: Song = {
			...mockSong,
			voices: [{ id: 2, name: 'Alto' }],
			files: [
				{ id: 101, path: '/Songs/Sonata/alto.pdf', category: 'score', voiceIds: [2] },
				{ id: 102, path: '/Songs/Sonata/full.pdf', category: 'score', voiceIds: [] },
			],
		}

		const wrapper = mount(SongViewer, {
			props: {
				song: voicedSong,
				voices: [{ id: 2, name: 'Alto' }],
				libraryId: 7,
				hideHeader: true,
				canWrite: true,
			},
			...globalStubs,
		})
		await settle()

		// Edit button now lives in the Metadata card (no duplicate in header)
		expect(wrapper.find('[data-test="hub-metadata-card"] [data-test="song-hub-edit-button"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="my-voice-selector"]').exists()).toBe(false)
		expect(wrapper.find('[data-test="play-song-button"]').exists()).toBe(false)
		expect(wrapper.find('[data-test="play-score-file-101"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="play-score-file-102"]').exists()).toBe(true)
	})

	it('resolves hub bookmarks per selected voice/file and shows unmapped dash', async () => {
		const voicedSong: Song = {
			...mockSong,
			voices: [{ id: 1, name: 'Full Score' }, { id: 2, name: 'Alto' }],
			files: [
				{ id: 101, path: '/Songs/Sonata/full.pdf', category: 'score', voiceIds: [1] },
				{ id: 102, path: '/Songs/Sonata/alto.pdf', category: 'score', voiceIds: [2] },
			],
			bookmarks: [
				{
					id: 50,
					name: 'II. Andante',
					pageNum: 5,
					filePages: { '101': { pageNum: 5, endPage: 8 } },
				},
			],
		}

		const wrapper = mount(SongViewer, {
			props: {
				song: voicedSong,
				voices: [{ id: 1, name: 'Full Score' }, { id: 2, name: 'Alto' }],
				libraryId: 8,
			},
			...globalStubs,
		})
		await settle()

		// Hub Bookmarks card lists each bookmark as a voice-selector dropdown without page chips
		const hubCardText = wrapper.find('[data-test="hub-bookmarks-card"]').text()
		expect(hubCardText).not.toContain('pp. 5–8')
		expect(hubCardText).toContain('Full Score · full.pdf')
		expect(hubCardText).toContain('Alto · alto.pdf')

		// Per-PDF bookmark dropdown (via file actions menu) shows resolved pages, jumps to bookmark page, or opens Edit bookmarks
		await wrapper.find('[data-test="bookmarks-menu-file-101"]').trigger('click')
		await new Promise((resolve) => setTimeout(resolve, 0))
		await nextTick()
		expect(wrapper.find('[data-test="bookmarks-popover-file-101"]').text()).toContain('II. Andante')
		expect(wrapper.find('[data-test="bookmarks-popover-file-101"]').text()).toContain('pp. 5–8')

		await wrapper.find('[data-test="bookmarks-menu-file-102"]').trigger('click')
		await new Promise((resolve) => setTimeout(resolve, 0))
		await nextTick()
		expect(wrapper.find('[data-test="bookmarks-popover-file-102"]').text()).toContain('—')
		await wrapper.find('[data-test="edit-bookmarks-file-102"]').trigger('click')
		await nextTick()

		const bmDialog = wrapper.findComponent({ name: 'SongBookmarksDialog' })
		expect(bmDialog.exists()).toBe(true)
		expect(bmDialog.props('open')).toBe(true)
		expect(bmDialog.props('initialFileId')).toBe(102)
		expect(wrapper.findComponent({ name: 'SongInspectorDrawer' }).props('open')).toBe(false)

		bmDialog.vm.$emit('close')
		await nextTick()
		expect(bmDialog.props('open')).toBe(false)

		await wrapper.find('[data-test="hub-bookmarks-edit-button"]').trigger('click')
		await nextTick()
		expect(wrapper.findComponent({ name: 'SongBookmarksDialog' }).props('open')).toBe(true)
	})

	it('opens SongFilePreviewSidebar when clicking a related song and navigates on Open song', async () => {
		const mainSong: Song = {
			id: 42,
			title: 'Lobe den Herren',
			clusterIds: ['c-lobe'],
			files: [{ id: 100, path: '/dav/files/admin/Noten/lobe.pdf', category: 'score', voiceIds: [] }],
		}
		const relatedSong: Song = {
			id: 43,
			title: 'Lobe den Herren – Choralvorspiel (Bach)',
			clusterIds: ['c-lobe'],
			files: [{ id: 201, path: '/dav/files/admin/Noten/bwv650.pdf', category: 'score', voiceIds: [] }],
		}

		const wrapper = mount(SongViewer, {
			props: {
				song: mainSong,
				allSongs: [mainSong, relatedSong],
				libraryId: 1,
			},
			...globalStubs,
		})
		await settle()

		await wrapper.find('[data-test="hub-related-song-43"] button').trigger('click')
		await nextTick()

		const sidebar = wrapper.findComponent({ name: 'SongFilePreviewSidebar' })
		expect(sidebar.exists()).toBe(true)
		expect(sidebar.props('open')).toBe(true)
		expect(sidebar.props('showOpenSong')).toBe(true)
		expect(sidebar.props('song')?.id).toBe(43)
		expect(sidebar.props('file')?.id).toBe(201)

		sidebar.vm.$emit('open-song')
		await nextTick()

		expect(wrapper.emitted('select-song')?.[0]).toEqual([relatedSong])
		expect(sidebar.props('open')).toBe(false)
	})
})
