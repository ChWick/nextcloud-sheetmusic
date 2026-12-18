import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { h, nextTick } from 'vue'
import NcAppSidebarTab from '@nextcloud/vue/components/NcAppSidebarTab'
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

	it('caps resize width to 540px on narrow viewports (<= 900px), ignores right-click, and cleans up on pointercancel', async () => {
		const originalInnerWidth = window.innerWidth
		Object.defineProperty(window, 'innerWidth', { configurable: true, value: 850 })

		try {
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

			// Non-primary mouse button is ignored
			await handle.trigger('pointerdown', { button: 2, pointerType: 'mouse', clientX: 500 })
			window.dispatchEvent(new PointerEvent('pointermove', { clientX: 200 }))
			await wrapper.vm.$nextTick()
			expect(shell.style.width).toBe('')

			// Primary drag is capped at 540px (not 75% of 850px = 638px)
			await handle.trigger('pointerdown', { button: 0, pointerType: 'mouse', clientX: 500 })
			window.dispatchEvent(new PointerEvent('pointermove', { clientX: 100 }))
			await wrapper.vm.$nextTick()
			expect(shell.style.width).toBe('540px')

			// pointercancel removes listeners so subsequent moves have no effect
			window.dispatchEvent(new PointerEvent('pointercancel'))
			window.dispatchEvent(new PointerEvent('pointermove', { clientX: 700 }))
			await wrapper.vm.$nextTick()
			expect(shell.style.width).toBe('540px')

			wrapper.unmount()
		} finally {
			Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalInnerWidth })
		}
	})

	it('does not render when closed and shows empty-files notice when open without a file', () => {
		const closedWrapper = mount(SongFilePreviewSidebar, {
			props: {
				open: false,
				file: null,
				fileUrl: '',
				song: null,
			},
			global: {
				stubs: { Teleport: true, FilePreviewer: true },
			},
		})
		expect(closedWrapper.find('[data-test="song-file-preview-sidebar"]').exists()).toBe(false)

		const emptyWrapper = mount(SongFilePreviewSidebar, {
			props: {
				open: true,
				file: null,
				fileUrl: '',
				song: mockSong,
			},
			global: {
				stubs: { Teleport: true, FilePreviewer: true },
			},
		})
		expect(emptyWrapper.find('[data-test="preview-no-files"]').exists()).toBe(true)
	})

	it('emits selectFile from the multi-file switcher and forwards exposed previewer controls', async () => {
		const goToPage = vi.fn()
		const wrapper = mount(SongFilePreviewSidebar, {
			props: {
				open: true,
				file: mockPdfFile,
				files: [mockPdfFile, mockAudioFile],
				fileUrl: '/dav/full.pdf',
				song: mockSong,
			},
			global: {
				stubs: {
					Teleport: true,
					NcPopover: { template: '<div><slot /></div>' },
					FilePreviewer: {
						name: 'FilePreviewer',
						template: '<div data-test="stub-previewer" />',
						setup() {
							return { currentPage: 3, totalPages: 7, goToPage }
						},
					},
				},
			},
		})

		expect(wrapper.vm.currentPage).toBe(3)
		expect(wrapper.vm.totalPages).toBe(7)
		wrapper.vm.goToPage(5)
		expect(goToPage).toHaveBeenCalledWith(5)

		const actionButtons = wrapper.findAllComponents({ name: 'NcActionButton' })
		const secondFileBtn = actionButtons.find((btn) => btn.text().includes('recording.mp3'))
		expect(secondFileBtn).toBeDefined()
		await secondFileBtn!.find('button').trigger('click')
		expect(wrapper.emitted('selectFile')?.[0]).toEqual([mockAudioFile])
	})

	it('renders tabs when showTabs is true and resets active tab to preview when song changes', async () => {
		const wrapper = mount(SongFilePreviewSidebar, {
			props: {
				open: true,
				file: mockPdfFile,
				fileUrl: '/dav/full.pdf',
				song: mockSong,
				showTabs: true,
			},
			slots: {
				tabs: () => h(
					NcAppSidebarTab,
					{ id: 'cluster', name: 'Group', order: 2 },
					{ default: () => h('div', { 'data-test': 'cluster-tab-body' }, 'Cluster') },
				),
			},
			global: {
				stubs: { Teleport: true, FilePreviewer: true },
			},
		})
		await nextTick()

		const groupTabBtn = wrapper.findAll('button').find((btn) => btn.text().includes('Group'))
		expect(groupTabBtn).toBeDefined()
		await groupTabBtn!.trigger('click')
		await nextTick()
		expect(wrapper.get('#tab-cluster').classes()).toContain('app-sidebar__tab--active')

		await wrapper.setProps({ song: { ...mockSong, id: 99, title: 'Another Song' } })
		await nextTick()
		expect(wrapper.get('#tab-preview').classes()).toContain('app-sidebar__tab--active')
	})
})
