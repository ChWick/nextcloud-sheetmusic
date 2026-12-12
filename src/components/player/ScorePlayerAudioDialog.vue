<script setup lang="ts">
import { translate as t } from '@nextcloud/l10n'
import DraggableFloatingDialog from '../DraggableFloatingDialog.vue'
import PlayerPlaybackBar from './PlayerPlaybackBar.vue'
import type { useSongPlayback } from '../../composables/useSongPlayback'
import type { Voice } from '../../types/song'

defineProps<{
	open: boolean
	playback: ReturnType<typeof useSongPlayback>
	activeVoiceId: number | null
	activeVoiceName: string | null
	voices: Voice[]
	canWrite: boolean
}>()

const emit = defineEmits<{
	close: []
	'assign-file-voice': [fileId: number, voiceId: number | null]
	'update:popover-open': [open: boolean]
	'pause-auto-hide': []
	'resume-auto-hide': []
}>()
</script>

<template>
	<DraggableFloatingDialog
		:open="open"
		:title="t('sheetmusic', 'Audio & MIDI Player')"
		:initial-top="64"
		:initial-right="16"
		dialog-test-id="performance-audio-player-dialog"
		@close="emit('close')">
		<PlayerPlaybackBar
			:visible="true"
			:has-playback="playback.hasPlayback.value"
			:is-loading="playback.isLoading.value"
			:is-playing="playback.isPlaying.value"
			:current-time="playback.currentTime.value"
			:duration="playback.duration.value"
			:playback-rate="playback.playbackRate.value"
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
			@toggle-play="playback.togglePlay()"
			@stop="playback.stop()"
			@seek="playback.seek($event)"
			@update:playback-rate="playback.setPlaybackRate($event)"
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
			@update:popover-open="emit('update:popover-open', $event)"
			@pause-auto-hide="emit('pause-auto-hide')"
			@resume-auto-hide="emit('resume-auto-hide')" />
	</DraggableFloatingDialog>
</template>
