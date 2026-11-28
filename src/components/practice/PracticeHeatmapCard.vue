<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { computed, ref } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import BellOutlineIcon from 'vue-material-design-icons/BellOutline.vue'
import CheckCircleOutlineIcon from 'vue-material-design-icons/CheckCircleOutline.vue'
import {
	computeGoalReminderState,
	computePracticeHeatmap,
	type PracticeGoals,
	type PracticeSession,
} from '../../utils/practice-tracker'

const props = defineProps<{
	sessions: PracticeSession[]
	goals: PracticeGoals
	todaySeconds: number
}>()

const emit = defineEmits<{
	'update:reminder-enabled': [enabled: boolean]
}>()

const rangeDays = ref<28 | 84>(84)

const cells = computed(() =>
	computePracticeHeatmap(props.sessions, props.goals.dailyGoalMinutes, rangeDays.value),
)

const activeDaysCount = computed(() => cells.value.filter((c) => c.level > 0).length)

const reminderState = computed(() =>
	computeGoalReminderState(props.todaySeconds, props.goals.dailyGoalMinutes),
)

function onToggleReminder(event: Event) {
	const enabled = (event.target as HTMLInputElement).checked
	if (enabled && typeof window !== 'undefined' && 'Notification' in window && window.Notification.permission === 'default') {
		void window.Notification.requestPermission()
	}
	emit('update:reminder-enabled', enabled)
}
</script>

<template>
	<section :class="$style.card" data-test="practice-heatmap-card">
		<div :class="$style.header">
			<div :class="$style.titleGroup">
				<h3 :class="$style.cardTitle">{{ t('sheetmusic', 'Practice Activity') }}</h3>
				<span :class="$style.meta" data-test="practice-heatmap-active-days">
					{{ t('sheetmusic', '{active} / {total} active days', { active: activeDaysCount, total: cells.length }) }}
				</span>
			</div>
			<div :class="$style.controls">
				<div :class="$style.rangeToggle" role="group" :aria-label="t('sheetmusic', 'Activity range')">
					<button
						type="button"
						:class="[$style.rangeBtn, rangeDays === 28 && $style.rangeBtnActive]"
						data-test="practice-heatmap-range-30"
						@click="rangeDays = 28">
						{{ t('sheetmusic', '30d') }}
					</button>
					<button
						type="button"
						:class="[$style.rangeBtn, rangeDays === 84 && $style.rangeBtnActive]"
						data-test="practice-heatmap-range-90"
						@click="rangeDays = 84">
						{{ t('sheetmusic', '90d') }}
					</button>
				</div>
				<label :class="$style.reminderToggle">
					<input
						type="checkbox"
						:checked="Boolean(goals.reminderEnabled)"
						data-test="practice-reminder-toggle"
						@change="onToggleReminder">
					<BellOutlineIcon :size="15" />
					<span>{{ t('sheetmusic', 'Daily reminder') }}</span>
				</label>
			</div>
		</div>

		<div
			:class="[$style.statusBanner, reminderState.goalMet && $style.statusMet]"
			data-test="practice-goal-status">
			<CheckCircleOutlineIcon v-if="reminderState.goalMet" :size="16" />
			<BellOutlineIcon v-else :size="16" />
			<span v-if="reminderState.goalMet">
				{{ t('sheetmusic', 'Daily practice goal reached!') }}
			</span>
			<span v-else>
				{{ t('sheetmusic', '{remaining} min left to reach today’s {goal} min goal.', {
					remaining: reminderState.remainingMinutes,
					goal: goals.dailyGoalMinutes,
				}) }}
			</span>
		</div>

		<div
			:class="$style.grid"
			:style="{ gridTemplateColumns: `repeat(${Math.ceil(cells.length / 7)}, minmax(12px, 16px))` }"
			data-test="practice-heatmap-grid">
			<div
				v-for="cell in cells"
				:key="cell.dateKey"
				:class="[
					$style.cell,
					$style[`level${cell.level}`],
					cell.isToday && $style.cellToday,
				]"
				:title="`${cell.label}: ${cell.minutes}m`"
				:data-level="cell.level"
				data-test="practice-heatmap-cell" />
		</div>
	</section>
</template>

<style module>
.card {
	grid-column: 1 / -1;
	display: flex;
	flex-direction: column;
	gap: 12px;
	padding: 20px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 10px);
	background: var(--color-main-background);
}

.header {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
}

.titleGroup {
	display: inline-flex;
	align-items: baseline;
	gap: 10px;
}

.cardTitle {
	margin: 0;
	font-size: 1rem;
	font-weight: 600;
}

.meta {
	font-size: 0.78rem;
	color: var(--color-text-maxcontrast);
}

.controls {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 12px;
}

.rangeToggle {
	display: inline-flex;
	border: 1px solid var(--color-border-dark);
	border-radius: var(--border-radius, 6px);
	overflow: hidden;
}

.rangeBtn {
	padding: 3px 10px;
	border: none;
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.78rem;
	cursor: pointer;
}

.rangeBtnActive {
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
	font-weight: 600;
}

.reminderToggle {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	font-size: 0.82rem;
	color: var(--color-main-text);
	cursor: pointer;
}

.statusBanner {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	padding: 6px 10px;
	border-radius: var(--border-radius, 6px);
	background: var(--color-background-hover);
	color: var(--color-main-text);
	font-size: 0.82rem;
}

.statusMet {
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
	font-weight: 500;
}

.grid {
	display: grid;
	grid-auto-flow: column;
	grid-template-rows: repeat(7, 14px);
	gap: 4px;
	overflow-x: auto;
	padding: 2px 0;
}

.cell {
	width: 14px;
	height: 14px;
	border-radius: 3px;
	background: var(--color-background-hover);
}

.level0 {
	background: var(--color-background-hover);
}

.level1 {
	background: color-mix(in srgb, var(--color-primary-element) 28%, var(--color-main-background));
}

.level2 {
	background: color-mix(in srgb, var(--color-primary-element) 52%, var(--color-main-background));
}

.level3 {
	background: color-mix(in srgb, var(--color-primary-element) 78%, var(--color-main-background));
}

.level4 {
	background: var(--color-primary-element);
}

.cellToday {
	outline: 1.5px solid var(--color-main-text);
	outline-offset: 1px;
}
</style>
