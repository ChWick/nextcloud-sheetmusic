import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import PlayerPlaybackBar from '../../../src/components/player/PlayerPlaybackBar.vue'

describe('PlayerPlaybackBar A-B loop dropdown', () => {
	const baseProps = {
		visible: true,
		hasPlayback: true,
		isPlaying: false,
		currentTime: 0,
		duration: 120,
		playbackRate: 1,
		stereoBalance: 0,
		loopA: null as number | null,
		loopB: null as number | null,
		loopEnabled: false,
		playAlongMuteMyVoice: false,
		sources: [],
		selectedSourceKey: '',
		engineKind: 'midi' as const,
		channels: [],
		dockedInStage: false,
	}

	it('opens dropdown with set start, set end, and clear actions with proper disabled states', async () => {
		const wrapper = mount(PlayerPlaybackBar, {
			props: baseProps,
			attachTo: document.body,
		})

		await wrapper.get('[data-test="playback-loop-btn"]').trigger('click')
		const popover = document.body.querySelector('[data-test="playback-loop-popover"]') as HTMLElement
		expect(popover).not.toBeNull()

		const setABtn = popover.querySelector('[data-test="playback-loop-set-a"]') as HTMLButtonElement
		const setBBtn = popover.querySelector('[data-test="playback-loop-set-b"]') as HTMLButtonElement
		const clearBtn = popover.querySelector('[data-test="playback-loop-clear"]') as HTMLButtonElement

		// At 0:00 with no loop, Set A is enabled; Set B and Clear are disabled
		expect(setABtn.disabled).toBe(false)
		expect(setBBtn.disabled).toBe(true)
		expect(clearBtn.disabled).toBe(true)

		setABtn.click()
		await wrapper.vm.$nextTick()
		expect(wrapper.emitted('markLoopA')).toHaveLength(1)

		// Advance time past loopA and reopen dropdown
		await wrapper.setProps({ loopA: 0, currentTime: 30 })
		await wrapper.get('[data-test="playback-loop-btn"]').trigger('click')
		const popover2 = document.body.querySelector('[data-test="playback-loop-popover"]') as HTMLElement
		const setBBtn2 = popover2.querySelector('[data-test="playback-loop-set-b"]') as HTMLButtonElement
		const clearBtn2 = popover2.querySelector('[data-test="playback-loop-clear"]') as HTMLButtonElement

		expect(setBBtn2.disabled).toBe(false)
		expect(clearBtn2.disabled).toBe(false)

		setBBtn2.click()
		await wrapper.vm.$nextTick()
		expect(wrapper.emitted('markLoopB')).toHaveLength(1)

		// Clear loop
		await wrapper.setProps({ loopA: 0, loopB: 30, loopEnabled: true })
		await wrapper.get('[data-test="playback-loop-btn"]').trigger('click')
		const popover3 = document.body.querySelector('[data-test="playback-loop-popover"]') as HTMLElement
		const clearBtn3 = popover3.querySelector('[data-test="playback-loop-clear"]') as HTMLButtonElement
		clearBtn3.click()
		await wrapper.vm.$nextTick()
		expect(wrapper.emitted('clearLoop')).toHaveLength(1)

		wrapper.unmount()
	})

	it('opens pitch shift popover and emits semitone updates', async () => {
		const wrapper = mount(PlayerPlaybackBar, {
			props: { ...baseProps, pitchSemitones: 0 },
			attachTo: document.body,
		})

		const pitchBtn = wrapper.get('[data-test="playback-pitch-btn"]')
		expect(pitchBtn.text()).toContain('0 st')
		await pitchBtn.trigger('click')

		const popover = document.body.querySelector('[data-test="playback-pitch-popover"]') as HTMLElement
		expect(popover).not.toBeNull()

		const upBtn = popover.querySelector('[data-test="playback-pitch-up"]') as HTMLButtonElement
		upBtn.click()
		await wrapper.vm.$nextTick()
		expect(wrapper.emitted('update:pitchSemitones')?.[0]).toEqual([1])

		const presetBtn = popover.querySelector('[data-test="playback-pitch-preset--2"]') as HTMLButtonElement
		presetBtn.click()
		await wrapper.vm.$nextTick()
		expect(wrapper.emitted('update:pitchSemitones')?.[1]).toEqual([-2])

		wrapper.unmount()
	})

	it('renders audio-synced page-turn popover and emits sync actions when supported', async () => {
		const wrapper = mount(PlayerPlaybackBar, {
			props: {
				...baseProps,
				canWrite: true,
				supportsPageSync: true,
				pageSyncEnabled: true,
				pageSyncRecording: false,
				pageSyncCues: [{ time: 24, page: 2 }],
				currentPage: 2,
				totalPages: 4,
			},
			attachTo: document.body,
		})

		const syncBtn = wrapper.get('[data-test="playback-page-sync-btn"]')
		expect(syncBtn.text()).toContain('Sync (1)')
		await syncBtn.trigger('click')

		const popover = document.body.querySelector('[data-test="playback-page-sync-popover"]') as HTMLElement
		expect(popover).not.toBeNull()

		;(popover.querySelector('[data-test="playback-page-sync-toggle"]') as HTMLButtonElement).click()
		;(popover.querySelector('[data-test="playback-page-sync-record"]') as HTMLButtonElement).click()
		;(popover.querySelector('[data-test="playback-page-sync-mark"]') as HTMLButtonElement).click()
		;(popover.querySelector('[data-test="playback-page-sync-cue-0"]') as HTMLButtonElement).click()
		;(popover.querySelector('[data-test="playback-page-sync-remove-0"]') as HTMLButtonElement).click()
		;(popover.querySelector('[data-test="playback-page-sync-clear"]') as HTMLButtonElement).click()
		await wrapper.vm.$nextTick()

		expect(wrapper.emitted('togglePageSync')).toHaveLength(1)
		expect(wrapper.emitted('togglePageSyncRecord')).toHaveLength(1)
		expect(wrapper.emitted('markPageTurnCue')).toHaveLength(1)
		expect(wrapper.emitted('seek')?.[0]).toEqual([24])
		expect(wrapper.emitted('removePageTurnCue')?.[0]).toEqual([0])
		expect(wrapper.emitted('clearPageTurnCues')).toHaveLength(1)

		wrapper.unmount()
	})

	it('renders the red record button in the main bar (hiding idle recorder panel) and opens tray on record', async () => {
		vi.useFakeTimers()
		class FakeMediaRecorder {
			static isTypeSupported = vi.fn(() => true)
			state: 'inactive' | 'recording' | 'paused' = 'inactive'
			mimeType = 'audio/webm;codecs=opus'
			ondataavailable: ((ev: { data: Blob }) => void) | null = null
			onstop: (() => void) | null = null
			start = vi.fn(() => { this.state = 'recording' })
			stop = vi.fn(() => {
				this.state = 'inactive'
				this.ondataavailable?.({ data: new Blob(['bytes'], { type: this.mimeType }) })
				this.onstop?.()
			})
		}
		vi.stubGlobal('MediaRecorder', FakeMediaRecorder)
		Object.defineProperty(navigator, 'mediaDevices', {
			configurable: true,
			value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop: vi.fn() }] })) },
		})
		vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:bar-take')
		vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})

		try {
			const wrapper = mount(PlayerPlaybackBar, {
				props: {
					...baseProps,
					hasPlayback: false,
					canRecord: true,
					libraryId: 3,
					songId: 12,
					songTitle: 'Nocturne',
				},
				attachTo: document.body,
			})

			// Bar renders for recording even when song has no audio files yet
			const recordBtn = wrapper.get('[data-test="playback-record-btn"]')
			expect(wrapper.find('[data-test="playback-toggle-btn"]').exists()).toBe(false)
			// Recorder tray is hidden while idle
			expect(wrapper.find('[data-test="audio-recorder-panel"]').exists()).toBe(false)

			// Click red record button -> active tray expands and advances clock
			await recordBtn.trigger('click')
			await flushPromises()
			expect(wrapper.find('[data-test="audio-recorder-panel"]').exists()).toBe(true)

			vi.advanceTimersByTime(1200)
			await wrapper.vm.$nextTick()
			expect(wrapper.get('[data-test="audio-recorder-clock"]').text()).toBe('0:01')

			// Click red record button again -> stops recording and opens review controls
			await recordBtn.trigger('click')
			await flushPromises()
			expect(wrapper.find('[data-test="audio-recorder-review"]').exists()).toBe(true)

			wrapper.unmount()
		} finally {
			vi.useRealTimers()
			vi.restoreAllMocks()
			vi.unstubAllGlobals()
		}
	})

	it('shows audio track selector only when more than one source exists and emits selectSource', async () => {
		const singleWrapper = mount(PlayerPlaybackBar, {
			props: {
				...baseProps,
				sources: [{ key: '10', label: 'backing.mp3', kind: 'audio' as const }],
				selectedSourceKey: '10',
			},
		})
		expect(singleWrapper.find('[data-test="playback-source-selector"]').exists()).toBe(false)
		singleWrapper.unmount()

		const multiWrapper = mount(PlayerPlaybackBar, {
			props: {
				...baseProps,
				sources: [
					{ key: '10', label: 'backing.mp3', kind: 'audio' as const },
					{ key: '11', label: 'Rehearsal Take.webm', kind: 'audio' as const },
					{ key: '12', label: 'part.mid', kind: 'midi' as const },
				],
				selectedSourceKey: '10',
			},
		})

		expect(multiWrapper.find('[data-test="playback-source-selector"]').exists()).toBe(true)
		const activeTab = multiWrapper.get('[data-test="playback-source-option-10"]')
		expect(activeTab.attributes('aria-selected')).toBe('true')

		await multiWrapper.get('[data-test="playback-source-option-11"]').trigger('click')
		expect(multiWrapper.emitted('selectSource')?.[0]).toEqual(['11'])
		multiWrapper.unmount()
	})
})
