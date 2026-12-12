import { computed, onMounted, onUnmounted, ref, watch, type Ref } from 'vue'
import {
	loadStageInputMapping,
	resolveMidiTriggerAction,
	saveStageInputMapping,
	type StageAction,
	type StageInputMapping,
} from '../utils/stage-input-mapping'
import { usePerformanceStageInput } from './usePerformanceStageInput'
import { useWebMidi } from './useWebMidi'
import { filterApplicableMidiCommands } from '../utils/web-midi'
import type { Song, SongFile } from '../types/song'

export interface ScorePlayerControlsOptions {
	rootRef: Ref<HTMLElement | null>
	currentSong: Ref<Song | null>
	currentFile: Ref<SongFile | null>
	activeVoiceId: Ref<number | null>
	isConcertMode: Ref<boolean>
	isHudVisible: Ref<boolean>
	isEditingAnnotations: Ref<boolean>
	isScrollMode: () => boolean
	isPanningOrPinching: () => boolean
	canPanHorizontally: () => boolean
	hasPrevSong: Ref<boolean>
	hasNextSong: Ref<boolean>
	isAutoScrollActive: () => boolean
	isAutoScrollPaused: () => boolean
	onNextPage: () => void
	onPrevPage: () => void
	onNextSong: () => void
	onPrevSong: () => void
	onToggleHud: () => void
	onClearHudTimer: () => void
	onScheduleHudAutoHide: () => void
	onCloseAllPanelsForConcert: () => void
	onTogglePlayback: () => void
	onToggleMetronome: () => void
	onToggleAutoScroll: () => void
	onPauseAutoScroll: () => void
	onToggleNightMode: () => void
	onToggleAnnotations: () => void
	onEscape: () => void
}

export function useScorePlayerControls(options: ScorePlayerControlsOptions) {
	const wasFullscreenOnMount = typeof document !== 'undefined' && Boolean(document.fullscreenElement)
	const isFullscreen = ref(wasFullscreenOnMount)
	let keepFullscreenOnUnmount = false

	const stageInputMapping = ref<StageInputMapping>(loadStageInputMapping())

	function handleMappedStageAction(action: StageAction) {
		if (action === 'next-song') {
			if (options.hasNextSong.value) options.onNextSong()
			return
		}
		if (action === 'prev-song') {
			if (options.hasPrevSong.value) options.onPrevSong()
			return
		}
		if (action === 'toggle-playback') {
			options.onTogglePlayback()
			return
		}
		if (options.isConcertMode.value) return
		if (action === 'toggle-metronome') {
			options.onToggleMetronome()
		} else if (action === 'toggle-autoscroll') {
			options.onToggleAutoScroll()
		} else if (action === 'toggle-night-mode') {
			options.onToggleNightMode()
		} else if (action === 'toggle-annotations') {
			options.onToggleAnnotations()
		}
	}

	const webMidi = useWebMidi({
		onTrigger: (token) => {
			const action = resolveMidiTriggerAction(token, stageInputMapping.value)
			if (!action || action === 'none') return
			if (action === 'next-page' || action === 'autoscroll-or-next-page') {
				options.onNextPage()
			} else if (action === 'prev-page') {
				options.onPrevPage()
			} else if (action === 'toggle-hud') {
				if (!options.isConcertMode.value) options.onToggleHud()
			} else {
				handleMappedStageAction(action)
			}
		},
	})

	const manualMidiCommands = computed(() =>
		filterApplicableMidiCommands(
			options.currentSong.value?.midiCommands,
			options.activeVoiceId.value,
			options.currentFile.value?.id ?? null,
			'manual',
		),
	)

	watch(
		[() => options.currentSong.value?.id, options.activeVoiceId, () => options.currentFile.value?.id],
		() => {
			if (options.currentSong.value?.midiCommands?.length) {
				webMidi.sendSongLoadCommands(
					options.currentSong.value.midiCommands,
					options.activeVoiceId.value,
					options.currentFile.value?.id ?? null,
				)
			}
		},
		{ immediate: true },
	)

	function onUpdateStageInputMapping(next: StageInputMapping) {
		stageInputMapping.value = next
		saveStageInputMapping(next)
	}

	async function toggleFullscreen() {
		try {
			const target = document.documentElement?.requestFullscreen ? document.documentElement : options.rootRef.value
			if (!document.fullscreenElement && target?.requestFullscreen) {
				await target.requestFullscreen()
			} else if (document.fullscreenElement && document.exitFullscreen) {
				await document.exitFullscreen()
			}
		} catch {
			// Fullscreen API may be blocked by browser policy
		}
	}

	function handleStop() {
		keepFullscreenOnUnmount = true
	}

	function enterConcertMode() {
		options.onCloseAllPanelsForConcert()
		options.isConcertMode.value = true
		options.onClearHudTimer()
		options.isHudVisible.value = false
	}

	function exitConcertMode() {
		options.isConcertMode.value = false
		options.isHudVisible.value = true
		options.onScheduleHudAutoHide()
	}

	function handleFullscreenChange() {
		isFullscreen.value = Boolean(document.fullscreenElement)
	}

	const { onStageTouchStart, onStageTouchEnd, onStageClick } = usePerformanceStageInput({
		isScrollMode: options.isScrollMode,
		isPanningOrPinching: options.isPanningOrPinching,
		canPanHorizontally: options.canPanHorizontally,
		getInputMapping: () => stageInputMapping.value,
		onNextPage: options.onNextPage,
		onPrevPage: options.onPrevPage,
		onToggleHud: () => {
			if (options.isConcertMode.value || options.isEditingAnnotations.value) return
			options.onToggleHud()
		},
		onAction: handleMappedStageAction,
		onSpace: () => {
			if (options.isScrollMode() || options.isAutoScrollActive() || options.isAutoScrollPaused()) {
				options.onToggleAutoScroll()
				return true
			}
			return false
		},
		onStageTap: () => {
			if (options.isAutoScrollActive()) {
				options.onPauseAutoScroll()
				return true
			}
			return false
		},
		onEscape: options.onEscape,
	})

	onMounted(() => {
		document.addEventListener('fullscreenchange', handleFullscreenChange)
		handleFullscreenChange()
		options.onScheduleHudAutoHide()
		if (
			stageInputMapping.value.midiNextTrigger
			|| stageInputMapping.value.midiPrevTrigger
			|| stageInputMapping.value.midiPlaybackTrigger
			|| stageInputMapping.value.midiAuxTrigger
			|| (options.currentSong.value?.midiCommands?.length ?? 0) > 0
		) {
			void webMidi.connect()
		}
	})

	onUnmounted(() => {
		document.removeEventListener('fullscreenchange', handleFullscreenChange)
		if (!wasFullscreenOnMount && !keepFullscreenOnUnmount && document.fullscreenElement && document.exitFullscreen) {
			document.exitFullscreen().catch(() => {})
		}
	})

	return {
		isFullscreen,
		stageInputMapping,
		webMidi,
		manualMidiCommands,
		onUpdateStageInputMapping,
		toggleFullscreen,
		handleStop,
		enterConcertMode,
		exitConcertMode,
		onStageTouchStart,
		onStageTouchEnd,
		onStageClick,
	}
}
