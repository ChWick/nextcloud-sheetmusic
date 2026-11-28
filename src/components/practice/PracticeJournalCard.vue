<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import DownloadIcon from 'vue-material-design-icons/Download.vue'
import type { PracticeSession } from '../../utils/practice-tracker'
import PracticeSessionRow from './PracticeSessionRow.vue'

defineProps<{
	sessions: PracticeSession[]
}>()

const emit = defineEmits<{
	'open-song': [songId: number]
	delete: [sessionId: string]
	export: [format: 'csv' | 'json']
}>()
</script>

<template>
	<section :class="$style.card" data-test="practice-session-log">
		<div :class="$style.header">
			<h3 :class="$style.cardTitle">{{ t('sheetmusic', 'Practice Journal') }}</h3>
			<div :class="$style.exportActions">
				<NcButton
					variant="tertiary"
					size="small"
					:disabled="sessions.length === 0"
					data-test="practice-export-csv"
					@click="emit('export', 'csv')">
					<template #icon><DownloadIcon :size="16" /></template>
					{{ t('sheetmusic', 'CSV') }}
				</NcButton>
				<NcButton
					variant="tertiary"
					size="small"
					:disabled="sessions.length === 0"
					data-test="practice-export-json"
					@click="emit('export', 'json')">
					<template #icon><DownloadIcon :size="16" /></template>
					{{ t('sheetmusic', 'JSON') }}
				</NcButton>
			</div>
		</div>
		<p v-if="sessions.length === 0" :class="$style.empty">
			{{ t('sheetmusic', 'No recorded sessions yet.') }}
		</p>
		<ul v-else :class="$style.list">
			<PracticeSessionRow
				v-for="session in sessions"
				:key="session.id"
				:session="session"
				show-song-title
				delete-test-prefix="practice-log-delete"
				@open-song="emit('open-song', $event)"
				@delete="emit('delete', $event)" />
		</ul>
	</section>
</template>

<style module>
.card {
	grid-column: 1 / -1;
	display: flex;
	flex-direction: column;
	gap: 14px;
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
	gap: 8px;
}

.cardTitle {
	margin: 0;
	font-size: 1rem;
	font-weight: 600;
}

.exportActions {
	display: inline-flex;
	align-items: center;
	gap: 4px;
}

.list {
	list-style: none;
	margin: 0;
	padding: 0;
	display: flex;
	flex-direction: column;
}

.empty {
	margin: 0;
	font-size: 0.88rem;
	color: var(--color-text-maxcontrast);
}
</style>
