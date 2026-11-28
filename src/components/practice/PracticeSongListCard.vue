<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { translate as t } from '@nextcloud/l10n'
import { formatPracticeDuration, type SongPracticeStat } from '../../utils/practice-tracker'

defineProps<{
	title: string
	items: SongPracticeStat[]
	emptyMessage: string
	testId?: string
}>()

const emit = defineEmits<{
	'open-song': [songId: number]
}>()

function formatLastPracticed(ts: number | null): string {
	if (!ts) return t('sheetmusic', 'Never')
	return new Date(ts).toLocaleDateString()
}
</script>

<template>
	<section :class="$style.card" :data-test="testId">
		<h3 :class="$style.cardTitle">{{ title }}</h3>
		<p v-if="items.length === 0" :class="$style.empty">
			{{ emptyMessage }}
		</p>
		<ul v-else :class="$style.list">
			<li v-for="item in items" :key="item.songId" :class="$style.listItem">
				<button type="button" :class="$style.songLink" @click="emit('open-song', item.songId)">
					{{ item.title }}
				</button>
				<span :class="$style.meta">
					{{ formatPracticeDuration(item.totalSeconds) }} · {{ formatLastPracticed(item.lastPracticedAt) }}
				</span>
			</li>
		</ul>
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

.cardTitle {
	margin: 0;
	font-size: 1rem;
	font-weight: 600;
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
	gap: 8px;
	padding: 6px 0;
	border-bottom: 1px solid var(--color-border);
	font-size: 0.88rem;
}

.listItem:last-child {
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
</style>
