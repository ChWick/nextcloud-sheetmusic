import { defineComponent, nextTick, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Song } from '../../../src/types/song'
import { useScorePlayerControls } from '../../../src/composables/useScorePlayerControls'

describe('useScorePlayerControls', () => {
	beforeEach(() => {
		window.localStorage.clear()
	})

	afterEach(() => {
		// @ts-expect-error test cleanup
		delete navigator.requestMIDIAccess
	})

	it('enters and exits concert mode while updating HUD visibility and closing panels', () => {
		const isConcertMode = ref(false)
		const isHudVisible = ref(true)
		const onClearHudTimer = vi.fn()
		const onScheduleHudAutoHide = vi.fn()
		const onCloseAllPanelsForConcert = vi.fn()

		let controls!: ReturnType<typeof useScorePlayerControls>
		const Host = defineComponent({
			setup() {
				controls = useScorePlayerControls({
					rootRef: ref(null),
					currentSong: ref(null),
					currentFile: ref(null),
					activeVoiceId: ref(null),
					isConcertMode,
					isHudVisible,
					isEditingAnnotations: ref(false),
					isScrollMode: () => false,
					isPanningOrPinching: () => false,
					canPanHorizontally: () => false,
					hasPrevSong: ref(false),
					hasNextSong: ref(false),
					isAutoScrollActive: () => false,
					isAutoScrollPaused: () => false,
					onNextPage: vi.fn(),
					onPrevPage: vi.fn(),
					onNextSong: vi.fn(),
					onPrevSong: vi.fn(),
					onToggleHud: vi.fn(),
					onClearHudTimer,
					onScheduleHudAutoHide,
					onCloseAllPanelsForConcert,
					onTogglePlayback: vi.fn(),
					onToggleMetronome: vi.fn(),
					onToggleAutoScroll: vi.fn(),
					onPauseAutoScroll: vi.fn(),
					onToggleNightMode: vi.fn(),
					onToggleAnnotations: vi.fn(),
					onEscape: vi.fn(),
				})
				return () => null
			},
		})

		const wrapper = mount(Host)
		expect(onScheduleHudAutoHide).toHaveBeenCalledTimes(1)

		controls.enterConcertMode()
		expect(onCloseAllPanelsForConcert).toHaveBeenCalledTimes(1)
		expect(onClearHudTimer).toHaveBeenCalledTimes(1)
		expect(isConcertMode.value).toBe(true)
		expect(isHudVisible.value).toBe(false)

		controls.exitConcertMode()
		expect(isConcertMode.value).toBe(false)
		expect(isHudVisible.value).toBe(true)
		expect(onScheduleHudAutoHide).toHaveBeenCalledTimes(2)

		wrapper.unmount()
	})

	it('sends initial on_load MIDI after async connect, sends on_page on page turn, and handles incoming MIDI song select', async () => {
		const sentPackets: number[][] = []
		const inputPort = {
			id: 'in-1',
			name: 'Foot Pedal',
			onmidimessage: null as ((ev: { data: Uint8Array }) => void) | null,
		}
		const outputPort = {
			id: 'out-1',
			name: 'Stage Synth',
			send: vi.fn((pkt: number[]) => sentPackets.push(pkt)),
		}
		Object.defineProperty(navigator, 'requestMIDIAccess', {
			configurable: true,
			writable: true,
			value: vi.fn(async () => ({
				inputs: new Map([[inputPort.id, inputPort]]),
				outputs: new Map([[outputPort.id, outputPort]]),
				onstatechange: null,
			})),
		})

		const song1 = {
			id: 1,
			title: 'Song 1',
			midiCommands: [
				{ id: 'c1', label: 'Load Patch', type: 'pc', channel: 1, data1: 4, trigger: 'on_load' },
				{ id: 'c2', label: 'Solo Boost', type: 'cc', channel: 1, data1: 7, data2: 120, trigger: 'on_page', pageNum: 2 },
				{ id: 'c3', label: 'Every Turn', type: 'note', channel: 1, data1: 60, data2: 100, trigger: 'on_page', pageNum: null },
			],
		} as unknown as Song

		const currentSong = ref<Song | null>(song1)
		const currentPage = ref(1)
		const onNextPage = vi.fn()
		const onNextSong = vi.fn()
		const onSelectSongIndex = vi.fn()

		let controls!: ReturnType<typeof useScorePlayerControls>
		const Host = defineComponent({
			setup() {
				controls = useScorePlayerControls({
					rootRef: ref(null),
					currentSong,
					currentFile: ref(null),
					activeVoiceId: ref(null),
					currentPage,
					isConcertMode: ref(false),
					isHudVisible: ref(true),
					isEditingAnnotations: ref(false),
					isScrollMode: () => false,
					isPanningOrPinching: () => false,
					canPanHorizontally: () => false,
					hasPrevSong: ref(true),
					hasNextSong: ref(true),
					isAutoScrollActive: () => false,
					isAutoScrollPaused: () => false,
					onNextPage,
					onPrevPage: vi.fn(),
					onNextSong,
					onPrevSong: vi.fn(),
					onSelectSongIndex,
					onToggleHud: vi.fn(),
					onClearHudTimer: vi.fn(),
					onScheduleHudAutoHide: vi.fn(),
					onCloseAllPanelsForConcert: vi.fn(),
					onTogglePlayback: vi.fn(),
					onToggleMetronome: vi.fn(),
					onToggleAutoScroll: vi.fn(),
					onPauseAutoScroll: vi.fn(),
					onToggleNightMode: vi.fn(),
					onToggleAnnotations: vi.fn(),
					onEscape: vi.fn(),
				})
				return () => null
			},
		})

		const wrapper = mount(Host)
		await flushPromises()
		await nextTick()

		// Initial on_load MIDI sent once async connect finishes (and NOT on_page!)
		expect(sentPackets).toEqual([[0xc0, 4]])

		// Turn to page 2 -> fires page-2 CC + every-page Note
		sentPackets.length = 0
		currentPage.value = 2
		await nextTick()
		expect(sentPackets).toEqual([
			[0xb0, 7, 120],
			[0x90, 60, 100],
		])

		// Turn to page 3 -> fires only every-page Note
		sentPackets.length = 0
		currentPage.value = 3
		await nextTick()
		expect(sentPackets).toEqual([[0x90, 60, 100]])

		// Enable PC song selection on Channel 1 and Next Page on CC 64, Next Song on CC 70
		controls.onUpdateStageInputMapping({
			...controls.stageInputMapping.value,
			midiNextTrigger: 'cc:1:64',
			midiNextSongTrigger: 'cc:1:70',
			midiSongSelectChannel: '1',
		})

		inputPort.onmidimessage?.({ data: new Uint8Array([0xb0, 64, 127]) })
		expect(onNextPage).toHaveBeenCalledTimes(1)

		inputPort.onmidimessage?.({ data: new Uint8Array([0xb0, 70, 127]) })
		expect(onNextSong).toHaveBeenCalledTimes(1)

		// Program Change on Ch 1 -> selects setlist index 2
		inputPort.onmidimessage?.({ data: new Uint8Array([0xc0, 2]) })
		expect(onSelectSongIndex).toHaveBeenCalledWith(2)

		// Program Change on Ch 2 -> ignored when channel filter is 1
		onSelectSongIndex.mockClear()
		inputPort.onmidimessage?.({ data: new Uint8Array([0xc1, 5]) })
		expect(onSelectSongIndex).not.toHaveBeenCalled()

		wrapper.unmount()
	})
})
