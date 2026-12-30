<script setup lang="ts">
import { translate as t } from '@nextcloud/l10n'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import StarIcon from 'vue-material-design-icons/Star.vue'
import StarOutlineIcon from 'vue-material-design-icons/StarOutline.vue'
import { computed } from 'vue'

const stars = defineModel<number | null>('stars', { default: null })
const difficulty = defineModel<number | null>('difficulty', { default: null })

const RATING_LEVELS = [1, 2, 3, 4, 5] as const

const difficultyLabels = computed<Record<number, string>>(() => ({
	1: t('sheetmusic', 'Very Easy'),
	2: t('sheetmusic', 'Easy'),
	3: t('sheetmusic', 'Medium'),
	4: t('sheetmusic', 'Hard'),
	5: t('sheetmusic', 'Very Hard'),
}))

function toggleRating(level: number) {
	stars.value = stars.value === level ? null : level
}

function toggleDifficulty(level: number) {
	difficulty.value = difficulty.value === level ? null : level
}
</script>

<template>
	<div :class="$style.twoColGrid">
		<div :class="$style.pickerBox" data-test="rating-picker">
			<div :class="$style.pickerHeader">
				<span :class="$style.pickerLabel">{{ t('sheetmusic', 'Rating') }}</span>
				<span v-if="stars" :class="$style.pickerValue">{{ t('sheetmusic', '{n} / 5', { n: String(stars) }) }}</span>
				<button
					v-if="stars"
					type="button"
					:class="$style.pickerClearBtn"
					:title="t('sheetmusic', 'Clear rating')"
					:aria-label="t('sheetmusic', 'Clear rating')"
					data-test="rating-clear"
					@click="stars = null">
					<CloseIcon :size="14" />
				</button>
			</div>
			<div
				:class="$style.starsRow"
				role="radiogroup"
				:aria-label="t('sheetmusic', 'Rating')">
				<button
					v-for="level in RATING_LEVELS"
					:key="level"
					type="button"
					role="radio"
					:aria-checked="stars === level"
					:aria-label="t('sheetmusic', '{n} stars', { n: String(level) })"
					:class="[$style.starBtn, (stars ?? 0) >= level && $style.starBtnActive]"
					:data-test="`rating-star-${level}`"
					@click="toggleRating(level)">
					<StarIcon v-if="(stars ?? 0) >= level" :size="20" />
					<StarOutlineIcon v-else :size="20" />
				</button>
			</div>
		</div>

		<div :class="$style.pickerBox" data-test="difficulty-picker">
			<div :class="$style.pickerHeader">
				<span :class="$style.pickerLabel">{{ t('sheetmusic', 'Difficulty') }}</span>
				<span v-if="difficulty" :class="$style.pickerValue">{{ difficultyLabels[difficulty] }}</span>
				<button
					v-if="difficulty"
					type="button"
					:class="$style.pickerClearBtn"
					:title="t('sheetmusic', 'Clear difficulty')"
					:aria-label="t('sheetmusic', 'Clear difficulty')"
					data-test="difficulty-clear"
					@click="difficulty = null">
					<CloseIcon :size="14" />
				</button>
			</div>
			<div
				:class="$style.difficultyRow"
				role="radiogroup"
				:aria-label="t('sheetmusic', 'Difficulty')">
				<button
					v-for="level in RATING_LEVELS"
					:key="level"
					type="button"
					role="radio"
					:aria-checked="difficulty === level"
					:aria-label="difficultyLabels[level]"
					:title="difficultyLabels[level]"
					:class="[$style.difficultyBtn, (difficulty ?? 0) >= level && $style.difficultyBtnActive]"
					:data-test="`difficulty-level-${level}`"
					@click="toggleDifficulty(level)">
					{{ level }}
				</button>
			</div>
		</div>
	</div>
</template>

<style module>
.twoColGrid {
	display: grid;
	grid-template-columns: 1fr;
	gap: 12px;
	min-width: 0;
}

@container (min-width: 520px) {
	.twoColGrid {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}
}

.pickerBox {
	display: flex;
	flex-direction: column;
	gap: 6px;
	padding: 8px 12px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 8px);
	background-color: var(--color-background-dark);
	min-width: 0;
}

.pickerHeader {
	display: flex;
	align-items: center;
	gap: 6px;
	min-height: 20px;
}

.pickerLabel {
	font-size: 0.82rem;
	font-weight: 600;
	color: var(--color-main-text);
}

.pickerValue {
	font-size: 0.78rem;
	color: var(--color-text-maxcontrast);
	margin-inline-start: auto;
}

.pickerClearBtn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 20px;
	height: 20px;
	padding: 0;
	margin: 0;
	border: 0;
	border-radius: var(--border-radius-pill, 999px);
	background: transparent;
	color: var(--color-text-maxcontrast);
	cursor: pointer;
}

.pickerClearBtn:hover {
	background-color: var(--color-background-hover);
	color: var(--color-main-text);
}

.starsRow {
	display: inline-flex;
	align-items: center;
	gap: 4px;
}

.starBtn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: var(--default-clickable-area, 40px);
	height: var(--default-clickable-area, 40px);
	padding: 0;
	margin: 0;
	border: 1px solid transparent;
	border-radius: var(--border-radius, 6px);
	background: transparent;
	color: var(--color-text-maxcontrast);
	cursor: pointer;
	transition: background-color 0.12s ease, color 0.12s ease;
}

.starBtn:hover {
	background-color: var(--color-background-hover);
	color: var(--color-primary-element);
}

.starBtnActive {
	color: var(--color-warning);
}

.difficultyRow {
	display: grid;
	grid-template-columns: repeat(5, minmax(0, 1fr));
	gap: 6px;
}

.difficultyBtn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	min-height: var(--default-clickable-area, 40px);
	padding: 0;
	margin: 0;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 6px);
	background-color: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.9rem;
	font-weight: 600;
	cursor: pointer;
	transition: background-color 0.12s ease, border-color 0.12s ease, color 0.12s ease;
}

.difficultyBtn:hover {
	background-color: var(--color-background-hover);
	border-color: var(--color-primary-element);
}

.difficultyBtnActive {
	background-color: var(--color-primary-element);
	border-color: var(--color-primary-element);
	color: var(--color-primary-element-text);
}
</style>
