import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import SongFilePreviewSidebar from '../../../src/components/song-viewer/SongFilePreviewSidebar.vue'

describe('SongFilePreviewSidebar', () => {
	const mockSong = {
		id: 42,
		title: 'Symphony No. 5',
		files: [],
	} as any

	const mockPdfFile = {
		id: 101,
		path: '/Songs/Symphony/full.pdf',
		category: 'score' as const,
	}

	const mockAudioFile = {
		id: 102,
		path: '/Songs/Symphony/recording.mp3',
		category: 'audio' as const,
	}

	it('renders continuous FilePreviewer and resolved bookmarks dropdown for PDF files', () => {
		const wrapper = mount(SongFilePreviewSidebar, {
			props: {
				file: mockPdfFile,
				fileUrl: '/dav/full.pdf',
				song: mockSong,
				libraryId: 1,
				bookmarks: [
					{
						bookmark: { id: 1, name: 'II. Andante', pageNum: 5 },
						resolved: { pageNum: 5, endPage: 8, mapped: true },
					},
				],
				canWrite: true,
				isAudio: false,
			},
			global: {
				stubs: {
					Teleport: true,
					FilePreviewer: {
						name: 'FilePreviewer',
						props: ['initialPageLayout', 'initialZoomMode', 'hideToolbar'],
						template: '<div data-test="stub-previewer" :data-layout="initialPageLayout" :data-zoom="initialZoomMode" :data-hide-toolbar="String(hideToolbar)" />',
					},
				},
			},
		})

		const previewer = wrapper.get('[data-test="stub-previewer"]')
		expect(previewer.attributes('data-layout')).toBe('continuous')
		expect(previewer.attributes('data-zoom')).toBe('fit-width')
		expect(previewer.attributes('data-hide-toolbar')).toBe('true')
		expect(wrapper.find('[data-test="song-file-preview-bookmarks"]').exists()).toBe(true)
	})

	it('renders audioPlayer slot and hides bookmarks for audio files', () => {
		const wrapper = mount(SongFilePreviewSidebar, {
			props: {
				file: mockAudioFile,
				fileUrl: '/dav/recording.mp3',
				song: mockSong,
				libraryId: 1,
				bookmarks: [
					{
						bookmark: { id: 1, name: 'II. Andante', pageNum: 5 },
						resolved: { pageNum: 5, endPage: 8, mapped: true },
					},
				],
				canWrite: true,
				isAudio: true,
			},
			slots: {
				audioPlayer: '<div data-test="stub-audio-player">Player</div>',
			},
			global: {
				stubs: { Teleport: true, FilePreviewer: true },
			},
		})

		expect(wrapper.find('[data-test="stub-audio-player"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="song-file-preview-bookmarks"]').exists()).toBe(false)
	})

	it('forwards fileName to FilePreviewer for extensionless setlist URLs and renders MIDI via FilePreviewer when no audioPlayer slot is passed', () => {
		const setlistDocxWrapper = mount(SongFilePreviewSidebar, {
			props: {
				title: 'Service Plan.docx',
				fileId: 9,
				fileUrl: '/api/v1/libraries/1/setlists/2/files/9/content',
			},
			global: {
				stubs: {
					Teleport: true,
					FilePreviewer: {
						name: 'FilePreviewer',
						props: ['filePath', 'fileName'],
						template: '<div data-test="stub-previewer" :data-file-path="filePath" :data-file-name="fileName" />',
					},
				},
			},
		})

		const docxPreviewer = setlistDocxWrapper.get('[data-test="stub-previewer"]')
		expect(docxPreviewer.attributes('data-file-name')).toBe('Service Plan.docx')

		const midiWrapper = mount(SongFilePreviewSidebar, {
			props: {
				file: { id: 103, path: '/Songs/Symphony/Choir.mid', category: 'audio' as const },
				fileUrl: '/dav/Choir.mid',
				song: mockSong,
				libraryId: 1,
				bookmarks: [
					{
						bookmark: { id: 1, name: 'II. Andante', pageNum: 5 },
						resolved: { pageNum: 5, endPage: 8, mapped: true },
					},
				],
			},
			global: {
				stubs: {
					Teleport: true,
					FilePreviewer: {
						name: 'FilePreviewer',
						props: ['filePath', 'fileName'],
						template: '<div data-test="stub-previewer" :data-file-path="filePath" :data-file-name="fileName" />',
					},
				},
			},
		})

		const midiPreviewer = midiWrapper.get('[data-test="stub-previewer"]')
		expect(midiPreviewer.attributes('data-file-name')).toBe('Choir.mid')
		expect(midiWrapper.find('[data-test="song-file-preview-bookmarks"]').exists()).toBe(false)
	})

	it('emits openSong when showOpenSong is enabled and Open song button is clicked', async () => {
		const wrapper = mount(SongFilePreviewSidebar, {
			props: {
				open: true,
				file: mockPdfFile,
				fileUrl: '/dav/full.pdf',
				song: mockSong,
				showOpenSong: true,
			},
			global: {
				stubs: { Teleport: true, FilePreviewer: true },
			},
		})

		const openBtn = wrapper.get('[data-test="preview-open-song-btn"]')
		await openBtn.trigger('click')
		expect(wrapper.emitted('openSong')).toHaveLength(1)
	})

	it('updates shell width smoothly via resize handle pointer drag and clamps within bounds', async () => {
		const wrapper = mount(SongFilePreviewSidebar, {
			props: {
				open: true,
				file: mockPdfFile,
				fileUrl: '/dav/full.pdf',
				song: mockSong,
			},
			global: {
				stubs: { Teleport: true, FilePreviewer: true },
			},
		})

		const shell = wrapper.element as HTMLElement
		shell.getBoundingClientRect = () => ({
			width: 460,
			height: 700,
			top: 0,
			left: 0,
			bottom: 700,
			right: 460,
			x: 0,
			y: 0,
			toJSON: () => ({}),
		})

		const handle = wrapper.get('[data-test="song-file-preview-resize"]')
		await handle.trigger('pointerdown', { button: 0, pointerType: 'mouse', clientX: 500 })

		window.dispatchEvent(new PointerEvent('pointermove', { clientX: 440 }))
		await wrapper.vm.$nextTick()
		expect(shell.style.width).toBe('520px')
		expect(shell.style.flexBasis).toBe('520px')

		window.dispatchEvent(new PointerEvent('pointermove', { clientX: 900 }))
		await wrapper.vm.$nextTick()
		expect(shell.style.width).toBe('280px')

		window.dispatchEvent(new PointerEvent('pointerup'))
		wrapper.unmount()
	})
})
