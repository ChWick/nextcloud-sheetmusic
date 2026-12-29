<script setup lang="ts">
import type { Arranger, Artist, Book, Work, Composer, Tag, FilterEntity, Genre, Key, Signature, VersionLabel, Voice, Year } from '../types/song'
import type { Sublibrary } from '../types/library'

import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import FilterOffIcon from 'vue-material-design-icons/FilterOff.vue'
import { computed, onUnmounted, ref, watch, type ComputedRef, type Ref } from 'vue'
import { ENTITY_COLUMNS, type EntityColumnDef, type SongEntityProp } from './songs/song-view-columns'
import { noneEntryOf } from '../composables/useSongFilters'
import { useCtrlKey } from '../composables/useCtrlKey'
import {
	filterAndCapSelectOptions,
	LARGE_FILTER_OPTION_THRESHOLD,
} from '../utils/filter-options'
import { calculateFilterDropdownPosition } from '../utils/nc-select-position'

const { isCtrlPressed } = useCtrlKey()

const props = withDefaults(
	defineProps<{
		searchTitle?: string
		withoutFiles?: boolean
		composers?: Composer[]
		books?: Book[]
		works?: Work[]
		artists?: Artist[]
		genres?: Genre[]
		keys?: Key[]
		tags?: Tag[]
		years?: Year[]
		signatures?: Signature[]
		versionLabels?: VersionLabel[]
		voices?: Voice[]
		arrangers?: Arranger[]
		sublibraries?: Sublibrary[]
		selectedComposers?: Composer[]
		selectedBooks?: Book[]
		selectedWorks?: Work[]
		selectedArtists?: Artist[]
		selectedGenres?: Genre[]
		selectedKeys?: Key[]
		selectedTags?: Tag[]
		selectedYears?: Year[]
		selectedSignatures?: Signature[]
		selectedVersionLabels?: VersionLabel[]
		selectedVoices?: Voice[]
		selectedArrangers?: Arranger[]
		selectedSublibraries?: Sublibrary[]
	}>(),
	{
		searchTitle: '',
		withoutFiles: false,
		composers: () => [],
		books: () => [],
		works: () => [],
		artists: () => [],
		genres: () => [],
		keys: () => [],
		tags: () => [],
		years: () => [],
		signatures: () => [],
		versionLabels: () => [],
		voices: () => [],
		arrangers: () => [],
		sublibraries: () => [],
		selectedComposers: () => [],
		selectedBooks: () => [],
		selectedWorks: () => [],
		selectedArtists: () => [],
		selectedGenres: () => [],
		selectedKeys: () => [],
		selectedTags: () => [],
		selectedYears: () => [],
		selectedSignatures: () => [],
		selectedVersionLabels: () => [],
		selectedVoices: () => [],
		selectedArrangers: () => [],
		selectedSublibraries: () => [],
	},
)

const emit = defineEmits<{
	'update:searchTitle': [title: string]
	'update:withoutFiles': [withoutFiles: boolean]
	'update:selectedComposers': [composers: Composer[]]
	'update:selectedBooks': [books: Book[]]
	'update:selectedWorks': [works: Work[]]
	'update:selectedArtists': [artists: Artist[]]
	'update:selectedGenres': [genres: Genre[]]
	'update:selectedKeys': [keys: Key[]]
	'update:selectedTags': [tags: Tag[]]
	'update:selectedYears': [years: Year[]]
	'update:selectedSignatures': [signatures: Signature[]]
	'update:selectedVersionLabels': [versionLabels: VersionLabel[]]
	'update:selectedVoices': [voices: Voice[]]
	'update:selectedArrangers': [arrangers: Arranger[]]
	'update:selectedSublibraries': [sublibraries: Sublibrary[]]
	'clear': []
}>()

const SEARCH_DEBOUNCE_MS = 180
const DROPDOWN_SEARCH_THROTTLE_MS = 120
const localSearchTitle = ref(props.searchTitle)
let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null
const dropdownSearchTimers = new Map<SongEntityProp, ReturnType<typeof setTimeout>>()
const dropdownSearchPending = new Map<SongEntityProp, string>()

watch(() => props.searchTitle, (next) => {
	if (next !== localSearchTitle.value) {
		localSearchTitle.value = next
	}
})

function onSearchTitleInput(val: string) {
	localSearchTitle.value = val
	if (searchDebounceTimer !== null) {
		clearTimeout(searchDebounceTimer)
		searchDebounceTimer = null
	}
	if (!val || !val.trim()) {
		emit('update:searchTitle', val)
		return
	}
	searchDebounceTimer = setTimeout(() => {
		searchDebounceTimer = null
		emit('update:searchTitle', localSearchTitle.value)
	}, SEARCH_DEBOUNCE_MS)
}

onUnmounted(() => {
	if (searchDebounceTimer !== null) {
		clearTimeout(searchDebounceTimer)
		searchDebounceTimer = null
	}
	for (const timer of dropdownSearchTimers.values()) {
		clearTimeout(timer)
	}
	dropdownSearchTimers.clear()
	dropdownSearchPending.clear()
})

const withoutFilesModel = computed({
	get: () => props.withoutFiles,
	set: (val: boolean) => emit('update:withoutFiles', val),
})

const SELECTED_PROP_BY_ENTITY: Record<SongEntityProp, keyof typeof props> = {
	composers: 'selectedComposers',
	books: 'selectedBooks',
	works: 'selectedWorks',
	artists: 'selectedArtists',
	genres: 'selectedGenres',
	keys: 'selectedKeys',
	tags: 'selectedTags',
	years: 'selectedYears',
	signatures: 'selectedSignatures',
	versionLabels: 'selectedVersionLabels',
	voices: 'selectedVoices',
	arrangers: 'selectedArrangers',
}

// Memoize per-entity base/display options and handlers independently so changing
// one filter or typing in one dropdown never recreates arrays or closures for the
// other 11 NcSelect instances (prevents tablet memory spikes & re-render storms).
const baseOptionsByKey: Record<SongEntityProp, ComputedRef<FilterEntity[]>> = {} as Record<SongEntityProp, ComputedRef<FilterEntity[]>>
const displayOptionsByKey: Record<SongEntityProp, ComputedRef<FilterEntity[]>> = {} as Record<SongEntityProp, ComputedRef<FilterEntity[]>>
const isLargeListByKey: Record<SongEntityProp, ComputedRef<boolean>> = {} as Record<SongEntityProp, ComputedRef<boolean>>
const searchQueryByKey: Record<SongEntityProp, Ref<string>> = {} as Record<SongEntityProp, Ref<string>>
const searchHandlerByKey: Record<SongEntityProp, (query: string) => void> = {} as Record<SongEntityProp, (query: string) => void>
const updateHandlerByKey: Record<SongEntityProp, (val: FilterEntity[]) => void> = {} as Record<SongEntityProp, (val: FilterEntity[]) => void>

function getFieldSelected(key: SongEntityProp): FilterEntity[] {
	return (props[SELECTED_PROP_BY_ENTITY[key]] ?? []) as FilterEntity[]
}

for (const col of ENTITY_COLUMNS) {
	const key = col.songProp
	const selectedKey = SELECTED_PROP_BY_ENTITY[key]
	const noneEntry = noneEntryOf(col.entityType)
	const searchQuery = ref('')
	searchQueryByKey[key] = searchQuery

	const baseOptions = computed(() => [
		noneEntry,
		...((props[key] ?? []) as FilterEntity[]),
	])
	baseOptionsByKey[key] = baseOptions

	const isLarge = computed(() => baseOptions.value.length > LARGE_FILTER_OPTION_THRESHOLD)
	isLargeListByKey[key] = isLarge

	displayOptionsByKey[key] = computed(() => {
		const all = baseOptions.value
		if (all.length <= LARGE_FILTER_OPTION_THRESHOLD) {
			return all
		}
		return filterAndCapSelectOptions(
			all,
			getFieldSelected(key),
			col.nameKey,
			searchQuery.value,
		)
	})

	searchHandlerByKey[key] = (query: string) => {
		if (!isLarge.value) return
		const next = query ?? ''
		const existingTimer = dropdownSearchTimers.get(key)

		// Flush clears immediately so closing/selecting never lags behind.
		if (!next) {
			if (existingTimer !== undefined) {
				clearTimeout(existingTimer)
				dropdownSearchTimers.delete(key)
			}
			dropdownSearchPending.delete(key)
			if (searchQuery.value !== '') {
				searchQuery.value = ''
			}
			return
		}

		// Leading + trailing throttle: first keystroke updates immediately, rapid
		// bursts within DROPDOWN_SEARCH_THROTTLE_MS coalesce into one trailing update.
		if (existingTimer === undefined) {
			if (searchQuery.value !== next) {
				searchQuery.value = next
			}
			dropdownSearchTimers.set(key, setTimeout(() => {
				dropdownSearchTimers.delete(key)
				const pending = dropdownSearchPending.get(key)
				dropdownSearchPending.delete(key)
				if (pending !== undefined && searchQuery.value !== pending) {
					searchQuery.value = pending
				}
			}, DROPDOWN_SEARCH_THROTTLE_MS))
		} else {
			dropdownSearchPending.set(key, next)
		}
	}

	updateHandlerByKey[key] = (val: FilterEntity[]) => (emit as any)(`update:${selectedKey}`, val ?? [])
}

const PRIMARY_FILTER_KEYS = new Set<SongEntityProp>(['composers', 'voices', 'genres', 'books'])
const showMoreFilters = ref(false)

let cachedVisibleColumns: EntityColumnDef[] = []
const visibleColumns = computed<EntityColumnDef[]>(() => {
	const next = showMoreFilters.value
		? ENTITY_COLUMNS
		: ENTITY_COLUMNS.filter(
			(col) => PRIMARY_FILTER_KEYS.has(col.songProp) || getFieldSelected(col.songProp).length > 0,
		)
	if (
		next.length === cachedVisibleColumns.length
		&& next.every((col, idx) => col.songProp === cachedVisibleColumns[idx]?.songProp)
	) {
		return cachedVisibleColumns
	}
	cachedVisibleColumns = next
	return next
})

const hiddenFilterCount = computed(() => {
	return ENTITY_COLUMNS.length - visibleColumns.value.length + (showMoreFilters.value || props.withoutFiles ? 0 : 1)
})

const hasActiveFilters = computed(() => {
	return (
		Boolean(localSearchTitle.value?.trim())
		|| props.withoutFiles
		|| (props.selectedSublibraries && props.selectedSublibraries.length > 0)
		|| ENTITY_COLUMNS.some((col) => getFieldSelected(col.songProp).length > 0)
	)
})

function clearAllFilters() {
	if (searchDebounceTimer !== null) {
		clearTimeout(searchDebounceTimer)
		searchDebounceTimer = null
	}
	localSearchTitle.value = ''
	// One atomic action: the views drop every selection in a single URL change, so
	// the browser history gets one entry instead of one per filter.
	emit('clear')
}
</script>

<template>
	<div :class="$style.filterBar" role="region" :aria-label="t('sheetmusic', 'Song filters')">
		<div :class="$style.filterGroup">
			<NcTextField
				:model-value="localSearchTitle"
				:placeholder="t('sheetmusic', 'Search by title…')"
				:label="t('sheetmusic', 'Search title')"
				:class="$style.input"
				@update:model-value="onSearchTitleInput" />
		</div>

		<div v-if="showMoreFilters || withoutFiles" :class="[$style.filterGroup, $style.checkboxGroup]">
			<NcCheckboxRadioSwitch
				v-model="withoutFilesModel"
				type="checkbox">
				{{ t('sheetmusic', 'Without files') }}
			</NcCheckboxRadioSwitch>
		</div>

		<div v-if="sublibraries && sublibraries.length > 0" :class="$style.filterGroup">
			<NcSelect
				:model-value="selectedSublibraries"
				:options="sublibraries"
				:multiple="true"
				:keep-open="isCtrlPressed"
				:calculate-position="calculateFilterDropdownPosition"
				:placeholder="t('sheetmusic', 'Filter by sub-library…')"
				:input-label="t('sheetmusic', 'Sub-Libraries')"
				label="name"
				:class="$style.select"
				@update:model-value="emit('update:selectedSublibraries', $event ?? [])">
				<template #option="option">
					<span :class="$style.optionLabel" :title="String(option.name ?? '')">{{ option.name }}</span>
				</template>
				<template #selected-option="option">
					<span :class="$style.optionLabel" :title="String(option.name ?? '')">{{ option.name }}</span>
				</template>
			</NcSelect>
		</div>

		<div v-for="col in visibleColumns" :key="col.songProp" :class="$style.filterGroup">
			<NcSelect
				:model-value="getFieldSelected(col.songProp)"
				:options="displayOptionsByKey[col.songProp].value"
				:filterable="!isLargeListByKey[col.songProp].value"
				:multiple="true"
				:keep-open="isCtrlPressed"
				:calculate-position="calculateFilterDropdownPosition"
				:placeholder="col.filterPlaceholder()"
				:input-label="col.pluralLabel()"
				:label="col.nameKey"
				:class="$style.select"
				@search="searchHandlerByKey[col.songProp]"
				@update:model-value="updateHandlerByKey[col.songProp]">
				<template #option="option">
					<span :class="$style.optionLabel" :title="String(option[col.nameKey] ?? '')">{{ option[col.nameKey] }}</span>
				</template>
				<template #selected-option="option">
					<span :class="$style.optionLabel" :title="String(option[col.nameKey] ?? '')">{{ option[col.nameKey] }}</span>
				</template>
			</NcSelect>
		</div>

		<div :class="$style.actions">
			<NcButton
				type="secondary"
				data-test="toggle-more-filters"
				@click="showMoreFilters = !showMoreFilters">
				{{ showMoreFilters
					? t('sheetmusic', 'Fewer filters')
					: t('sheetmusic', 'More filters ({count})', { count: hiddenFilterCount }, { escape: false }) }}
			</NcButton>
			<NcButton
				v-if="hasActiveFilters"
				type="tertiary"
				:title="t('sheetmusic', 'Clear filters')"
				:aria-label="t('sheetmusic', 'Clear filters')"
				@click="clearAllFilters">
				<template #icon>
					<FilterOffIcon :size="20" />
				</template>
			</NcButton>
		</div>
	</div>
</template>

<style module>
.filterBar {
	display: flex;
	flex-direction: row;
	flex-wrap: wrap;
	gap: 12px 16px;
	align-items: stretch;
	padding: 12px 16px;
	margin-bottom: 16px;
	background-color: var(--color-background-hover);
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 8px);
	position: relative;
	z-index: 2;
}

.filterGroup {
	display: flex;
	flex-direction: column;
	gap: 4px;
	flex: 1 1 240px;
	min-width: 0;
	position: relative;
}

.checkboxGroup {
	flex: 0 0 auto;
	justify-content: center;
	align-items: flex-start;
	padding: 0 8px;
}

.filterGroup:focus-within {
	z-index: 10;
}

.input {
	width: 100%;
	min-width: 0;
	max-width: 100%;
	height: 100%;
}

.filterBar .input:global(.input-field),
.filterBar .input :global(.input-field) {
	min-width: 0;
	width: 100%;
	height: 100%;
	margin: 0 !important;
	margin-block-start: 0 !important;
	padding: 0 !important;
}

.filterBar .input :global(.input-field__main-wrapper) {
	min-height: var(--default-clickable-area, 44px);
	height: 100%;
	padding: 0 !important;
	margin: 0 !important;
}

.filterBar .input :global(.input-field__helper-text-message) {
	display: none;
}

.filterBar .input :global(.input-field__input) {
	min-height: var(--default-clickable-area, 44px) !important;
	height: 100% !important;
	box-sizing: border-box !important;
}

.select {
	width: 100%;
	min-width: 0;
	max-width: 100%;
	height: 100%;
}

.filterBar .select:global(.nc-select.v-select.select),
.filterBar .select :global(.nc-select.v-select.select) {
	min-width: 0;
	width: 100%;
	height: 100%;
	margin: 0 !important;
}

.filterBar .select :global(.vs__dropdown-toggle) {
	min-height: var(--default-clickable-area, 44px);
	height: 100%;
	box-sizing: border-box;
}

.filterBar .select :global(.vs__selected-options) {
	flex-wrap: wrap !important;
	overflow: visible !important;
}

.filterBar .select :global(.vs__selected) {
	height: 28px !important;
	min-height: 28px !important;
	max-height: 28px !important;
	line-height: 28px !important;
	display: inline-flex !important;
	align-items: center !important;
	white-space: nowrap !important;
	box-sizing: border-box !important;
}

.filterBar .select :global(.vs__dropdown-toggle),
.filterBar .select :global(.vs__selected-options),
.filterBar .select :global(.vs__selected) {
	min-width: 0;
	max-width: 100%;
	box-sizing: border-box;
}

.filterBar .select :global(.multiselect__single),
.filterBar .select :global(.multiselect__input),
.filterBar .select :global(.multiselect__tags) {
	min-width: 0;
	max-width: 100%;
	box-sizing: border-box;
}

.filterBar .select :global(.vs__dropdown-menu),
.filterBar .select :global(.multiselect__content-wrapper) {
	z-index: 100;
	max-width: 100%;
	box-sizing: border-box;
}

.actions {
	display: flex;
	align-items: center;
	align-self: flex-end;
	flex-shrink: 0;
	padding-bottom: 2px;
	margin-inline-start: auto;
}

.optionLabel {
	display: block;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	max-width: 100%;
}

@media (max-width: 768px) {
	.actions {
		flex-basis: 100%;
		justify-content: flex-end;
	}
}
</style>
