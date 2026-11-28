<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { translate as t } from '@nextcloud/l10n'
import type { PracticeSession } from '../../utils/practice-tracker'
import PracticeSessionRow from './PracticeSessionRow.vue'

defineProps<{
	sessions: PracticeSession[]
}>()

const emit = defineEmits<{
	'open-song': [songId: number]
	delete: [sessionId: string]
}>()
</script>

<template>
	<section :class="$style.card" data-test="practice-session-log">
		<h3 :class="$style.cardTitle">{{ t('sheetmusic', 'Practice Journal') }}</h3>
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
}

.empty {
	margin: 0;
	font-size: 0.88rem;
	color: var(--color-text-maxcontrast);
}
</style>
