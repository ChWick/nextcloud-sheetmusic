<!--
  SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
  SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { computed } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import type { Composer, WorkType } from '../../types/song'
import { WORK_TYPE_OPTIONS } from '../../utils/work-meta'
import { createNamedTag } from '../song-editor/entity-utils'
import type { ComposerEntry } from './useEntityMetaForms'

const name = defineModel<string>('name', { required: true })
const workType = defineModel<WorkType>('workType', { required: true })
const selectedComposers = defineModel<ComposerEntry[]>('selectedComposers', { required: true })
const syncSongComposers = defineModel<boolean>('syncSongComposers', { default: false })
const opus = defineModel<string>('opus', { required: true })
const catalogNumber = defineModel<string>('catalogNumber', { required: true })
const moveCatalogFromSong = defineModel<boolean>('moveCatalogFromSong', { default: false })
const altTitles = defineModel<string>('altTitles', { required: true })

const props = withDefaults(defineProps<{
	composers: Composer[]
	showSyncComposers?: boolean
	syncComposersLabel?: string
	showMoveCatalog?: boolean
	twoColumn?: boolean
	testIdPrefix?: string
	typeTestId?: string
	syncTestId?: string
	altTitlesTestId?: string
}>(), {
	showSyncComposers: false,
	syncComposersLabel: '',
	showMoveCatalog: false,
	twoColumn: false,
	testIdPrefix: 'work-meta',
	typeTestId: '',
	syncTestId: '',
	altTitlesTestId: '',
})

const typeOptions = computed(() =>
	WORK_TYPE_OPTIONS.map((opt) => ({ id: opt.id, label: opt.label() })),
)

const selectedType = computed({
	get: () => typeOptions.value.find((o) => o.id === workType.value) ?? typeOptions.value[0],
	set: (val: { id: WorkType; label: string } | null) => {
		workType.value = val?.id ?? ''
	},
})

const createComposerTag = (tagName: string) => createNamedTag(props.composers)(tagName)
</script>

<template>
	<NcTextField
		v-model="name"
		:label="t('sheetmusic', 'Work Title')"
		:placeholder="t('sheetmusic', 'e.g. Die Zauberflöte')"
		:data-test="`${testIdPrefix}-name-input`"
		required />

	<div :class="$style.field">
		<NcSelect
			v-model="selectedType"
			:options="typeOptions"
			:input-label="t('sheetmusic', 'Work Type')"
			label="label"
			:clearable="false"
			:data-test="typeTestId || `${testIdPrefix}-type-select`" />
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
			:data-test="`${testIdPrefix}-composers-select`" />
		<span :class="$style.hint">
			{{ t('sheetmusic', 'Leave empty for multi-composer works (e.g. jukebox musicals, anthologies).') }}
		</span>
	</div>

	<NcCheckboxRadioSwitch
		v-if="showSyncComposers"
		:model-value="syncSongComposers"
		type="checkbox"
		:data-test="syncTestId || `${testIdPrefix}-sync-composers-checkbox`"
		@update:model-value="syncSongComposers = Boolean($event)">
		{{ syncComposersLabel || t('sheetmusic', 'Also update composers on existing songs of this work') }}
	</NcCheckboxRadioSwitch>

	<div :class="twoColumn ? $style.catalogRow : $style.stack">
		<NcTextField
			v-model="opus"
			:label="twoColumn ? t('sheetmusic', 'Opus (e.g. Op. 89)') : t('sheetmusic', 'Opus')"
			:placeholder="t('sheetmusic', 'e.g. Op. 89')"
			:data-test="`${testIdPrefix}-opus-input`" />

		<NcTextField
			v-model="catalogNumber"
			:label="twoColumn ? t('sheetmusic', 'Catalog No. (e.g. K. 620, D. 911)') : t('sheetmusic', 'Catalog No.')"
			:placeholder="twoColumn ? t('sheetmusic', 'e.g. K. 620') : t('sheetmusic', 'e.g. K. 620, BWV 244, D. 911')"
			:data-test="`${testIdPrefix}-catalog-input`" />
	</div>

	<NcCheckboxRadioSwitch
		v-if="showMoveCatalog"
		:model-value="moveCatalogFromSong"
		type="checkbox"
		:data-test="`${testIdPrefix}-move-catalog-checkbox`"
		@update:model-value="moveCatalogFromSong = Boolean($event)">
		{{ t('sheetmusic', 'Move Opus / Catalog No. from song to this work (avoid duplicate)') }}
	</NcCheckboxRadioSwitch>

	<NcTextField
		v-model="altTitles"
		:label="t('sheetmusic', 'Alternate / Translated Titles')"
		:placeholder="t('sheetmusic', 'e.g. The Magic Flute')"
		:data-test="altTitlesTestId || `${testIdPrefix}-alt-titles-input`" />
</template>

<style module>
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
}

.hint {
	font-size: 0.78rem;
	color: var(--color-text-maxcontrast);
}

.catalogRow {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
	gap: 10px;
	min-width: 0;
}

.stack {
	display: flex;
	flex-direction: column;
	gap: 12px;
	min-width: 0;
}
</style>
