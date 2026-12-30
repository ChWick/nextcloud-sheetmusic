<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { computed } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import type { Composer, Work } from '../../types/song'
import type { WorkMetaSavePayload } from '../../composables/useEntityMetaMutations'
import { useWorkMetaForm, type ComposerEntry } from './useEntityMetaForms'

const props = withDefaults(defineProps<{
	open: boolean
	work: Work | null
	composers: Composer[]
	songCount?: number
	isSaving?: boolean
	/** Pre-fill suggestions when creating/editing a brand-new work from the Song Editor. */
	suggestedComposers?: ComposerEntry[]
	suggestedOpus?: string
	suggestedCatalogNumber?: string
}>(), {
	songCount: 0,
	isSaving: false,
	suggestedComposers: () => [],
	suggestedOpus: '',
	suggestedCatalogNumber: '',
})

const emit = defineEmits<{
	close: []
	save: [payload: WorkMetaSavePayload]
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
	getCanSync: () => props.songCount > 0,
})

const dialogTitle = computed(() => {
	if (isCreateMode.value) {
		return props.work?.name?.trim()
			? t('sheetmusic', 'New Work — {name}', { name: props.work.name.trim() }, { escape: false })
			: t('sheetmusic', 'New Work')
	}
	return t('sheetmusic', 'Work Details — {name}', { name: props.work?.name ?? '' }, { escape: false })
})

function handleSave() {
	const payload = buildSavePayload()
	if (payload) {
		emit('save', payload)
	}
}
</script>

<template>
	<NcDialog
		v-if="open && work"
		:name="dialogTitle"
		size="small"
		data-test="work-meta-dialog"
		@closing="emit('close')">
		<div :class="$style.body">
			<NcTextField
				v-model="workName"
				:label="t('sheetmusic', 'Work Title')"
				:placeholder="t('sheetmusic', 'e.g. Die Zauberflöte')"
				data-test="work-meta-name-input"
				required />

			<div :class="$style.field">
				<NcSelect
					v-model="selectedType"
					:options="typeOptions"
					:input-label="t('sheetmusic', 'Work Type')"
					label="label"
					:clearable="false"
					data-test="work-meta-type-select" />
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
					data-test="work-meta-composers-select" />
				<span :class="$style.hint">
					{{ t('sheetmusic', 'Leave empty for multi-composer works (e.g. jukebox musicals, anthologies).') }}
				</span>
			</div>

			<NcCheckboxRadioSwitch
				v-if="canSyncSongComposers"
				:model-value="syncSongComposers"
				type="checkbox"
				data-test="work-meta-sync-composers-checkbox"
				@update:model-value="syncSongComposers = Boolean($event)">
				{{ t('sheetmusic', 'Also update composer on all {count} song(s) in this work', { count: songCount }, { escape: false }) }}
			</NcCheckboxRadioSwitch>

			<div :class="$style.catalogRow">
				<NcTextField
					v-model="opus"
					:label="t('sheetmusic', 'Opus (e.g. Op. 89)')"
					:placeholder="t('sheetmusic', 'e.g. Op. 89')"
					data-test="work-meta-opus-input" />

				<NcTextField
					v-model="catalogNumber"
					:label="t('sheetmusic', 'Catalog No. (e.g. K. 620, D. 911)')"
					:placeholder="t('sheetmusic', 'e.g. K. 620')"
					data-test="work-meta-catalog-input" />
			</div>

			<NcCheckboxRadioSwitch
				v-if="hasSuggestedCatalog"
				:model-value="moveCatalogFromSong"
				type="checkbox"
				data-test="work-meta-move-catalog-checkbox"
				@update:model-value="moveCatalogFromSong = Boolean($event)">
				{{ t('sheetmusic', 'Move Opus / Catalog No. from song to this work (avoid duplicate)') }}
			</NcCheckboxRadioSwitch>

			<NcTextField
				v-model="altTitles"
				:label="t('sheetmusic', 'Alternate / Translated Titles')"
				:placeholder="t('sheetmusic', 'e.g. The Magic Flute')"
				data-test="work-meta-alt-titles-input" />
		</div>

		<template #actions>
			<NcButton variant="tertiary" :disabled="isSaving" @click="emit('close')">
				{{ t('sheetmusic', 'Cancel') }}
			</NcButton>
			<NcButton
				variant="primary"
				:disabled="isSaving || !workName.trim()"
				data-test="work-meta-save-btn"
				@click="handleSave">
				{{ isCreateMode ? t('sheetmusic', 'Create work') : t('sheetmusic', 'Save') }}
			</NcButton>
		</template>
	</NcDialog>
</template>

<style module>
.body {
	display: flex;
	flex-direction: column;
	gap: 12px;
	padding: 8px 4px;
}

.field {
	display: flex;
	flex-direction: column;
	gap: 4px;
	min-width: 0;
}

.field :deep(.input-field),
.field :deep(.input-field__main-wrapper),
.field :deep(.vs__dropdown-toggle) {
	min-width: 0;
	max-width: 100%;
	width: 100%;
	margin: 0;
}

.catalogRow {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
	gap: 10px;
	min-width: 0;
}

.hint {
	font-size: 0.78rem;
	color: var(--color-text-maxcontrast);
}
</style>
