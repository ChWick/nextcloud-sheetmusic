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
})
