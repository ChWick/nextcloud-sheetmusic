<script setup lang="ts">
import { translate as t } from '@nextcloud/l10n'
import A4CalibrationControl from './A4CalibrationControl.vue'
import PerformancePitchPipeSection from './PerformancePitchPipeSection.vue'
import PerformanceTunerSection from './PerformanceTunerSection.vue'
import type { PitchOctave } from '../../composables/usePitchPipe'
import type { PitchWaveform } from '../../utils/audio-engine'

withDefaults(defineProps<{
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
}>()
</script>

<template>
	<div :class="$style.panel" data-test="pitch-pipe-panel">
		<div v-if="songKeyLabel" :class="$style.songKeyRow">
			<span
				:class="$style.songKeyBadge"
				data-test="pitch-pipe-song-key">
				{{ t('sheetmusic', 'Key: {key}', { key: songKeyLabel }, { escape: false }) }}
			</span>
		</div>

		<PerformancePitchPipeSection
			v-if="initialMode === 'pipe'"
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
	padding: 2px;
}

.songKeyRow {
	display: flex;
	justify-content: flex-end;
}

.songKeyBadge {
	padding: 2px 8px;
	border-radius: 999px;
	background: var(--color-primary-element-light);
	color: var(--color-main-text);
	font-size: 0.75rem;
	font-weight: 600;
	white-space: nowrap;
}
</style>
