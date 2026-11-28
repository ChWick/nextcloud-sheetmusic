<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { computed, onUnmounted, ref, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import PlayIcon from 'vue-material-design-icons/Play.vue'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import SchoolOutlineIcon from 'vue-material-design-icons/SchoolOutline.vue'
import StopIcon from 'vue-material-design-icons/Stop.vue'
import ViewportPopover from '../ViewportPopover.vue'
import TempoProgressionChart from '../practice/TempoProgressionChart.vue'
import {
	fetchPracticeData,
	persistPracticeSession,
	removePracticeSession,
} from '../../api/practiceAndSmartCollections'
import {
	computeSongTempoProgression,
	formatPracticeDuration,
	loadPracticeData,
	type PracticeStoreData,
} from '../../utils/practice-tracker'

const props = withDefaults(defineProps<{
	libraryId: number
	songId: number
	songTitle: string
	targetBpm?: number | null
	syncedBpm?: number | null
	buttonVariant?: 'secondary' | 'tertiary'
}>(), {
	targetBpm: null,
	syncedBpm: null,
	buttonVariant: 'secondary',
})

const emit = defineEmits<{
	'update:syncedBpm': [bpm: number]
	'update:open': [open: boolean]
}>()

const isOpen = ref(false)
const isRunning = ref(false)
const elapsedSeconds = ref(0)
const tempoBpmInput = ref<string>('')
const notesInput = ref<string>('')
const isManualLogOpen = ref(false)
const manualMinutes = ref<number>(15)
const practiceData = ref<PracticeStoreData>(loadPracticeData(props.libraryId))
let timerHandle: ReturnType<typeof setInterval> | null = null

watch(isOpen, (open) => {
	emit('update:open', open)
})

watch(
	() => props.syncedBpm,
	(bpm) => {
		if (typeof bpm === 'number' && Number.isFinite(bpm) && bpm >= 20 && bpm <= 320) {
			const rounded = String(Math.round(bpm))
			if (tempoBpmInput.value !== rounded) {
				tempoBpmInput.value = rounded
			}
		}
	},
	{ immediate: true },
)

watch(tempoBpmInput, () => {
	if (props.syncedBpm === null || props.syncedBpm === undefined) return
	const parsed = parsedTempo()
	if (parsed !== null && parsed !== Math.round(props.syncedBpm)) {
		emit('update:syncedBpm', parsed)
	}
})

watch(
	() => [props.libraryId, props.songId] as const,
	([libId], oldVal) => {
		if (oldVal && elapsedSeconds.value > 0) {
			void flushSession(oldVal[0], oldVal[1], props.songTitle)
		}
		stopTimerInterval()
		isRunning.value = false
		elapsedSeconds.value = 0
		isManualLogOpen.value = false
		practiceData.value = loadPracticeData(libId)
		if (libId > 0) {
			void fetchPracticeData(libId).then((loaded) => {
				if (props.libraryId === libId) {
					practiceData.value = loaded
				}
			})
		}
	},
	{ immediate: true },
)

const songSessions = computed(() =>
	practiceData.value.sessions
		.filter((s) => s.songId === props.songId)
		.sort((a, b) => b.endedAt - a.endedAt),
)

const recentSongSessions = computed(() => songSessions.value.slice(0, 4))

const tempoPoints = computed(() =>
	computeSongTempoProgression(practiceData.value.sessions, props.songId),
)

const showTempoChart = computed(() =>
	tempoPoints.value.length >= 2 || (tempoPoints.value.length === 1 && Boolean(props.targetBpm)),
)

const songTotalSeconds = computed(() =>
	songSessions.value.reduce((sum, s) => sum + s.durationSeconds, 0) + elapsedSeconds.value,
)

const formattedTimer = computed(() => {
	const mins = Math.floor(elapsedSeconds.value / 60)
	const secs = elapsedSeconds.value % 60
	return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
})

function parsedTempo(): number | null {
	const num = Number(tempoBpmInput.value)
	return Number.isFinite(num) && num >= 20 && num <= 320 ? Math.round(num) : null
}

function stopTimerInterval() {
	if (timerHandle) {
		clearInterval(timerHandle)
		timerHandle = null
	}
}

function startTimer() {
	if (isRunning.value) return
	isRunning.value = true
	timerHandle = setInterval(() => {
		elapsedSeconds.value += 1
	}, 1000)
}

async function flushSession(libId = props.libraryId, songId = props.songId, songTitle = props.songTitle) {
	isRunning.value = false
	stopTimerInterval()
	const seconds = elapsedSeconds.value
	elapsedSeconds.value = 0
	if (seconds > 0 && libId > 0) {
		const now = Date.now()
		const bpm = parsedTempo()
		const note = notesInput.value.trim() || null
		notesInput.value = ''
		await persistPracticeSession(
			libId,
			{
				songId,
				songTitle,
				startedAt: now - seconds * 1000,
				endedAt: now,
				durationSeconds: seconds,
				tempoBpm: bpm,
				notes: note,
			},
			{ minSeconds: 1 },
		)
		if (props.libraryId === libId) {
			practiceData.value = loadPracticeData(libId)
		}
	}
}

async function submitManualLog() {
	const mins = Math.max(1, Math.min(600, Math.round(Number(manualMinutes.value) || 0)))
	if (!mins || props.libraryId <= 0) return
	const now = Date.now()
	const seconds = mins * 60
	await persistPracticeSession(
		props.libraryId,
		{
			songId: props.songId,
			songTitle: props.songTitle,
			startedAt: now - seconds * 1000,
			endedAt: now,
			durationSeconds: seconds,
			tempoBpm: parsedTempo(),
			notes: notesInput.value.trim() || null,
		},
		{ minSeconds: 1 },
	)
	notesInput.value = ''
	isManualLogOpen.value = false
	practiceData.value = loadPracticeData(props.libraryId)
}

async function deleteSession(sessionId: string) {
	await removePracticeSession(props.libraryId, sessionId)
	practiceData.value = loadPracticeData(props.libraryId)
}

onUnmounted(() => {
	if (elapsedSeconds.value > 0) {
		void flushSession()
	} else {
		stopTimerInterval()
	}
})
</script>

<template>
	<ViewportPopover
		v-model:open="isOpen"
		pane-test-id="song-practice-popover"
		:pane-class="$style.popover"
		:gap="6">
		<template #trigger="{ toggle }">
			<NcButton
				:variant="isRunning || isOpen ? 'primary' : buttonVariant"
				:title="t('sheetmusic', 'Practice this song')"
				:aria-label="t('sheetmusic', 'Practice this song')"
				:aria-expanded="isOpen"
				data-test="song-practice-button"
				@click="toggle">
				<template #icon>
					<SchoolOutlineIcon :size="20" />
				</template>
				<span v-if="isRunning || elapsedSeconds > 0" :class="$style.liveBadge" data-test="song-practice-live-badge">
					{{ formattedTimer }}
				</span>
			</NcButton>
		</template>

		<div :class="$style.body" role="dialog" :aria-label="t('sheetmusic', 'Practice session')">
			<div :class="$style.header">
				<strong>{{ t('sheetmusic', 'Practice') }}</strong>
				<span :class="$style.statMeta" data-test="song-practice-total">
					{{ t('sheetmusic', 'Total: {time}', { time: formatPracticeDuration(songTotalSeconds) }) }}
				</span>
			</div>

			<div :class="$style.timer" data-test="song-practice-timer-display">{{ formattedTimer }}</div>

			<div :class="$style.metaInputs">
				<input
					v-model="tempoBpmInput"
					type="number"
					min="20"
					max="320"
					:placeholder="t('sheetmusic', 'BPM')"
					:aria-label="t('sheetmusic', 'Tempo (BPM)')"
					:class="$style.bpmInput"
					data-test="song-practice-bpm-input">
				<input
					v-model="notesInput"
					type="text"
					:placeholder="t('sheetmusic', 'Practice note (optional)…')"
					:aria-label="t('sheetmusic', 'Practice note')"
					:class="$style.noteInput"
					data-test="song-practice-note-input">
			</div>

			<div :class="$style.actions">
				<NcButton
					:variant="isRunning ? 'secondary' : 'primary'"
					size="small"
					:data-test="isRunning ? 'song-practice-stop' : 'song-practice-start'"
					@click="isRunning ? flushSession() : startTimer()">
					<template #icon>
						<StopIcon v-if="isRunning" :size="16" />
						<PlayIcon v-else :size="16" />
					</template>
					{{ isRunning ? t('sheetmusic', 'Stop') : t('sheetmusic', 'Start') }}
				</NcButton>
				<NcButton
					variant="tertiary"
					size="small"
					data-test="song-practice-manual-toggle"
					@click="isManualLogOpen = !isManualLogOpen">
					<template #icon><PlusIcon :size="16" /></template>
					{{ t('sheetmusic', 'Log') }}
				</NcButton>
			</div>

			<form
				v-if="isManualLogOpen"
				:class="$style.manualForm"
				data-test="song-practice-manual-form"
				@submit.prevent="submitManualLog">
				<input
					v-model.number="manualMinutes"
					type="number"
					min="1"
					max="600"
					:aria-label="t('sheetmusic', 'Minutes practiced')"
					:class="$style.bpmInput"
					data-test="song-practice-manual-minutes">
				<span :class="$style.statMeta">{{ t('sheetmusic', 'min') }}</span>
				<NcButton type="submit" variant="primary" size="small" data-test="song-practice-manual-submit">
					{{ t('sheetmusic', 'Add') }}
				</NcButton>
			</form>

			<TempoProgressionChart
				v-if="showTempoChart"
				:points="tempoPoints"
				:target-bpm="targetBpm"
				compact />

			<div v-if="recentSongSessions.length > 0" :class="$style.history" data-test="song-practice-history">
				<div
					v-for="s in recentSongSessions"
					:key="s.id"
					:class="$style.historyRow"
					:data-test="`song-practice-session-${s.id}`">
					<div :class="$style.historyInfo">
						<span :class="$style.historyMain">
							<strong>{{ formatPracticeDuration(s.durationSeconds) }}</strong>
							<span v-if="s.tempoBpm" :class="$style.bpmTag">{{ s.tempoBpm }} BPM</span>
							<span :class="$style.statMeta">{{ new Date(s.endedAt).toLocaleDateString() }}</span>
						</span>
						<span v-if="s.notes" :class="$style.historyNote">{{ s.notes }}</span>
					</div>
					<button
						type="button"
						:class="$style.deleteBtn"
						:aria-label="t('sheetmusic', 'Delete session')"
						:data-test="`song-practice-delete-${s.id}`"
						@click="deleteSession(s.id)">
						<CloseIcon :size="14" />
					</button>
				</div>
			</div>

			<div :class="$style.footer">
				<span>{{ t('sheetmusic', '{count} sessions', { count: songSessions.length }) }}</span>
			</div>
		</div>
	</ViewportPopover>
</template>

<style module>
.liveBadge {
	font-variant-numeric: tabular-nums;
	font-size: 0.82rem;
	font-weight: 600;
}

.popover {
	width: min(312px, calc(100vw - 24px));
	padding: 14px;
}

.body {
	display: flex;
	flex-direction: column;
	gap: 10px;
}

.header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	font-size: 0.88rem;
}

.statMeta {
	font-size: 0.78rem;
	color: var(--color-text-maxcontrast);
}

.timer {
	font-size: 1.9rem;
	font-weight: 700;
	font-variant-numeric: tabular-nums;
	text-align: center;
	padding: 2px 0;
}

.metaInputs {
	display: flex;
	gap: 6px;
}

.bpmInput,
.noteInput {
	padding: 5px 8px;
	border: 1px solid var(--color-border-dark);
	border-radius: var(--border-radius, 6px);
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.82rem;
}

.bpmInput {
	width: 84px;
	flex-shrink: 0;
}

.noteInput {
	flex: 1;
	min-width: 0;
}

.actions {
	display: flex;
	justify-content: center;
	gap: 8px;
}

.manualForm {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 6px;
	padding-top: 6px;
	border-top: 1px solid var(--color-border);
}

.history {
	display: flex;
	flex-direction: column;
	gap: 6px;
	max-height: 150px;
	overflow-y: auto;
	padding-top: 6px;
	border-top: 1px solid var(--color-border);
}

.historyRow {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 6px;
	font-size: 0.78rem;
}

.historyInfo {
	display: flex;
	flex-direction: column;
	gap: 2px;
	min-width: 0;
}

.historyMain {
	display: inline-flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 5px;
}

.bpmTag {
	padding: 0 5px;
	border-radius: 999px;
	background: var(--color-background-dark);
	color: var(--color-main-text);
	font-size: 0.72rem;
	font-weight: 600;
}

.historyNote {
	color: var(--color-text-maxcontrast);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

button[type='button'].deleteBtn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	margin: 0;
	padding: 2px;
	border: none;
	background: transparent;
	color: var(--color-text-maxcontrast);
	cursor: pointer;
}

button[type='button'].deleteBtn:hover {
	color: var(--color-error);
}

.footer {
	display: flex;
	justify-content: space-between;
	font-size: 0.76rem;
	color: var(--color-text-maxcontrast);
	padding-top: 6px;
	border-top: 1px solid var(--color-border);
}
</style>
