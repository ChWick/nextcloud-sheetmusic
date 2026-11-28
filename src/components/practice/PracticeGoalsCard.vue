<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { computed } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import FireIcon from 'vue-material-design-icons/Fire.vue'
import {
	formatPracticeDuration,
	type PracticeAnalytics,
	type PracticeGoals,
} from '../../utils/practice-tracker'

const props = defineProps<{
	analytics: PracticeAnalytics
	goals: PracticeGoals
}>()

const emit = defineEmits<{
	'update:daily-goal': [minutes: number]
	'update:weekly-goal': [minutes: number]
}>()

const maxBarMinutes = computed(() =>
	Math.max(10, props.goals.dailyGoalMinutes, ...props.analytics.last7Days.map((b) => b.minutes)),
)
</script>

<template>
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
						:value="goals.dailyGoalMinutes"
						:class="$style.numInput"
						data-test="practice-daily-goal-input"
						@change="emit('update:daily-goal', Number(($event.target as HTMLInputElement).value))">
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
						:value="goals.weeklyGoalMinutes"
						:class="$style.numInput"
						data-test="practice-weekly-goal-input"
						@change="emit('update:weekly-goal', Number(($event.target as HTMLInputElement).value))">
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
</template>

<style module>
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
	margin: 0;
	font-size: 1rem;
	font-weight: 600;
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

.numInput {
	width: 72px;
	padding: 6px 10px;
	border: 1px solid var(--color-border-dark);
	border-radius: var(--border-radius, 6px);
	background: var(--color-main-background);
	color: var(--color-main-text);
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
	background: var(--color-primary-element);
	border-radius: 4px 4px 0 0;
	min-height: 2px;
}

.barLabel {
	font-size: 0.72rem;
	color: var(--color-text-maxcontrast);
}
</style>
