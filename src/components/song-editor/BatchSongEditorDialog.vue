<script setup lang="ts">
import type { Book, Composer, SongEntityLists, Work } from '../../types/song'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import NcProgressBar from '@nextcloud/vue/components/NcProgressBar'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import { computed, reactive, ref, watch } from 'vue'
import { formatBookOptionLabel, matchesBookOptionSearch } from '../../utils/book-meta'
import { formatWorkOptionLabel, matchesWorkOptionSearch } from '../../utils/work-meta'
import { createEntityTag } from './entity-utils'
import {
	ENTITY_COLUMNS,
	SONG_SCALAR_FIELDS,
	formatScalarInputValue,
	parseScalarInputValue,
	type SongEntityProp,
	type SongScalarFieldDef,
	type SongScalarProp,
} from '../songs/song-view-columns'

export type BatchAction = 'add' | 'replace' | 'remove'

export interface CategoryBatchUpdate {
	action: BatchAction
	ids: number[]
	newLabels?: string[]
}

export type BatchScalarUpdates = Partial<Record<SongScalarProp, string | number | null>>

export type BatchUpdatePayload = Partial<Record<SongEntityProp, CategoryBatchUpdate>> & {
	scalars?: BatchScalarUpdates
}

type CategoryKey = SongEntityProp
type SelectableEntity = { id?: number; name?: string; title?: string }

interface CategoryState {
	enabled: boolean
	action: BatchAction
	selected: SelectableEntity[]
}

interface ScalarFieldState {
	enabled: boolean
	value: string | number | null
}

const CATEGORY_KEYS: CategoryKey[] = ENTITY_COLUMNS.map((col) => col.songProp)
const SCALAR_KEYS: SongScalarProp[] = SONG_SCALAR_FIELDS.map((field) => field.key)

const props = defineProps<SongEntityLists & {
	open: boolean
	selectedCount: number
	isApplying?: boolean
	progressPercent?: number
	progressMessage?: string
}>()

const emit = defineEmits<{
	'update:open': [open: boolean]
	'apply': [payload: BatchUpdatePayload]
}>()

const state = reactive<Record<CategoryKey, CategoryState>>(
	Object.fromEntries(
		CATEGORY_KEYS.map((key) => [key, { enabled: false, action: 'add' as BatchAction, selected: [] }]),
	) as Record<CategoryKey, CategoryState>,
)

const scalarState = reactive<Record<SongScalarProp, ScalarFieldState>>(
	Object.fromEntries(
		SONG_SCALAR_FIELDS.map((field) => [
			field.key,
			{ enabled: false, value: field.type === 'number' ? null : '' },
		]),
	) as Record<SongScalarProp, ScalarFieldState>,
)

const autoFillWorkComposers = ref(true)

const composersById = computed(() => {
	const map = new Map<number, Composer>()
	for (const c of props.composers ?? []) {
		map.set(c.id, c)
	}
	return map
})

const selectedWorkDefaultComposerIds = computed<number[]>(() => {
	if (!state.works.enabled || state.works.action === 'remove') return []
	const ids = new Set<number>()
	for (const item of state.works.selected) {
		if (typeof item.id !== 'number') continue
		const full = (props.works ?? []).find((w) => w.id === item.id) ?? (item as Work)
		for (const cid of full.composerIds ?? []) {
			if (cid > 0) ids.add(cid)
		}
	}
	return [...ids]
})

const selectedWorkDefaultComposerNames = computed<string>(() =>
	selectedWorkDefaultComposerIds.value
		.map((cid) => composersById.value.get(cid)?.name?.trim() ?? '')
		.filter(Boolean)
		.join(', '),
)

function formatBatchOptionLabel(key: CategoryKey, option: SelectableEntity): string {
	if (key === 'works') {
		const full = typeof option.id === 'number'
			? ((props.works ?? []).find((w) => w.id === option.id) ?? option)
			: option
		if ('name' in full && full.name) {
			return formatWorkOptionLabel(full as Work, composersById.value)
		}
		return ''
	}
	if (key === 'books') {
		const full = typeof option.id === 'number'
			? ((props.books ?? []).find((b) => b.id === option.id) ?? option)
			: option
		if ('title' in full && full.title) {
			return formatBookOptionLabel(full as Book)
		}
		return ''
	}
	return String(option.title ?? option.name ?? '')
}

function getBatchFilterBy(key: CategoryKey): ((option: any, label: string, search: string) => boolean) | undefined {
	if (key === 'works') {
		return (option: Work, _label: string, search: string) => {
			const full = typeof option.id === 'number'
				? ((props.works ?? []).find((w) => w.id === option.id) ?? option)
				: option
			return matchesWorkOptionSearch(full, search, composersById.value)
		}
	}
	if (key === 'books') {
		return (option: Book, _label: string, search: string) => {
			const full = typeof option.id === 'number'
				? ((props.books ?? []).find((b) => b.id === option.id) ?? option)
				: option
			return matchesBookOptionSearch(full, search)
		}
	}
	return undefined
}

function resetForm() {
	for (const key of CATEGORY_KEYS) {
		state[key].enabled = false
		state[key].action = 'add'
		state[key].selected = []
	}
	for (const field of SONG_SCALAR_FIELDS) {
		scalarState[field.key].enabled = false
		scalarState[field.key].value = field.type === 'number' ? null : ''
	}
	autoFillWorkComposers.value = true
}

watch(() => props.open, (isOpen) => {
	if (isOpen) resetForm()
})

const categories = computed(() =>
	ENTITY_COLUMNS.map((col) => {
		const options = (props[col.songProp] ?? []) as Array<{ id: number; name?: string; title?: string }>
		return {
			key: col.songProp,
			label: col.pluralLabel(),
			placeholder: col.selectPlaceholder(),
			optionLabel: col.nameKey,
			radioName: `${col.col.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}-action`,
			options,
			createOption: createEntityTag(
				options,
				(entity) => String(entity[col.nameKey] ?? ''),
				(label) => ({ [col.nameKey]: label }),
			),
		}
	}),
)

function handleActionChange(key: CategoryKey, action: BatchAction) {
	if (action === 'remove') {
		state[key].selected = state[key].selected.filter((item) => typeof item.id === 'number')
	}
}

const isAnythingEnabled = computed(() =>
	CATEGORY_KEYS.some((key) => state[key].enabled)
	|| SCALAR_KEYS.some((key) => scalarState[key].enabled),
)

function getScalarModelValue(field: SongScalarFieldDef): string {
	return formatScalarInputValue(field, scalarState[field.key].value)
}

function onScalarInput(field: SongScalarFieldDef, raw: string | number) {
	scalarState[field.key].value = parseScalarInputValue(field, raw)
}

function handleApply() {
	if (!isAnythingEnabled.value || props.isApplying) return

	const payload: BatchUpdatePayload = {}
	for (const col of ENTITY_COLUMNS) {
		const key = col.songProp
		if (state[key].enabled) {
			const ids: number[] = []
			const newLabels: string[] = []
			for (const item of state[key].selected) {
				if (typeof item.id === 'number') {
					ids.push(item.id)
				} else if (state[key].action !== 'remove') {
					const label = String(item[col.nameKey] ?? '').trim()
					if (label !== '') {
						newLabels.push(label)
					}
				}
			}
			payload[key] = newLabels.length > 0
				? { action: state[key].action, ids, newLabels }
				: { action: state[key].action, ids }
		}
	}

	if (
		!payload.composers
		&& autoFillWorkComposers.value
		&& selectedWorkDefaultComposerIds.value.length > 0
	) {
		payload.composers = {
			action: 'add',
			ids: selectedWorkDefaultComposerIds.value,
		}
	}

	const scalars: BatchScalarUpdates = {}
	let hasScalars = false
	for (const field of SONG_SCALAR_FIELDS) {
		if (scalarState[field.key].enabled) {
			scalars[field.key] = scalarState[field.key].value
			hasScalars = true
		}
	}
	if (hasScalars) {
		payload.scalars = scalars
	}

	emit('apply', payload)
}

function handleClose() {
	if (props.isApplying) return
	emit('update:open', false)
}

const actionOptions: { value: BatchAction; label: string }[] = [
	{ value: 'add', label: t('sheetmusic', 'Add to existing') },
	{ value: 'replace', label: t('sheetmusic', 'Replace all existing') },
	{ value: 'remove', label: t('sheetmusic', 'Remove from selected songs') },
]
</script>

<template>
	<NcDialog
		v-if="open"
		:name="t('sheetmusic', 'Batch edit {count} songs', { count: selectedCount }, { escape: false })"
		size="normal"
		@closing="handleClose"
		@close="handleClose">
		<div :class="$style.dialogContent">
			<p :class="$style.intro">
				{{ t('sheetmusic', 'Select which metadata fields to update across all {count} selected songs.', { count: selectedCount }, { escape: false }) }}
			</p>

			<div v-for="cat in categories" :key="cat.key" :class="$style.fieldGroup">
				<div :class="$style.fieldHeader">
					<NcCheckboxRadioSwitch
						v-model="state[cat.key].enabled"
						:disabled="isApplying"
						type="checkbox">
						{{ cat.label }}
					</NcCheckboxRadioSwitch>
				</div>
				<div v-if="state[cat.key].enabled" :class="$style.fieldBody">
					<div :class="$style.actionSelector">
						<NcCheckboxRadioSwitch
							v-for="opt in actionOptions"
							:key="opt.value"
							v-model="state[cat.key].action"
							:disabled="isApplying"
							type="radio"
							:name="cat.radioName"
							:value="opt.value"
							@update:model-value="handleActionChange(cat.key, opt.value)">
							{{ opt.label }}
						</NcCheckboxRadioSwitch>
					</div>
					<NcSelect
						v-model="state[cat.key].selected"
						:disabled="isApplying"
						:options="cat.options"
						:multiple="true"
						:taggable="state[cat.key].action !== 'remove'"
						:create-option="cat.createOption"
						:filter-by="getBatchFilterBy(cat.key)"
						:close-on-select="false"
						:input-label="cat.label"
						:placeholder="cat.placeholder"
						:label="cat.optionLabel"
						:track-by="cat.optionLabel">
						<template v-if="cat.key === 'works' || cat.key === 'books'" #option="option">
							<span>{{ formatBatchOptionLabel(cat.key, option) }}</span>
						</template>
						<template v-if="cat.key === 'works' || cat.key === 'books'" #selected-option="option">
							<span>{{ formatBatchOptionLabel(cat.key, option) }}</span>
						</template>
					</NcSelect>
					<NcCheckboxRadioSwitch
						v-if="cat.key === 'works' && !state.composers.enabled && selectedWorkDefaultComposerIds.length > 0"
						v-model="autoFillWorkComposers"
						:disabled="isApplying"
						type="checkbox"
						data-test="batch-autofill-work-composers">
						{{ t('sheetmusic', 'Also add the work\'s composer(s) ({composers}) to selected songs', { composers: selectedWorkDefaultComposerNames }, { escape: false }) }}
					</NcCheckboxRadioSwitch>
				</div>
			</div>

			<div v-for="field in SONG_SCALAR_FIELDS" :key="field.key" :class="$style.fieldGroup">
				<div :class="$style.fieldHeader">
					<NcCheckboxRadioSwitch
						v-model="scalarState[field.key].enabled"
						:disabled="isApplying"
						type="checkbox"
						:data-test="`batch-scalar-checkbox-${field.key}`">
						{{ field.label() }}
					</NcCheckboxRadioSwitch>
				</div>
				<div v-if="scalarState[field.key].enabled" :class="$style.fieldBody">
					<NcTextField
						:id="`batch-${field.key}-input`"
						:disabled="isApplying"
						:type="field.type"
						:min="field.min"
						:max="field.max"
						:label="field.inputLabel()"
						:placeholder="field.placeholder()"
						:value="getScalarModelValue(field)"
						:model-value="getScalarModelValue(field)"
						@update:value="onScalarInput(field, $event)"
						@update:model-value="onScalarInput(field, $event)" />
				</div>
			</div>

			<div v-if="isApplying" :class="$style.progressContainer" data-test="batch-edit-progress">
				<NcProgressBar
					:value="progressPercent ?? 0"
					size="medium"
					:show-value="true" />
				<p :class="$style.progressMessage">
					{{ progressMessage || t('sheetmusic', 'Updating {count} songs…', { count: selectedCount }, { escape: false }) }}
				</p>
			</div>

			<div :class="$style.dialogActions">
				<NcButton :disabled="isApplying" @click="handleClose">
					{{ t('sheetmusic', 'Cancel') }}
				</NcButton>
				<NcButton
					variant="primary"
					:disabled="!isAnythingEnabled || isApplying"
					@click="handleApply">
					<template v-if="isApplying" #icon>
						<NcLoadingIcon :size="16" />
					</template>
					{{ isApplying ? t('sheetmusic', 'Applying…') : t('sheetmusic', 'Apply to {count} songs', { count: selectedCount }, { escape: false }) }}
				</NcButton>
			</div>
		</div>
	</NcDialog>
</template>

<style module>
.dialogContent {
	display: flex;
	flex-direction: column;
	gap: 16px;
	padding: 16px 0 8px;
}

.intro {
	margin: 0;
	font-size: 0.9rem;
	color: var(--color-text-maxcontrast);
}

.fieldGroup {
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 8px);
	padding: 12px;
	background-color: var(--color-main-background);
	position: relative;
}

.fieldGroup:focus-within {
	z-index: 10;
}

.fieldHeader {
	font-weight: 600;
}

.fieldBody {
	margin-top: 10px;
	display: flex;
	flex-direction: column;
	gap: 10px;
	padding-left: 24px;
}

.actionSelector {
	display: flex;
	gap: 16px;
	flex-wrap: wrap;
	font-size: 0.85rem;
}

.progressContainer {
	display: flex;
	flex-direction: column;
	gap: 8px;
	padding: 8px 0 4px;
}

.progressMessage {
	margin: 0;
	font-size: 0.85rem;
	color: var(--color-text-maxcontrast);
}

.dialogActions {
	display: flex;
	justify-content: flex-end;
	gap: 8px;
	margin-top: 12px;
}
</style>
