<script setup lang="ts">
import { computed } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import type { PlaybackMixerChannel, PlaybackSourceOption } from '../../composables/useSongPlayback'
import type { Voice } from '../../types/song'

const props = withDefaults(defineProps<{
	sources: PlaybackSourceOption[]
	selectedSourceKey: string
	engineKind: 'midi' | 'audio' | null
	channels: PlaybackMixerChannel[]
	stereoBalance: number
	activeVoiceId?: number | null
	activeVoiceName?: string | null
	playAlongMuteMyVoice: boolean
	voices?: Voice[]
	canWrite?: boolean
}>(), {
	activeVoiceId: null,
	activeVoiceName: null,
	voices: () => [],
	canWrite: false,
})

const emit = defineEmits<{
	selectSource: [key: string]
	'update:stereoBalance': [balance: number]
	'update:channelVolume': [channelId: string, volume: number]
	toggleChannelMute: [channelId: string]
	toggleChannelSolo: [channelId: string]
	togglePlayAlongMuteMyVoice: []
	assignFileVoice: [fileId: number, voiceId: number | null]
}>()

const selectedSourceOption = computed(() =>
	props.sources.find((s) => s.key === props.selectedSourceKey) ?? props.sources[0] ?? null,
)

const voiceAssignOptions = computed(() => [
	{ id: null as number | null, name: t('sheetmusic', 'Global (All Voices)') },
	...props.voices.map((v) => ({ id: v.id as number | null, name: v.name })),
])

function getVoiceAssignOption(voiceId?: number) {
	return voiceAssignOptions.value.find((o) => o.id === (voiceId ?? null)) ?? voiceAssignOptions.value[0]
}

function voiceLabelForIds(ids: number[]): string {
	if (!ids || ids.length === 0) return ''
	const map = new Map(props.voices.map((v) => [v.id, v.name]))
	return ids.map((id) => map.get(id) ?? `#${id}`).join(', ')
}
</script>

<template>
	<div :class="$style.mixerPane" data-test="voice-mixer-popover">
		<div v-if="sources.length > 1" :class="$style.section">
			<span :class="$style.sectionLabel">{{ t('sheetmusic', 'Playback source') }}</span>
			<NcSelect
				:model-value="selectedSourceOption"
				:options="sources"
				label="label"
				:clearable="false"
				:input-label="t('sheetmusic', 'Playback source')"
				:class="$style.sourceSelect"
				data-test="mixer-source-select"
				@update:model-value="(opt: PlaybackSourceOption | null) => opt && emit('selectSource', opt.key)" />
		</div>

		<div v-if="engineKind === 'audio'" :class="$style.section">
			<div :class="$style.sectionHeader">
				<span :class="$style.sectionLabel">{{ t('sheetmusic', 'Split-Stereo Karaoke (L/R)') }}</span>
				<div :class="$style.panPresets">
					<button
						type="button"
						:class="[$style.panBtn, stereoBalance <= -0.9 && $style.panBtnActive]"
						data-test="mixer-pan-left"
						@click="emit('update:stereoBalance', -1)">
						L
					</button>
					<button
						type="button"
						:class="[$style.panBtn, Math.abs(stereoBalance) < 0.1 && $style.panBtnActive]"
						data-test="mixer-pan-center"
						@click="emit('update:stereoBalance', 0)">
						L+R
					</button>
					<button
						type="button"
						:class="[$style.panBtn, stereoBalance >= 0.9 && $style.panBtnActive]"
						data-test="mixer-pan-right"
						@click="emit('update:stereoBalance', 1)">
						R
					</button>
				</div>
			</div>
			<input
				type="range"
				min="-1"
				max="1"
				step="0.05"
				:value="stereoBalance"
				:class="$style.slider"
				:aria-label="t('sheetmusic', 'Stereo balance')"
				@input="emit('update:stereoBalance', Number(($event.target as HTMLInputElement).value))">
		</div>

		<div v-if="channels.length > 0" :class="$style.section">
			<div :class="$style.sectionLabel">
				{{ engineKind === 'midi' ? t('sheetmusic', 'MIDI Tracks & Voices') : t('sheetmusic', 'Audio Tracks & Stems') }}
			</div>
			<div :class="$style.channelList">
				<div
					v-for="ch in channels"
					:key="ch.id"
					:class="[$style.channelRow, ch.muted && $style.channelMuted]"
					:data-test="`mixer-channel-${ch.id}`">
					<div :class="$style.channelMeta">
						<div :class="$style.channelTitleLine">
							<span :class="$style.channelName" :title="ch.label">{{ ch.label }}</span>
							<span v-if="ch.voiceIds.length > 0" :class="$style.voicePill">
								{{ voiceLabelForIds(ch.voiceIds) }}
							</span>
							<span v-else-if="ch.sublabel" :class="$style.subBadge">{{ ch.sublabel }}</span>
						</div>
						<NcSelect
							v-if="canWrite && ch.fileId && voices.length > 0"
							:model-value="getVoiceAssignOption(ch.voiceIds[0])"
							:options="voiceAssignOptions"
							label="name"
							:clearable="false"
							:input-label="t('sheetmusic', 'Assign voice')"
							:class="$style.voiceAssignSelect"
							@update:model-value="(opt: { id: number | null } | null) => ch.fileId && emit('assignFileVoice', ch.fileId, opt?.id ?? null)" />
					</div>

					<div :class="$style.channelControls">
						<input
							type="range"
							min="0"
							max="1.5"
							step="0.05"
							:value="ch.volume"
							:class="$style.channelSlider"
							:aria-label="`${ch.label} volume`"
							@input="emit('update:channelVolume', ch.id, Number(($event.target as HTMLInputElement).value))">
						<span :class="$style.volPct">{{ Math.round(ch.volume * 100) }}%</span>
						<button
							type="button"
							:class="[$style.msBtn, ch.muted && $style.muteActive]"
							:aria-pressed="ch.muted"
							:title="t('sheetmusic', 'Mute track')"
							:data-test="`mixer-mute-${ch.id}`"
							@click="emit('toggleChannelMute', ch.id)">
							M
						</button>
						<button
							type="button"
							:class="[$style.msBtn, ch.solo && $style.soloActive]"
							:aria-pressed="ch.solo"
							:title="t('sheetmusic', 'Solo track')"
							:data-test="`mixer-solo-${ch.id}`"
							@click="emit('toggleChannelSolo', ch.id)">
							S
						</button>
					</div>
				</div>
			</div>
		</div>
	</div>
</template>

<style module>
.mixerPane {
	width: min(360px, calc(100vw - 24px));
	max-height: min(72vh, 480px);
	overflow-y: auto;
	padding: 12px;
	display: flex;
	flex-direction: column;
	gap: 12px;
}

.section {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.sectionHeader {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.sectionLabel {
	font-size: 0.76rem;
	font-weight: 600;
	text-transform: uppercase;
	letter-spacing: 0.04em;
	color: var(--color-text-maxcontrast);
}

.sourceSelect {
	height: 32px;
	padding: 0 8px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 6px);
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.85rem;
}

.playAlongRow {
	display: flex;
}

button[type='button'].playAlongBtn {
	width: 100%;
	min-height: 34px;
	margin: 0;
	padding: 6px 10px;
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 6px);
	background: var(--color-background-hover);
	color: var(--color-main-text);
	font-size: 0.84rem;
	cursor: pointer;
}

button[type='button'].playAlongBtnActive {
	background: var(--color-primary-element, #0082c9);
	border-color: var(--color-primary-element, #0082c9);
	color: var(--color-primary-element-text, #ffffff);
}

.panPresets {
	display: inline-flex;
	gap: 4px;
}

button[type='button'].panBtn {
	min-height: 24px;
	margin: 0;
	padding: 2px 8px;
	border: 1px solid var(--color-border);
	border-radius: 999px;
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.75rem;
	font-weight: 600;
	cursor: pointer;
}

button[type='button'].panBtnActive {
	background: var(--color-primary-element, #0082c9);
	border-color: var(--color-primary-element, #0082c9);
	color: var(--color-primary-element-text, #ffffff);
}

.slider {
	width: 100%;
	accent-color: var(--color-primary-element, #0082c9);
}

.channelList {
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.channelRow {
	display: flex;
	flex-direction: column;
	gap: 4px;
	padding: 6px 8px;
	border: 1px solid var(--color-border);
	border-radius: 6px;
	background: var(--color-background-hover);
}

.channelMuted {
	opacity: 0.65;
}

.channelMeta {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 6px;
	min-width: 0;
}

.channelTitleLine {
	display: flex;
	align-items: center;
	gap: 6px;
	min-width: 0;
	flex: 1;
}

.channelName {
	font-size: 0.84rem;
	font-weight: 600;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.voicePill {
	font-size: 0.72rem;
	font-weight: 600;
	padding: 1px 6px;
	border-radius: 999px;
	background: var(--color-primary-element-light);
	color: var(--color-main-text);
	white-space: nowrap;
}

.subBadge {
	font-size: 0.72rem;
	color: var(--color-text-maxcontrast);
	white-space: nowrap;
}

.voiceAssignSelect {
	height: 24px;
	max-width: 110px;
	padding: 0 4px;
	border: 1px solid var(--color-border);
	border-radius: 4px;
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.75rem;
}

.channelControls {
	display: flex;
	align-items: center;
	gap: 6px;
}

.channelSlider {
	flex: 1;
	accent-color: var(--color-primary-element, #0082c9);
}

.volPct {
	width: 36px;
	text-align: right;
	font-size: 0.75rem;
	font-variant-numeric: tabular-nums;
	color: var(--color-text-maxcontrast);
}

button[type='button'].msBtn {
	width: 26px;
	height: 26px;
	min-height: 26px;
	margin: 0;
	padding: 0;
	border: 1px solid var(--color-border);
	border-radius: 4px;
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.74rem;
	font-weight: 700;
	cursor: pointer;
}

button[type='button'].muteActive {
	background: var(--color-error);
	border-color: var(--color-element-error, var(--color-error-text));
	color: var(--color-error-text);
}

button[type='button'].soloActive {
	background: var(--color-warning);
	border-color: var(--color-element-warning, var(--color-warning-text));
	color: var(--color-warning-text);
}
</style>
