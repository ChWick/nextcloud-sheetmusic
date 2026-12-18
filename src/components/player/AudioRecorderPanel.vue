<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import { showSuccess } from '@nextcloud/dialogs'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import ContentSaveOutlineIcon from 'vue-material-design-icons/ContentSaveOutline.vue'
import DeleteOutlineIcon from 'vue-material-design-icons/DeleteOutline.vue'
import MicrophoneIcon from 'vue-material-design-icons/Microphone.vue'
import PauseIcon from 'vue-material-design-icons/Pause.vue'
import PlayIcon from 'vue-material-design-icons/Play.vue'
import StopIcon from 'vue-material-design-icons/Stop.vue'
import { useAudioRecorder } from '../../composables/useAudioRecorder'
import type { LibraryData } from '../../types/song'
import { formatRecordingDuration } from '../../utils/audio-recorder'

const props = withDefaults(defineProps<{
	libraryId: number
	songId: number
	songTitle: string
	activeVoiceId?: number | null
	activeVoiceName?: string | null
	compact?: boolean
	recorder?: ReturnType<typeof useAudioRecorder> | null
	hideIdlePanel?: boolean
}>(), {
	activeVoiceId: null,
	activeVoiceName: null,
	compact: false,
	recorder: null,
	hideIdlePanel: false,
})

const emit = defineEmits<{
	saved: [data: LibraryData]
}>()

const internalRecorder = props.recorder ? null : useAudioRecorder()
const recorder = props.recorder ?? internalRecorder!
const takeLabel = ref('')

// Reset unsaved recording if song changes
watch(() => props.songId, () => {
	recorder.discardRecording()
	takeLabel.value = ''
})

const shouldRenderPanel = computed(() => {
	if (!props.hideIdlePanel) return true
	return recorder.state.value !== 'idle' || Boolean(recorder.error.value)
})

const elapsedLabel = computed(() => formatRecordingDuration(recorder.elapsedSeconds.value))
const meterWidthPercent = computed(() => `${Math.round(Math.min(1, Math.max(0, recorder.inputLevel.value)) * 100)}%`)

async function handleSave() {
	if (props.libraryId <= 0 || props.songId <= 0) return
	const data = await recorder.saveTake({
		libraryId: props.libraryId,
		songId: props.songId,
		songTitle: props.songTitle,
		label: takeLabel.value,
		voiceIds: props.activeVoiceId ? [props.activeVoiceId] : undefined,
	})
	if (data) {
		takeLabel.value = ''
		showSuccess(t('sheetmusic', 'Rehearsal take saved to song.'))
		emit('saved', data)
	}
}
</script>

<template>
	<div
		v-if="shouldRenderPanel"
		:class="[$style.panel, compact && $style.panelCompact]"
		data-test="audio-recorder-panel">
		<div :class="$style.headerRow">
			<span :class="$style.title">
				<MicrophoneIcon :size="16" />
				{{ t('sheetmusic', 'Rehearsal Recorder') }}
			</span>
			<span v-if="activeVoiceName" :class="$style.voiceHint">
				{{ activeVoiceName }}
			</span>
		</div>

		<p v-if="!recorder.isSupported.value" :class="$style.errorBanner" data-test="audio-recorder-unsupported">
			{{ t('sheetmusic', 'Browser audio recording is not available in this environment.') }}
		</p>

		<p v-else-if="recorder.error.value" :class="$style.errorBanner" data-test="audio-recorder-error">
			{{ recorder.error.value }}
		</p>

		<!-- Idle -->
		<div v-if="recorder.state.value === 'idle'" :class="$style.controlsRow">
			<NcButton
				variant="secondary"
				size="small"
				:disabled="!recorder.isSupported.value"
				data-test="audio-recorder-start"
				@click="recorder.startRecording()">
				<template #icon><MicrophoneIcon :size="16" /></template>
				{{ t('sheetmusic', 'Record Take') }}
			</NcButton>
		</div>

		<!-- Recording / Paused -->
		<div v-else-if="recorder.state.value === 'recording' || recorder.state.value === 'paused'" :class="$style.activeBlock">
			<div :class="$style.statusRow">
				<span
					:class="[$style.recDot, recorder.state.value === 'paused' && $style.recDotPaused]"
					aria-hidden="true" />
				<span :class="$style.clock" data-test="audio-recorder-clock">{{ elapsedLabel }}</span>
				<div :class="$style.meterTrack" aria-hidden="true">
					<div :class="$style.meterFill" :style="{ width: meterWidthPercent }" />
				</div>
			</div>

			<div :class="$style.controlsRow">
				<NcButton
					v-if="recorder.state.value === 'recording'"
					variant="secondary"
					size="small"
					data-test="audio-recorder-pause"
					@click="recorder.pauseRecording()">
					<template #icon><PauseIcon :size="16" /></template>
					{{ t('sheetmusic', 'Pause') }}
				</NcButton>
				<NcButton
					v-else
					variant="secondary"
					size="small"
					data-test="audio-recorder-resume"
					@click="recorder.resumeRecording()">
					<template #icon><PlayIcon :size="16" /></template>
					{{ t('sheetmusic', 'Resume') }}
				</NcButton>
				<NcButton
					variant="primary"
					size="small"
					data-test="audio-recorder-stop"
					@click="recorder.stopRecording()">
					<template #icon><StopIcon :size="16" /></template>
					{{ t('sheetmusic', 'Stop') }}
				</NcButton>
			</div>
		</div>

		<!-- Recorded (Review & Save) -->
		<div v-else :class="$style.reviewBlock" data-test="audio-recorder-review">
			<audio
				v-if="recorder.previewUrl.value"
				:src="recorder.previewUrl.value"
				controls
				:class="$style.previewAudio"
				data-test="audio-recorder-preview" />

			<NcTextField
				v-model="takeLabel"
				:label="t('sheetmusic', 'Take name (optional)')"
				:placeholder="t('sheetmusic', 'e.g. Slow tempo run-through')"
				data-test="audio-recorder-label" />

			<div :class="$style.controlsRow">
				<NcButton
					variant="primary"
					size="small"
					:disabled="recorder.isSaving.value"
					data-test="audio-recorder-save"
					@click="handleSave">
					<template #icon><ContentSaveOutlineIcon :size="16" /></template>
					{{ recorder.isSaving.value ? t('sheetmusic', 'Saving…') : t('sheetmusic', 'Save to Song') }}
				</NcButton>
				<NcButton
					variant="tertiary"
					size="small"
					:disabled="recorder.isSaving.value"
					data-test="audio-recorder-discard"
					@click="recorder.discardRecording()">
					<template #icon><DeleteOutlineIcon :size="16" /></template>
					{{ t('sheetmusic', 'Discard') }}
				</NcButton>
			</div>
		</div>
	</div>
</template>

<style module>
.panel {
	display: flex;
	flex-direction: column;
	gap: 8px;
	padding: 10px 12px;
	border: 1px solid var(--color-border);
	border-radius: 10px;
	background: var(--color-background-hover);
}

.panelCompact {
	padding: 8px 10px;
}

.headerRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.title {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	font-size: 0.84rem;
	font-weight: 600;
	color: var(--color-main-text);
}

.voiceHint {
	font-size: 0.74rem;
	padding: 1px 7px;
	border-radius: 999px;
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
}

.errorBanner {
	margin: 0;
	padding: 6px 8px;
	border-radius: 6px;
	background: var(--color-error);
	color: var(--color-error-text, var(--color-main-text));
	font-size: 0.78rem;
}

.activeBlock,
.reviewBlock {
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.statusRow {
	display: flex;
	align-items: center;
	gap: 8px;
}

.recDot {
	width: 10px;
	height: 10px;
	border-radius: 999px;
	background: var(--color-element-error, #e9322d);
	flex-shrink: 0;
}

.recDotPaused {
	background: var(--color-element-warning, #eca700);
}

.clock {
	font-size: 0.84rem;
	font-weight: 600;
	font-variant-numeric: tabular-nums;
	color: var(--color-main-text);
	min-width: 40px;
}

.meterTrack {
	flex: 1;
	height: 8px;
	border-radius: 999px;
	background: var(--color-background-dark);
	overflow: hidden;
}

.meterFill {
	height: 100%;
	border-radius: 999px;
	background: var(--color-primary-element);
	transition: width 80ms linear;
}

.controlsRow {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 8px;
}

.previewAudio {
	width: 100%;
	height: 36px;
}
</style>
