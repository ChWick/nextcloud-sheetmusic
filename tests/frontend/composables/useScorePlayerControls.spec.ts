import { defineComponent, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { useScorePlayerControls } from '../../../src/composables/useScorePlayerControls'

describe('useScorePlayerControls', () => {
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
})
