<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { translate as t } from '@nextcloud/l10n'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import PlaylistMusicOutlineIcon from 'vue-material-design-icons/PlaylistMusicOutline.vue'
import { fetchSetlist, fetchSetlists } from '../../api/setlists'
import { fetchPracticeData, persistPracticeGoals, removePracticeSession } from '../../api/practiceAndSmartCollections'
import { useLibraryData } from '../../composables/useLibraryData'
import type { Setlist } from '../../types/song'
import { extractSongTempo } from '../../utils/music-tools'
import { downloadPracticeExport } from '../../utils/practice-export'
import {
	computeLibraryTempoProgressions,
	computePracticeAnalytics,
	computeSetlistPracticeSummaries,
	formatPracticeDuration,
	loadPracticeData,
	type PracticeStoreData,
} from '../../utils/practice-tracker'
import PracticeGoalsCard from '../practice/PracticeGoalsCard.vue'
import PracticeHeatmapCard from '../practice/PracticeHeatmapCard.vue'
import PracticeJournalCard from '../practice/PracticeJournalCard.vue'
import PracticeSongListCard from '../practice/PracticeSongListCard.vue'
import TempoProgressionChart from '../practice/TempoProgressionChart.vue'

const props = defineProps<{
	selectedLibrary: number
}>()

const router = useRouter()
const { songs, loadLibraryData } = useLibraryData()

const practiceData = ref<PracticeStoreData>(loadPracticeData(props.selectedLibrary))
const setlists = ref<Setlist[]>([])
const selectedSetlistId = ref<number>(0)

const setlistScopeOptions = computed(() => [
	{ id: 0, label: t('sheetmusic', 'All practiced pieces') },
	...setlists.value.map((sl) => ({ id: sl.id, label: sl.name })),
])

const selectedSetlistScopeOption = computed(() =>
	setlistScopeOptions.value.find((o) => o.id === selectedSetlistId.value) ?? setlistScopeOptions.value[0],
)

async function loadSetlistsWithItems(libraryId: number) {
	if (!libraryId || libraryId <= 0) {
		setlists.value = []
		return
	}
	try {
		const list = await fetchSetlists(libraryId)
		const hydrated = await Promise.all(
			list.map(async (sl) => {
				if (Array.isArray(sl.items) && sl.items.length > 0) return sl
				try {
					return await fetchSetlist(libraryId, sl.id)
				} catch {
					return sl
				}
			}),
		)
		if (props.selectedLibrary !== libraryId) return
		setlists.value = hydrated
		if (selectedSetlistId.value === 0 && hydrated.length > 0) {
			selectedSetlistId.value = hydrated[0].id
		}
	} catch {
		if (props.selectedLibrary === libraryId) {
			setlists.value = []
		}
	}
}

watch(
	() => props.selectedLibrary,
	(libId) => {
		selectedSetlistId.value = 0
		practiceData.value = loadPracticeData(libId)
		if (libId && libId > 0) {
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

const setlistSummaries = computed(() => computeSetlistPracticeSummaries(practiceData.value, setlists.value))

const activeSetlist = computed(() =>
	selectedSetlistId.value > 0
		? setlists.value.find((s) => s.id === selectedSetlistId.value) ?? null
		: null,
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

const scopedSessions = computed(() => {
	const scope = scopeSongIds.value
	return practiceData.value.sessions
		.filter((s) => !scope || scope.has(s.songId))
		.slice()
		.sort((a, b) => b.endedAt - a.endedAt)
})

const recentSessions = computed(() => scopedSessions.value.slice(0, 12))

function handleExport(format: 'csv' | 'json') {
	downloadPracticeExport(
		format,
		practiceData.value,
		scopedSessions.value,
		songs.value,
		activeSetlist.value?.name ?? null,
	)
}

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

const recentlyPracticedTitle = computed(() =>
	activeSetlist.value
		? t('sheetmusic', 'Recently Practiced ({setlist})', { setlist: activeSetlist.value.name }, { escape: false })
		: t('sheetmusic', 'Recently Practiced'),
)

const needsPracticeTitle = computed(() =>
	activeSetlist.value
		? t('sheetmusic', 'Needs Practice ({setlist})', { setlist: activeSetlist.value.name }, { escape: false })
		: t('sheetmusic', 'Least Practiced'),
)

const needsPracticeItems = computed(() => (activeSetlist.value ? analytics.value.leastPracticed : []))

const needsPracticeEmpty = computed(() =>
	activeSetlist.value
		? t('sheetmusic', 'This setlist has no songs yet.')
		: t('sheetmusic', 'Select a setlist above to see which pieces in that program need practice.'),
)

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

function updateReminderEnabled(enabled: boolean) {
	const nextGoals = { ...practiceData.value.goals, reminderEnabled: enabled }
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
</script>

<template>
	<div :class="$style.wrap" data-test="practice-tracker-tool">
		<div :class="$style.scopeBar">
			<div :class="$style.scopeLabel">
				<span>{{ t('sheetmusic', 'Focus setlist') }}</span>
				<NcSelect
					:model-value="selectedSetlistScopeOption"
					:options="setlistScopeOptions"
					label="label"
					:clearable="false"
					:searchable="false"
					:input-label="t('sheetmusic', 'Focus setlist')"
					:class="$style.select"
					data-test="practice-setlist-scope"
					@update:model-value="(opt: { id: number } | null) => { selectedSetlistId = opt?.id ?? 0 }" />
			</div>
			<span :class="$style.hint">
				{{ t('sheetmusic', 'Tip: Open any song and click the Practice icon to run a timer for that piece.') }}
			</span>
		</div>

		<div :class="$style.grid">
			<PracticeGoalsCard
				:analytics="analytics"
				:goals="practiceData.goals"
				@update:daily-goal="updateDailyGoal"
				@update:weekly-goal="updateWeeklyGoal" />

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

			<PracticeSongListCard
				:title="recentlyPracticedTitle"
				:items="analytics.recentlyPracticed"
				:empty-message="t('sheetmusic', 'No practice sessions recorded yet for this selection.')"
				test-id="practice-recent-list"
				@open-song="openSong" />

			<PracticeSongListCard
				:title="needsPracticeTitle"
				:items="needsPracticeItems"
				:empty-message="needsPracticeEmpty"
				test-id="practice-least-list"
				@open-song="openSong" />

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

			<PracticeHeatmapCard
				:sessions="practiceData.sessions"
				:goals="practiceData.goals"
				:today-seconds="analytics.todaySeconds"
				@update:reminder-enabled="updateReminderEnabled" />

			<PracticeJournalCard
				:sessions="recentSessions"
				@open-song="openSong"
				@delete="handleDeleteSession"
				@export="handleExport" />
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

.select {
	padding: 6px 10px;
	border: 1px solid var(--color-border-dark);
	border-radius: var(--border-radius, 6px);
	background: var(--color-main-background);
	color: var(--color-main-text);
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

.fullWidthCard {
	grid-column: 1 / -1;
}

.cardTitle {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	margin: 0;
	font-size: 1rem;
	font-weight: 600;
}

.goalRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	font-size: 0.88rem;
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

.list {
	list-style: none;
	margin: 0;
	padding: 0;
	display: flex;
	flex-direction: column;
	gap: 8px;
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

.songLink {
	border: none;
	background: none;
	padding: 0;
	color: var(--color-main-text);
	font: inherit;
	font-weight: 500;
	cursor: pointer;
	text-align: left;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.songLink:hover {
	color: var(--color-primary-element);
	text-decoration: underline;
}

.songLinkActive {
	font-weight: 700;
	color: var(--color-primary-element);
}

.meta {
	font-size: 0.78rem;
	color: var(--color-text-maxcontrast);
	white-space: nowrap;
}

.empty {
	margin: 0;
	font-size: 0.88rem;
	color: var(--color-text-maxcontrast);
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
</style>
