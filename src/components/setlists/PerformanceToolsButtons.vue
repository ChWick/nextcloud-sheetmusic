<script setup lang="ts">
import { ref, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import MetronomeIcon from 'vue-material-design-icons/Metronome.vue'
import ViewportPopover from '../ViewportPopover.vue'
import PerformanceMetronomePanel from './PerformanceMetronomePanel.vue'
import PerformancePitchPipePanel from './PerformancePitchPipePanel.vue'
import type { PitchOctave } from '../../composables/usePitchPipe'
import type { PitchWaveform } from '../../utils/audio-engine'
import type { TimeSignatureSpec } from '../../utils/music-tools'

defineProps<{
	bpm: number
	timeSignature: TimeSignatureSpec
	isMetronomeRunning: boolean
	currentBeat: number
	accentFirstBeat: boolean
	soundEnabled: boolean
	visualFlashEnabled: boolean
	songTempo?: number | null
	songTimeSignature?: TimeSignatureSpec | null
	activePitchClass: number | null
	activeNoteLabel: string
	activeFrequency: number | null
	octave: PitchOctave
	a4Hz: number
	waveform: PitchWaveform
	songKeyPitchClass?: number | null
	songKeyLabel?: string | null
}>()

const emit = defineEmits<{
	toggleMetronome: []
	'update:bpm': [bpm: number]
	adjustBpm: [delta: number]
	'update:timeSignature': [label: string]
	tapTempo: []
	'update:accentFirstBeat': [enabled: boolean]
	'update:soundEnabled': [enabled: boolean]
	'update:visualFlashEnabled': [enabled: boolean]
	syncSongTempo: []
	toggleNote: [pitchClass: number]
	stopPitch: []
	'update:octave': [octave: PitchOctave]
	'update:a4Hz': [hz: number]
	'update:waveform': [waveform: PitchWaveform]
	'update:anyOpen': [open: boolean]
	pauseAutoHide: []
	resumeAutoHide: []
}>()

const isMetronomeOpen = ref(false)
const isPitchPipeOpen = ref(false)
const pitchPipeMode = ref<'pipe' | 'tuner'>('pipe')
const floatingDialogRef = ref<HTMLElement | null>(null)
const dialogPos = ref<{ x: number; y: number } | null>(null)

function onDialogDragStart(event: PointerEvent) {
	if (event.button !== 0 && event.pointerType === 'mouse') return
	const el = floatingDialogRef.value
	if (!el || typeof window === 'undefined') return
	const rect = el.getBoundingClientRect()
	const offsetX = event.clientX - rect.left
	const offsetY = event.clientY - rect.top
	dialogPos.value = { x: rect.left, y: rect.top }

	const onMove = (moveEvt: PointerEvent) => {
		const maxX = Math.max(8, window.innerWidth - rect.width - 8)
		const maxY = Math.max(8, window.innerHeight - rect.height - 8)
		dialogPos.value = {
			x: Math.max(8, Math.min(maxX, moveEvt.clientX - offsetX)),
			y: Math.max(8, Math.min(maxY, moveEvt.clientY - offsetY)),
		}
	}
	const onUp = () => {
		window.removeEventListener('pointermove', onMove)
		window.removeEventListener('pointerup', onUp)
		window.removeEventListener('pointercancel', onUp)
	}
	window.addEventListener('pointermove', onMove)
	window.addEventListener('pointerup', onUp)
	window.addEventListener('pointercancel', onUp)
}

watch(isMetronomeOpen, (open) => {
	if (open) isPitchPipeOpen.value = false
})

watch(isPitchPipeOpen, (open) => {
	if (open) isMetronomeOpen.value = false
})

watch([isMetronomeOpen, isPitchPipeOpen], ([mOpen, pOpen]) => {
	const anyOpen = mOpen || pOpen
	emit('update:anyOpen', anyOpen)
	if (anyOpen) {
		emit('pauseAutoHide')
	} else {
		emit('resumeAutoHide')
	}
})

function closeOpenPopover(): boolean {
	if (isMetronomeOpen.value || isPitchPipeOpen.value) {
		isMetronomeOpen.value = false
		isPitchPipeOpen.value = false
		return true
	}
	return false
}

function openMetronome(): void {
	isPitchPipeOpen.value = false
	isMetronomeOpen.value = true
}

function openPitchPipe(mode: 'pipe' | 'tuner' = 'pipe'): void {
	isMetronomeOpen.value = false
	pitchPipeMode.value = mode
	setTimeout(() => {
		isPitchPipeOpen.value = true
	}, 0)
}

function openTuner(): void {
	openPitchPipe('tuner')
}

defineExpose({ closeOpenPopover, openMetronome, openPitchPipe, openTuner })
</script>

<template>
	<ViewportPopover
		v-model:open="isMetronomeOpen"
		pane-test-id="performance-metronome-popover"
		:pane-class="$style.toolPopover"
		:gap="6">
		<template #trigger="{ toggle }">
			<NcButton
				:variant="isMetronomeOpen || isMetronomeRunning ? 'primary' : 'tertiary'"
				:title="t('sheetmusic', 'Metronome')"
				:aria-label="t('sheetmusic', 'Metronome')"
				data-test="performance-metronome-button"
				@click="toggle">
				<template #icon><MetronomeIcon :size="20" /></template>
				<template v-if="isMetronomeRunning">
					{{ bpm }}
				</template>
			</NcButton>
		</template>

		<PerformanceMetronomePanel
			:bpm="bpm"
			:time-signature="timeSignature"
			:is-running="isMetronomeRunning"
			:current-beat="currentBeat"
			:accent-first-beat="accentFirstBeat"
			:sound-enabled="soundEnabled"
			:visual-flash-enabled="visualFlashEnabled"
			:song-tempo="songTempo"
			:song-time-signature="songTimeSignature"
			@toggle="emit('toggleMetronome')"
			@update:bpm="emit('update:bpm', $event)"
			@adjust-bpm="emit('adjustBpm', $event)"
			@update:time-signature="emit('update:timeSignature', $event)"
			@tap-tempo="emit('tapTempo')"
			@update:accent-first-beat="emit('update:accentFirstBeat', $event)"
			@update:sound-enabled="emit('update:soundEnabled', $event)"
			@update:visual-flash-enabled="emit('update:visualFlashEnabled', $event)"
			@sync-song="emit('syncSongTempo')" />
	</ViewportPopover>

	<Teleport to="body">
		<div
			v-if="isPitchPipeOpen"
			ref="floatingDialogRef"
			:class="$style.floatingToolDialog"
			:style="dialogPos ? { left: `${dialogPos.x}px`, top: `${dialogPos.y}px`, right: 'auto' } : undefined"
			data-test="performance-pitch-pipe-popover">
			<PerformancePitchPipePanel
				:active-pitch-class="activePitchClass"
				:active-note-label="activeNoteLabel"
				:active-frequency="activeFrequency"
				:octave="octave"
				:a4-hz="a4Hz"
				:waveform="waveform"
				:song-key-pitch-class="songKeyPitchClass"
				:song-key-label="songKeyLabel"
				:initial-mode="pitchPipeMode"
				@toggle-note="emit('toggleNote', $event)"
				@stop="emit('stopPitch')"
				@update:octave="emit('update:octave', $event)"
				@update:a4-hz="emit('update:a4Hz', $event)"
				@update:waveform="emit('update:waveform', $event)"
				@drag-start="onDialogDragStart"
				@close="isPitchPipeOpen = false" />
		</div>
	</Teleport>
</template>

<style module>
.toolPopover {
	padding: 0;
}

.floatingToolDialog {
	position: fixed;
	top: 64px;
	right: 16px;
	z-index: 100050;
	background: var(--color-main-background);
	border: 1px solid var(--color-border-dark);
	border-radius: var(--border-radius-large, 10px);
	box-shadow: 0 8px 28px rgba(0, 0, 0, 0.24);
	max-width: calc(100vw - 16px);
	max-height: calc(100vh - 16px);
	overflow: auto;
}
</style>
