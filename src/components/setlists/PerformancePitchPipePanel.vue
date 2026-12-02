<script setup lang="ts">
import { computed } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import DragHorizontalVariantIcon from 'vue-material-design-icons/DragHorizontalVariant.vue'
import A4CalibrationControl from './A4CalibrationControl.vue'
import PerformancePitchPipeSection from './PerformancePitchPipeSection.vue'
import PerformanceTunerSection from './PerformanceTunerSection.vue'
import type { PitchOctave } from '../../composables/usePitchPipe'
import type { PitchWaveform } from '../../utils/audio-engine'

const props = withDefaults(defineProps<{
	activePitchClass: number | null
	activeNoteLabel: string
	activeFrequency: number | null
	octave: PitchOctave
	a4Hz: number
	waveform: PitchWaveform
	songKeyPitchClass?: number | null
	songKeyLabel?: string | null
	initialMode?: 'pipe' | 'tuner'
}>(), {
	songKeyPitchClass: null,
	songKeyLabel: null,
	initialMode: 'pipe',
})

const emit = defineEmits<{
	toggleNote: [pitchClass: number]
	stop: []
	'update:octave': [octave: PitchOctave]
	'update:a4Hz': [hz: number]
	'update:waveform': [waveform: PitchWaveform]
	close: []
	dragStart: [event: PointerEvent]
}>()

const mode = computed<'pipe' | 'tuner'>(() => props.initialMode)
const title = computed(() => (mode.value === 'tuner' ? t('sheetmusic', 'Tuner') : t('sheetmusic', 'Pitch Pipe')))
</script>

<template>
	<div :class="$style.panel" data-test="pitch-pipe-panel">
		<div
			:class="$style.headerRow"
			data-test="pitch-tool-drag-handle"
			@pointerdown="emit('dragStart', $event)">
			<div :class="$style.titleGroup">
				<DragHorizontalVariantIcon :size="18" :class="$style.dragIcon" aria-hidden="true" />
				<strong :class="$style.title">{{ title }}</strong>
				<span
					v-if="songKeyLabel"
					:class="$style.songKeyBadge"
					data-test="pitch-pipe-song-key">
					{{ t('sheetmusic', 'Key: {key}', { key: songKeyLabel }, { escape: false }) }}
				</span>
			</div>
			<button
				type="button"
				:class="$style.closeBtn"
				:title="t('sheetmusic', 'Close')"
				:aria-label="t('sheetmusic', 'Close')"
				data-test="pitch-tool-close"
				@pointerdown.stop
				@click="emit('close')">
				<CloseIcon :size="18" />
			</button>
		</div>

		<PerformancePitchPipeSection
			v-if="mode === 'pipe'"
			:active-pitch-class="activePitchClass"
			:active-note-label="activeNoteLabel"
			:active-frequency="activeFrequency"
			:octave="octave"
			:waveform="waveform"
			:song-key-pitch-class="songKeyPitchClass"
			@toggle-note="emit('toggleNote', $event)"
			@stop="emit('stop')"
			@update:octave="emit('update:octave', $event)"
			@update:waveform="emit('update:waveform', $event)" />

		<PerformanceTunerSection
			v-else
			:a4-hz="a4Hz"
			@start-listening="emit('stop')" />

		<A4CalibrationControl
			:a4-hz="a4Hz"
			@update:a4-hz="emit('update:a4Hz', $event)" />
	</div>
</template>

<style module>
.panel {
	display: flex;
	flex-direction: column;
	gap: 10px;
	width: min(300px, calc(100vw - 24px));
	padding: 10px;
}

.headerRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	cursor: grab;
	touch-action: none;
	user-select: none;
	padding-bottom: 6px;
	border-bottom: 1px solid var(--color-border);
}

.headerRow:active {
	cursor: grabbing;
}

.titleGroup {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	min-width: 0;
}

.dragIcon {
	color: var(--color-text-maxcontrast);
	flex-shrink: 0;
}

.title {
	font-size: 0.92rem;
	font-weight: 600;
	color: var(--color-main-text);
}

button[type='button'].closeBtn {
	width: 28px;
	height: 28px;
	min-height: 28px;
	margin: 0;
	padding: 0;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	border: none;
	border-radius: 6px;
	background: transparent;
	color: var(--color-text-maxcontrast);
	cursor: pointer;
	flex-shrink: 0;
}

button[type='button'].closeBtn:hover {
	background: var(--color-background-hover);
	color: var(--color-main-text);
}

.songKeyBadge {
	padding: 2px 8px;
	border-radius: 999px;
	background: var(--color-primary-light);
	color: var(--color-main-text);
	font-size: 0.75rem;
	font-weight: 600;
	white-space: nowrap;
}

.segmented {
	display: flex;
	gap: 3px;
}

button[type='button'].segBtn {
	flex: 1;
	margin: 0;
	padding: 4px 8px;
	min-height: 30px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 4px);
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.78rem;
	cursor: pointer;
	white-space: nowrap;
}

button[type='button'].segBtn:hover {
	background: var(--color-background-hover);
}

button[type='button'].segBtnActive {
	border-color: var(--color-primary-element);
	background: var(--color-primary-element);
	color: var(--color-primary-text, #ffffff);
	font-weight: 600;
}
</style>
