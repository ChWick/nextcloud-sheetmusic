<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import PauseIcon from 'vue-material-design-icons/Pause.vue'
import PlayIcon from 'vue-material-design-icons/Play.vue'
import RayEndIcon from 'vue-material-design-icons/RayEnd.vue'
import RayStartIcon from 'vue-material-design-icons/RayStart.vue'
import RepeatIcon from 'vue-material-design-icons/Repeat.vue'
import RepeatOffIcon from 'vue-material-design-icons/RepeatOff.vue'
import StopIcon from 'vue-material-design-icons/Stop.vue'
import TuneVariantIcon from 'vue-material-design-icons/TuneVariant.vue'
import ViewportPopover from '../ViewportPopover.vue'
import VoiceMixerPopover from './VoiceMixerPopover.vue'
import type { PlaybackMixerChannel, PlaybackSourceOption } from '../../composables/useSongPlayback'
import type { Voice } from '../../types/song'

const props = withDefaults(defineProps<{
	visible: boolean
	hasPlayback: boolean
	isLoading?: boolean
	isPlaying: boolean
	currentTime: number
	duration: number
	playbackRate: number
	bpm?: number | null
	stereoBalance: number
	loopA: number | null
	loopB: number | null
	loopEnabled: boolean
	playAlongMuteMyVoice: boolean
	activeVoiceId?: number | null
	activeVoiceName?: string | null
	sources: PlaybackSourceOption[]
	selectedSourceKey: string
	engineKind: 'midi' | 'audio' | null
	channels: PlaybackMixerChannel[]
	voices?: Voice[]
	canWrite?: boolean
	dockedInStage?: boolean
}>(), {
	isLoading: false,
	bpm: null,
	activeVoiceId: null,
	activeVoiceName: null,
	voices: () => [],
	canWrite: false,
	dockedInStage: true,
})

const emit = defineEmits<{
	togglePlay: []
	stop: []
	seek: [seconds: number]
	'update:playbackRate': [rate: number]
	'update:stereoBalance': [balance: number]
	markLoopA: []
	markLoopB: []
	clearLoop: []
	toggleLoop: []
	selectSource: [key: string]
	'update:channelVolume': [channelId: string, volume: number]
	toggleChannelMute: [channelId: string]
	toggleChannelSolo: [channelId: string]
	togglePlayAlongMuteMyVoice: []
	assignFileVoice: [fileId: number, voiceId: number | null]
	'update:popoverOpen': [open: boolean]
	pauseAutoHide: []
	resumeAutoHide: []
}>()

const isMixerOpen = ref(false)
const isSpeedOpen = ref(false)
const isLoopOpen = ref(false)

const SPEED_PRESETS = [0.5, 0.75, 0.85, 1.0, 1.15, 1.25, 1.5]

watch([isMixerOpen, isSpeedOpen, isLoopOpen], ([mOpen, sOpen, lOpen]) => {
	const anyOpen = mOpen || sOpen || lOpen
	emit('update:popoverOpen', anyOpen)
	if (anyOpen) {
		emit('pauseAutoHide')
	} else {
		emit('resumeAutoHide')
	}
})

function formatClock(sec: number): string {
	if (!Number.isFinite(sec) || sec < 0) return '0:00'
	const m = Math.floor(sec / 60)
	const s = Math.floor(sec % 60)
	return `${m}:${String(s).padStart(2, '0')}`
}

const speedLabel = computed(() => {
	const pct = Math.round(props.playbackRate * 100)
	if (props.bpm && props.engineKind === 'midi') {
		return `${pct}% · ${props.bpm} BPM`
	}
	return `${pct}%`
})

const stereoLabel = computed(() => {
	if (props.stereoBalance <= -0.9) return 'L'
	if (props.stereoBalance >= 0.9) return 'R'
	return 'L+R'
})

function cycleStereoBalance() {
	if (Math.abs(props.stereoBalance) < 0.1) {
		emit('update:stereoBalance', -1)
	} else if (props.stereoBalance < 0) {
		emit('update:stereoBalance', 1)
	} else {
		emit('update:stereoBalance', 0)
	}
}

const canSetLoopB = computed(() => props.currentTime > (props.loopA ?? 0) + 0.1)

const hasLoop = computed(() => props.loopA !== null || props.loopB !== null)

function onSetLoopA() {
	emit('markLoopA')
	isLoopOpen.value = false
}

function onSetLoopB() {
	emit('markLoopB')
	isLoopOpen.value = false
}

function onClearLoop() {
	emit('clearLoop')
	isLoopOpen.value = false
}

const loopLabel = computed(() => {
	if (props.loopA !== null && props.loopB !== null) {
		return `${formatClock(props.loopA)}–${formatClock(props.loopB)}`
	}
	if (props.loopA !== null) {
		return `A: ${formatClock(props.loopA)}`
	}
	return 'A–B'
})
</script>

<template>
	<div
		v-if="hasPlayback && (visible || isPlaying)"
		:class="[
			$style.playbackBar,
			dockedInStage && $style.dockedStage,
			!visible && isPlaying && $style.miniFloatingPill,
		]"
		data-test="player-playback-bar"
		@mouseenter="emit('pauseAutoHide')"
		@mouseleave="emit('resumeAutoHide')">
		<button
			type="button"
			:class="[$style.transportBtn, $style.playPrimary]"
			:disabled="isLoading"
			:aria-label="isPlaying ? t('sheetmusic', 'Pause playback') : t('sheetmusic', 'Start playback')"
			data-test="playback-toggle-btn"
			@click.stop="emit('togglePlay')">
			<PauseIcon v-if="isPlaying" :size="18" />
			<PlayIcon v-else :size="18" />
		</button>

		<template v-if="visible || !dockedInStage">
			<button
				type="button"
				:class="$style.transportBtn"
				:aria-label="t('sheetmusic', 'Stop and rewind')"
				data-test="playback-stop-btn"
				@click.stop="emit('stop')">
				<StopIcon :size="16" />
			</button>

			<span :class="$style.timeReadout">
				{{ formatClock(currentTime) }} / {{ formatClock(duration) }}
			</span>

			<input
				type="range"
				min="0"
				:max="Math.max(duration, 0.1)"
				step="0.1"
				:value="currentTime"
				:class="$style.scrubber"
				:aria-label="t('sheetmusic', 'Seek playback position')"
				data-test="playback-seek-slider"
				@input="emit('seek', Number(($event.target as HTMLInputElement).value))">

			<ViewportPopover
				v-model:open="isLoopOpen"
				pane-test-id="playback-loop-popover"
				:pane-class="$style.loopPopover"
				:gap="8"
				teleport>
				<template #trigger="{ toggle }">
					<button
						type="button"
						:class="[$style.chipBtn, (loopA !== null || loopEnabled || isLoopOpen) && $style.chipActive]"
						:title="t('sheetmusic', 'A-B practice loop')"
						data-test="playback-loop-btn"
						@click.stop="toggle">
						<RepeatIcon :size="14" />
						<span>{{ loopLabel }}</span>
					</button>
				</template>
				<div :class="$style.loopPopoverBody">
					<button
						type="button"
						:class="$style.loopActionBtn"
						data-test="playback-loop-set-a"
						@click="onSetLoopA">
						<RayStartIcon :size="16" />
						<span :class="$style.loopActionLabel">{{ t('sheetmusic', 'Set start (A)') }}</span>
						<span :class="$style.loopActionMeta">{{ loopA !== null ? formatClock(loopA) : formatClock(currentTime) }}</span>
					</button>
					<button
						type="button"
						:class="$style.loopActionBtn"
						:disabled="!canSetLoopB"
						data-test="playback-loop-set-b"
						@click="onSetLoopB">
						<RayEndIcon :size="16" />
						<span :class="$style.loopActionLabel">{{ t('sheetmusic', 'Set end (B)') }}</span>
						<span :class="$style.loopActionMeta">{{ loopB !== null ? formatClock(loopB) : formatClock(currentTime) }}</span>
					</button>
					<button
						type="button"
						:class="$style.loopActionBtn"
						:disabled="!hasLoop"
						data-test="playback-loop-clear"
						@click="onClearLoop">
						<RepeatOffIcon :size="16" />
						<span :class="$style.loopActionLabel">{{ t('sheetmusic', 'Clear loop') }}</span>
					</button>
				</div>
			</ViewportPopover>

			<ViewportPopover
				v-model:open="isSpeedOpen"
				pane-test-id="playback-speed-popover"
				:pane-class="$style.speedPopover"
				:gap="8"
				teleport>
				<template #trigger="{ toggle }">
					<button
						type="button"
						:class="[$style.chipBtn, Math.abs(playbackRate - 1) > 0.01 && $style.chipActive]"
						:title="t('sheetmusic', 'Playback tempo / speed')"
						data-test="playback-speed-btn"
						@click.stop="toggle">
						{{ speedLabel }}
					</button>
				</template>
				<div :class="$style.speedPopoverBody">
					<div :class="$style.presetGrid">
						<button
							v-for="preset in SPEED_PRESETS"
							:key="preset"
							type="button"
							:class="[$style.presetBtn, Math.abs(playbackRate - preset) < 0.02 && $style.presetBtnActive]"
							@click="emit('update:playbackRate', preset)">
							{{ Math.round(preset * 100) }}%
						</button>
					</div>
					<input
						type="range"
						:min="engineKind === 'midi' ? 0.25 : 0.5"
						:max="engineKind === 'midi' ? 2.0 : 1.5"
						step="0.05"
						:value="playbackRate"
						:class="$style.scrubber"
						:aria-label="t('sheetmusic', 'Playback speed')"
						@input="emit('update:playbackRate', Number(($event.target as HTMLInputElement).value))">
				</div>
			</ViewportPopover>

			<button
				v-if="engineKind === 'audio'"
				type="button"
				:class="[$style.chipBtn, Math.abs(stereoBalance) > 0.1 && $style.chipActive]"
				:title="t('sheetmusic', 'Cycle split-stereo karaoke channel (L+R / L / R)')"
				data-test="playback-stereo-chip"
				@click.stop="cycleStereoBalance">
				{{ stereoLabel }}
			</button>

			<ViewportPopover
				v-model:open="isMixerOpen"
				pane-test-id="playback-mixer-popover-pane"
				:gap="8"
				teleport>
				<template #trigger="{ toggle }">
					<button
						type="button"
						:class="[$style.chipBtn, isMixerOpen && $style.chipActive]"
						:title="t('sheetmusic', 'Open voice & track mixer')"
						data-test="playback-mixer-trigger"
						@click.stop="toggle">
						<TuneVariantIcon :size="16" />
						<span>{{ t('sheetmusic', 'Voices') }}</span>
					</button>
				</template>

				<VoiceMixerPopover
					:sources="sources"
					:selected-source-key="selectedSourceKey"
					:engine-kind="engineKind"
					:channels="channels"
					:stereo-balance="stereoBalance"
					:active-voice-id="activeVoiceId"
					:active-voice-name="activeVoiceName"
					:play-along-mute-my-voice="playAlongMuteMyVoice"
					:voices="voices"
					:can-write="canWrite"
					@select-source="emit('selectSource', $event)"
					@update:stereo-balance="emit('update:stereoBalance', $event)"
					@update:channel-volume="(id, vol) => emit('update:channelVolume', id, vol)"
					@toggle-channel-mute="emit('toggleChannelMute', $event)"
					@toggle-channel-solo="emit('toggleChannelSolo', $event)"
					@toggle-play-along-mute-my-voice="emit('togglePlayAlongMuteMyVoice')"
					@assign-file-voice="(fid, vid) => emit('assignFileVoice', fid, vid)" />
			</ViewportPopover>
		</template>
		<span v-else :class="$style.miniTime">{{ formatClock(currentTime) }}</span>
	</div>
</template>

<style module>
.playbackBar {
	position: relative;
	z-index: 30;
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px 8px;
	padding: 6px 12px;
	max-width: 100%;
	box-sizing: border-box;
	background: color-mix(in srgb, var(--color-main-background, #ffffff) 94%, transparent);
	backdrop-filter: blur(10px);
	border: 1px solid var(--color-border);
	border-radius: 12px;
	box-shadow: 0 4px 16px rgba(0, 0, 0, 0.16);
}

.dockedStage {
	position: absolute;
	left: 50%;
	bottom: 62px;
	transform: translateX(-50%);
	z-index: 29;
	width: min(760px, calc(100vw - 24px));
}

.miniFloatingPill {
	width: auto;
	bottom: 14px;
	padding: 4px 10px;
	border-radius: 999px;
	opacity: 0.88;
}

button[type='button'].transportBtn {
	width: 32px;
	height: 32px;
	min-height: 32px;
	margin: 0;
	padding: 0;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	border: 1px solid var(--color-border);
	border-radius: 999px;
	background: var(--color-background-hover);
	color: var(--color-main-text);
	cursor: pointer;
	flex-shrink: 0;
}

button[type='button'].playPrimary {
	background: var(--color-primary-element, #0082c9);
	border-color: var(--color-primary-element, #0082c9);
	color: var(--color-primary-element-text, #ffffff);
}

.timeReadout,
.miniTime {
	font-size: 0.78rem;
	font-variant-numeric: tabular-nums;
	color: var(--color-text-maxcontrast);
	white-space: nowrap;
}

.scrubber {
	flex: 1;
	min-width: 72px;
	accent-color: var(--color-primary-element, #0082c9);
}

.sourceSelect {
	max-width: 160px;
	min-height: 28px;
	margin: 0;
	padding: 2px 6px;
	border: 1px solid var(--color-border);
	border-radius: 6px;
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.78rem;
}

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

.speedPopover {
	padding: 10px;
	width: 220px;
}

.loopPopover {
	padding: 6px;
	min-width: 190px;
}

.loopPopoverBody {
	display: flex;
	flex-direction: column;
	gap: 2px;
}

button[type='button'].loopActionBtn {
	width: 100%;
	min-height: 32px;
	margin: 0;
	padding: 4px 8px;
	display: flex;
	align-items: center;
	gap: 8px;
	border: none;
	border-radius: 6px;
	background: transparent;
	color: var(--color-main-text);
	font-size: 0.82rem;
	text-align: left;
	cursor: pointer;
}

button[type='button'].loopActionBtn:hover:not(:disabled) {
	background: var(--color-background-hover);
}

button[type='button'].loopActionBtn:disabled {
	opacity: 0.45;
	cursor: not-allowed;
}

.loopActionLabel {
	flex: 1;
}

.loopActionMeta {
	font-size: 0.74rem;
	font-variant-numeric: tabular-nums;
	color: var(--color-text-maxcontrast);
}

.speedPopoverBody {
	display: flex;
	flex-direction: column;
	gap: 8px;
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

@media (max-width: 640px) {
	.dockedStage {
		bottom: 54px;
		width: calc(100vw - 12px);
		padding: 5px 8px;
		gap: 5px;
	}

	.timeReadout {
		display: none;
	}
}
</style>
