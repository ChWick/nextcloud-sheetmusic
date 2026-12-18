<script setup lang="ts">
import { computed } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import ViewportPopover from '../ViewportPopover.vue'
import {
	formatPitchSemitonesLabel,
	MAX_PITCH_SEMITONES,
	MIN_PITCH_SEMITONES,
	PITCH_PRESETS,
} from '../../utils/audio-pitch-shifter'

const props = defineProps<{
	open: boolean
	pitchSemitones: number
}>()

const emit = defineEmits<{
	'update:open': [open: boolean]
	'update:pitchSemitones': [semitones: number]
}>()

const pitchLabel = computed(() => formatPitchSemitonesLabel(props.pitchSemitones))

function stepPitch(delta: number) {
	const next = Math.max(MIN_PITCH_SEMITONES, Math.min(MAX_PITCH_SEMITONES, Math.round(props.pitchSemitones + delta)))
	emit('update:pitchSemitones', next)
}
</script>

<template>
	<ViewportPopover
		:open="open"
		pane-test-id="playback-pitch-popover"
		:pane-class="$style.pitchPopover"
		:gap="8"
		teleport
		@update:open="emit('update:open', $event)">
		<template #trigger="{ toggle }">
			<button
				type="button"
				:class="[$style.chipBtn, pitchSemitones !== 0 && $style.chipActive]"
				:title="t('sheetmusic', 'Pitch shift (semitones)')"
				data-test="playback-pitch-btn"
				@click.stop="toggle">
				{{ pitchLabel }}
			</button>
		</template>
		<div :class="$style.popoverBody">
			<div :class="$style.pitchStepperRow">
				<button
					type="button"
					:class="$style.presetBtn"
					:disabled="pitchSemitones <= MIN_PITCH_SEMITONES"
					data-test="playback-pitch-down"
					@click="stepPitch(-1)">
					−1
				</button>
				<button
					type="button"
					:class="[$style.presetBtn, pitchSemitones === 0 && $style.presetBtnActive]"
					data-test="playback-pitch-reset"
					@click="emit('update:pitchSemitones', 0)">
					{{ pitchLabel }}
				</button>
				<button
					type="button"
					:class="$style.presetBtn"
					:disabled="pitchSemitones >= MAX_PITCH_SEMITONES"
					data-test="playback-pitch-up"
					@click="stepPitch(1)">
					+1
				</button>
			</div>
			<div :class="$style.presetGrid">
				<button
					v-for="preset in PITCH_PRESETS"
					:key="preset"
					type="button"
					:class="[$style.presetBtn, pitchSemitones === preset && $style.presetBtnActive]"
					:data-test="`playback-pitch-preset-${preset}`"
					@click="emit('update:pitchSemitones', preset)">
					{{ preset > 0 ? `+${preset}` : preset }}
				</button>
			</div>
			<input
				type="range"
				:min="MIN_PITCH_SEMITONES"
				:max="MAX_PITCH_SEMITONES"
				step="1"
				:value="pitchSemitones"
				:class="$style.scrubber"
				:aria-label="t('sheetmusic', 'Pitch shift in semitones')"
				data-test="playback-pitch-slider"
				@input="emit('update:pitchSemitones', Number(($event.target as HTMLInputElement).value))">
		</div>
	</ViewportPopover>
</template>

<style module>
button[type='button'].chipBtn {
	min-height: 28px;
	margin: 0;
	padding: 2px 9px;
	display: inline-flex;
	align-items: center;
	gap: 4px;
	border: 1px solid var(--color-border);
	border-radius: 999px;
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.76rem;
	font-weight: 600;
	white-space: nowrap;
	cursor: pointer;
	flex-shrink: 0;
}

button[type='button'].chipActive {
	background: var(--color-primary-element, #0082c9);
	border-color: var(--color-primary-element, #0082c9);
	color: var(--color-primary-element-text, #ffffff);
}

.pitchPopover {
	padding: 10px;
	width: 220px;
}

.popoverBody {
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.pitchStepperRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 6px;
}

.pitchStepperRow > button {
	flex: 1;
}

.presetGrid {
	display: flex;
	flex-wrap: wrap;
	gap: 4px;
}

button[type='button'].presetBtn {
	min-height: 26px;
	margin: 0;
	padding: 2px 8px;
	border: 1px solid var(--color-border);
	border-radius: 6px;
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.76rem;
	cursor: pointer;
}

button[type='button'].presetBtnActive {
	background: var(--color-primary-element, #0082c9);
	border-color: var(--color-primary-element, #0082c9);
	color: var(--color-primary-element-text, #ffffff);
}

.scrubber {
	width: 100%;
	accent-color: var(--color-primary-element, #0082c9);
}
</style>
