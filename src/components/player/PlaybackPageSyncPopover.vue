<script setup lang="ts">
import { computed } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import BookOpenPageVariantIcon from 'vue-material-design-icons/BookOpenPageVariant.vue'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import RayStartIcon from 'vue-material-design-icons/RayStart.vue'
import RecordCircleOutlineIcon from 'vue-material-design-icons/RecordCircleOutline.vue'
import RepeatOffIcon from 'vue-material-design-icons/RepeatOff.vue'
import ViewportPopover from '../ViewportPopover.vue'
import type { AudioPageTurnCue } from '../../types/song'
import { formatPlaybackClock } from '../../utils/playback-format'

const props = defineProps<{
	open: boolean
	enabled: boolean
	recording: boolean
	cues: AudioPageTurnCue[]
	currentPage: number
	currentTime: number
	canWrite: boolean
}>()

const emit = defineEmits<{
	'update:open': [open: boolean]
	toggle: []
	toggleRecord: []
	markCue: []
	seek: [seconds: number]
	removeCue: [index: number]
	clearCues: []
}>()

const chipLabel = computed(() => {
	const count = props.cues.length
	if (props.recording) {
		return count > 0 ? `${t('sheetmusic', 'Rec')} (${count})` : t('sheetmusic', 'Rec')
	}
	return count > 0 ? `${t('sheetmusic', 'Sync')} (${count})` : t('sheetmusic', 'Sync')
})
</script>

<template>
	<ViewportPopover
		:open="open"
		pane-test-id="playback-page-sync-popover"
		:pane-class="$style.syncPopover"
		:gap="8"
		teleport
		@update:open="emit('update:open', $event)">
		<template #trigger="{ toggle }">
			<button
				type="button"
				:class="[
					$style.chipBtn,
					recording && $style.chipRecording,
					!recording && enabled && cues.length > 0 && $style.chipActive,
				]"
				:title="t('sheetmusic', 'Audio-synced automatic page turns')"
				data-test="playback-page-sync-btn"
				@click.stop="toggle">
				<RecordCircleOutlineIcon v-if="recording" :size="14" />
				<BookOpenPageVariantIcon v-else :size="14" />
				<span>{{ chipLabel }}</span>
			</button>
		</template>
		<div :class="$style.syncPopoverBody">
			<button
				type="button"
				:class="$style.actionBtn"
				data-test="playback-page-sync-toggle"
				@click="emit('toggle')">
				<BookOpenPageVariantIcon :size="16" />
				<span :class="$style.actionLabel">{{ t('sheetmusic', 'Auto-turn pages') }}</span>
				<span :class="$style.actionMeta">{{ enabled ? t('sheetmusic', 'On') : t('sheetmusic', 'Off') }}</span>
			</button>
			<button
				v-if="canWrite"
				type="button"
				:class="[$style.actionBtn, recording && $style.syncRecordingRow]"
				data-test="playback-page-sync-record"
				@click="emit('toggleRecord')">
				<RecordCircleOutlineIcon :size="16" />
				<span :class="$style.actionLabel">
					{{ recording ? t('sheetmusic', 'Stop recording turns') : t('sheetmusic', 'Record page turns') }}
				</span>
			</button>
			<button
				v-if="canWrite"
				type="button"
				:class="$style.actionBtn"
				data-test="playback-page-sync-mark"
				@click="emit('markCue')">
				<RayStartIcon :size="16" />
				<span :class="$style.actionLabel">
					{{ t('sheetmusic', 'Mark page {page}', { page: currentPage }) }}
				</span>
				<span :class="$style.actionMeta">{{ formatPlaybackClock(currentTime) }}</span>
			</button>
			<div v-if="cues.length > 0" :class="$style.cueList" data-test="playback-page-sync-cue-list">
				<div
					v-for="(cue, idx) in cues"
					:key="`${cue.time}-${cue.page}-${idx}`"
					:class="$style.cueRow">
					<button
						type="button"
						:class="$style.cueJumpBtn"
						:data-test="`playback-page-sync-cue-${idx}`"
						@click="emit('seek', cue.time)">
						<span :class="$style.cueTime">{{ formatPlaybackClock(cue.time) }}</span>
						<span>→ {{ t('sheetmusic', 'p. {page}', { page: cue.page }) }}</span>
					</button>
					<button
						v-if="canWrite"
						type="button"
						:class="$style.cueRemoveBtn"
						:aria-label="t('sheetmusic', 'Remove page turn cue')"
						:data-test="`playback-page-sync-remove-${idx}`"
						@click="emit('removeCue', idx)">
						<CloseIcon :size="14" />
					</button>
				</div>
			</div>
			<p v-else :class="$style.cueEmptyHint">
				{{ t('sheetmusic', 'No page-turn cues yet. Mark pages or record turns while playing.') }}
			</p>
			<button
				v-if="canWrite && cues.length > 0"
				type="button"
				:class="$style.actionBtn"
				data-test="playback-page-sync-clear"
				@click="emit('clearCues')">
				<RepeatOffIcon :size="16" />
				<span :class="$style.actionLabel">{{ t('sheetmusic', 'Clear all cues') }}</span>
			</button>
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

button[type='button'].chipRecording {
	background: var(--color-element-error, #e9322d);
	border-color: var(--color-element-error, #e9322d);
	color: var(--color-primary-element-text, #ffffff);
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

button[type='button'].actionBtn {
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

button[type='button'].actionBtn:hover:not(:disabled) {
	background: var(--color-background-hover);
}

.actionLabel {
	flex: 1;
}

.actionMeta {
	font-size: 0.74rem;
	font-variant-numeric: tabular-nums;
	color: var(--color-text-maxcontrast);
}

button[type='button'].syncRecordingRow {
	color: var(--color-error-text, var(--color-element-error, #e9322d));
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
	color: var(--color-element-error, #e9322d);
}

.cueEmptyHint {
	margin: 4px 6px;
	font-size: 0.74rem;
	line-height: 1.35;
	color: var(--color-text-maxcontrast);
}
</style>
