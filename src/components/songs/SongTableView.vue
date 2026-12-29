<script setup lang="ts">
import type { Arranger, Artist, Book, Work, Composer, Tag, EntityType, FilterEntity, Genre, Key, Signature, Song, SongColumn, VersionLabel, Voice, Year } from '../../types/song'
import { translate as t } from '@nextcloud/l10n'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcButton from '@nextcloud/vue/components/NcButton'
import EyeOutlineIcon from 'vue-material-design-icons/EyeOutline.vue'
import PencilIcon from 'vue-material-design-icons/Pencil.vue'
import PlayIcon from 'vue-material-design-icons/Play.vue'
import { computed, ref, watch, type ComputedRef } from 'vue'
import { formatDateTimestamp, formatDifficulty, formatDurationHms, formatStars, sortSongs, type SortKey, type SortOrder } from '../../utils/song-formatter'
import { getEffectiveSongCatalogNumber, getEffectiveSongOpus } from '../../utils/work-meta'
import { groupSongsByCluster, type SongGroupBadge } from '../../utils/song-group-visuals'
import { useSongRowInteraction } from '../../composables/useSongRowInteraction'
import { isTouchPrimary } from '../../utils/touch-device'
import { createEntityTag } from '../song-editor/entity-utils'
import SongEntityChips from './SongEntityChips.vue'
import SongGroupBadges from './SongGroupBadges.vue'
import SongInlineEditableCell from './SongInlineEditableCell.vue'
import {
	DIFFICULTY_SELECT_OPTIONS,
	ENTITY_COLUMNS,
	EXTRA_TEXT_COLUMNS,
	IDENTIFIER_TEXT_COLUMNS,
	isColumnVisible,
	parseDurationInput,
	STAR_SELECT_OPTIONS,
	TABLE_COLUMNS,
	type EntityColumnDef,
	type InlineEditableField,
} from './song-view-columns'

export type { InlineEditableField } from './song-view-columns'

const props = withDefaults(
	defineProps<{
		songs: Song[]
		groupVisuals?: Map<number, SongGroupBadge[]>
		groupRelatedSongs?: boolean
		selectedSongIds?: number[]
		selectionMode?: boolean
		isFiltered?: (entityType: EntityType, id: number) => boolean
		sortKey?: SortKey
		sortOrder?: SortOrder
		/** Set true when the parent already sorted/grouped `songs` to avoid redundant work. */
		preSorted?: boolean
		visibleColumns?: SongColumn[]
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
		canWrite?: boolean
	}>(),
	{
		groupVisuals: undefined,
		groupRelatedSongs: false,
		selectedSongIds: () => [],
		isFiltered: undefined,
		sortKey: 'title',
		sortOrder: 'asc',
		preSorted: false,
		visibleColumns: undefined,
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
		canWrite: true,
	},
)

const emit = defineEmits<{
	'view-song': [song: Song]
	'preview-song': [song: Song]
	'play-song': [song: Song]
	'inline-update-song': [song: Song, updates: Record<string, any>]
	'filter-entity': [entityType: EntityType, entity: FilterEntity]
	'toggle-select-song': [songId: number]
	'select-all': [songIds: number[]]
	'update:sortKey': [key: SortKey]
	'update:sortOrder': [order: SortOrder]
}>()

function isColVisible(col: SongColumn): boolean {
	return isColumnVisible(props.visibleColumns, col)
}

const localSortKey = ref<SortKey>(props.sortKey)
const localSortOrder = ref<SortOrder>(props.sortOrder)

watch(() => props.sortKey, (newVal) => { localSortKey.value = newVal })
watch(() => props.sortOrder, (newVal) => { localSortOrder.value = newVal })

function toggleSort(key: SortKey) {
	const newOrder: SortOrder = localSortKey.value === key
		? (localSortOrder.value === 'asc' ? 'desc' : 'asc')
		: 'asc'
	localSortKey.value = key
	localSortOrder.value = newOrder
	emit('update:sortKey', key)
	emit('update:sortOrder', newOrder)
}

function sortIndicator(key: SortKey): string {
	if (localSortKey.value !== key) return ''
	return localSortOrder.value === 'asc' ? ' ▲' : ' ▼'
}

const sortedSongs = computed(() => {
	if (props.preSorted) {
		return props.songs
	}
	const base = sortSongs(props.songs, localSortKey.value, localSortOrder.value)
	return props.groupRelatedSongs ? groupSongsByCluster(base) : base
})

function getRowGroupStyle(songId: number): Record<string, string> | undefined {
	const primary = props.groupVisuals?.get(songId)?.[0]
	if (!primary) return undefined
	return { boxShadow: `inset 4px 0 0 ${primary.accentColor}` }
}
const visibleTableColumns = computed(() => TABLE_COLUMNS.filter((c) => isColVisible(c.col)))
const canInlineEdit = computed(() => props.canWrite !== false && !isTouchPrimary.value)
const selectedSongIdSet = computed(() => new Set(props.selectedSongIds ?? []))
const visibleEntityColumns = computed(() => ENTITY_COLUMNS.filter((c) => isColVisible(c.col)))
const visibleIdentifierColumns = computed(() => IDENTIFIER_TEXT_COLUMNS.filter((c) => isColVisible(c.col)))
const visibleExtraTextColumns = computed(() => EXTRA_TEXT_COLUMNS.filter((c) => isColVisible(c.col)))

// Memoize per-column entity options and tag creators independently so filtering
// songs does not recreate option arrays or callbacks for populated columns.
const entityOptionsRefByCol: Record<string, ComputedRef<any[]>> = {}
const entityTagCreatorByCol: Record<string, (val: string) => any> = {}

for (const entCol of ENTITY_COLUMNS) {
	let cachedFallback: any[] = []
	const colOptions = computed<any[]>(() => {
		const propOptions = (props[entCol.songProp] ?? []) as any[]
		if (propOptions.length > 0) {
			return propOptions
		}
		const map = new Map<string, any>()
		for (const song of props.songs) {
			for (const item of entCol.getItems(song)) {
				const label = entCol.getItemLabel(item).trim()
				const key = label.toLowerCase()
				if (key && !map.has(key)) {
					map.set(key, item)
				}
			}
		}
		if (map.size === 0 && cachedFallback.length === 0) {
			return cachedFallback
		}
		cachedFallback = Array.from(map.values())
		return cachedFallback
	})
	entityOptionsRefByCol[entCol.col] = colOptions
	entityTagCreatorByCol[entCol.col] = (val: string) =>
		createEntityTag(
			colOptions.value,
			(item: any) => entCol.getItemLabel(item),
			(v: string) => (entCol.nameKey === 'title' ? { title: v } : { name: v }),
		)(val)
}

function handleInlineSave(song: Song, field: InlineEditableField, value: string | number) {
	emit('inline-update-song', song, { [field]: value })
}

function getIdentifierDisplayValue(song: Song, field: InlineEditableField): string {
	if (field === 'opus') {
		return getEffectiveSongOpus(song) || '—'
	}
	if (field === 'catalogNumber') {
		return getEffectiveSongCatalogNumber(song) || '—'
	}
	const raw = (song as Record<string, unknown>)[field]
	return raw ? String(raw) : '—'
}

function handleInlineEntitySave(
	song: Song,
	entCol: EntityColumnDef,
	rawValue: string | number | Array<{ id?: number, name?: string, title?: string }>,
) {
	const parsed = Array.isArray(rawValue)
		? rawValue
		: entCol.parseEditValue(String(rawValue))
	emit('inline-update-song', song, {
		[entCol.songProp]: parsed,
	})
}

function handleInlineDurationSave(song: Song, rawValue: string | number) {
	const nextSeconds = parseDurationInput(rawValue)
	if (nextSeconds !== (song.duration ?? 0)) {
		emit('inline-update-song', song, { duration: nextSeconds })
	}
}

const {
	handleTouchStart,
	handleTouchMove,
	handleTouchEnd,
	handleTouchCancel,
	handleSongClick,
} = useSongRowInteraction({
	onToggleSelect: (songId) => emit('toggle-select-song', songId),
	onViewSong: (song) => {
		if (props.selectionMode) {
			emit('toggle-select-song', song.id)
		}
	},
})
</script>

<template>
	<div :class="$style.tableContainer">
		<table :class="$style.songTable">
			<thead>
				<tr>
					<th v-if="selectionMode" :class="$style.checkboxCell">
						<NcCheckboxRadioSwitch
							type="checkbox"
							:model-value="songs.length > 0 && songs.every((s) => selectedSongIdSet.has(s.id))"
							:title="t('sheetmusic', 'Select all songs')"
							:aria-label="t('sheetmusic', 'Select all songs')"
							@update:model-value="emit('select-all', songs.map((s) => s.id))" />
					</th>
					<th :class="$style.actionsHeader">
						{{ t('sheetmusic', 'Actions') }}
					</th>
					<th
						v-for="colDef in visibleTableColumns"
						:key="colDef.col"
						:class="$style.sortableHeader"
						@click="toggleSort(colDef.sortKey)">
						{{ colDef.label() }}{{ sortIndicator(colDef.sortKey) }}
					</th>
				</tr>
			</thead>
			<tbody>
				<tr
					v-for="song in sortedSongs"
					:key="song.id"
					:class="[$style.tableRow, selectionMode && $style.selectableRow, selectedSongIdSet.has(song.id) && $style.selectedRow]"
					:style="getRowGroupStyle(song.id)"
					@click="handleSongClick(song, $event)"
					@touchstart="handleTouchStart(song.id, $event)"
					@touchmove="handleTouchMove($event)"
					@touchend="handleTouchEnd"
					@touchcancel="handleTouchCancel">
					<td v-if="selectionMode" :class="$style.checkboxCell" @click.stop>
						<NcCheckboxRadioSwitch
							type="checkbox"
							:model-value="selectedSongIdSet.has(song.id)"
							:title="t('sheetmusic', 'Select song')"
							:aria-label="t('sheetmusic', 'Select song')"
							@update:model-value="emit('toggle-select-song', song.id)" />
					</td>
					<td :class="$style.actionsCell" @click.stop>
						<div :class="$style.actionsGroup">
							<NcButton
								size="small"
								variant="tertiary"
								:title="t('sheetmusic', 'Play song')"
								:aria-label="t('sheetmusic', 'Play song')"
								data-test="song-row-play-button"
								@click.stop="emit('play-song', song)">
								<template #icon>
									<PlayIcon :size="18" />
								</template>
							</NcButton>
							<NcButton
								size="small"
								variant="tertiary"
								:title="t('sheetmusic', 'Preview song')"
								:aria-label="t('sheetmusic', 'Preview song')"
								data-test="song-row-preview-button"
								@click.stop="emit('preview-song', song)">
								<template #icon>
									<EyeOutlineIcon :size="18" />
								</template>
							</NcButton>
							<NcButton
								size="small"
								variant="tertiary"
								:title="t('sheetmusic', 'Open song')"
								:aria-label="t('sheetmusic', 'Open song')"
								data-test="song-row-open-button"
								@click.stop="emit('view-song', song)">
								<template #icon>
									<PencilIcon :size="18" />
								</template>
							</NcButton>
						</div>
					</td>

					<SongInlineEditableCell
						v-if="isColVisible('title') && canInlineEdit"
						tag="td"
						:class="$style.titleCell"
						field="title"
						variant="table-title"
						:allow-empty="false"
						:value="song.title"
						:display-text="song.title"
						:aria-label="t('sheetmusic', 'Song title')"
						:edit-title="t('sheetmusic', 'Edit title inline')"
						:can-write="canWrite"
						@save="handleInlineSave(song, 'title', $event)">
						<span :class="$style.titleWithGroups">
							<span :class="$style.titleText">{{ song.title }}</span>
							<SongGroupBadges :badges="groupVisuals?.get(song.id)" />
						</span>
					</SongInlineEditableCell>
					<td v-else-if="isColVisible('title')" :class="$style.titleCell">
						<span :class="$style.titleWithGroups">
							<span :class="$style.titleText">{{ song.title }}</span>
							<SongGroupBadges :badges="groupVisuals?.get(song.id)" />
						</span>
					</td>

					<template v-for="entCol in visibleEntityColumns" :key="entCol.col">
						<SongInlineEditableCell
							v-if="canInlineEdit"
							tag="td"
							:class="$style.metaCell"
							:field="entCol.field"
							mode="entity"
							:entity-options="entityOptionsRefByCol[entCol.col].value"
							:entity-label-key="entCol.nameKey"
							:create-entity-tag="entityTagCreatorByCol[entCol.col]"
							:initial-entities="entCol.getItems(song)"
							:value="entCol.formatEditValue(song)"
							:placeholder="t('sheetmusic', 'Select or type…')"
							:aria-label="entCol.ariaLabel()"
							:edit-title="entCol.editTitle()"
							:can-write="canWrite"
							@save="handleInlineEntitySave(song, entCol, $event)">
							<SongEntityChips
								:def="entCol"
								:items="entCol.getItems(song)"
								:is-filtered="isFiltered"
								show-empty-dash
								@filter-entity="(type, ent) => emit('filter-entity', type, ent)" />
						</SongInlineEditableCell>
						<td v-else :class="$style.metaCell">
							<SongEntityChips
								:def="entCol"
								:items="entCol.getItems(song)"
								:is-filtered="isFiltered"
								show-empty-dash
								@filter-entity="(type, ent) => emit('filter-entity', type, ent)" />
						</td>
					</template>

					<template v-for="textCol in visibleIdentifierColumns" :key="textCol.col">
						<SongInlineEditableCell
							v-if="canInlineEdit"
							tag="td"
							:class="$style.metaCell"
							:field="textCol.field"
							:value="song[textCol.field]"
							:aria-label="textCol.ariaLabel()"
							:edit-title="textCol.editTitle()"
							:can-write="canWrite"
							@save="handleInlineSave(song, textCol.field, $event)">
							{{ getIdentifierDisplayValue(song, textCol.field) }}
						</SongInlineEditableCell>
						<td v-else :class="$style.metaCell">
							{{ getIdentifierDisplayValue(song, textCol.field) }}
						</td>
					</template>

					<SongInlineEditableCell
						v-if="isColVisible('stars') && canInlineEdit"
						tag="td"
						:class="$style.metaCell"
						field="stars"
						mode="select"
						:options="STAR_SELECT_OPTIONS"
						:value="song.stars"
						:display-text="formatStars(song.stars)"
						:aria-label="t('sheetmusic', 'Rating')"
						:edit-title="t('sheetmusic', 'Edit rating inline')"
						:can-write="canWrite"
						@save="handleInlineSave(song, 'stars', $event)" />
					<td v-else-if="isColVisible('stars')" :class="$style.metaCell">
						{{ formatStars(song.stars) }}
					</td>

					<SongInlineEditableCell
						v-if="isColVisible('difficulty') && canInlineEdit"
						tag="td"
						:class="$style.metaCell"
						field="difficulty"
						mode="select"
						:options="DIFFICULTY_SELECT_OPTIONS"
						:value="song.difficulty"
						:display-text="formatDifficulty(song.difficulty)"
						:aria-label="t('sheetmusic', 'Difficulty')"
						:edit-title="t('sheetmusic', 'Edit difficulty inline')"
						:can-write="canWrite"
						@save="handleInlineSave(song, 'difficulty', $event)" />
					<td v-else-if="isColVisible('difficulty')" :class="$style.metaCell">
						{{ formatDifficulty(song.difficulty) }}
					</td>

					<SongInlineEditableCell
						v-if="isColVisible('duration') && canInlineEdit"
						tag="td"
						:class="$style.metaCell"
						field="duration"
						mode="duration"
						:value="song.duration ?? 0"
						:display-text="formatDurationHms(song.duration)"
						:aria-label="t('sheetmusic', 'Duration')"
						:edit-title="t('sheetmusic', 'Edit duration inline')"
						:can-write="canWrite"
						@save="handleInlineDurationSave(song, $event)" />
					<td v-else-if="isColVisible('duration')" :class="$style.metaCell">
						{{ formatDurationHms(song.duration) }}
					</td>

					<template v-for="extraCol in visibleExtraTextColumns" :key="extraCol.col">
						<SongInlineEditableCell
							v-if="canInlineEdit"
							tag="td"
							:class="$style.metaCell"
							:field="extraCol.field"
							:value="song[extraCol.field]"
							:aria-label="extraCol.ariaLabel()"
							:edit-title="extraCol.editTitle()"
							:can-write="canWrite"
							@save="handleInlineSave(song, extraCol.field, $event)" />
						<td v-else :class="$style.metaCell">
							{{ song[extraCol.field] ? String(song[extraCol.field]) : '—' }}
						</td>
					</template>

					<td v-if="isColVisible('lastModified')" :class="$style.dateCell">
						{{ formatDateTimestamp(song.lastModified) }}
					</td>
					<td v-if="isColVisible('dateCreated')" :class="$style.dateCell">
						{{ formatDateTimestamp(song.dateCreated) }}
					</td>
				</tr>
			</tbody>
		</table>
	</div>
</template>

<style module>
.tableContainer {
	width: 100%;
	max-width: 100%;
	min-width: 0;
	overflow-x: auto;
	scrollbar-gutter: stable;
	scrollbar-width: thin;
	scrollbar-color: var(--color-border) transparent;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 8px);
	background-color: var(--color-main-background);
}

.tableContainer::-webkit-scrollbar {
	height: 8px;
}

.tableContainer::-webkit-scrollbar-track {
	background: transparent;
}

.tableContainer::-webkit-scrollbar-thumb {
	background: var(--color-border);
	border-radius: 4px;
}

.tableContainer::-webkit-scrollbar-thumb:hover {
	background: var(--color-text-maxcontrast);
}

.songTable {
	width: 100%;
	min-width: 800px;
	border-collapse: collapse;
	text-align: left;
	font-size: 0.9rem;
}

.songTable th {
	background-color: var(--color-background-hover);
	padding: 10px 12px;
	font-weight: 600;
	color: var(--color-text-maxcontrast);
	border-bottom: 2px solid var(--color-border);
	white-space: nowrap;
}

.sortableHeader {
	cursor: pointer;
	user-select: none;
}

.sortableHeader:hover {
	background-color: var(--color-background-dark);
}

.actionsHeader {
	text-align: right;
	position: sticky;
	right: 0;
	background-color: var(--color-background-hover);
	z-index: 2;
	box-shadow: -2px 0 6px -2px rgba(0, 0, 0, 0.12);
}

.tableRow {
	border-bottom: 1px solid var(--color-border);
	cursor: pointer;
}

.tableRow:hover {
	background-color: var(--color-background-hover);
}

.tableRow:hover .actionsCell {
	background-color: var(--color-background-hover);
}

@media (hover: hover) and (pointer: fine) {
	.tableRow:hover :global(.sheetmusic-inline-edit-trigger) {
		opacity: 0.75;
		pointer-events: auto;
	}
}

.songTable td {
	padding: 10px 12px;
	vertical-align: middle;
}

.titleCell {
	font-weight: 600;
}

.metaCell {
	color: var(--color-text-maxcontrast);
}

.dateCell {
	color: var(--color-text-maxcontrast);
	white-space: nowrap;
	font-size: 0.85rem;
}

.actionsCell {
	text-align: right;
	white-space: nowrap;
	position: sticky;
	right: 0;
	background-color: var(--color-main-background);
	z-index: 1;
	box-shadow: -2px 0 6px -2px rgba(0, 0, 0, 0.12);
}

.actionsGroup {
	display: inline-flex;
	gap: 6px;
}

.checkboxCell {
	width: 36px;
	text-align: center;
}

.selectedRow {
	background-color: var(--color-background-hover);
}

.titleWithGroups {
	display: inline-flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 6px;
}

.titleText {
	font-weight: 600;
	color: var(--color-main-text);
}

@media (max-width: 768px) {
	.checkboxCell {
		display: none;
	}

	.songTable {
		min-width: 100%;
	}
}
</style>
