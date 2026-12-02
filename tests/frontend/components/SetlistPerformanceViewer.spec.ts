import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import SetlistPerformanceViewer from '../../../src/components/setlists/SetlistPerformanceViewer.vue'
import { useActiveVoicePreference } from '../../../src/composables/useActiveVoicePreference'
import type { SetlistItem, Song } from '../../../src/types/song'

vi.mock('@nextcloud/axios', () => ({
	default: {
		get: vi.fn().mockImplementation(async (url: string) => {
			if (url.includes('/annotations')) {
				return { data: { ocs: { data: [] } } }
			}
			return { data: new ArrayBuffer(0) }
		}),
	},
}))

const mockPrevPage = vi.fn().mockReturnValue(false)
const mockNextPage = vi.fn().mockReturnValue(false)
const mockSetPageLayout = vi.fn()
const mockSetAutoLayout = vi.fn()
const mockSetDoublePageTurnMode = vi.fn()
const mockSetZoomMode = vi.fn()
const mockToggleAnnotations = vi.fn()

vi.mock('../../../src/components/FilePreviewer.vue', () => ({
	default: {
		name: 'FilePreviewer',
		props: [
			'filePath',
			'pageOrder',
			'targetPage',
			'startAtEnd',
			'annotations',
			'showAnnotations',
			'hideToolbar',
			'showExternalButton',
			'initialPageLayout',
			'initialDoublePageTurnMode',
			'initialZoomMode',
			'lockZoom',
			'stylusQuickDraw',
		],
		setup(_props: unknown, { expose }: { expose: (exposed: Record<string, unknown>) => void }) {
			expose({
				prevPage: mockPrevPage,
				nextPage: mockNextPage,
				setPageLayout: mockSetPageLayout,
				setAutoLayout: mockSetAutoLayout,
				setDoublePageTurnMode: mockSetDoublePageTurnMode,
				setZoomMode: mockSetZoomMode,
				toggleAnnotations: mockToggleAnnotations,
				pageLayout: 'double',
				currentPageDisplay: '1–2',
				totalPages: 4,
				canGoPrev: false,
				canGoNext: true,
			})
			return {}
		},
		template: '<div class="mock-file-previewer" :data-file-path="filePath" :data-page-order="pageOrder ?? \'\'" :data-target-page="targetPage" :data-initial-layout="initialPageLayout" :data-lock-zoom="String(Boolean(lockZoom))" :data-stylus-quick-draw="String(Boolean(stylusQuickDraw))" />',
	},
}))

const sampleSongs: Song[] = [
	{
		id: 10,
		title: 'Song One',
		files: [{ id: 1, path: '/SheetMusic/one.pdf', isPrimary: true }],
	},
	{
		id: 20,
		title: 'Song Two',
		files: [{ id: 2, path: '/SheetMusic/two.pdf', isPrimary: true }],
	},
]

const sampleItems: SetlistItem[] = [
	{ id: 1, setlistId: 5, songId: 10, position: 0, songTitle: 'Song One', pageNum: 1 },
	{ id: 2, setlistId: 5, songId: 20, position: 1, songTitle: 'Song Two', bookmarkName: 'Coda', pageNum: 3 },
]

describe('SetlistPerformanceViewer', () => {
	it('renders the initial setlist item and advances to the next song when at end of pages', async () => {
		mockNextPage.mockReturnValueOnce(false)
		const wrapper = mount(SetlistPerformanceViewer, {
			props: {
				setlistName: 'Friday Gig',
				items: sampleItems,
				songs: sampleSongs,
				libraryId: 1,
			},
			attachTo: document.body,
		})

		expect(document.body.textContent).toContain('Song One')
		expect(document.body.textContent).toContain('1 / 2')
		const previewerEl = document.body.querySelector('.mock-file-previewer')
		expect(previewerEl?.getAttribute('data-file-path')).toContain('one.pdf')

		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
		await wrapper.vm.$nextTick()

		expect(document.body.textContent).toContain('Song Two')
		expect(document.body.textContent).toContain('2 / 2')
		expect(document.body.textContent).toContain('Coda')
		expect(document.body.querySelector('.mock-file-previewer')?.getAttribute('data-target-page')).toBe('3')

		wrapper.unmount()
	})

	it('allows changing double page turn mode and emits close on Escape', async () => {
		const wrapper = mount(SetlistPerformanceViewer, {
			props: {
				setlistName: 'Friday Gig',
				items: sampleItems,
				songs: sampleSongs,
				libraryId: 1,
			},
			attachTo: document.body,
		})
		await wrapper.vm.$nextTick()

		const turnModeTrigger = document.body.querySelector('[data-test="double-page-turn-mode-trigger"]') as HTMLButtonElement | null
		expect(turnModeTrigger).not.toBeNull()
		turnModeTrigger!.click()
		await wrapper.vm.$nextTick()

		const stepButton = document.body.querySelector('button[data-turn-mode="step"]') as HTMLButtonElement | null
		expect(stepButton).not.toBeNull()
		stepButton!.click()
		await wrapper.vm.$nextTick()
		expect(mockSetDoublePageTurnMode).toHaveBeenCalledWith('step')

		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
		expect(wrapper.emitted('close')).toBeTruthy()

		wrapper.unmount()
	})

	it('auto-hides the HUD bars after inactivity', async () => {
		vi.useFakeTimers()
		const wrapper = mount(SetlistPerformanceViewer, {
			props: {
				setlistName: 'Friday Gig',
				items: sampleItems,
				songs: sampleSongs,
				libraryId: 1,
			},
			attachTo: document.body,
		})

		const footer = document.body.querySelector('footer') as HTMLElement | null
		expect(footer).not.toBeNull()
		expect(footer!.style.display).not.toBe('none')

		vi.advanceTimersByTime(3100)
		await wrapper.vm.$nextTick()

		expect(footer!.style.display).toBe('none')

		wrapper.unmount()
		vi.useRealTimers()
	})

	it('preserves chosen double layout when jumping to a bookmark song', async () => {
		const wrapper = mount(SetlistPerformanceViewer, {
			props: {
				setlistName: 'Friday Gig',
				items: sampleItems,
				songs: sampleSongs,
				libraryId: 1,
			},
			attachTo: document.body,
		})

		const layoutBtn = document.body.querySelector('[data-test="performance-layout-select"]') as HTMLButtonElement | null
		expect(layoutBtn).not.toBeNull()
		layoutBtn!.click()
		await wrapper.vm.$nextTick()
		;(document.body.querySelector('[data-test="performance-layout-option-double"]') as HTMLButtonElement)?.click()
		await wrapper.vm.$nextTick()

		// Advance to Song Two (which has a bookmark at page 3)
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
		await wrapper.vm.$nextTick()

		const previewerEl = document.body.querySelector('.mock-file-previewer')
		expect(previewerEl?.getAttribute('data-target-page')).toBe('3')
		expect(previewerEl?.getAttribute('data-initial-layout')).toBe('double')

		wrapper.unmount()
	})

	it('toggles HUD bars on click in continuous scroll mode', async () => {
		const wrapper = mount(SetlistPerformanceViewer, {
			props: {
				setlistName: 'Friday Gig',
				items: sampleItems,
				songs: sampleSongs,
				libraryId: 1,
			},
			attachTo: document.body,
		})

		;(document.body.querySelector('[data-test="performance-layout-select"]') as HTMLButtonElement)?.click()
		await wrapper.vm.$nextTick()
		;(document.body.querySelector('[data-test="performance-layout-option-continuous"]') as HTMLButtonElement)?.click()
		await wrapper.vm.$nextTick()

		const footer = document.body.querySelector('footer') as HTMLElement
		const stage = document.body.querySelector('.mock-file-previewer')?.parentElement as HTMLElement
		expect(footer.style.display).not.toBe('none')

		stage.click()
		await wrapper.vm.$nextTick()
		expect(footer.style.display).toBe('none')

		stage.click()
		await wrapper.vm.$nextTick()
		expect(footer.style.display).not.toBe('none')

		wrapper.unmount()
	})

	it('supports setlist-specific override without overwriting library defaults', async () => {
		window.localStorage.clear()
		const wrapper = mount(SetlistPerformanceViewer, {
			props: {
				setlistId: 5,
				setlistName: 'Friday Gig',
				items: sampleItems,
				songs: sampleSongs,
				libraryId: 1,
			},
			global: {
				stubs: {
					NcActions: { template: '<div data-test="performance-more-tools-menu"><slot /></div>' },
					NcActionButton: { template: '<button type="button" @click="$emit(\'click\')"><slot /></button>', emits: ['click'] },
				},
			},
			attachTo: document.body,
		})

		// Change layout while override is off -> updates library default
		;(document.body.querySelector('[data-test="performance-layout-select"]') as HTMLButtonElement)?.click()
		await wrapper.vm.$nextTick()
		;(document.body.querySelector('[data-test="performance-layout-option-double"]') as HTMLButtonElement)?.click()
		await wrapper.vm.$nextTick()

		// Open Viewer Settings via the More player tools (...) menu and enable custom settings for this setlist
		const settingsButton = document.body.querySelector('[data-test="performance-menu-settings"]') as HTMLButtonElement | null
		expect(settingsButton).not.toBeNull()
		settingsButton!.click()
		await wrapper.vm.$nextTick()

		const setlistScopeBtn = document.body.querySelector('button[data-settings-scope="setlist"]') as HTMLButtonElement | null
		expect(setlistScopeBtn).not.toBeNull()
		setlistScopeBtn!.click()
		await wrapper.vm.$nextTick()

		;(document.body.querySelector('[data-test="performance-layout-select"]') as HTMLButtonElement)?.click()
		await wrapper.vm.$nextTick()
		;(document.body.querySelector('[data-test="performance-layout-option-single"]') as HTMLButtonElement)?.click()
		await wrapper.vm.$nextTick()
		expect(document.body.querySelector('[data-test="performance-layout-select"]')?.textContent).toContain('Single page')

		// Switch back to library defaults -> restores library default ('double')
		const libraryScopeBtn = document.body.querySelector('button[data-settings-scope="library"]') as HTMLButtonElement | null
		expect(libraryScopeBtn).not.toBeNull()
		libraryScopeBtn!.click()
		await wrapper.vm.$nextTick()
		expect(document.body.querySelector('[data-test="performance-layout-select"]')?.textContent).toContain('Two pages')

		wrapper.unmount()
	})

	it('supports single-song mode with preferredFileId and hides setlist-only controls', async () => {
		const multiFileSong: Song = {
			id: 30,
			title: 'Violin Concerto',
			files: [
				{ id: 301, path: '/dav/files/admin/score.pdf' },
				{ id: 302, path: '/dav/files/admin/violin.pdf' },
			],
		}
		const wrapper = mount(SetlistPerformanceViewer, {
			props: {
				items: [{ id: 30, setlistId: 0, songId: 30, position: 0, songTitle: 'Violin Concerto', pageNum: 2 }],
				songs: [multiFileSong],
				libraryId: 1,
				preferredFileId: 302,
			},
			attachTo: document.body,
		})

		expect(document.body.textContent).toContain('Violin Concerto')
		expect(document.body.textContent).not.toContain('1 / 1')

		const previewerEl = document.body.querySelector('.mock-file-previewer')
		expect(previewerEl?.getAttribute('data-file-path')).toContain('violin.pdf')
		expect(previewerEl?.getAttribute('data-target-page')).toBe('2')

		// Setlist-only controls are hidden in single-song mode, while Viewer Settings remains available for display options
		expect(document.body.querySelector('button[aria-label="Previous song"]')).toBeNull()
		expect(document.body.querySelector('button[aria-label="Next song"]')).toBeNull()
		expect(document.body.querySelector('button[aria-label="Setlist items"]')).toBeNull()
		expect(document.body.querySelector('[data-test="performance-more-tools-menu"]')).not.toBeNull()

		// Page navigation controls remain available
		expect(document.body.querySelector('button[aria-label="Previous page"]')).not.toBeNull()
		expect(document.body.querySelector('button[aria-label="Next page"]')).not.toBeNull()

		wrapper.unmount()
	})

	it('reuses initialAnnotations in single-song mode without re-fetching annotations', async () => {
		const { default: axios } = await import('@nextcloud/axios')
		vi.mocked(axios.get).mockClear()

		const wrapper = mount(SetlistPerformanceViewer, {
			props: {
				items: [{ id: 10, setlistId: 0, songId: 10, position: 0, songTitle: 'Song One', pageNum: 1 }],
				songs: [sampleSongs[0]],
				libraryId: 1,
				initialAnnotations: [],
			},
			attachTo: document.body,
		})
		await wrapper.vm.$nextTick()

		const annotationCalls = vi.mocked(axios.get).mock.calls.filter(([url]) => String(url).includes('/annotations'))
		expect(annotationCalls).toHaveLength(0)
		wrapper.unmount()
	})

	it('preserves fullscreen on unmount when exiting via the Stop button', async () => {
		const exitFullscreenMock = vi.fn().mockResolvedValue(undefined)
		Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: document.documentElement })
		Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: exitFullscreenMock })

		try {
			const wrapper = mount(SetlistPerformanceViewer, {
				props: {
					items: sampleItems,
					songs: sampleSongs,
					libraryId: 1,
				},
				attachTo: document.body,
			})

			const stopBtn = document.body.querySelector('[data-test="stop-performance-button"]') as HTMLButtonElement | null
			expect(stopBtn).not.toBeNull()
			stopBtn!.click()
			await wrapper.vm.$nextTick()

			expect(wrapper.emitted('close')).toHaveLength(1)
			wrapper.unmount()
			expect(exitFullscreenMock).not.toHaveBeenCalled()
		} finally {
			Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: null })
		}
	})

	it('locks HUD and Escape exit in Concert Mode while keeping page turns active until unlocked', async () => {
		const wrapper = mount(SetlistPerformanceViewer, {
			props: {
				setlistName: 'Friday Gig',
				items: sampleItems,
				songs: sampleSongs,
				libraryId: 1,
			},
			attachTo: document.body,
		})

		expect(document.body.querySelector('.mock-file-previewer')?.getAttribute('data-stylus-quick-draw')).toBe('true')

		const lockBtn = document.body.querySelector('[data-test="performance-concert-mode-button"]') as HTMLButtonElement | null
		expect(lockBtn).not.toBeNull()
		lockBtn!.click()
		await wrapper.vm.$nextTick()

		const overlay = document.body.querySelector('[role="dialog"]') as HTMLElement
		const header = document.body.querySelector('header') as HTMLElement
		const footer = document.body.querySelector('footer') as HTMLElement
		expect(overlay.getAttribute('data-concert-mode')).toBe('true')
		expect(document.body.querySelector('.mock-file-previewer')?.getAttribute('data-lock-zoom')).toBe('true')
		expect(document.body.querySelector('.mock-file-previewer')?.getAttribute('data-stylus-quick-draw')).toBe('false')
		expect(header.style.display).toBe('none')
		expect(footer.style.display).toBe('none')

		// Escape does not close performance mode while locked
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
		await wrapper.vm.$nextTick()
		expect(wrapper.emitted('close')).toBeUndefined()

		// Page turns remain active while locked
		mockNextPage.mockReturnValueOnce(false)
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
		await wrapper.vm.$nextTick()
		expect(document.body.textContent).toContain('Song Two')
		expect(document.body.querySelector('.mock-file-previewer')?.getAttribute('data-lock-zoom')).toBe('true')
		expect(document.body.querySelector('.mock-file-previewer')?.getAttribute('data-stylus-quick-draw')).toBe('false')

		// Unlocking via ConcertModeUnlockBadge restores HUD, zoom, and stylus quick-draw
		const badge = wrapper.findComponent({ name: 'ConcertModeUnlockBadge' })
		expect(badge.exists()).toBe(true)
		badge.vm.$emit('unlock')
		await wrapper.vm.$nextTick()
		expect(overlay.getAttribute('data-concert-mode')).toBe('false')
		expect(document.body.querySelector('.mock-file-previewer')?.getAttribute('data-lock-zoom')).toBe('false')
		expect(document.body.querySelector('.mock-file-previewer')?.getAttribute('data-stylus-quick-draw')).toBe('true')
		expect(header.style.display).not.toBe('none')
		expect(footer.style.display).not.toBe('none')

		wrapper.unmount()
	})

	it('resolves per-voice filePages bookmark bounds instead of legacy Full-Score item.pageNum/endPage and shows unmapped warning', async () => {
		const { setActiveVoiceId } = useActiveVoicePreference(() => 1)
		setActiveVoiceId(1)
		try {
			const quartetSong: Song = {
				id: 99,
				title: 'Eine kleine Nachtmusik',
				files: [
					{ id: 501, path: '/Songs/Mozart/Full Score.pdf', category: 'score', pageCount: 20, voiceIds: [] },
					{ id: 502, path: '/Songs/Mozart/Violin 1.pdf', category: 'score', pageCount: 9, voiceIds: [1] },
					{ id: 503, path: '/Songs/Mozart/Cello.pdf', category: 'score', pageCount: 6, voiceIds: [2] },
				],
				bookmarks: [
					{
						id: 701,
						name: 'I. Allegro',
						pageNum: 1,
						endPage: 7,
						filePages: {
							'501': { pageNum: 1, endPage: 7 },
							'502': { pageNum: 1, endPage: 3 },
							'503': { pageNum: 1, endPage: 2 },
						},
					},
					{
						id: 702,
						name: 'II. Romanze (Andante)',
						pageNum: 8,
						endPage: 12,
						filePages: {
							'501': { pageNum: 8, endPage: 12 },
							'502': { pageNum: 4, endPage: 5 },
							// Intentionally unmapped for Cello (503)
						},
					},
				],
			}

			// Simulate backend InternalSetlistItemMapper populating item.pageNum/endPage from sheetmusic_bookmarks (Full Score)
			const items: SetlistItem[] = [
				{
					id: 1,
					setlistId: 5,
					songId: 99,
					songTitle: 'Eine kleine Nachtmusik',
					bookmarkId: 701,
					bookmarkName: 'I. Allegro',
					pageNum: 1,
					endPage: 7,
					position: 0,
				},
				{
					id: 2,
					setlistId: 5,
					songId: 99,
					songTitle: 'Eine kleine Nachtmusik',
					bookmarkId: 702,
					bookmarkName: 'II. Romanze (Andante)',
					pageNum: 8,
					endPage: 12,
					position: 1,
				},
			]

			const wrapper = mount(SetlistPerformanceViewer, {
				props: {
					setlistName: 'String Quartet Concert Setlist',
					items,
					songs: [quartetSong],
					voices: [
						{ id: 1, name: 'Violin 1' },
						{ id: 2, name: 'Cello' },
					],
					libraryId: 1,
				},
				attachTo: document.body,
			})
			await wrapper.vm.$nextTick()

			// Violin 1 active: Movement 1 must use Violin 1's 1-3, NOT Full Score's 1-7
			const previewer = document.body.querySelector('.mock-file-previewer') as HTMLElement
			expect(previewer.getAttribute('data-file-path')).toContain('Violin 1.pdf')
			expect(previewer.getAttribute('data-page-order')).toBe('1-3')

			// Advance to Movement 2: must use Violin 1's 4-5, NOT Full Score's 8-12
			mockNextPage.mockReturnValueOnce(false)
			window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
			await wrapper.vm.$nextTick()
			expect(previewer.getAttribute('data-page-order')).toBe('4-5')

			// Switch to Cello (voice 2) where II. Romanze is unmapped: pageOrder becomes '' (null) and unmapped pill shows
			setActiveVoiceId(2)
			await wrapper.vm.$nextTick()
			expect(previewer.getAttribute('data-file-path')).toContain('Cello.pdf')
			expect(previewer.getAttribute('data-page-order')).toBe('')
			expect(document.body.querySelector('[data-test="pin-unmapped-bookmark-button"]')).not.toBeNull()

			wrapper.unmount()
		} finally {
			setActiveVoiceId(null)
		}
	})
})
