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
import { ENTITY_COLUMNS, isColumnVisible } from './song-view-columns'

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
const selectedSongIdSet = computed(() => new Set(props.selectedSongIds ?? []))

function getCardGroupStyle(songId: number): Record<string, string> | undefined {
	const primary = props.groupVisuals?.get(songId)?.[0]
	if (!primary) return undefined
	return { borderInlineStart: `4px solid ${primary.accentColor}` }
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
	<div :class="$style.cardGrid">
		<div
			v-for="song in songs"
			:key="song.id"
			:class="[$style.songCard, selectedSongIdSet.has(song.id) && $style.selectedCard]"
			:style="getCardGroupStyle(song.id)"
			@click="handleSongClick(song, $event)"
			@touchstart="handleTouchStart(song.id, $event)"
			@touchmove="handleTouchMove($event)"
			@touchend="handleTouchEnd"
			@touchcancel="handleTouchCancel">
			<div :class="$style.cardHeader">
				<div v-if="selectionMode" :class="$style.selectCheckbox" @click.stop>
					<NcCheckboxRadioSwitch
						type="checkbox"
						:model-value="selectedSongIdSet.has(song.id)"
						:title="t('sheetmusic', 'Select song')"
						:aria-label="t('sheetmusic', 'Select song')"
						@update:model-value="emit('toggle-select-song', song.id)" />
				</div>
				<SongInlineEditableCell
					v-if="isColVisible('title') && canInlineEdit"
					field="title"
					variant="card-title"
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
			</div>

			<div :class="$style.cardBody">
				<template v-for="entCol in visibleEntityColumns" :key="entCol.col">
					<div v-if="entCol.getItems(song).length > 0" :class="$style.metaRow">
						<span :class="$style.metaLabel">{{ entCol.cardLabel() }}</span>
						<div :class="$style.chipGroup">
							<SongEntityChips
								:def="entCol"
								:items="entCol.getItems(song)"
								:is-filtered="isFiltered"
								@filter-entity="(type, ent) => emit('filter-entity', type, ent)" />
						</div>
					</div>
				</template>

				<div v-if="isColVisible('opus') && getEffectiveSongOpus(song)" :class="$style.metaRow">
					<span :class="$style.metaLabel">{{ t('sheetmusic', 'Opus:') }}</span>
					<span>{{ getEffectiveSongOpus(song) }}</span>
				</div>
				<div v-if="isColVisible('catalogNumber') && getEffectiveSongCatalogNumber(song)" :class="$style.metaRow">
					<span :class="$style.metaLabel">{{ t('sheetmusic', 'Catalog No.:') }}</span>
					<span>{{ getEffectiveSongCatalogNumber(song) }}</span>
				</div>
				<div v-if="isColVisible('songNumber') && song.songNumber" :class="$style.metaRow">
					<span :class="$style.metaLabel">{{ t('sheetmusic', 'Song No.:') }}</span>
					<span>{{ song.songNumber }}</span>
				</div>
				<div v-if="isColVisible('stars') && song.stars" :class="$style.metaRow">
					<span :class="$style.metaLabel">{{ t('sheetmusic', 'Rating:') }}</span>
					<span>{{ formatStars(song.stars) }}</span>
				</div>
				<div v-if="isColVisible('difficulty') && song.difficulty" :class="$style.metaRow">
					<span :class="$style.metaLabel">{{ t('sheetmusic', 'Difficulty:') }}</span>
					<span>{{ formatDifficulty(song.difficulty) }}</span>
				</div>
				<div v-if="isColVisible('duration') && song.duration" :class="$style.metaRow">
					<span :class="$style.metaLabel">{{ t('sheetmusic', 'Duration:') }}</span>
					<span>{{ formatDurationHms(song.duration) }}</span>
				</div>
				<div v-if="isColVisible('keywords') && song.keywords" :class="$style.metaRow">
					<span :class="$style.metaLabel">{{ t('sheetmusic', 'Keywords:') }}</span>
					<span>{{ song.keywords }}</span>
				</div>
				<div v-if="isColVisible('custom') && song.custom" :class="$style.metaRow">
					<span :class="$style.metaLabel">{{ t('sheetmusic', 'Custom:') }}</span>
					<span>{{ song.custom }}</span>
				</div>
				<div v-if="isColVisible('custom2') && song.custom2" :class="$style.metaRow">
					<span :class="$style.metaLabel">{{ t('sheetmusic', 'Custom 2:') }}</span>
					<span>{{ song.custom2 }}</span>
				</div>
				<div v-if="isColVisible('lastModified') && song.lastModified" :class="$style.metaRow">
					<span :class="$style.metaLabel">{{ t('sheetmusic', 'Last modified:') }}</span>
					<span>{{ formatDateTimestamp(song.lastModified) }}</span>
				</div>
				<div v-if="isColVisible('dateCreated') && song.dateCreated" :class="$style.metaRow">
					<span :class="$style.metaLabel">{{ t('sheetmusic', 'Created:') }}</span>
					<span>{{ formatDateTimestamp(song.dateCreated) }}</span>
				</div>
			</div>

			<div :class="$style.cardActions" @click.stop>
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
		</div>
	</div>
</template>

<style module>
.cardGrid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
	gap: 16px;
}

.songCard {
	display: flex;
	flex-direction: column;
	background-color: var(--color-main-background);
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 8px);
	padding: 16px;
	gap: 12px;
	cursor: pointer;
	min-width: 0;
}

.songCard:hover {
	border-color: var(--color-primary-element);
}

@media (hover: hover) and (pointer: fine) {
	.songCard:hover :global(.sheetmusic-inline-edit-trigger) {
		opacity: 0.75;
		pointer-events: auto;
	}
}

.selectedCard {
	border-color: var(--color-primary-element);
	background-color: var(--color-background-hover);
}

.cardHeader {
	display: flex;
	align-items: center;
	gap: 8px;
	font-weight: 600;
	font-size: 1.05rem;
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

.cardBody {
	display: flex;
	flex-direction: column;
	gap: 6px;
	font-size: 0.85rem;
	flex-grow: 1;
}

.metaRow {
	display: flex;
	align-items: center;
	gap: 6px;
	flex-wrap: wrap;
}

.metaLabel {
	font-weight: 600;
	color: var(--color-text-maxcontrast);
}

.chipGroup {
	display: inline;
	color: var(--color-text-maxcontrast);
}

.cardActions {
	display: flex;
	justify-content: flex-end;
	gap: 8px;
	margin-top: 8px;
	padding-top: 8px;
	border-top: 1px solid var(--color-border);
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
	.selectCheckbox {
		display: none;
	}
}
</style>
