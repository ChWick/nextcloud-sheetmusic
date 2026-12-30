<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { translate as t } from '@nextcloud/l10n'
import NcAppSidebar from '@nextcloud/vue/components/NcAppSidebar'
import MusicNoteIcon from 'vue-material-design-icons/MusicNote.vue'

export interface LinkedEntitySongRow {
	id: number
	title: string
	badge: string
}

withDefaults(defineProps<{
	open: boolean
	title: string
	subname: string
	notice: string
	docked?: boolean
	sidebarTestId?: string
	songsListTestId?: string
	songsHeading?: string
	linkedSongs?: LinkedEntitySongRow[]
	currentSongId?: number | null
}>(), {
	docked: false,
	sidebarTestId: 'entity-details-sidebar',
	songsListTestId: 'entity-sidebar-songs-list',
	songsHeading: '',
	linkedSongs: () => [],
	currentSongId: null,
})

const emit = defineEmits<{
	close: []
}>()
</script>

<template>
	<div
		v-if="open"
		:class="docked ? $style.dockedShell : $style.overlayBackdrop"
		:data-test="sidebarTestId"
		@click.self="!docked && emit('close')">
		<div :class="docked ? $style.dockedInner : $style.overlayPanel">
			<NcAppSidebar
				:name="title"
				:subname="subname"
				:class="$style.sidebar"
				@close="emit('close')">
				<template #header>
					<div :class="$style.sidebarHeaderBadge">
						<slot name="noticeIcon" />
						<span>{{ notice }}</span>
					</div>
				</template>

				<div :class="$style.content">
					<slot />

					<section
						v-if="linkedSongs.length > 0"
						:class="$style.songsSection"
						:data-test="songsListTestId">
						<h4 :class="$style.songsHeading">
							<MusicNoteIcon :size="16" />
							<span>{{ songsHeading }}</span>
						</h4>
						<ul :class="$style.songsList">
							<li
								v-for="entry in linkedSongs"
								:key="entry.id"
								:class="[$style.songItem, entry.id === currentSongId && $style.songItemCurrent]">
								<span v-if="entry.badge" :class="$style.entryBadge">
									{{ entry.badge }}
								</span>
								<span :class="$style.songItemTitle" :title="entry.title">{{ entry.title }}</span>
								<span v-if="entry.id === currentSongId" :class="$style.currentPill">
									{{ t('sheetmusic', 'Current') }}
								</span>
							</li>
						</ul>
					</section>
				</div>
			</NcAppSidebar>
		</div>
	</div>
</template>

<style module>
.dockedShell {
	flex: 0 0 380px;
	width: 380px;
	max-width: 45%;
	min-width: 300px;
	height: 100%;
	min-height: 0;
	display: flex;
	border-left: 1px solid var(--color-border);
	background: var(--color-main-background);
}

.dockedInner {
	flex: 1 1 auto;
	min-width: 0;
	min-height: 0;
	display: flex;
}

.overlayBackdrop {
	position: fixed;
	inset: 0;
	z-index: 100030;
	background: rgba(0, 0, 0, 0.35);
	display: flex;
	justify-content: flex-end;
}

.overlayPanel {
	width: min(400px, 92vw);
	max-width: 100vw;
	height: 100%;
	background: var(--color-main-background);
	display: flex;
	box-shadow: -6px 0 24px rgba(0, 0, 0, 0.24);
}

.sidebar {
	flex: 1 1 auto;
	width: 100%;
	min-width: 0;
	height: 100%;
}

.sidebarHeaderBadge {
	display: flex;
	align-items: flex-start;
	gap: 8px;
	margin: 0 14px 8px;
	padding: 8px 10px;
	border-radius: var(--border-radius, 6px);
	background-color: var(--color-background-dark);
	color: var(--color-text-maxcontrast);
	font-size: 0.8rem;
	line-height: 1.35;
}

.content {
	display: flex;
	flex-direction: column;
	gap: 12px;
	padding: 12px 14px 20px;
	min-width: 0;
}

.content :deep(.input-field),
.content :deep(.input-field__main-wrapper),
.content :deep(.select),
.content :deep(.multiselect) {
	min-width: 0;
	max-width: 100%;
	width: 100%;
	margin: 0;
}

.songsSection {
	display: flex;
	flex-direction: column;
	gap: 8px;
	margin-top: 8px;
	padding-top: 12px;
	border-top: 1px solid var(--color-border);
}

.songsHeading {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	margin: 0;
	font-size: 0.82rem;
	font-weight: 600;
	color: var(--color-text-maxcontrast);
}

.songsList {
	display: flex;
	flex-direction: column;
	list-style: none;
	margin: 0;
	padding: 0;
	gap: 4px;
}

.songItem {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 6px 8px;
	border-radius: var(--border-radius, 6px);
	background-color: var(--color-background-dark);
	font-size: 0.85rem;
	min-width: 0;
}

.songItemCurrent {
	border: 1px solid var(--color-primary-element);
	background-color: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
}

.entryBadge {
	flex-shrink: 0;
	font-size: 0.75rem;
	font-weight: 600;
	color: var(--color-text-maxcontrast);
}

.songItemTitle {
	flex: 1 1 auto;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.currentPill {
	flex-shrink: 0;
	padding: 1px 6px;
	border-radius: var(--border-radius-pill, 999px);
	background-color: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.72rem;
	font-weight: 600;
}
</style>
