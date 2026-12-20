<script setup lang="ts">
import { computed } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import DraggableFloatingDialog from '../DraggableFloatingDialog.vue'
import PlayerPlaybackBar from './PlayerPlaybackBar.vue'
import type { useAudioPageTurnSync } from '../../composables/useAudioPageTurnSync'
import type { useSongPlayback } from '../../composables/useSongPlayback'
import type { LibraryData, Voice } from '../../types/song'

const props = defineProps<{
	open: boolean
	playback: ReturnType<typeof useSongPlayback>
	pageSync?: ReturnType<typeof useAudioPageTurnSync> | null
	currentPage?: number
	totalPages?: number
	libraryId?: number
	songId?: number
	songTitle?: string
	activeVoiceId: number | null
	activeVoiceName: string | null
	voices: Voice[]
	canWrite: boolean
}>()

const selectedSourceLabel = computed(() => {
	const direct = props.playback.selectedSource?.value?.label
	if (direct) return direct
	const sources = props.playback.availableSources?.value ?? []
	if (sources.length === 0) return ''
	const key = props.playback.selectedSourceKey?.value
	return (sources.find((s) => s.key === key) ?? sources[0])?.label ?? ''
})

const emit = defineEmits<{
	close: []
	'assign-file-voice': [fileId: number, voiceId: number | null]
	'updated-library': [data: LibraryData]
	'update:popover-open': [open: boolean]
	'pause-auto-hide': []
	'resume-auto-hide': []
}>()
</script>

<template>
	<DraggableFloatingDialog
		:open="open"
		:title="t('sheetmusic', 'Audio, MIDI & Recorder')"
		:initial-top="64"
		:initial-right="16"
		dialog-test-id="performance-audio-player-dialog"
		@close="emit('close')">
		<template v-if="selectedSourceLabel" #headerExtra>
			<span
				:class="$style.selectedSourceBadge"
				:title="selectedSourceLabel"
				data-test="audio-dialog-selected-source">
				· {{ selectedSourceLabel }}
			</span>
		</template>
		<PlayerPlaybackBar
			:visible="true"
			:has-playback="playback.hasPlayback.value"
			:is-loading="playback.isLoading.value"
			:is-playing="playback.isPlaying.value"
			:current-time="playback.currentTime.value"
			:duration="playback.duration.value"
			:playback-rate="playback.playbackRate.value"
			:pitch-semitones="playback.pitchSemitones?.value ?? 0"
			:bpm="playback.bpm.value"
			:stereo-balance="playback.stereoBalance.value"
			:loop-a="playback.loopA.value"
			:loop-b="playback.loopB.value"
			:loop-enabled="playback.loopEnabled.value"
			:play-along-mute-my-voice="playback.playAlongMuteMyVoice.value"
			:active-voice-id="activeVoiceId"
			:active-voice-name="activeVoiceName"
			:sources="playback.availableSources.value"
			:selected-source-key="playback.selectedSourceKey.value"
			:engine-kind="playback.activeEngineKind.value"
			:channels="playback.channels.value"
			:voices="voices"
			:can-write="canWrite"
			:docked-in-stage="false"
			:supports-page-sync="Boolean(pageSync) && (totalPages ?? 1) > 1"
			:page-sync-enabled="pageSync?.enabled.value ?? true"
			:page-sync-recording="pageSync?.isRecording.value ?? false"
			:page-sync-cues="pageSync?.cues.value ?? []"
			:current-page="currentPage ?? 1"
			:can-record="canWrite && (libraryId ?? 0) > 0 && (songId ?? 0) > 0"
			:library-id="libraryId ?? 0"
			:song-id="songId ?? 0"
			:song-title="songTitle ?? ''"
			@toggle-play="playback.togglePlay()"
			@stop="playback.stop()"
			@seek="playback.seek($event)"
			@update:playback-rate="playback.setPlaybackRate($event)"
			@update:pitch-semitones="playback.setPitchSemitones($event)"
			@update:stereo-balance="playback.setStereoBalance($event)"
			@mark-loop-a="playback.markLoopA()"
			@mark-loop-b="playback.markLoopB()"
			@clear-loop="playback.clearLoop()"
			@toggle-loop="playback.toggleLoop()"
			@select-source="playback.selectSource($event, playback.isPlaying.value)"
			@update:channel-volume="(id, vol) => playback.setChannelVolume(id, vol)"
			@toggle-channel-mute="playback.toggleChannelMute($event)"
			@toggle-channel-solo="playback.toggleChannelSolo($event)"
			@toggle-play-along-mute-my-voice="playback.togglePlayAlongMuteMyVoice()"
			@assign-file-voice="(fileId, voiceId) => emit('assign-file-voice', fileId, voiceId)"
			@toggle-page-sync="pageSync?.toggleEnabled()"
			@toggle-page-sync-record="pageSync?.toggleRecording()"
			@mark-page-turn-cue="pageSync?.markCurrentPage()"
			@remove-page-turn-cue="pageSync?.removeCue($event)"
			@clear-page-turn-cues="pageSync?.clearCues()"
			@recording-saved="emit('updated-library', $event)"
			@update:popover-open="emit('update:popover-open', $event)"
			@pause-auto-hide="emit('pause-auto-hide')"
			@resume-auto-hide="emit('resume-auto-hide')" />
	</DraggableFloatingDialog>
</template>

<style module>
.selectedSourceBadge {
	font-size: 0.82rem;
	font-weight: 400;
	color: var(--color-text-maxcontrast);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	max-width: 260px;
}
</style>
