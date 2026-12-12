<script setup lang="ts">
import type { Arranger, Artist, Book, Collection, Composer, CustomGroup, FilterEntity, Genre, Key, Signature, SourceType, Voice, Year } from '../types/song'
import type { Sublibrary } from '../types/library'

import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import FilterOffIcon from 'vue-material-design-icons/FilterOff.vue'
import { computed, onUnmounted, reactive, ref, watch, type ComputedRef } from 'vue'
import { ENTITY_COLUMNS, type SongEntityProp } from './songs/song-view-columns'
import { noneEntryOf } from '../composables/useSongFilters'
import { useCtrlKey } from '../composables/useCtrlKey'
import {
	filterAndCapSelectOptions,
	LARGE_FILTER_OPTION_THRESHOLD,
} from '../utils/filter-options'

const { isCtrlPressed } = useCtrlKey()

const props = withDefaults(
	defineProps<{
		searchTitle?: string
		withoutFiles?: boolean
		composers?: Composer[]
		books?: Book[]
		collections?: Collection[]
		artists?: Artist[]
		genres?: Genre[]
		keys?: Key[]
		customGroups?: CustomGroup[]
		years?: Year[]
		signatures?: Signature[]
		sourceTypes?: SourceType[]
		voices?: Voice[]
		arrangers?: Arranger[]
		sublibraries?: Sublibrary[]
		selectedComposers?: Composer[]
		selectedBooks?: Book[]
		selectedCollections?: Collection[]
		selectedArtists?: Artist[]
		selectedGenres?: Genre[]
		selectedKeys?: Key[]
		selectedCustomGroups?: CustomGroup[]
		selectedYears?: Year[]
		selectedSignatures?: Signature[]
		selectedSourceTypes?: SourceType[]
		selectedVoices?: Voice[]
		selectedArrangers?: Arranger[]
		selectedSublibraries?: Sublibrary[]
	}>(),
	{
		searchTitle: '',
		withoutFiles: false,
		composers: () => [],
		books: () => [],
		collections: () => [],
		artists: () => [],
		genres: () => [],
		keys: () => [],
		customGroups: () => [],
		years: () => [],
		signatures: () => [],
		sourceTypes: () => [],
		voices: () => [],
		arrangers: () => [],
		sublibraries: () => [],
		selectedComposers: () => [],
		selectedBooks: () => [],
		selectedCollections: () => [],
		selectedArtists: () => [],
		selectedGenres: () => [],
		selectedKeys: () => [],
		selectedCustomGroups: () => [],
		selectedYears: () => [],
		selectedSignatures: () => [],
		selectedSourceTypes: () => [],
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
	'update:selectedCollections': [collections: Collection[]]
	'update:selectedArtists': [artists: Artist[]]
	'update:selectedGenres': [genres: Genre[]]
	'update:selectedKeys': [keys: Key[]]
	'update:selectedCustomGroups': [customGroups: CustomGroup[]]
	'update:selectedYears': [years: Year[]]
	'update:selectedSignatures': [signatures: Signature[]]
	'update:selectedSourceTypes': [sourceTypes: SourceType[]]
	'update:selectedVoices': [voices: Voice[]]
	'update:selectedArrangers': [arrangers: Arranger[]]
	'update:selectedSublibraries': [sublibraries: Sublibrary[]]
	'clear': []
}>()

const SEARCH_DEBOUNCE_MS = 180
const localSearchTitle = ref(props.searchTitle)
let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null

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
})

const withoutFilesModel = computed({
	get: () => props.withoutFiles,
	set: (val: boolean) => emit('update:withoutFiles', val),
})

const SELECTED_PROP_BY_ENTITY: Record<SongEntityProp, keyof typeof props> = {
	composers: 'selectedComposers',
	books: 'selectedBooks',
	collections: 'selectedCollections',
	artists: 'selectedArtists',
	genres: 'selectedGenres',
	keys: 'selectedKeys',
	customGroups: 'selectedCustomGroups',
	years: 'selectedYears',
	signatures: 'selectedSignatures',
	sourceTypes: 'selectedSourceTypes',
	voices: 'selectedVoices',
	arrangers: 'selectedArrangers',
}

// Memoize per-entity base options independently so changing one filter never
// recreates the options arrays of the other 11 NcSelect dropdowns.
const baseOptionsByKey: Record<SongEntityProp, ComputedRef<FilterEntity[]>> = {} as Record<SongEntityProp, ComputedRef<FilterEntity[]>>
const updateHandlerByKey: Record<SongEntityProp, (val: FilterEntity[]) => void> = {} as Record<SongEntityProp, (val: FilterEntity[]) => void>
const dropdownSearchByKey = reactive<Record<string, string>>({})

for (const col of ENTITY_COLUMNS) {
	const selectedKey = SELECTED_PROP_BY_ENTITY[col.songProp]
	const noneEntry = noneEntryOf(col.entityType)
	baseOptionsByKey[col.songProp] = computed(() => [
		noneEntry,
		...((props[col.songProp] ?? []) as FilterEntity[]),
	])
	updateHandlerByKey[col.songProp] = (val: FilterEntity[]) => (emit as any)(`update:${selectedKey}`, val)
}

function onDropdownSearch(key: string, query: string) {
	dropdownSearchByKey[key] = query ?? ''
}

function getFieldSelected(key: SongEntityProp): FilterEntity[] {
	return (props[SELECTED_PROP_BY_ENTITY[key]] ?? []) as FilterEntity[]
}

function isLargeOptionList(key: SongEntityProp): boolean {
	return baseOptionsByKey[key].value.length > LARGE_FILTER_OPTION_THRESHOLD
}

function getDisplayOptions(key: SongEntityProp, labelKey: string): FilterEntity[] {
	const all = baseOptionsByKey[key].value
	if (all.length <= LARGE_FILTER_OPTION_THRESHOLD) {
		return all
	}
	return filterAndCapSelectOptions(
		all,
		getFieldSelected(key),
		labelKey,
		dropdownSearchByKey[key] ?? '',
	)
}

const PRIMARY_FILTER_KEYS = new Set<SongEntityProp>(['composers', 'voices', 'genres', 'books'])
const showMoreFilters = ref(false)

const visibleColumns = computed(() => {
	if (showMoreFilters.value) return ENTITY_COLUMNS
	return ENTITY_COLUMNS.filter(
		(col) => PRIMARY_FILTER_KEYS.has(col.songProp) || getFieldSelected(col.songProp).length > 0,
	)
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
				:placeholder="t('sheetmusic', 'Filter by sub-library…')"
				:input-label="t('sheetmusic', 'Sub-Libraries')"
				label="name"
				track-by="id"
				:class="$style.select"
				@update:model-value="emit('update:selectedSublibraries', $event)" />
		</div>

		<div v-for="col in visibleColumns" :key="col.songProp" :class="$style.filterGroup">
			<NcSelect
				:model-value="getFieldSelected(col.songProp)"
				:options="getDisplayOptions(col.songProp, col.nameKey)"
				:filterable="!isLargeOptionList(col.songProp)"
				:multiple="true"
				:keep-open="isCtrlPressed"
				:placeholder="col.filterPlaceholder()"
				:input-label="col.pluralLabel()"
				:label="col.nameKey"
				track-by="id"
				:class="$style.select"
				@search="(q: string) => onDropdownSearch(col.songProp, q)"
				@update:model-value="updateHandlerByKey[col.songProp]($event)" />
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

@media (max-width: 768px) {
	.actions {
		flex-basis: 100%;
		justify-content: flex-end;
	}
}
</style>
