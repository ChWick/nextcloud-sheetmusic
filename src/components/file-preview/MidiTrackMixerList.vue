<script setup lang="ts">
import { translate as t } from '@nextcloud/l10n'
import VolumeOffIcon from 'vue-material-design-icons/VolumeOff.vue'
import type { MidiTrackChannelState } from '../../utils/midi-player-engine'

defineProps<{
	channels: MidiTrackChannelState[]
}>()

const emit = defineEmits<{
	toggleMute: [channelId: string]
	toggleSolo: [channelId: string]
	changeVolume: [channelId: string, volume: number]
}>()

function onVolumeInput(channelId: string, event: Event) {
	const value = Number((event.target as HTMLInputElement).value)
	if (!Number.isFinite(value)) return
	emit('changeVolume', channelId, value)
}
</script>

<template>
	<div v-if="channels.length > 0" :class="$style.tracksSection" data-test="midi-tracks-section">
		<div :class="$style.tracksHeader">
			<span>{{ t('sheetmusic', 'Tracks ({count})', { count: channels.length }) }}</span>
		</div>
		<div :class="$style.tracksList">
			<div
				v-for="ch in channels"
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
						@click="emit('toggleMute', ch.id)">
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
						@click="emit('toggleSolo', ch.id)">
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
						data-test="midi-track-volume"
						@input="onVolumeInput(ch.id, $event)">
				</div>
			</div>
		</div>
	</div>
</template>

<style module>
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
</style>
