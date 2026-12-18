<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import BookOpenPageVariantIcon from 'vue-material-design-icons/BookOpenPageVariant.vue'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import MusicNoteOutlineIcon from 'vue-material-design-icons/MusicNoteOutline.vue'
import PauseIcon from 'vue-material-design-icons/Pause.vue'
import PianoIcon from 'vue-material-design-icons/Piano.vue'
import PlayIcon from 'vue-material-design-icons/Play.vue'
import RayEndIcon from 'vue-material-design-icons/RayEnd.vue'
import RayStartIcon from 'vue-material-design-icons/RayStart.vue'
import RecordIcon from 'vue-material-design-icons/Record.vue'
import RecordCircleOutlineIcon from 'vue-material-design-icons/RecordCircleOutline.vue'
import RepeatIcon from 'vue-material-design-icons/Repeat.vue'
import RepeatOffIcon from 'vue-material-design-icons/RepeatOff.vue'
import StopIcon from 'vue-material-design-icons/Stop.vue'
import TuneVariantIcon from 'vue-material-design-icons/TuneVariant.vue'
import ViewportPopover from '../ViewportPopover.vue'
import AudioRecorderPanel from './AudioRecorderPanel.vue'
import VoiceMixerPopover from './VoiceMixerPopover.vue'
import { useAudioRecorder } from '../../composables/useAudioRecorder'
import type { PlaybackMixerChannel, PlaybackSourceOption } from '../../composables/useSongPlayback'
import type { AudioPageTurnCue, LibraryData, Voice } from '../../types/song'
import {
	formatPitchSemitonesLabel,
	MAX_PITCH_SEMITONES,
	MIN_PITCH_SEMITONES,
	PITCH_PRESETS,
} from '../../utils/audio-pitch-shifter'
import {
	formatPlaybackClock,
	formatStereoBalanceLabel,
	nextStereoBalance,
	PLAYBACK_SPEED_PRESETS,
} from '../../utils/playback-format'

const props = withDefaults(defineProps<{
	visible: boolean
	hasPlayback: boolean
	isLoading?: boolean
	isPlaying: boolean
	currentTime: number
	duration: number
	playbackRate: number
	pitchSemitones?: number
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
	supportsPageSync?: boolean
	pageSyncEnabled?: boolean
	pageSyncRecording?: boolean
	pageSyncCues?: AudioPageTurnCue[]
	currentPage?: number
	totalPages?: number
	canRecord?: boolean
	libraryId?: number
	songId?: number
	songTitle?: string
}>(), {
	isLoading: false,
	pitchSemitones: 0,
	bpm: null,
	activeVoiceId: null,
	activeVoiceName: null,
	voices: () => [],
	canWrite: false,
	dockedInStage: true,
	supportsPageSync: false,
	pageSyncEnabled: true,
	pageSyncRecording: false,
	pageSyncCues: () => [],
	currentPage: 1,
	totalPages: 1,
	canRecord: false,
	libraryId: 0,
	songId: 0,
	songTitle: '',
})

const emit = defineEmits<{
	togglePlay: []
	stop: []
	seek: [seconds: number]
	'update:playbackRate': [rate: number]
	'update:pitchSemitones': [semitones: number]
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
	togglePageSync: []
	togglePageSyncRecord: []
	markPageTurnCue: []
	removePageTurnCue: [index: number]
	clearPageTurnCues: []
	recordingSaved: [data: LibraryData]
	'update:popoverOpen': [open: boolean]
	pauseAutoHide: []
	resumeAutoHide: []
}>()

const recorder = useAudioRecorder()

const isRecorderActive = computed(() =>
	recorder.state.value === 'recording' || recorder.state.value === 'paused',
)

function handleRecordButtonClick() {
	if (isRecorderActive.value) {
		recorder.stopRecording()
		return
	}
	void recorder.startRecording()
}

const isMixerOpen = ref(false)
const isSpeedOpen = ref(false)
const isPitchOpen = ref(false)
const isLoopOpen = ref(false)
const isPageSyncOpen = ref(false)

const SPEED_PRESETS = PLAYBACK_SPEED_PRESETS

watch([isMixerOpen, isSpeedOpen, isPitchOpen, isLoopOpen, isPageSyncOpen], ([mOpen, sOpen, pOpen, lOpen, syncOpen]) => {
	const anyOpen = mOpen || sOpen || pOpen || lOpen || syncOpen
	emit('update:popoverOpen', anyOpen)
	if (anyOpen) {
		emit('pauseAutoHide')
	} else {
		emit('resumeAutoHide')
	}
})

const formatClock = formatPlaybackClock

const pitchLabel = computed(() => formatPitchSemitonesLabel(props.pitchSemitones))

function stepPitch(delta: number) {
	const next = Math.max(MIN_PITCH_SEMITONES, Math.min(MAX_PITCH_SEMITONES, Math.round(props.pitchSemitones + delta)))
	emit('update:pitchSemitones', next)
}

const pageSyncLabel = computed(() => {
	const count = props.pageSyncCues.length
	if (props.pageSyncRecording) {
		return count > 0 ? `${t('sheetmusic', 'Rec')} (${count})` : t('sheetmusic', 'Rec')
	}
	return count > 0 ? `${t('sheetmusic', 'Sync')} (${count})` : t('sheetmusic', 'Sync')
})

const speedLabel = computed(() => {
	const pct = Math.round(props.playbackRate * 100)
	if (props.bpm && props.engineKind === 'midi') {
		return `${pct}% · ${props.bpm} BPM`
	}
	return `${pct}%`
})

const stereoLabel = computed(() => formatStereoBalanceLabel(props.stereoBalance))

function cycleStereoBalance() {
	emit('update:stereoBalance', nextStereoBalance(props.stereoBalance))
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
		v-if="(hasPlayback || canRecord) && (visible || isPlaying || recorder.state.value !== 'idle')"
		:class="[
			$style.playbackShell,
			dockedInStage && $style.dockedStage,
			!visible && isPlaying && $style.miniFloatingPill,
		]"
		data-test="player-playback-bar"
		@mouseenter="emit('pauseAutoHide')"
		@mouseleave="emit('resumeAutoHide')">
		<div :class="$style.playbackBar">
			<button
				v-if="hasPlayback"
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
					v-if="hasPlayback"
					type="button"
					:class="$style.transportBtn"
					:aria-label="t('sheetmusic', 'Stop and rewind')"
					data-test="playback-stop-btn"
					@click.stop="emit('stop')">
					<StopIcon :size="16" />
				</button>

				<button
					v-if="canRecord"
					type="button"
					:class="[$style.transportBtn, $style.recordBtn, isRecorderActive && $style.recordBtnActive]"
					:disabled="!recorder.isSupported.value || recorder.isSaving.value"
					:title="isRecorderActive ? t('sheetmusic', 'Stop recording') : t('sheetmusic', 'Record rehearsal take')"
					:aria-label="isRecorderActive ? t('sheetmusic', 'Stop recording') : t('sheetmusic', 'Record rehearsal take')"
					data-test="playback-record-btn"
					@click.stop="handleRecordButtonClick">
					<StopIcon v-if="isRecorderActive" :size="16" />
					<RecordIcon v-else :size="18" />
				</button>

				<span v-if="!hasPlayback && recorder.state.value === 'idle'" :class="$style.emptyRecordHint">
					{{ t('sheetmusic', 'Press record to capture a rehearsal take') }}
				</span>

				<template v-if="hasPlayback">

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

			<ViewportPopover
				v-model:open="isPitchOpen"
				pane-test-id="playback-pitch-popover"
				:pane-class="$style.speedPopover"
				:gap="8"
				teleport>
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
				<div :class="$style.speedPopoverBody">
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

			<ViewportPopover
				v-if="supportsPageSync"
				v-model:open="isPageSyncOpen"
				pane-test-id="playback-page-sync-popover"
				:pane-class="$style.syncPopover"
				:gap="8"
				teleport>
				<template #trigger="{ toggle }">
					<button
						type="button"
						:class="[
							$style.chipBtn,
							pageSyncRecording && $style.chipRecording,
							!pageSyncRecording && pageSyncEnabled && pageSyncCues.length > 0 && $style.chipActive,
						]"
						:title="t('sheetmusic', 'Audio-synced automatic page turns')"
						data-test="playback-page-sync-btn"
						@click.stop="toggle">
						<RecordCircleOutlineIcon v-if="pageSyncRecording" :size="14" />
						<BookOpenPageVariantIcon v-else :size="14" />
						<span>{{ pageSyncLabel }}</span>
					</button>
				</template>
				<div :class="$style.syncPopoverBody">
					<button
						type="button"
						:class="$style.loopActionBtn"
						data-test="playback-page-sync-toggle"
						@click="emit('togglePageSync')">
						<BookOpenPageVariantIcon :size="16" />
						<span :class="$style.loopActionLabel">{{ t('sheetmusic', 'Auto-turn pages') }}</span>
						<span :class="$style.loopActionMeta">{{ pageSyncEnabled ? t('sheetmusic', 'On') : t('sheetmusic', 'Off') }}</span>
					</button>
					<button
						v-if="canWrite"
						type="button"
						:class="[$style.loopActionBtn, pageSyncRecording && $style.syncRecordingRow]"
						data-test="playback-page-sync-record"
						@click="emit('togglePageSyncRecord')">
						<RecordCircleOutlineIcon :size="16" />
						<span :class="$style.loopActionLabel">
							{{ pageSyncRecording ? t('sheetmusic', 'Stop recording turns') : t('sheetmusic', 'Record page turns') }}
						</span>
					</button>
					<button
						v-if="canWrite"
						type="button"
						:class="$style.loopActionBtn"
						data-test="playback-page-sync-mark"
						@click="emit('markPageTurnCue')">
						<RayStartIcon :size="16" />
						<span :class="$style.loopActionLabel">
							{{ t('sheetmusic', 'Mark page {page}', { page: currentPage }) }}
						</span>
						<span :class="$style.loopActionMeta">{{ formatClock(currentTime) }}</span>
					</button>
					<div v-if="pageSyncCues.length > 0" :class="$style.cueList" data-test="playback-page-sync-cue-list">
						<div
							v-for="(cue, idx) in pageSyncCues"
							:key="`${cue.time}-${cue.page}-${idx}`"
							:class="$style.cueRow">
							<button
								type="button"
								:class="$style.cueJumpBtn"
								:data-test="`playback-page-sync-cue-${idx}`"
								@click="emit('seek', cue.time)">
								<span :class="$style.cueTime">{{ formatClock(cue.time) }}</span>
								<span>→ {{ t('sheetmusic', 'p. {page}', { page: cue.page }) }}</span>
							</button>
							<button
								v-if="canWrite"
								type="button"
								:class="$style.cueRemoveBtn"
								:aria-label="t('sheetmusic', 'Remove page turn cue')"
								:data-test="`playback-page-sync-remove-${idx}`"
								@click="emit('removePageTurnCue', idx)">
								<CloseIcon :size="14" />
							</button>
						</div>
					</div>
					<p v-else :class="$style.cueEmptyHint">
						{{ t('sheetmusic', 'No page-turn cues yet. Mark pages or record turns while playing.') }}
					</p>
					<button
						v-if="canWrite && pageSyncCues.length > 0"
						type="button"
						:class="$style.loopActionBtn"
						data-test="playback-page-sync-clear"
						@click="emit('clearPageTurnCues')">
						<RepeatOffIcon :size="16" />
						<span :class="$style.loopActionLabel">{{ t('sheetmusic', 'Clear all cues') }}</span>
					</button>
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
			</template>
			<span v-else :class="$style.miniTime">{{ formatClock(currentTime) }}</span>
		</div>

		<AudioRecorderPanel
			v-if="canRecord && libraryId > 0 && songId > 0"
			:library-id="libraryId"
			:song-id="songId"
			:song-title="songTitle"
			:active-voice-id="activeVoiceId"
			:active-voice-name="activeVoiceName"
			:recorder="recorder"
			:hide-idle-panel="true"
			:compact="true"
			@saved="emit('recordingSaved', $event)" />

		<div
			v-if="hasPlayback && sources.length > 1 && (visible || !dockedInStage)"
			:class="$style.sourceSelector"
			role="tablist"
			:aria-label="t('sheetmusic', 'Audio & MIDI tracks')"
			data-test="playback-source-selector">
			<button
				v-for="src in sources"
				:key="src.key"
				type="button"
				role="tab"
				:aria-selected="src.key === selectedSourceKey"
				:class="[$style.sourceChip, src.key === selectedSourceKey && $style.sourceChipActive]"
				:data-test="`playback-source-option-${src.key}`"
				@click.stop="emit('selectSource', src.key)">
				<PianoIcon v-if="src.kind === 'midi'" :size="14" />
				<TuneVariantIcon v-else-if="src.kind === 'stems'" :size="14" />
				<MusicNoteOutlineIcon v-else :size="14" />
				<span :class="$style.sourceChipLabel">{{ src.label }}</span>
			</button>
		</div>
	</div>
</template>

<style module>
.playbackShell {
	position: relative;
	z-index: 30;
	display: flex;
	flex-direction: column;
	gap: 8px;
	padding: 6px 12px;
	max-width: 100%;
	box-sizing: border-box;
	background: color-mix(in srgb, var(--color-main-background, #ffffff) 94%, transparent);
	backdrop-filter: blur(10px);
	border: 1px solid var(--color-border);
	border-radius: 12px;
	box-shadow: 0 4px 16px rgba(0, 0, 0, 0.16);
}

.playbackBar {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px 8px;
	max-width: 100%;
	min-width: 0;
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

button[type='button'].recordBtn {
	background: var(--color-element-error, #e9322d);
	border-color: var(--color-element-error, #e9322d);
	color: #ffffff;
}

button[type='button'].recordBtn:hover:not(:disabled) {
	filter: brightness(0.92);
}

button[type='button'].recordBtn:disabled {
	opacity: 0.45;
	cursor: not-allowed;
}

button[type='button'].recordBtnActive {
	box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-element-error, #e9322d) 30%, transparent);
}

.emptyRecordHint {
	font-size: 0.82rem;
	color: var(--color-text-maxcontrast);
}

.sourceSelector {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px;
	padding-top: 6px;
	border-top: 1px solid var(--color-border);
	max-width: 100%;
	min-width: 0;
}

button[type='button'].sourceChip {
	min-height: 28px;
	max-width: 100%;
	margin: 0;
	padding: 3px 9px;
	display: inline-flex;
	align-items: center;
	gap: 5px;
	border: 1px solid var(--color-border);
	border-radius: 999px;
	background: var(--color-background-hover);
	color: var(--color-main-text);
	font-size: 0.78rem;
	font-weight: 500;
	cursor: pointer;
}

button[type='button'].sourceChip:hover {
	border-color: var(--color-primary-element);
}

button[type='button'].sourceChipActive {
	background: var(--color-primary-element-light);
	border-color: var(--color-primary-element);
	color: var(--color-primary-element-light-text, var(--color-main-text));
	font-weight: 600;
}

.sourceChipLabel {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	max-width: 240px;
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

button[type='button'].chipRecording {
	background: var(--color-error, #e9322d);
	border-color: var(--color-error, #e9322d);
	color: #ffffff;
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

.syncPopover {
	padding: 8px;
	width: 248px;
}

.syncPopoverBody {
	display: flex;
	flex-direction: column;
	gap: 4px;
}

button[type='button'].syncRecordingRow {
	color: var(--color-error, #e9322d);
	font-weight: 600;
}

.cueList {
	display: flex;
	flex-direction: column;
	gap: 2px;
	max-height: 168px;
	overflow-y: auto;
	border-top: 1px solid var(--color-border);
	border-bottom: 1px solid var(--color-border);
	padding: 4px 0;
	margin: 2px 0;
}

.cueRow {
	display: flex;
	align-items: center;
	gap: 4px;
}

button[type='button'].cueJumpBtn {
	flex: 1;
	min-height: 26px;
	margin: 0;
	padding: 2px 6px;
	display: flex;
	align-items: center;
	justify-content: space-between;
	border: none;
	border-radius: 6px;
	background: transparent;
	color: var(--color-main-text);
	font-size: 0.78rem;
	cursor: pointer;
}

button[type='button'].cueJumpBtn:hover {
	background: var(--color-background-hover);
}

.cueTime {
	font-variant-numeric: tabular-nums;
	color: var(--color-text-maxcontrast);
}

button[type='button'].cueRemoveBtn {
	width: 24px;
	height: 24px;
	min-height: 24px;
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
}

button[type='button'].cueRemoveBtn:hover {
	background: var(--color-background-hover);
	color: var(--color-error, #e9322d);
}

.cueEmptyHint {
	margin: 4px 6px;
	font-size: 0.74rem;
	line-height: 1.35;
	color: var(--color-text-maxcontrast);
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
