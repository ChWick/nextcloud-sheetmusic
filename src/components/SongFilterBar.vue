<script setup lang="ts">
import type { Arranger, Artist, Book, Work, Composer, Tag, FilterEntity, Genre, Key, Signature, VersionLabel, Voice, Year } from '../types/song'
import type { Sublibrary } from '../types/library'

import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import FilterOffIcon from 'vue-material-design-icons/FilterOff.vue'
import FilterVariantIcon from 'vue-material-design-icons/FilterVariant.vue'
import { computed, onMounted, onUnmounted, ref, useId, watch, type ComputedRef, type Ref } from 'vue'
import { ENTITY_COLUMNS, type SongEntityProp } from './songs/song-view-columns'
import { noneEntryOf, UNASSIGNED_ID } from '../composables/useSongFilters'
import { useCtrlKey } from '../composables/useCtrlKey'
import { formatKeyWithAccidentals, getKeySearchTokens, useKeyNotation } from '../utils/musical-key'
import { formatTimeSignatureWithBadge, getTimeSignatureSearchTokens } from '../utils/time-signature'
import {
	filterAndCapSelectOptions,
	LARGE_FILTER_OPTION_THRESHOLD,
} from '../utils/filter-options'
import { calculateFilterDropdownPosition } from '../utils/nc-select-position'

interface ActiveFilterChip {
	key: string
	label: string
	remove: () => void
}

const { isCtrlPressed } = useCtrlKey()
const { notation: keyNotation } = useKeyNotation()

function formatFilterOptionLabel(songProp: SongEntityProp, nameKey: string, option: Record<string, any>): string {
	if (songProp === 'keys' && option && Number(option.id) !== UNASSIGNED_ID) {
		return formatKeyWithAccidentals(option as Key, keyNotation.value) || String(option[nameKey] ?? '')
	}
	if (songProp === 'signatures' && option && Number(option.id) !== UNASSIGNED_ID) {
		return formatTimeSignatureWithBadge(option as Signature) || String(option[nameKey] ?? '')
	}
	return String(option?.[nameKey] ?? '')
}

function getColumnFilterBy(songProp: SongEntityProp) {
	if (songProp === 'keys') {
		return (option: Record<string, any>, label: string, search: string): boolean => {
			const q = search.trim().toLocaleLowerCase()
			if (!q) return true
			if (Number(option?.id) === UNASSIGNED_ID) {
				return label.toLocaleLowerCase().includes(q)
			}
			return getKeySearchTokens(option as Key).some((tok) => tok.toLocaleLowerCase().includes(q))
		}
	}
	if (songProp === 'signatures') {
		return (option: Record<string, any>, label: string, search: string): boolean => {
			const q = search.trim().toLocaleLowerCase()
			if (!q) return true
			if (Number(option?.id) === UNASSIGNED_ID) {
				return label.toLocaleLowerCase().includes(q)
			}
			return getTimeSignatureSearchTokens(option as Signature).some((tok) => tok.toLocaleLowerCase().includes(q))
		}
	}
	return undefined
}

const props = withDefaults(
	defineProps<{
		searchTitle?: string
		withoutFiles?: boolean
		disableShortcut?: boolean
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
		disableShortcut: false,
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

const searchFieldRef = ref<HTMLElement | null>(null)

function isEditableTarget(target: EventTarget | null): boolean {
	if (!(target instanceof HTMLElement)) return false
	const tag = target.tagName
	return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

function isBlockedByModalDialog(): boolean {
	const root = searchFieldRef.value
	if (!root || !root.isConnected) return true
	const dialogs = document.querySelectorAll('[role="dialog"], dialog[open]')
	for (const dialog of dialogs) {
		if (!dialog.contains(root)) {
			return true
		}
	}
	return false
}

function focusSearchInput() {
	const input = searchFieldRef.value?.querySelector('input')
	if (!input) return
	input.focus()
	if (input.value) {
		input.select()
	}
}

function onGlobalKeydown(e: KeyboardEvent) {
	if (props.disableShortcut || e.defaultPrevented) return
	if (e.altKey) return

	const isSlashShortcut = e.key === '/' && !e.ctrlKey && !e.metaKey && !isEditableTarget(e.target)
	const isCmdKShortcut = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k'
	if (!isSlashShortcut && !isCmdKShortcut) return
	if (isBlockedByModalDialog()) return

	e.preventDefault()
	focusSearchInput()
}

onMounted(() => {
	window.addEventListener('keydown', onGlobalKeydown)
})

onUnmounted(() => {
	window.removeEventListener('keydown', onGlobalKeydown)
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

const showFilters = ref(false)
const advancedFiltersPanelId = `song-filters-panel-${useId()}`

function clearSearchText() {
	const hadPendingTimer = searchDebounceTimer !== null
	if (searchDebounceTimer !== null) {
		clearTimeout(searchDebounceTimer)
		searchDebounceTimer = null
	}
	if (!localSearchTitle.value && !hadPendingTimer) {
		return
	}
	localSearchTitle.value = ''
	emit('update:searchTitle', '')
}

const activeFilterChips = computed<ActiveFilterChip[]>(() => {
	const chips: ActiveFilterChip[] = []

	for (const sub of props.selectedSublibraries ?? []) {
		chips.push({
			key: `sub-${sub.id}`,
			label: `${t('sheetmusic', 'Sub-Library')}: ${sub.name}`,
			remove: () => {
				emit(
					'update:selectedSublibraries',
					(props.selectedSublibraries ?? []).filter((s) => s.id !== sub.id),
				)
			},
		})
	}

	for (const col of ENTITY_COLUMNS) {
		const selected = getFieldSelected(col.songProp)
		for (const item of selected) {
			const itemLabel = String((item as Record<string, unknown>)[col.nameKey] ?? '')
			chips.push({
				key: `${col.songProp}-${item.id}`,
				label: `${col.ariaLabel()}: ${itemLabel}`,
				remove: () => {
					updateHandlerByKey[col.songProp](selected.filter((entry) => entry.id !== item.id))
				},
			})
		}
	}

	if (props.withoutFiles) {
		chips.push({
			key: 'without-files',
			label: t('sheetmusic', 'Without files'),
			remove: () => emit('update:withoutFiles', false),
		})
	}

	return chips
})

const activeStructuredFilterCount = computed(() => activeFilterChips.value.length)

const hasActiveFilters = computed(() => {
	return Boolean(localSearchTitle.value?.trim()) || activeStructuredFilterCount.value > 0
})

function toggleFilters() {
	showFilters.value = !showFilters.value
}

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
		<div :class="$style.searchRow">
			<div
				ref="searchFieldRef"
				:class="$style.searchField"
				:title="t('sheetmusic', 'Search across all fields, or use prefixes like composer:bach key:c. Press / or Ctrl+K to focus.')"
				@keydown.escape="clearSearchText">
				<NcTextField
					:model-value="localSearchTitle"
					:placeholder="t('sheetmusic', 'Search title, composer, book, key, catalog…')"
					:label="t('sheetmusic', 'Search songs')"
					:show-trailing-button="Boolean(localSearchTitle)"
					trailing-button-icon="close"
					:trailing-button-label="t('sheetmusic', 'Clear search')"
					:class="$style.input"
					data-test="song-smart-search"
					@update:model-value="onSearchTitleInput"
					@trailing-button-click="clearSearchText" />
			</div>

			<div :class="$style.actions">
				<NcButton
					type="secondary"
					:aria-expanded="showFilters"
					:aria-controls="advancedFiltersPanelId"
					data-test="toggle-more-filters"
					@click="toggleFilters">
					<template #icon>
						<FilterVariantIcon :size="18" />
					</template>
					{{ showFilters
						? t('sheetmusic', 'Hide filters')
						: activeStructuredFilterCount > 0
							? t('sheetmusic', 'Filters ({count})', { count: activeStructuredFilterCount }, { escape: false })
							: t('sheetmusic', 'Filters') }}
				</NcButton>
				<NcButton
					v-if="hasActiveFilters"
					type="tertiary"
					:title="t('sheetmusic', 'Clear filters')"
					:aria-label="t('sheetmusic', 'Clear filters')"
					data-test="clear-filters"
					@click="clearAllFilters">
					<template #icon>
						<FilterOffIcon :size="20" />
					</template>
				</NcButton>
			</div>
		</div>

		<div
			v-if="!showFilters && activeFilterChips.length > 0"
			:class="$style.activeChips"
			role="list"
			:aria-label="t('sheetmusic', 'Active filters')"
			data-test="active-filter-chips">
			<button
				v-for="chip in activeFilterChips"
				:key="chip.key"
				type="button"
				role="listitem"
				:class="$style.activeChip"
				:aria-label="t('sheetmusic', 'Remove filter {label}', { label: chip.label }, { escape: false })"
				:title="t('sheetmusic', 'Remove filter {label}', { label: chip.label }, { escape: false })"
				@click="chip.remove()">
				<span :class="$style.activeChipLabel">{{ chip.label }}</span>
				<CloseIcon :size="14" :class="$style.activeChipClose" />
			</button>
		</div>

		<div v-if="showFilters" :id="advancedFiltersPanelId" :class="$style.advancedFilters" data-test="advanced-filters-panel">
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

			<div v-for="col in ENTITY_COLUMNS" :key="col.songProp" :class="$style.filterGroup">
				<NcSelect
					:model-value="getFieldSelected(col.songProp)"
					:options="displayOptionsByKey[col.songProp].value"
					:filterable="!isLargeListByKey[col.songProp].value"
					:filter-by="getColumnFilterBy(col.songProp)"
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
						<span :class="$style.optionLabel" :title="formatFilterOptionLabel(col.songProp, col.nameKey, option)">
							{{ formatFilterOptionLabel(col.songProp, col.nameKey, option) }}
						</span>
					</template>
					<template #selected-option="option">
						<span :class="$style.optionLabel" :title="formatFilterOptionLabel(col.songProp, col.nameKey, option)">
							{{ formatFilterOptionLabel(col.songProp, col.nameKey, option) }}
						</span>
					</template>
				</NcSelect>
			</div>

			<div :class="[$style.filterGroup, $style.checkboxGroup]">
				<NcCheckboxRadioSwitch
					v-model="withoutFilesModel"
					type="checkbox">
					{{ t('sheetmusic', 'Without files') }}
				</NcCheckboxRadioSwitch>
			</div>
		</div>
	</div>
</template>

<style module>
.filterBar {
	display: flex;
	flex-direction: column;
	gap: 10px;
	padding: 8px 12px;
	margin-bottom: 12px;
	background-color: var(--color-background-hover);
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 8px);
	position: relative;
	z-index: 2;
}

.searchRow {
	display: flex;
	flex-direction: row;
	flex-wrap: wrap;
	align-items: center;
	gap: 8px 12px;
	width: 100%;
	min-width: 0;
}

.searchField {
	flex: 1 1 260px;
	min-width: 0;
}

.actions {
	display: flex;
	align-items: center;
	gap: 6px;
	flex-wrap: wrap;
	min-width: 0;
	max-width: 100%;
}

.activeChips {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px;
}

.activeChip {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	max-width: 100%;
	padding: 3px 8px;
	font-size: 0.85em;
	line-height: 1.3;
	color: var(--color-primary-element-light-text, var(--color-main-text));
	background-color: var(--color-primary-element-light);
	border: 1px solid var(--color-primary-element);
	border-radius: var(--border-radius-pill, 999px);
	cursor: pointer;
}

.activeChip:hover {
	background-color: var(--color-background-dark);
}

.activeChipLabel {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.activeChipClose {
	flex-shrink: 0;
	display: inline-flex;
}

.advancedFilters {
	display: flex;
	flex-direction: row;
	flex-wrap: wrap;
	gap: 10px 14px;
	align-items: stretch;
	padding-top: 10px;
	border-top: 1px solid var(--color-border);
}

.filterGroup {
	display: flex;
	flex-direction: column;
	gap: 4px;
	flex: 1 1 220px;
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

.optionLabel {
	display: block;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	max-width: 100%;
}

@media (max-width: 768px) {
	.actions {
		margin-inline-start: auto;
	}
}
</style>
