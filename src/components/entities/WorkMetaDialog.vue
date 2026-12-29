<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { computed, ref, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import type { Composer, Work, WorkType } from '../../types/song'
import { createNamedTag } from '../song-editor/entity-utils'
import { WORK_TYPE_OPTIONS } from '../../utils/work-meta'

type ComposerSelection = Composer | { name: string; id?: number }

const props = withDefaults(defineProps<{
	open: boolean
	work: Work | null
	composers: Composer[]
	songCount?: number
	isSaving?: boolean
	/** Pre-fill suggestions when creating/editing a brand-new work from the Song Editor. */
	suggestedComposers?: ComposerSelection[]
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
	save: [payload: {
		name?: string
		workType: WorkType
		opus: string
		catalogNumber: string
		altTitles: string
		composerIds: number[]
		newComposerNames?: string[]
		syncSongComposers: boolean
		clearSongOpus?: boolean
		clearSongCatalogNumber?: boolean
	}]
}>()

const typeOptions = computed(() =>
	WORK_TYPE_OPTIONS.map((opt) => ({ id: opt.id, label: opt.label() })),
)

const createComposerTag = computed(() => createNamedTag(props.composers))
const isCreateMode = computed(() => !props.work?.id || props.work.id <= 0)

const dialogTitle = computed(() => {
	if (isCreateMode.value) {
		return props.work?.name?.trim()
			? t('sheetmusic', 'New Work — {name}', { name: props.work.name.trim() }, { escape: false })
			: t('sheetmusic', 'New Work')
	}
	return t('sheetmusic', 'Work Details — {name}', { name: props.work?.name ?? '' }, { escape: false })
})

const workName = ref('')
const selectedType = ref<{ id: WorkType; label: string }>(typeOptions.value[0])
const selectedComposers = ref<ComposerSelection[]>([])
const opus = ref('')
const catalogNumber = ref('')
const altTitles = ref('')
const syncSongComposers = ref(false)
const moveCatalogFromSong = ref(false)

const hasSuggestedCatalog = computed(() =>
	isCreateMode.value && Boolean(props.suggestedOpus?.trim() || props.suggestedCatalogNumber?.trim()),
)

watch(
	() => [props.open, props.work] as const,
	([isOpen, work]) => {
		if (!isOpen || !work) return
		workName.value = work.name ?? ''
		selectedType.value = typeOptions.value.find((o) => o.id === (work.workType ?? '')) ?? typeOptions.value[0]
		const compIdSet = new Set(work.composerIds ?? [])
		if (compIdSet.size > 0) {
			selectedComposers.value = props.composers.filter((c) => compIdSet.has(c.id))
		} else if ((!work.id || work.id <= 0) && props.suggestedComposers.length > 0) {
			selectedComposers.value = [...props.suggestedComposers]
		} else {
			selectedComposers.value = []
		}
		const isNew = !work.id || work.id <= 0
		opus.value = work.opus || (isNew ? props.suggestedOpus.trim() : '')
		catalogNumber.value = work.catalogNumber || (isNew ? props.suggestedCatalogNumber.trim() : '')
		moveCatalogFromSong.value = isNew && Boolean(props.suggestedOpus.trim() || props.suggestedCatalogNumber.trim())
		altTitles.value = work.altTitles ?? ''
		syncSongComposers.value = false
	},
	{ immediate: true },
)

const canSyncSongComposers = computed(() =>
	props.songCount > 0 && selectedComposers.value.length > 0,
)

function handleSave() {
	const composerIds: number[] = []
	const newComposerNames: string[] = []
	const seenNew = new Set<string>()

	for (const entry of selectedComposers.value) {
		if (typeof entry.id === 'number' && entry.id > 0) {
			if (!composerIds.includes(entry.id)) {
				composerIds.push(entry.id)
			}
			continue
		}
		const trimmed = entry.name?.trim() ?? ''
		if (!trimmed) continue
		const existing = props.composers.find(
			(c) => c.name.trim().toLocaleLowerCase() === trimmed.toLocaleLowerCase(),
		)
		if (existing) {
			if (!composerIds.includes(existing.id)) {
				composerIds.push(existing.id)
			}
		} else {
			const norm = trimmed.toLocaleLowerCase()
			if (!seenNew.has(norm)) {
				seenNew.add(norm)
				newComposerNames.push(trimmed)
			}
		}
	}

	const trimmedName = workName.value.trim()
	const originalName = (props.work?.name ?? '').trim()
	const renamed = trimmedName !== '' && (isCreateMode.value || trimmedName !== originalName)
	const clearSongOpus = Boolean(
		moveCatalogFromSong.value
		&& props.suggestedOpus.trim()
		&& opus.value.trim().toLocaleLowerCase() === props.suggestedOpus.trim().toLocaleLowerCase(),
	)
	const clearSongCatalogNumber = Boolean(
		moveCatalogFromSong.value
		&& props.suggestedCatalogNumber.trim()
		&& catalogNumber.value.trim().toLocaleLowerCase() === props.suggestedCatalogNumber.trim().toLocaleLowerCase(),
	)

	emit('save', {
		...(renamed ? { name: trimmedName } : {}),
		workType: selectedType.value?.id ?? '',
		opus: opus.value.trim(),
		catalogNumber: catalogNumber.value.trim(),
		altTitles: altTitles.value.trim(),
		composerIds,
		...(newComposerNames.length > 0 ? { newComposerNames } : {}),
		syncSongComposers: canSyncSongComposers.value && syncSongComposers.value,
		...(clearSongOpus ? { clearSongOpus: true } : {}),
		...(clearSongCatalogNumber ? { clearSongCatalogNumber: true } : {}),
	})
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
