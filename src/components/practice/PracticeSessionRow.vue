<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { translate as t } from '@nextcloud/l10n'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import { formatPracticeDuration, type PracticeSession } from '../../utils/practice-tracker'

withDefaults(defineProps<{
	session: PracticeSession
	showSongTitle?: boolean
	compact?: boolean
	deleteTestPrefix?: string
}>(), {
	showSongTitle: false,
	compact: false,
	deleteTestPrefix: 'practice-session-delete',
})

const emit = defineEmits<{
	'open-song': [songId: number]
	delete: [sessionId: string]
}>()

function formatDate(ts: number): string {
	return new Date(ts).toLocaleDateString()
}
</script>

<template>
	<li :class="[$style.row, compact && $style.compact]" :data-test="`practice-session-row-${session.id}`">
		<div :class="$style.info">
			<div :class="$style.main">
				<template v-if="showSongTitle">
					<button
						v-if="session.songId > 0"
						type="button"
						:class="$style.songLink"
						@click="emit('open-song', session.songId)">
						{{ session.songTitle || t('sheetmusic', 'Song #{id}', { id: session.songId }) }}
					</button>
					<span v-else :class="$style.generalTitle">
						{{ session.songTitle || t('sheetmusic', 'General Practice') }}
					</span>
				</template>
				<strong v-else>{{ formatPracticeDuration(session.durationSeconds) }}</strong>

				<span v-if="session.tempoBpm" :class="$style.bpmTag">{{ session.tempoBpm }} BPM</span>
				<span v-if="!showSongTitle" :class="$style.meta">{{ formatDate(session.endedAt) }}</span>
			</div>
			<span v-if="session.notes" :class="$style.note">{{ session.notes }}</span>
		</div>

		<div :class="$style.right">
			<span v-if="showSongTitle" :class="$style.meta">
				{{ formatPracticeDuration(session.durationSeconds) }} · {{ formatDate(session.endedAt) }}
			</span>
			<button
				type="button"
				:class="$style.deleteBtn"
				:aria-label="t('sheetmusic', 'Delete session')"
				:data-test="`${deleteTestPrefix}-${session.id}`"
				@click="emit('delete', session.id)">
				<CloseIcon :size="compact ? 14 : 15" />
			</button>
		</div>
	</li>
</template>

<style module>
.row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	padding: 6px 0;
	border-bottom: 1px solid var(--color-border);
	font-size: 0.88rem;
}

.row:last-child {
	border-bottom: none;
}

.compact {
	padding: 4px 0;
	font-size: 0.78rem;
}

.info {
	display: flex;
	flex-direction: column;
	gap: 2px;
	min-width: 0;
	flex: 1;
}

.main {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px;
	min-width: 0;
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

.generalTitle {
	color: var(--color-main-text);
	font-weight: 500;
}

.bpmTag {
	padding: 1px 6px;
	border-radius: 999px;
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
	font-size: 0.72rem;
	font-weight: 600;
	white-space: nowrap;
}

.note {
	font-size: 0.78rem;
	color: var(--color-text-maxcontrast);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.right {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	flex-shrink: 0;
}

.meta {
	font-size: 0.78rem;
	color: var(--color-text-maxcontrast);
	white-space: nowrap;
}

.deleteBtn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 24px;
	height: 24px;
	padding: 0;
	border: none;
	border-radius: 50%;
	background: transparent;
	color: var(--color-text-maxcontrast);
	cursor: pointer;
	flex-shrink: 0;
}

.deleteBtn:hover {
	background: var(--color-background-hover);
	color: var(--color-error, var(--color-main-text));
}
</style>
