<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { translate as t } from '@nextcloud/l10n'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import FireIcon from 'vue-material-design-icons/Fire.vue'
import PlaylistMusicOutlineIcon from 'vue-material-design-icons/PlaylistMusicOutline.vue'
import { fetchSetlist, fetchSetlists } from '../../api/setlists'
import { fetchPracticeData, persistPracticeGoals, removePracticeSession } from '../../api/practiceAndSmartCollections'
import { useLibraryData } from '../../composables/useLibraryData'
import type { Setlist } from '../../types/song'
import { extractSongTempo } from '../../utils/music-tools'
import {
	computeLibraryTempoProgressions,
	computePracticeAnalytics,
	computeSetlistPracticeSummaries,
	formatPracticeDuration,
	loadPracticeData,
	type PracticeStoreData,
} from '../../utils/practice-tracker'
import TempoProgressionChart from '../practice/TempoProgressionChart.vue'

const props = defineProps<{
	selectedLibrary: number
}>()

const router = useRouter()
const { songs, loadLibraryData } = useLibraryData()

const practiceData = ref<PracticeStoreData>(loadPracticeData(props.selectedLibrary))
const setlists = ref<Setlist[]>([])
const selectedSetlistId = ref<number>(0)

async function loadSetlistsWithItems(libId: number) {
	try {
		const list = await fetchSetlists(libId)
		const hydrated = await Promise.all(
			list.map(async (sl) => {
				if (Array.isArray(sl.items)) return sl
				try {
					return await fetchSetlist(libId, sl.id)
				} catch {
					return sl
				}
			}),
		)
		if (props.selectedLibrary === libId) {
			setlists.value = hydrated
			if (selectedSetlistId.value === 0 && hydrated.length > 0) {
				selectedSetlistId.value = hydrated[0].id
			}
		}
	} catch {
		if (props.selectedLibrary === libId) {
			setlists.value = []
		}
	}
}

watch(
	() => props.selectedLibrary,
	(libId) => {
		practiceData.value = loadPracticeData(libId)
		selectedSetlistId.value = 0
		if (libId > 0) {
			void loadLibraryData(libId)
			void loadSetlistsWithItems(libId)
			void fetchPracticeData(libId).then((loaded) => {
				if (props.selectedLibrary === libId) {
					practiceData.value = loaded
				}
			})
		}
	},
	{ immediate: true },
)

const setlistSummaries = computed(() =>
	computeSetlistPracticeSummaries(practiceData.value, setlists.value),
)

const activeSetlist = computed(() =>
	setlists.value.find((sl) => sl.id === selectedSetlistId.value) ?? null,
)

const scopeSongIds = computed<Set<number> | null>(() => {
	if (!activeSetlist.value) return null
	const ids = (activeSetlist.value.items ?? []).map((item) => item.songId).filter((id) => id > 0)
	return new Set(ids)
})

const analytics = computed(() =>
	computePracticeAnalytics(practiceData.value, songs.value, Date.now(), {
		scopeSongIds: scopeSongIds.value,
	}),
)

const maxBarMinutes = computed(() =>
	Math.max(10, practiceData.value.goals.dailyGoalMinutes, ...analytics.value.last7Days.map((b) => b.minutes)),
)

const recentSessions = computed(() => {
	const scope = scopeSongIds.value
	return practiceData.value.sessions
		.filter((s) => !scope || scope.has(s.songId))
		.slice()
		.sort((a, b) => b.endedAt - a.endedAt)
		.slice(0, 12)
})

const tempoProgressions = computed(() =>
	computeLibraryTempoProgressions(practiceData.value.sessions, songs.value, scopeSongIds.value).slice(0, 6),
)

const songTargetBpmMap = computed(() => {
	const map = new Map<number, number>()
	for (const song of songs.value) {
		const bpm = extractSongTempo(song)
		if (bpm !== null) {
			map.set(song.id, bpm)
		}
	}
	return map
})

async function handleDeleteSession(sessionId: string) {
	await removePracticeSession(props.selectedLibrary, sessionId)
	practiceData.value = loadPracticeData(props.selectedLibrary)
}

function updateDailyGoal(minutes: number) {
	if (!Number.isFinite(minutes)) return
	const nextGoals = { ...practiceData.value.goals, dailyGoalMinutes: Math.max(5, Math.round(minutes)) }
	practiceData.value = { ...practiceData.value, goals: nextGoals }
	void persistPracticeGoals(props.selectedLibrary, nextGoals)
}

function updateWeeklyGoal(minutes: number) {
	if (!Number.isFinite(minutes)) return
	const nextGoals = { ...practiceData.value.goals, weeklyGoalMinutes: Math.max(15, Math.round(minutes)) }
	practiceData.value = { ...practiceData.value, goals: nextGoals }
	void persistPracticeGoals(props.selectedLibrary, nextGoals)
}

function openSong(songId: number) {
	if (!songId || !props.selectedLibrary) return
	router.push({
		name: 'LibraryView',
		params: { library: props.selectedLibrary, view: 'songs' },
		query: { song: String(songId) },
	})
}

function formatLastPracticed(ts: number | null): string {
	if (!ts) return t('sheetmusic', 'Never')
	return new Date(ts).toLocaleDateString()
}
</script>

<template>
	<div :class="$style.wrap" data-test="practice-tracker-tool">
		<div :class="$style.scopeBar">
			<label :class="$style.scopeLabel">
				<span>{{ t('sheetmusic', 'Focus setlist') }}</span>
				<select
					v-model.number="selectedSetlistId"
					:class="$style.select"
					data-test="practice-setlist-scope">
					<option :value="0">{{ t('sheetmusic', 'All practiced pieces') }}</option>
					<option v-for="sl in setlists" :key="sl.id" :value="sl.id">
						{{ sl.name }}
					</option>
				</select>
			</label>
			<span :class="$style.hint">
				{{ t('sheetmusic', 'Tip: Open any song and click the Practice icon to run a timer for that piece.') }}
			</span>
		</div>

		<div :class="$style.grid">
			<!-- Goals & Streak Card -->
			<section :class="$style.card">
				<div :class="$style.cardHeader">
					<h3 :class="$style.cardTitle">{{ t('sheetmusic', 'Practice Goals') }}</h3>
					<span :class="$style.streakBadge" data-test="practice-streak-badge">
						<FireIcon :size="16" />
						{{ t('sheetmusic', '{days}d streak', { days: analytics.currentStreakDays }) }}
					</span>
				</div>

				<div :class="$style.goalBlock">
					<div :class="$style.goalRow">
						<span>{{ t('sheetmusic', 'Today: {done}', { done: formatPracticeDuration(analytics.todaySeconds) }) }}</span>
						<label :class="$style.goalInputWrap">
							<span>{{ t('sheetmusic', 'Goal (min)') }}</span>
							<input
								type="number"
								min="5"
								max="600"
								:value="practiceData.goals.dailyGoalMinutes"
								:class="$style.numInput"
								data-test="practice-daily-goal-input"
								@change="updateDailyGoal(Number(($event.target as HTMLInputElement).value))">
						</label>
					</div>
					<div :class="$style.progressTrack">
						<div :class="$style.progressFill" :style="{ width: `${analytics.dailyProgressPct}%` }" />
					</div>
				</div>

				<div :class="$style.goalBlock">
					<div :class="$style.goalRow">
						<span>{{ t('sheetmusic', 'Last 7 days: {done}', { done: formatPracticeDuration(analytics.weekSeconds) }) }}</span>
						<label :class="$style.goalInputWrap">
							<span>{{ t('sheetmusic', 'Goal (min)') }}</span>
							<input
								type="number"
								min="15"
								max="4200"
								:value="practiceData.goals.weeklyGoalMinutes"
								:class="$style.numInput"
								data-test="practice-weekly-goal-input"
								@change="updateWeeklyGoal(Number(($event.target as HTMLInputElement).value))">
						</label>
					</div>
					<div :class="$style.progressTrack">
						<div :class="$style.progressFill" :style="{ width: `${analytics.weeklyProgressPct}%` }" />
					</div>
				</div>

				<div :class="$style.chart" data-test="practice-7day-chart">
					<div v-for="day in analytics.last7Days" :key="day.dateKey" :class="$style.barCol">
						<div :class="$style.barWrap">
							<div
								:class="$style.barFill"
								:style="{ height: `${Math.min(100, Math.round((day.minutes / maxBarMinutes) * 100))}%` }"
								:title="`${day.label}: ${day.minutes}m`" />
						</div>
						<span :class="$style.barLabel">{{ day.label }}</span>
					</div>
				</div>
			</section>

			<!-- Setlist Practice Progress -->
			<section :class="$style.card" data-test="practice-setlist-progress">
				<h3 :class="$style.cardTitle">
					<PlaylistMusicOutlineIcon :size="18" />
					<span>{{ t('sheetmusic', 'Setlist Readiness') }}</span>
				</h3>
				<p v-if="setlistSummaries.length === 0" :class="$style.empty">
					{{ t('sheetmusic', 'Create a setlist to track readiness and least-practiced pieces per gig.') }}
				</p>
				<ul v-else :class="$style.list">
					<li v-for="sl in setlistSummaries" :key="sl.setlistId" :class="$style.setlistItem">
						<div :class="$style.goalRow">
							<button
								type="button"
								:class="[$style.songLink, selectedSetlistId === sl.setlistId && $style.songLinkActive]"
								:data-test="`practice-setlist-row-${sl.setlistId}`"
								@click="selectedSetlistId = sl.setlistId">
								{{ sl.name }}
							</button>
							<span :class="$style.meta">
								{{ sl.practicedSongs }}/{{ sl.totalSongs }} · {{ formatPracticeDuration(sl.totalSeconds) }}
							</span>
						</div>
						<div :class="$style.progressTrack">
							<div :class="$style.progressFill" :style="{ width: `${sl.coveragePct}%` }" />
						</div>
					</li>
				</ul>
			</section>

			<!-- Recently Practiced -->
			<section :class="$style.card" data-test="practice-recent-list">
				<h3 :class="$style.cardTitle">
					{{ activeSetlist
						? t('sheetmusic', 'Recently Practiced ({setlist})', { setlist: activeSetlist.name }, { escape: false })
						: t('sheetmusic', 'Recently Practiced') }}
				</h3>
				<p v-if="analytics.recentlyPracticed.length === 0" :class="$style.empty">
					{{ t('sheetmusic', 'No practice sessions recorded yet for this selection.') }}
				</p>
				<ul v-else :class="$style.list">
					<li v-for="item in analytics.recentlyPracticed" :key="item.songId" :class="$style.listItem">
						<button type="button" :class="$style.songLink" @click="openSong(item.songId)">
							{{ item.title }}
						</button>
						<span :class="$style.meta">
							{{ formatPracticeDuration(item.totalSeconds) }} · {{ formatLastPracticed(item.lastPracticedAt) }}
						</span>
					</li>
				</ul>
			</section>

			<!-- Least Practiced (Setlist-focused) -->
			<section :class="$style.card" data-test="practice-least-list">
				<h3 :class="$style.cardTitle">
					{{ activeSetlist
						? t('sheetmusic', 'Needs Practice ({setlist})', { setlist: activeSetlist.name }, { escape: false })
						: t('sheetmusic', 'Least Practiced') }}
				</h3>
				<p v-if="!activeSetlist" :class="$style.empty">
					{{ t('sheetmusic', 'Select a setlist above to see which pieces in that program need practice.') }}
				</p>
				<p v-else-if="analytics.leastPracticed.length === 0" :class="$style.empty">
					{{ t('sheetmusic', 'This setlist has no songs yet.') }}
				</p>
				<ul v-else :class="$style.list">
					<li v-for="item in analytics.leastPracticed" :key="item.songId" :class="$style.listItem">
						<button type="button" :class="$style.songLink" @click="openSong(item.songId)">
							{{ item.title }}
						</button>
						<span :class="$style.meta">
							{{ formatPracticeDuration(item.totalSeconds) }} · {{ formatLastPracticed(item.lastPracticedAt) }}
						</span>
					</li>
				</ul>
			</section>

			<!-- Tempo Progression per Song -->
			<section
				v-if="tempoProgressions.length > 0"
				:class="[$style.card, $style.fullWidthCard]"
				data-test="practice-tempo-progression">
				<h3 :class="$style.cardTitle">{{ t('sheetmusic', 'Tempo Progression') }}</h3>
				<div :class="$style.tempoGrid">
					<div
						v-for="item in tempoProgressions"
						:key="item.songId"
						:class="$style.tempoItem"
						:data-test="`practice-tempo-song-${item.songId}`">
						<div :class="$style.goalRow">
							<button type="button" :class="$style.songLink" @click="openSong(item.songId)">
								{{ item.songTitle }}
							</button>
							<span :class="$style.meta">
								{{ t('sheetmusic', '{count} logs', { count: item.points.length }) }}
							</span>
						</div>
						<TempoProgressionChart
							:points="item.points"
							:target-bpm="songTargetBpmMap.get(item.songId) ?? null" />
					</div>
				</div>
			</section>

			<!-- Session Journal / Log -->
			<section :class="[$style.card, $style.fullWidthCard]" data-test="practice-session-log">
				<h3 :class="$style.cardTitle">{{ t('sheetmusic', 'Practice Journal') }}</h3>
				<p v-if="recentSessions.length === 0" :class="$style.empty">
					{{ t('sheetmusic', 'No recorded sessions yet.') }}
				</p>
				<ul v-else :class="$style.list">
					<li v-for="s in recentSessions" :key="s.id" :class="$style.listItem">
						<div :class="$style.sessionMain">
							<button
								v-if="s.songId > 0"
								type="button"
								:class="$style.songLink"
								@click="openSong(s.songId)">
								{{ s.songTitle || t('sheetmusic', 'Song #{id}', { id: s.songId }) }}
							</button>
							<span v-else>{{ s.songTitle || t('sheetmusic', 'General Practice') }}</span>
							<span v-if="s.tempoBpm" :class="$style.bpmTag">{{ s.tempoBpm }} BPM</span>
							<span v-if="s.notes" :class="$style.sessionNote">{{ s.notes }}</span>
						</div>
						<div :class="$style.sessionRight">
							<span :class="$style.meta">
								{{ formatPracticeDuration(s.durationSeconds) }} · {{ formatLastPracticed(s.endedAt) }}
							</span>
							<button
								type="button"
								:class="$style.deleteBtn"
								:aria-label="t('sheetmusic', 'Delete session')"
								:data-test="`practice-log-delete-${s.id}`"
								@click="handleDeleteSession(s.id)">
								<CloseIcon :size="15" />
							</button>
						</div>
					</li>
				</ul>
			</section>
		</div>
	</div>
</template>

<style module>
.wrap {
	display: flex;
	flex-direction: column;
	gap: 16px;
}

.scopeBar {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	padding: 12px 16px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 10px);
	background: var(--color-main-background);
}

.scopeLabel {
	display: inline-flex;
	align-items: center;
	gap: 8px;
	font-size: 0.88rem;
	font-weight: 600;
}

.hint {
	font-size: 0.82rem;
	color: var(--color-text-maxcontrast);
}

.grid {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
	gap: 20px;
}

.card {
	display: flex;
	flex-direction: column;
	gap: 14px;
	padding: 20px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 10px);
	background: var(--color-main-background);
}

.cardHeader {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.cardTitle {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	margin: 0;
	font-size: 1rem;
	font-weight: 600;
}

.select,
.numInput {
	padding: 6px 10px;
	border: 1px solid var(--color-border-dark);
	border-radius: var(--border-radius, 6px);
	background: var(--color-main-background);
	color: var(--color-main-text);
}

.numInput {
	width: 72px;
}

.streakBadge {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	padding: 3px 10px;
	border-radius: 999px;
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
	font-size: 0.82rem;
	font-weight: 600;
}

.goalBlock {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.goalRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	font-size: 0.88rem;
}

.goalInputWrap {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	font-size: 0.8rem;
	color: var(--color-text-maxcontrast);
}

.progressTrack {
	height: 8px;
	border-radius: 999px;
	background: var(--color-background-dark);
	overflow: hidden;
}

.progressFill {
	height: 100%;
	background: var(--color-primary-element);
	transition: width 0.2s ease;
}

.chart {
	display: grid;
	grid-template-columns: repeat(7, 1fr);
	gap: 8px;
	align-items: end;
	height: 92px;
	padding-top: 8px;
}

.barCol {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 4px;
	height: 100%;
}

.barWrap {
	flex: 1;
	width: 100%;
	max-width: 24px;
	display: flex;
	align-items: flex-end;
	background: var(--color-background-hover);
	border-radius: 4px;
	overflow: hidden;
}

.barFill {
	width: 100%;
	min-height: 2px;
	background: var(--color-primary-element);
}

.barLabel {
	font-size: 0.72rem;
	color: var(--color-text-maxcontrast);
}

.empty {
	margin: 0;
	font-size: 0.88rem;
	color: var(--color-text-maxcontrast);
}

.list {
	list-style: none;
	margin: 0;
	padding: 0;
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.listItem {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
	padding: 6px 0;
	border-bottom: 1px solid var(--color-border);
}

.listItem:last-child {
	border-bottom: none;
}

.setlistItem {
	display: flex;
	flex-direction: column;
	gap: 6px;
	padding: 6px 0;
	border-bottom: 1px solid var(--color-border);
}

.setlistItem:last-child {
	border-bottom: none;
}

button[type='button'].songLink {
	margin: 0;
	padding: 0;
	border: none;
	background: transparent;
	color: var(--color-main-text);
	font-size: 0.9rem;
	font-weight: 500;
	text-align: left;
	cursor: pointer;
}

button[type='button'].songLinkActive {
	color: var(--color-primary-element);
	font-weight: 700;
	text-decoration: underline;
}

button[type='button'].songLink:hover {
	color: var(--color-primary-element);
	text-decoration: underline;
}

.meta {
	font-size: 0.8rem;
	color: var(--color-text-maxcontrast);
	white-space: nowrap;
}

.fullWidthCard {
	grid-column: 1 / -1;
}

.tempoGrid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(260px, 340px));
	gap: 12px;
}

.tempoItem {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.sessionMain {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 8px;
	min-width: 0;
}

.sessionRight {
	display: inline-flex;
	align-items: center;
	gap: 8px;
	flex-shrink: 0;
}

.bpmTag {
	padding: 1px 7px;
	border-radius: 999px;
	background: var(--color-background-dark);
	color: var(--color-main-text);
	font-size: 0.74rem;
	font-weight: 600;
}

.sessionNote {
	font-size: 0.82rem;
	color: var(--color-text-maxcontrast);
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
</style>
