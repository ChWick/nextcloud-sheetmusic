<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { computed } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import BookmarkMultipleIcon from 'vue-material-design-icons/BookmarkMultiple.vue'
import ContentSaveOutlineIcon from 'vue-material-design-icons/ContentSaveOutline.vue'
import SwapHorizontalIcon from 'vue-material-design-icons/SwapHorizontal.vue'
import type { Composer, Song, Work } from '../../types/song'
import type { WorkMetaSavePayload } from '../../composables/useEntityMetaMutations'
import EntityDetailsSidebarShell from './EntityDetailsSidebarShell.vue'
import { sortLinkedEntitySongs, useWorkMetaForm, type ComposerEntry } from './useEntityMetaForms'

const props = withDefaults(defineProps<{
	open: boolean
	work: Work | null
	composers: Composer[]
	isSaving?: boolean
	suggestedComposers?: ComposerEntry[]
	suggestedOpus?: string
	suggestedCatalogNumber?: string
	allSongs?: Song[]
	currentSongId?: number | null
	/** Render inline inside a viewport-height flex row (e.g. SongViewer) instead of a right-edge overlay. */
	docked?: boolean
	/** Show the Convert to book action (for existing works when caller supports conversion). */
	canConvert?: boolean
}>(), {
	composers: () => [],
	isSaving: false,
	suggestedComposers: () => [],
	suggestedOpus: '',
	suggestedCatalogNumber: '',
	allSongs: () => [],
	currentSongId: null,
	docked: false,
	canConvert: false,
})

const emit = defineEmits<{
	close: []
	save: [payload: WorkMetaSavePayload]
	convert: []
}>()

const {
	isCreateMode,
	workName,
	opus,
	catalogNumber,
	altTitles,
	selectedComposers,
	syncSongComposers,
	moveCatalogFromSong,
	typeOptions,
	selectedType,
	createComposerTag,
	hasSuggestedCatalog,
	canSyncSongComposers,
	buildSavePayload,
} = useWorkMetaForm({
	getOpen: () => props.open,
	getWork: () => props.work,
	getComposers: () => props.composers,
	getSuggestedComposers: () => props.suggestedComposers,
	getSuggestedOpus: () => props.suggestedOpus,
	getSuggestedCatalogNumber: () => props.suggestedCatalogNumber,
})

const sidebarTitle = computed(() => {
	const name = workName.value.trim() || props.work?.name?.trim() || ''
	if (isCreateMode.value) {
		return name || t('sheetmusic', 'New Work')
	}
	return name || t('sheetmusic', 'Work Details')
})

const linkedSongs = computed(() => {
	const wid = props.work?.id
	if (!wid || wid <= 0) return []
	const rows: Array<{ id: number, title: string, orderKey: string, badge: string }> = []
	for (const song of props.allSongs ?? []) {
		const match = (song.works ?? []).find((w) => w.id === wid)
		if (match) {
			const part = (match.partNumber ?? '').trim()
			rows.push({
				id: song.id,
				title: song.title,
				orderKey: part,
				badge: part,
			})
		}
	}
	return sortLinkedEntitySongs(rows)
})

function handleSave() {
	const payload = buildSavePayload()
	if (payload) {
		emit('save', payload)
	}
}
</script>

<template>
	<EntityDetailsSidebarShell
		:open="open && Boolean(work)"
		:title="sidebarTitle"
		:subname="t('sheetmusic', 'Work')"
		:notice="t('sheetmusic', 'Changes update this work across all linked songs.')"
		:docked="docked"
		sidebar-test-id="work-details-sidebar"
		songs-list-test-id="work-sidebar-songs-list"
		:songs-heading="t('sheetmusic', 'Songs in this work ({count})', { count: String(linkedSongs.length) })"
		:linked-songs="linkedSongs"
		:current-song-id="currentSongId"
		@close="emit('close')">
		<template #noticeIcon>
			<BookmarkMultipleIcon :size="16" />
		</template>

		<form :class="$style.form" @submit.prevent="handleSave">
			<NcTextField
				v-model="workName"
				:label="t('sheetmusic', 'Work Title')"
				:placeholder="t('sheetmusic', 'e.g. Die Zauberflöte')"
				data-test="work-sidebar-name-input"
				required />

			<div :class="$style.field">
				<NcSelect
					v-model="selectedType"
					:options="typeOptions"
					:input-label="t('sheetmusic', 'Work Type')"
					label="label"
					:clearable="false"
					data-test="work-sidebar-type-select" />
			</div>

			<div :class="$style.field">
				<NcSelect
					v-model="selectedComposers"
					:options="composers"
					:input-label="t('sheetmusic', 'Composer(s)')"
					label="name"
					track-by="name"
					:multiple="true"
					:taggable="true"
					:create-option="createComposerTag"
					:close-on-select="false"
					:placeholder="t('sheetmusic', 'Select or type composer(s)…')"
					data-test="work-sidebar-composers-select" />
				<span :class="$style.hint">
					{{ t('sheetmusic', 'Leave empty for multi-composer works (e.g. jukebox musicals, anthologies).') }}
				</span>
			</div>

			<NcCheckboxRadioSwitch
				v-if="canSyncSongComposers"
				:model-value="syncSongComposers"
				type="checkbox"
				data-test="work-sidebar-sync-checkbox"
				@update:model-value="syncSongComposers = Boolean($event)">
				{{ t('sheetmusic', 'Also update composers on existing songs of this work') }}
			</NcCheckboxRadioSwitch>

			<NcCheckboxRadioSwitch
				v-if="hasSuggestedCatalog"
				:model-value="moveCatalogFromSong"
				type="checkbox"
				data-test="work-sidebar-move-catalog-checkbox"
				@update:model-value="moveCatalogFromSong = Boolean($event)">
				{{ t('sheetmusic', 'Move Opus / Catalog No. from song to this work (avoid duplicate)') }}
			</NcCheckboxRadioSwitch>

			<NcTextField
				v-model="opus"
				:label="t('sheetmusic', 'Opus')"
				:placeholder="t('sheetmusic', 'e.g. Op. 89')"
				data-test="work-sidebar-opus-input" />

			<NcTextField
				v-model="catalogNumber"
				:label="t('sheetmusic', 'Catalog No.')"
				:placeholder="t('sheetmusic', 'e.g. K. 620, BWV 244, D. 911')"
				data-test="work-sidebar-catalog-input" />

			<NcTextField
				v-model="altTitles"
				:label="t('sheetmusic', 'Alternate / Translated Titles')"
				:placeholder="t('sheetmusic', 'e.g. The Magic Flute')"
				data-test="work-sidebar-alttitles-input" />

			<div :class="$style.actions">
				<NcButton
					type="button"
					variant="tertiary"
					:disabled="isSaving"
					data-test="work-sidebar-cancel-btn"
					@click="emit('close')">
					{{ t('sheetmusic', 'Cancel') }}
				</NcButton>
				<NcButton
					type="submit"
					variant="primary"
					:disabled="isSaving || !workName.trim()"
					data-test="work-sidebar-save-btn">
					<template #icon>
						<ContentSaveOutlineIcon :size="20" />
					</template>
					{{ isCreateMode ? t('sheetmusic', 'Create work') : t('sheetmusic', 'Save work') }}
				</NcButton>
			</div>

			<div v-if="canConvert && !isCreateMode" :class="$style.convertRow">
				<NcButton
					type="button"
					variant="secondary"
					:disabled="isSaving"
					:title="t('sheetmusic', 'Convert to book')"
					:aria-label="t('sheetmusic', 'Convert to book')"
					data-test="work-sidebar-convert-btn"
					@click="emit('convert')">
					<template #icon>
						<SwapHorizontalIcon :size="20" />
					</template>
					{{ t('sheetmusic', 'Convert to book') }}
				</NcButton>
			</div>
		</form>
	</EntityDetailsSidebarShell>
</template>

<style module>
.form {
	display: flex;
	flex-direction: column;
	gap: 12px;
	min-width: 0;
}

.field {
	display: flex;
	flex-direction: column;
	gap: 4px;
	min-width: 0;
}

.hint {
	font-size: 0.78rem;
	color: var(--color-text-maxcontrast);
}

.actions {
	display: flex;
	align-items: center;
	justify-content: flex-end;
	gap: 8px;
	padding-top: 6px;
}

.convertRow {
	display: flex;
	justify-content: flex-end;
	padding-top: 8px;
	border-top: 1px solid var(--color-border);
}
</style>
