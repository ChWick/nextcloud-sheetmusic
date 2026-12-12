<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { computed, ref, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcModal from '@nextcloud/vue/components/NcModal'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import TrashCanOutlineIcon from 'vue-material-design-icons/TrashCanOutline.vue'
import type { Song } from '../../types/song'
import {
	filterBySmartCollection,
	type SmartCollection,
	type SmartMatchMode,
	type SmartRule,
	type SmartRuleType,
} from '../../utils/smart-collections'

const props = defineProps<{
	open: boolean
	editing?: SmartCollection | null
	songs: Song[]
	lastPracticedBySongId?: Map<number, number>
	lastOpenedBySongId?: Map<number, number>
}>()

const emit = defineEmits<{
	close: []
	save: [collection: SmartCollection]
}>()

const name = ref('')
const matchMode = ref<SmartMatchMode>('all')
const rules = ref<SmartRule[]>([{ type: 'rating-min', value: 4 }])

const ruleTypeOptions: Array<{ value: SmartRuleType; label: () => string; kind: 'number' | 'text' | 'none'; defaultValue?: number | string }> = [
	{ value: 'rating-min', label: () => t('sheetmusic', 'Rating at least (★)'), kind: 'number', defaultValue: 4 },
	{ value: 'difficulty-min', label: () => t('sheetmusic', 'Difficulty at least'), kind: 'number', defaultValue: 3 },
	{ value: 'difficulty-max', label: () => t('sheetmusic', 'Difficulty at most'), kind: 'number', defaultValue: 3 },
	{ value: 'recently-added', label: () => t('sheetmusic', 'Added in last (days)'), kind: 'number', defaultValue: 30 },
	{ value: 'recently-opened', label: () => t('sheetmusic', 'Opened in last (days)'), kind: 'number', defaultValue: 30 },
	{ value: 'recently-modified', label: () => t('sheetmusic', 'Modified in last (days)'), kind: 'number', defaultValue: 30 },
	{ value: 'not-modified-days', label: () => t('sheetmusic', 'Not practiced in (days)'), kind: 'number', defaultValue: 30 },
	{ value: 'title-contains', label: () => t('sheetmusic', 'Title contains'), kind: 'text', defaultValue: '' },
	{ value: 'composer-contains', label: () => t('sheetmusic', 'Composer contains'), kind: 'text', defaultValue: '' },
	{ value: 'genre-contains', label: () => t('sheetmusic', 'Genre contains'), kind: 'text', defaultValue: '' },
	{ value: 'key-contains', label: () => t('sheetmusic', 'Key contains'), kind: 'text', defaultValue: '' },
	{ value: 'instrument-contains', label: () => t('sheetmusic', 'Voice contains'), kind: 'text', defaultValue: '' },
	{ value: 'has-bookmarks', label: () => t('sheetmusic', 'Has bookmarks / movements'), kind: 'none' },
	{ value: 'missing-files', label: () => t('sheetmusic', 'Missing score files'), kind: 'none' },
]

const matchModeOptions = computed<Array<{ value: SmartMatchMode; label: string }>>(() => [
	{ value: 'all', label: t('sheetmusic', 'Match all rules (AND)') },
	{ value: 'any', label: t('sheetmusic', 'Match any rule (OR)') },
])

const selectedMatchModeOption = computed({
	get: () => matchModeOptions.value.find((o) => o.value === matchMode.value) ?? matchModeOptions.value[0],
	set: (option: { value: SmartMatchMode; label: string } | null) => {
		if (option) matchMode.value = option.value
	},
})

const ruleTypeSelectOptions = computed(() =>
	ruleTypeOptions.map((o) => ({ value: o.value, label: o.label() })),
)

function getRuleTypeSelectOption(type: SmartRuleType) {
	return ruleTypeSelectOptions.value.find((o) => o.value === type) ?? ruleTypeSelectOptions.value[0]
}

function getRuleMeta(type: SmartRuleType) {
	return ruleTypeOptions.find((o) => o.value === type) ?? ruleTypeOptions[0]
}

watch(
	() => [props.open, props.editing] as const,
	([isOpen, editing]) => {
		if (!isOpen) return
		if (editing) {
			name.value = editing.name
			matchMode.value = editing.matchMode
			rules.value = editing.rules.length > 0
				? editing.rules.map((r) => ({ ...r }))
				: [{ type: 'rating-min', value: 4 }]
		} else {
			name.value = ''
			matchMode.value = 'all'
			rules.value = [{ type: 'rating-min', value: 4 }]
		}
	},
	{ immediate: true },
)

const draftCollection = computed<SmartCollection>(() => ({
	id: props.editing?.id || `smart-${Date.now()}`,
	name: name.value.trim(),
	matchMode: matchMode.value,
	rules: rules.value,
	...(props.editing?.filterQuery ? { filterQuery: props.editing.filterQuery } : {}),
}))

const previewCount = computed(() =>
	filterBySmartCollection(
		props.songs,
		draftCollection.value,
		(props.lastPracticedBySongId || props.lastOpenedBySongId)
			? { lastPracticedBySongId: props.lastPracticedBySongId, lastOpenedBySongId: props.lastOpenedBySongId }
			: undefined,
	).length,
)

const canSave = computed(() =>
	Boolean(name.value.trim()) && rules.value.length > 0,
)

function onRuleTypeChange(index: number, nextType: SmartRuleType) {
	const meta = getRuleMeta(nextType)
	rules.value[index] = meta.kind === 'none'
		? { type: nextType }
		: { type: nextType, value: meta.defaultValue }
}

function addRule() {
	rules.value.push({ type: 'rating-min', value: 4 })
}

function removeRule(index: number) {
	if (rules.value.length <= 1) return
	rules.value.splice(index, 1)
}

function submit() {
	if (!canSave.value) return
	emit('save', draftCollection.value)
}
</script>

<template>
	<NcModal
		v-if="open"
		size="normal"
		:name="editing ? t('sheetmusic', 'Edit Smart Collection') : t('sheetmusic', 'New Smart Collection')"
		@close="emit('close')">
		<form :class="$style.form" data-test="smart-collection-editor-form" @submit.prevent="submit">
			<label :class="$style.field">
				<span :class="$style.label">{{ t('sheetmusic', 'Name') }}</span>
				<input
					v-model="name"
					type="text"
					required
					:placeholder="t('sheetmusic', 'e.g. Concert Favorites')"
					data-test="smart-collection-name-input"
					:class="$style.input">
			</label>

			<div :class="$style.field">
				<span :class="$style.label">{{ t('sheetmusic', 'Match mode') }}</span>
				<NcSelect
					v-model="selectedMatchModeOption"
					:options="matchModeOptions"
					label="label"
					:clearable="false"
					:searchable="false"
					:input-label="t('sheetmusic', 'Match mode')"
					data-test="smart-collection-match-mode" />
			</div>

			<div :class="$style.rulesBlock">
				<div :class="$style.rulesHeader">
					<span :class="$style.label">{{ t('sheetmusic', 'Rules') }}</span>
					<NcButton
						type="button"
						variant="tertiary"
						size="small"
						data-test="smart-collection-add-rule"
						@click="addRule">
						<template #icon>
							<PlusIcon :size="16" />
						</template>
						{{ t('sheetmusic', 'Add rule') }}
					</NcButton>
				</div>

				<div
					v-for="(rule, idx) in rules"
					:key="idx"
					:class="$style.ruleRow"
					:data-test="`smart-rule-row-${idx}`">
					<NcSelect
						:model-value="getRuleTypeSelectOption(rule.type)"
						:options="ruleTypeSelectOptions"
						label="label"
						:clearable="false"
						:searchable="false"
						:input-label="t('sheetmusic', 'Rule type')"
						:class="$style.ruleSelect"
						:data-test="`smart-rule-type-${idx}`"
						@update:model-value="(opt: { value: SmartRuleType; label: string } | null) => opt && onRuleTypeChange(idx, opt.value)" />

					<input
						v-if="getRuleMeta(rule.type).kind === 'number'"
						v-model.number="rule.value"
						type="number"
						min="1"
						:max="rule.type.includes('rating') || rule.type.includes('difficulty') ? 5 : 3650"
						:class="$style.numInput"
						:data-test="`smart-rule-value-${idx}`">

					<input
						v-else-if="getRuleMeta(rule.type).kind === 'text'"
						v-model="rule.value"
						type="text"
						:placeholder="t('sheetmusic', 'Keyword…')"
						:class="$style.input"
						:data-test="`smart-rule-value-${idx}`">

					<NcButton
						v-if="rules.length > 1"
						type="button"
						variant="tertiary"
						:aria-label="t('sheetmusic', 'Remove rule')"
						@click="removeRule(idx)">
						<template #icon>
							<TrashCanOutlineIcon :size="18" />
						</template>
					</NcButton>
				</div>
			</div>

			<div :class="$style.preview" data-test="smart-collection-preview-count">
				{{ t('sheetmusic', 'Matches {count} songs in this library', { count: previewCount }) }}
			</div>

			<div :class="$style.actions">
				<NcButton type="button" variant="secondary" @click="emit('close')">
					{{ t('sheetmusic', 'Cancel') }}
				</NcButton>
				<NcButton
					type="submit"
					variant="primary"
					:disabled="!canSave"
					data-test="smart-collection-save-button">
					{{ t('sheetmusic', 'Save') }}
				</NcButton>
			</div>
		</form>
	</NcModal>
</template>

<style module>
.form {
	display: flex;
	flex-direction: column;
	gap: 14px;
	padding: 20px 24px 24px;
}

.field {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.label {
	font-size: 0.85rem;
	font-weight: 600;
	color: var(--color-main-text);
}

.input,
.numInput {
	padding: 8px 10px;
	border: 1px solid var(--color-border-dark);
	border-radius: var(--border-radius, 6px);
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.9rem;
}

.numInput {
	width: 84px;
	flex-shrink: 0;
}

.rulesBlock {
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.rulesHeader {
	display: flex;
	align-items: center;
	justify-content: space-between;
}

.ruleRow {
	display: flex;
	align-items: center;
	gap: 8px;
}

.ruleRow .ruleSelect {
	flex: 1;
	min-width: 0;
}

.preview {
	padding: 8px 12px;
	border-radius: var(--border-radius, 6px);
	background: var(--color-background-hover);
	color: var(--color-text-maxcontrast);
	font-size: 0.85rem;
}

.actions {
	display: flex;
	justify-content: flex-end;
	gap: 8px;
	margin-top: 4px;
}
</style>
