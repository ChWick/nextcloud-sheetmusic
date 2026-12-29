<script setup lang="ts">
import type { EntityType, FilterEntity, Song, SongColumn } from '../../types/song'
import { translate as t } from '@nextcloud/l10n'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcButton from '@nextcloud/vue/components/NcButton'
import EyeOutlineIcon from 'vue-material-design-icons/EyeOutline.vue'
import PencilIcon from 'vue-material-design-icons/Pencil.vue'
import PlayIcon from 'vue-material-design-icons/Play.vue'
import { computed } from 'vue'
import { formatDateTimestamp, formatDifficulty, formatDurationHms, formatStars } from '../../utils/song-formatter'
import { getEffectiveSongCatalogNumber, getEffectiveSongOpus } from '../../utils/work-meta'
import type { SongGroupBadge } from '../../utils/song-group-visuals'
import { useSongRowInteraction } from '../../composables/useSongRowInteraction'
import { isTouchPrimary } from '../../utils/touch-device'
import SongEntityChips from './SongEntityChips.vue'
import SongGroupBadges from './SongGroupBadges.vue'
import SongInlineEditableCell from './SongInlineEditableCell.vue'
import { ENTITY_COLUMNS, isColumnVisible, type EntityColumnDef } from './song-view-columns'

const props = withDefaults(
	defineProps<{
		songs: Song[]
		groupVisuals?: Map<number, SongGroupBadge[]>
		selectedSongIds?: number[]
		selectionMode?: boolean
		isFiltered?: (entityType: EntityType, id: number) => boolean
		visibleColumns?: SongColumn[]
		canWrite?: boolean
	}>(),
	{
		groupVisuals: undefined,
		selectedSongIds: () => [],
		isFiltered: undefined,
		visibleColumns: undefined,
		canWrite: true,
	},
)

const emit = defineEmits<{
	'view-song': [song: Song]
	'preview-song': [song: Song]
	'play-song': [song: Song]
	'inline-update-song': [song: Song, updates: Partial<Song>]
	'filter-entity': [entityType: EntityType, entity: FilterEntity]
	'toggle-select-song': [songId: number]
}>()

function isColVisible(col: SongColumn): boolean {
	return isColumnVisible(props.visibleColumns, col)
}

const visibleEntityColumns = computed(() => ENTITY_COLUMNS.filter((c) => isColVisible(c.col)))
const canInlineEdit = computed(() => props.canWrite !== false && !isTouchPrimary.value)

function populatedEntityColumnsFor(song: Song): EntityColumnDef[] {
	return visibleEntityColumns.value.filter((col) => col.getItems(song).length > 0)
}

function getRowGroupStyle(songId: number): Record<string, string> | undefined {
	const primary = props.groupVisuals?.get(songId)?.[0]
	if (!primary) return undefined
	return { borderInlineStart: `4px solid ${primary.accentColor}` }
}

const selectedSongIdSet = computed(() => new Set(props.selectedSongIds ?? []))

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
	<ul :class="$style.songList">
		<li
			v-for="song in songs"
			:key="song.id"
			:class="[$style.songRow, selectedSongIdSet.has(song.id) && $style.selectedRow]"
			:style="getRowGroupStyle(song.id)"
			@click="handleSongClick(song, $event)"
			@touchstart="handleTouchStart(song.id, $event)"
			@touchmove="handleTouchMove($event)"
			@touchend="handleTouchEnd"
			@touchcancel="handleTouchCancel">
			<div :class="$style.songMain">
				<div v-if="selectionMode" :class="$style.selectCheckbox" @click.stop>
					<NcCheckboxRadioSwitch
						type="checkbox"
						:model-value="selectedSongIdSet.has(song.id)"
						:title="t('sheetmusic', 'Select song')"
						:aria-label="t('sheetmusic', 'Select song')"
						@update:model-value="emit('toggle-select-song', song.id)" />
				</div>
				<div :class="$style.songInfo">
					<SongInlineEditableCell
						v-if="isColVisible('title') && canInlineEdit"
						field="title"
						variant="list-title"
						:allow-empty="false"
						:value="song.title"
						:display-text="song.title"
						:aria-label="t('sheetmusic', 'Song title')"
						:edit-title="t('sheetmusic', 'Edit title inline')"
						:can-write="canWrite"
						@save="emit('inline-update-song', song, { title: String($event) })">
						<span :class="$style.titleWithGroups">
							<span>{{ song.title }}</span>
							<SongGroupBadges :badges="groupVisuals?.get(song.id)" />
						</span>
					</SongInlineEditableCell>
					<span v-else-if="isColVisible('title')" :class="$style.titleWithGroups">
						<span>{{ song.title }}</span>
						<SongGroupBadges :badges="groupVisuals?.get(song.id)" />
					</span>
					<span :class="$style.subtitle">
						<template
							v-for="(entCol, idx) in populatedEntityColumnsFor(song)"
							:key="entCol.col">
							<template v-if="idx > 0"> • </template>
							<SongEntityChips
								:def="entCol"
								:items="entCol.getItems(song)"
								:is-filtered="isFiltered"
								@filter-entity="(type, ent) => emit('filter-entity', type, ent)" />
						</template>
						<template v-if="isColVisible('opus') && getEffectiveSongOpus(song)">
							<span> • {{ t('sheetmusic', 'Opus: {val}', { val: getEffectiveSongOpus(song) }, { escape: false }) }}</span>
						</template>
						<template v-if="isColVisible('catalogNumber') && getEffectiveSongCatalogNumber(song)">
							<span> • {{ getEffectiveSongCatalogNumber(song) }}</span>
						</template>
						<template v-if="isColVisible('songNumber') && song.songNumber">
							<span> • {{ t('sheetmusic', 'No. {val}', { val: song.songNumber }, { escape: false }) }}</span>
						</template>
						<template v-if="isColVisible('stars') && song.stars">
							<span> • {{ formatStars(song.stars) }}</span>
						</template>
						<template v-if="isColVisible('difficulty') && song.difficulty">
							<span> • {{ t('sheetmusic', 'Diff: {val}', { val: formatDifficulty(song.difficulty) }, { escape: false }) }}</span>
						</template>
						<template v-if="isColVisible('duration') && song.duration">
							<span> • {{ formatDurationHms(song.duration) }}</span>
						</template>
						<template v-if="isColVisible('keywords') && song.keywords">
							<span> • {{ song.keywords }}</span>
						</template>
						<template v-if="isColVisible('custom') && song.custom">
							<span> • {{ song.custom }}</span>
						</template>
						<template v-if="isColVisible('custom2') && song.custom2">
							<span> • {{ song.custom2 }}</span>
						</template>
						<template v-if="isColVisible('lastModified') && song.lastModified">
							<span> • {{ t('sheetmusic', 'Modified: {date}', { date: formatDateTimestamp(song.lastModified) }, { escape: false }) }}</span>
						</template>
						<template v-if="isColVisible('dateCreated') && song.dateCreated">
							<span> • {{ t('sheetmusic', 'Created: {date}', { date: formatDateTimestamp(song.dateCreated) }, { escape: false }) }}</span>
						</template>
					</span>
				</div>
			</div>
			<div :class="$style.actions" @click.stop>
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
		</li>
	</ul>
</template>

<style module>
.songList {
	list-style: none;
	padding: 0;
	margin: 0;
	display: flex;
	flex-direction: column;
	gap: 4px;
}

.songRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 10px 16px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 8px);
	background-color: var(--color-main-background);
	gap: 16px;
	cursor: pointer;
}

.songRow:hover {
	background-color: var(--color-background-hover);
}

@media (hover: hover) and (pointer: fine) {
	.songRow:hover :global(.sheetmusic-inline-edit-trigger) {
		opacity: 0.75;
		pointer-events: auto;
	}
}

.songMain {
	display: flex;
	align-items: center;
	gap: 12px;
	flex: 1;
	min-width: 0;
}

.selectCheckbox {
	width: 18px;
	height: 18px;
	margin: 0;
	cursor: pointer;
	flex-shrink: 0;
	accent-color: var(--color-primary-element);
}

.songInfo {
	display: flex;
	flex-direction: column;
	gap: 2px;
	flex: 1;
	min-width: 0;
}

.subtitle {
	font-size: 0.8rem;
	color: var(--color-text-maxcontrast);
	display: inline;
}

.actions {
	display: flex;
	gap: 8px;
	flex-shrink: 0;
}

.selectedRow {
	border-color: var(--color-primary-element);
	background-color: var(--color-background-hover);
}

.titleWithGroups {
	display: inline-flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 6px;
	font-weight: 600;
	color: var(--color-main-text);
}

@media (max-width: 768px) {
	.songRow {
		flex-direction: column;
		align-items: stretch;
		gap: 8px;
		padding: 10px 12px;
	}

	.actions {
		justify-content: flex-start;
		padding-top: 6px;
		border-top: 1px solid var(--color-border);
	}
}
</style>
