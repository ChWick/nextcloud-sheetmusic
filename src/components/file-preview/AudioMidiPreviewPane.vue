<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import DownloadIcon from 'vue-material-design-icons/Download.vue'
import MusicNoteIcon from 'vue-material-design-icons/MusicNote.vue'
import OpenInNewIcon from 'vue-material-design-icons/OpenInNew.vue'
import PauseIcon from 'vue-material-design-icons/Pause.vue'
import PlayIcon from 'vue-material-design-icons/Play.vue'
import StopIcon from 'vue-material-design-icons/Stop.vue'
import VolumeHighIcon from 'vue-material-design-icons/VolumeHigh.vue'
import VolumeOffIcon from 'vue-material-design-icons/VolumeOff.vue'
import { AudioStemEngine, type AudioStemEngineSnapshot } from '../../utils/audio-stem-engine'
import { formatFileSize, getFileExtensionLower, getFileName } from '../../utils/file'
import { MidiPlayerEngine, type MidiEngineSnapshot, type MidiTrackChannelState } from '../../utils/midi-player-engine'

const props = withDefaults(defineProps<{
	kind: 'midi' | 'audio'
	filePath: string
	fileName?: string
	binaryData?: Uint8Array | null
	fileSizeBytes?: number | null
	showExternalButton?: boolean
}>(), {
	fileName: '',
	binaryData: null,
	fileSizeBytes: null,
	showExternalButton: true,
})

const emit = defineEmits<{
	openExternal: []
}>()

const SPEED_PRESETS = [0.5, 0.75, 0.85, 1.0, 1.15, 1.25, 1.5]

const isPlaying = ref(false)
const currentTime = ref(0)
const duration = ref(0)
const playbackRate = ref(1.0)
const bpm = ref<number | null>(null)
const stereoBalance = ref(0)
const midiChannels = ref<MidiTrackChannelState[]>([])
const parseError = ref('')

const midiEngine = new MidiPlayerEngine((snap: MidiEngineSnapshot) => {
	if (props.kind !== 'midi') return
	applyMidiSnapshot(snap)
})

const audioEngine = new AudioStemEngine((snap: AudioStemEngineSnapshot) => {
	if (props.kind !== 'audio') return
	applyAudioSnapshot(snap)
})

function applyMidiSnapshot(snap: MidiEngineSnapshot) {
	isPlaying.value = snap.isPlaying
	currentTime.value = snap.currentTime
	duration.value = snap.duration
	playbackRate.value = snap.playbackRate
	bpm.value = snap.bpm
	midiChannels.value = snap.channels
}

function applyAudioSnapshot(snap: AudioStemEngineSnapshot) {
	isPlaying.value = snap.isPlaying
	currentTime.value = snap.currentTime
	duration.value = snap.duration
	playbackRate.value = snap.playbackRate
	stereoBalance.value = snap.stereoBalance
	bpm.value = null
	midiChannels.value = []
}

function resetState() {
	midiEngine.stop()
	audioEngine.stop()
	isPlaying.value = false
	currentTime.value = 0
	duration.value = 0
	playbackRate.value = 1.0
	bpm.value = null
	stereoBalance.value = 0
	midiChannels.value = []
	parseError.value = ''
}

function loadSource() {
	resetState()
	if (props.kind === 'midi') {
		if (!props.binaryData || props.binaryData.byteLength === 0) {
			return
		}
		try {
			const snap = midiEngine.loadMidiBytes(props.binaryData)
			applyMidiSnapshot(snap)
			if (snap.duration <= 0 && snap.channels.length === 0) {
				parseError.value = t('sheetmusic', 'This MIDI file contains no playable notes.')
			}
		} catch (err) {
			console.error('Failed to parse MIDI file:', err)
			parseError.value = t('sheetmusic', 'Could not parse the MIDI file.')
		}
		return
	}

	if (!props.filePath) {
		return
	}
	const snap = audioEngine.loadTracks([{
		id: 'preview-audio',
		label: displayFileName.value,
		url: props.filePath,
		voiceIds: [],
	}])
	applyAudioSnapshot(snap)
}

const displayFileName = computed(() => props.fileName || getFileName(props.filePath))

const formatBadge = computed(() => {
	const ext = getFileExtensionLower(displayFileName.value)
	if (ext) {
		return ext.slice(1).toUpperCase()
	}
	return props.kind === 'midi' ? 'MIDI' : 'AUDIO'
})

const formattedSize = computed(() => (
	props.fileSizeBytes && props.fileSizeBytes > 0 ? formatFileSize(props.fileSizeBytes) : ''
))

const stereoLabel = computed(() => {
	if (stereoBalance.value <= -0.9) return 'L'
	if (stereoBalance.value >= 0.9) return 'R'
	return 'L+R'
})

const canPlay = computed(() => {
	if (parseError.value) return false
	if (props.kind === 'midi') {
		return duration.value > 0
	}
	return Boolean(props.filePath)
})

function formatClock(sec: number): string {
	if (!Number.isFinite(sec) || sec < 0) return '0:00'
	const m = Math.floor(sec / 60)
	const s = Math.floor(sec % 60)
	return `${m}:${String(s).padStart(2, '0')}`
}

function togglePlay() {
	if (!canPlay.value) return
	if (props.kind === 'midi') {
		if (isPlaying.value) {
			midiEngine.pause()
		} else {
			midiEngine.play()
		}
	} else {
		if (isPlaying.value) {
			audioEngine.pause()
		} else {
			void audioEngine.play()
		}
	}
}

function stopPlayback() {
	if (props.kind === 'midi') {
		midiEngine.stop()
	} else {
		audioEngine.stop()
	}
}

function onSeekInput(event: Event) {
	const value = Number((event.target as HTMLInputElement).value)
	if (!Number.isFinite(value)) return
	if (props.kind === 'midi') {
		midiEngine.seek(value)
	} else {
		audioEngine.seek(value)
	}
}

function setSpeed(rate: number) {
	if (props.kind === 'midi') {
		midiEngine.setPlaybackRate(rate)
	} else {
		audioEngine.setPlaybackRate(rate)
	}
}

function cycleStereoBalance() {
	if (props.kind !== 'audio') return
	if (Math.abs(stereoBalance.value) < 0.1) {
		audioEngine.setStereoBalance(-1)
	} else if (stereoBalance.value < 0) {
		audioEngine.setStereoBalance(1)
	} else {
		audioEngine.setStereoBalance(0)
	}
}

function toggleMidiMute(channelId: string) {
	midiEngine.toggleChannelMute(channelId)
}

function toggleMidiSolo(channelId: string) {
	midiEngine.toggleChannelSolo(channelId)
}

function onMidiVolumeInput(channelId: string, event: Event) {
	const value = Number((event.target as HTMLInputElement).value)
	if (!Number.isFinite(value)) return
	midiEngine.setChannelVolume(channelId, value)
}

watch(
	() => [props.kind, props.filePath, props.binaryData] as const,
	() => {
		loadSource()
	},
	{ immediate: true },
)

onUnmounted(() => {
	midiEngine.destroy()
	audioEngine.destroy()
})
</script>

<template>
	<div :class="$style.container" data-test="audio-midi-preview-pane" :data-kind="kind">
		<div :class="$style.card">
			<div :class="$style.header">
				<div :class="$style.iconCircle">
					<MusicNoteIcon v-if="kind === 'midi'" :size="26" />
					<VolumeHighIcon v-else :size="26" />
				</div>
				<div :class="$style.headerMeta">
					<div :class="$style.badges">
						<span :class="$style.formatBadge">{{ formatBadge }}</span>
						<span v-if="bpm && kind === 'midi'" :class="$style.metaPill" data-test="midi-bpm-badge">
							{{ bpm }} BPM
						</span>
						<span v-if="formattedSize" :class="$style.metaPill">{{ formattedSize }}</span>
					</div>
					<h3 :class="$style.fileName" :title="displayFileName">{{ displayFileName }}</h3>
				</div>
			</div>

			<p v-if="parseError" :class="$style.errorNotice" role="alert" data-test="audio-midi-error">
				{{ parseError }}
			</p>

			<div v-else :class="$style.playerControls">
				<div :class="$style.transportRow">
					<NcButton
						variant="primary"
						:disabled="!canPlay"
						:aria-label="isPlaying ? t('sheetmusic', 'Pause') : t('sheetmusic', 'Play')"
						data-test="audio-midi-play-btn"
						@click="togglePlay">
						<template #icon>
							<PauseIcon v-if="isPlaying" :size="20" />
							<PlayIcon v-else :size="20" />
						</template>
						{{ isPlaying ? t('sheetmusic', 'Pause') : t('sheetmusic', 'Play') }}
					</NcButton>

					<NcButton
						variant="secondary"
						:disabled="!canPlay || (!isPlaying && currentTime === 0)"
						:aria-label="t('sheetmusic', 'Stop')"
						data-test="audio-midi-stop-btn"
						@click="stopPlayback">
						<template #icon>
							<StopIcon :size="20" />
						</template>
					</NcButton>

					<NcButton
						v-if="kind === 'audio'"
						variant="tertiary"
						:title="t('sheetmusic', 'Stereo balance (Left / Both / Right)')"
						data-test="audio-midi-stereo-btn"
						@click="cycleStereoBalance">
						{{ stereoLabel }}
					</NcButton>
				</div>

				<div :class="$style.seekRow">
					<span :class="$style.timeLabel">{{ formatClock(currentTime) }}</span>
					<input
						type="range"
						min="0"
						:max="duration > 0 ? duration : 1"
						step="0.1"
						:value="currentTime"
						:disabled="duration <= 0"
						:class="$style.seekSlider"
						:aria-label="t('sheetmusic', 'Playback position')"
						data-test="audio-midi-seek"
						@input="onSeekInput">
					<span :class="$style.timeLabel">{{ formatClock(duration) }}</span>
				</div>

				<div :class="$style.speedRow" role="group" :aria-label="t('sheetmusic', 'Playback speed')">
					<span :class="$style.speedLabel">{{ t('sheetmusic', 'Speed') }}</span>
					<div :class="$style.speedPills">
						<button
							v-for="preset in SPEED_PRESETS"
							:key="preset"
							type="button"
							:class="[$style.speedPill, Math.abs(playbackRate - preset) < 0.01 && $style.speedPillActive]"
							:aria-pressed="Math.abs(playbackRate - preset) < 0.01"
							:data-test="`audio-midi-speed-${preset}`"
							@click="setSpeed(preset)">
							{{ Math.round(preset * 100) }}%
						</button>
					</div>
				</div>
			</div>

			<div v-if="kind === 'midi' && midiChannels.length > 0" :class="$style.tracksSection" data-test="midi-tracks-section">
				<div :class="$style.tracksHeader">
					<span>{{ t('sheetmusic', 'Tracks ({count})', { count: midiChannels.length }) }}</span>
				</div>
				<div :class="$style.tracksList">
					<div
						v-for="ch in midiChannels"
						:key="ch.id"
						:class="[$style.trackRow, ch.muted && $style.trackRowMuted]"
						data-test="midi-track-row">
						<div :class="$style.trackInfo">
							<span :class="$style.trackName" :title="ch.name">{{ ch.name }}</span>
							<span :class="$style.trackMeta">
								{{ ch.instrumentName }} · {{ t('sheetmusic', '{count} notes', { count: ch.noteCount }) }}
							</span>
						</div>
						<div :class="$style.trackControls">
							<button
								type="button"
								:class="[$style.trackToggleBtn, ch.muted && $style.trackMuteActive]"
								:title="ch.muted ? t('sheetmusic', 'Unmute track') : t('sheetmusic', 'Mute track')"
								:aria-label="ch.muted ? t('sheetmusic', 'Unmute track') : t('sheetmusic', 'Mute track')"
								:aria-pressed="ch.muted"
								data-test="midi-track-mute"
								@click="toggleMidiMute(ch.id)">
								<VolumeOffIcon v-if="ch.muted" :size="15" />
								<span v-else>M</span>
							</button>
							<button
								type="button"
								:class="[$style.trackToggleBtn, ch.solo && $style.trackSoloActive]"
								:title="ch.solo ? t('sheetmusic', 'Disable solo') : t('sheetmusic', 'Solo track')"
								:aria-label="ch.solo ? t('sheetmusic', 'Disable solo') : t('sheetmusic', 'Solo track')"
								:aria-pressed="ch.solo"
								data-test="midi-track-solo"
								@click="toggleMidiSolo(ch.id)">
								S
							</button>
							<input
								type="range"
								min="0"
								max="1.5"
								step="0.05"
								:value="ch.volume"
								:class="$style.volumeSlider"
								:aria-label="t('sheetmusic', 'Track volume for {name}', { name: ch.name })"
								@input="onMidiVolumeInput(ch.id, $event)">
						</div>
					</div>
				</div>
			</div>

			<div :class="$style.footerActions">
				<a
					:href="filePath"
					:download="displayFileName"
					:class="$style.downloadLinkBtn"
					data-test="audio-midi-download-btn">
					<DownloadIcon :size="16" />
					<span>{{ t('sheetmusic', 'Download') }}</span>
				</a>
				<NcButton
					v-if="showExternalButton"
					variant="secondary"
					size="small"
					data-test="audio-midi-external-btn"
					@click="emit('openExternal')">
					<template #icon>
						<OpenInNewIcon :size="16" />
					</template>
					{{ t('sheetmusic', 'Open in Nextcloud') }}
				</NcButton>
			</div>
		</div>
	</div>
</template>

<style module>
.container {
	display: flex;
	flex-direction: column;
	align-items: center;
	flex: 1;
	min-height: 0;
	overflow: auto;
	padding: 20px 14px;
	background: var(--color-background-dark);
	box-sizing: border-box;
}

.card {
	width: 100%;
	max-width: 560px;
	display: flex;
	flex-direction: column;
	gap: 16px;
	padding: 20px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 10px);
	background: var(--color-main-background);
	color: var(--color-main-text);
	box-shadow: 0 2px 12px rgba(0, 0, 0, 0.06);
	box-sizing: border-box;
}

.header {
	display: flex;
	align-items: center;
	gap: 12px;
	min-width: 0;
}

.iconCircle {
	display: flex;
	align-items: center;
	justify-content: center;
	width: 48px;
	height: 48px;
	flex-shrink: 0;
	border-radius: 50%;
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text);
}

.headerMeta {
	display: flex;
	flex-direction: column;
	gap: 4px;
	min-width: 0;
	flex: 1;
}

.badges {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 6px;
}

.formatBadge {
	padding: 2px 8px;
	border-radius: 999px;
	background: var(--color-primary-element);
	color: var(--color-primary-element-text);
	font-size: 0.72rem;
	font-weight: 700;
	letter-spacing: 0.04em;
	text-transform: uppercase;
}

.metaPill {
	padding: 2px 8px;
	border-radius: 999px;
	background: var(--color-background-dark);
	color: var(--color-text-maxcontrast);
	font-size: 0.75rem;
	font-weight: 600;
}

.fileName {
	margin: 0;
	font-size: 1rem;
	font-weight: 700;
	color: var(--color-main-text);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.errorNotice {
	margin: 0;
	padding: 10px 12px;
	border: 1px solid var(--color-element-error, var(--color-error-text));
	border-left-width: 4px;
	border-radius: var(--border-radius, 6px);
	background: var(--color-background-hover);
	color: var(--color-main-text);
	font-size: 0.88rem;
}

.playerControls {
	display: flex;
	flex-direction: column;
	gap: 12px;
}

.transportRow {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 8px;
}

.seekRow {
	display: flex;
	align-items: center;
	gap: 10px;
}

.timeLabel {
	font-size: 0.8rem;
	font-variant-numeric: tabular-nums;
	color: var(--color-text-maxcontrast);
	min-width: 34px;
	text-align: center;
}

.seekSlider {
	flex: 1;
	min-width: 0;
	accent-color: var(--color-primary-element);
	cursor: pointer;
}

.speedRow {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 8px;
}

.speedLabel {
	font-size: 0.8rem;
	font-weight: 600;
	color: var(--color-text-maxcontrast);
}

.speedPills {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 4px;
}

.speedPill {
	border: 1px solid var(--color-border);
	border-radius: 999px;
	background: var(--color-main-background);
	color: var(--color-main-text);
	padding: 2px 8px;
	font-size: 0.76rem;
	font-weight: 600;
	cursor: pointer;
}

.speedPill:hover {
	background: var(--color-background-hover);
}

.speedPillActive {
	border-color: var(--color-primary-element);
	background: var(--color-primary-element);
	color: var(--color-primary-element-text);
}

.speedPillActive:hover {
	background: var(--color-primary-element);
}

.tracksSection {
	display: flex;
	flex-direction: column;
	gap: 8px;
	padding-top: 12px;
	border-top: 1px solid var(--color-border);
}

.tracksHeader {
	font-size: 0.82rem;
	font-weight: 700;
	color: var(--color-text-maxcontrast);
	text-transform: uppercase;
	letter-spacing: 0.04em;
}

.tracksList {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.trackRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	flex-wrap: wrap;
	padding: 8px 10px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 6px);
	background: var(--color-background-hover);
}

.trackRowMuted {
	opacity: 0.6;
}

.trackInfo {
	display: flex;
	flex-direction: column;
	min-width: 0;
	flex: 1 1 120px;
}

.trackName {
	font-size: 0.86rem;
	font-weight: 600;
	color: var(--color-main-text);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.trackMeta {
	font-size: 0.75rem;
	color: var(--color-text-maxcontrast);
}

.trackControls {
	display: flex;
	align-items: center;
	gap: 6px;
	flex-shrink: 0;
}

.trackToggleBtn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 26px;
	height: 26px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 6px);
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.75rem;
	font-weight: 700;
	cursor: pointer;
}

.trackToggleBtn:hover {
	background: var(--color-background-dark);
}

.trackMuteActive {
	border-color: var(--color-element-error, var(--color-error-text));
	background: var(--color-error);
	color: var(--color-error-text);
}

.trackSoloActive {
	border-color: var(--color-primary-element);
	background: var(--color-primary-element);
	color: var(--color-primary-element-text);
}

.volumeSlider {
	width: 70px;
	accent-color: var(--color-primary-element);
	cursor: pointer;
}

.footerActions {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 8px;
	padding-top: 10px;
	border-top: 1px solid var(--color-border);
}

.downloadLinkBtn {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	padding: 6px 12px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 8px);
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.85rem;
	font-weight: 600;
	text-decoration: none;
}

.downloadLinkBtn:hover {
	background: var(--color-background-hover);
}
</style>
