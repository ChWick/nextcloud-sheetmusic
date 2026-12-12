<script setup lang="ts">
import { translate as t } from '@nextcloud/l10n'
import ChevronLeftIcon from 'vue-material-design-icons/ChevronLeft.vue'

defineProps<{
	showMetronomePulse: boolean
	metronomeBeatIndices: number[]
	metronomeAccentFirstBeat: boolean
	metronomeCurrentBeat: number
	isHudVisible: boolean
	isConcertMode: boolean
	autoScrollActive: boolean
	autoScrollPaused: boolean
	autoScrollRunning: boolean
	autoScrollCountdown: number
	showSupplementalEdgeButton: boolean
}>()

const emit = defineEmits<{
	'toggle-autoscroll': []
	'open-supplemental': []
	'pause-auto-hide': []
	'resume-auto-hide': []
}>()
</script>

<template>
	<div
		v-if="showMetronomePulse"
		:class="[$style.metronomePulseOverlay, isHudVisible && $style.metronomePulseBelowHud]"
		aria-hidden="true"
		data-test="performance-metronome-pulse">
		<span
			v-for="idx in metronomeBeatIndices"
			:key="idx"
			:class="[
				$style.pulseDot,
				idx === 0 && metronomeAccentFirstBeat && $style.pulseDotAccent,
				metronomeCurrentBeat === idx && $style.pulseDotActive,
			]" />
	</div>

	<button
		v-if="(autoScrollActive || autoScrollPaused) && !isHudVisible"
		type="button"
		:class="$style.autoScrollPill"
		data-test="performance-autoscroll-pill"
		@click.stop="emit('toggle-autoscroll')">
		<template v-if="autoScrollCountdown > 0">
			{{ t('sheetmusic', 'Auto-scroll in {sec}s…', { sec: autoScrollCountdown }) }}
		</template>
		<template v-else-if="autoScrollRunning">
			{{ t('sheetmusic', 'Auto-scrolling · Tap to pause') }}
		</template>
		<template v-else>
			{{ t('sheetmusic', 'Auto-scroll paused · Tap to resume') }}
		</template>
	</button>

	<button
		v-if="showSupplementalEdgeButton && isHudVisible && !isConcertMode"
		type="button"
		:class="$style.supplementalEdgeButton"
		:aria-label="t('sheetmusic', 'Open setlist notes')"
		:title="t('sheetmusic', 'Supplemental Notes')"
		@click.stop="emit('open-supplemental')"
		@mouseenter="emit('pause-auto-hide')"
		@mouseleave="emit('resume-auto-hide')">
		<ChevronLeftIcon :size="24" />
	</button>
</template>

<style module>
button[type='button'].autoScrollPill {
	position: absolute;
	bottom: 18px;
	left: 50%;
	transform: translateX(-50%);
	z-index: 26;
	margin: 0;
	padding: 6px 14px;
	border: 1px solid var(--color-primary-element, #0082c9);
	border-radius: 999px;
	background: var(--color-main-background, #ffffff);
	color: var(--color-main-text, #222222);
	font-size: 0.8rem;
	font-weight: 600;
	opacity: 0.88;
	box-shadow: 0 3px 12px rgba(0, 0, 0, 0.22);
	cursor: pointer;
}

.supplementalEdgeButton {
	position: absolute;
	right: 0;
	top: 50%;
	transform: translateY(-50%);
	z-index: 20;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 38px;
	height: 72px;
	border: 1px solid var(--color-border);
	border-right: none;
	border-radius: 12px 0 0 12px;
	background-color: var(--color-main-background, #ffffff);
	color: var(--color-main-text);
	box-shadow: -2px 2px 10px rgba(0, 0, 0, 0.2);
	cursor: pointer;
	opacity: 0.92;
	transition: opacity 0.15s ease, background-color 0.15s ease;
}

.supplementalEdgeButton:hover {
	opacity: 1;
	background-color: var(--color-background-hover);
}

.metronomePulseOverlay {
	position: fixed;
	top: 12px;
	left: 50%;
	transform: translateX(-50%);
	z-index: 25;
	display: inline-flex;
	align-items: center;
	gap: 8px;
	padding: 6px 12px;
	border-radius: 999px;
	background: rgba(0, 0, 0, 0.55);
	pointer-events: none;
	transition: top 0.15s ease;
}

.metronomePulseBelowHud {
	top: 64px;
}

.pulseDot {
	width: 10px;
	height: 10px;
	border-radius: 50%;
	background: rgba(255, 255, 255, 0.35);
	transition: transform 0.08s ease, background-color 0.08s ease;
}

.pulseDotAccent {
	width: 12px;
	height: 12px;
	border: 2px solid #ffffff;
	box-sizing: border-box;
}

.pulseDotActive {
	background: var(--color-primary-element, #0082c9);
	transform: scale(1.3);
}
</style>
