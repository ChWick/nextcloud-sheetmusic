<script setup lang="ts">
import { t } from '@nextcloud/l10n'
import NcActionButton from '@nextcloud/vue/components/NcActionButton'
import NcActions from '@nextcloud/vue/components/NcActions'
import NcButton from '@nextcloud/vue/components/NcButton'
import CheckboxMarkedOutlineIcon from 'vue-material-design-icons/CheckboxMarkedOutline.vue'
import FileExcelOutlineIcon from 'vue-material-design-icons/FileExcelOutline.vue'
import SongListDisplayMenu from './SongListDisplayMenu.vue'
import type { SongClickMode, SongViewMode } from '../../composables/useSongListPreferences'
import type { SortKey, SortOrder } from '../../utils/song-formatter'

defineProps<{
	isSelectionMode: boolean
	canWrite: boolean
	hasSongs: boolean
	visibleColumns: string[]
	sortKey: SortKey
	sortOrder: SortOrder
	viewMode: SongViewMode
	songClickMode: SongClickMode
	groupRelatedSongs: boolean
}>()

const emit = defineEmits<{
	'toggle-selection-mode': []
	'open-catalog-import': []
	'open-public-domain-import': []
	'export-catalog': [format: 'xlsx' | 'csv']
	'update:visibleColumns': [cols: string[]]
	'update:sortKey': [key: SortKey]
	'update:sortOrder': [order: SortOrder]
	'update:viewMode': [mode: SongViewMode]
	'update:songClickMode': [mode: SongClickMode]
	'update:groupRelatedSongs': [grouped: boolean]
}>()
</script>

<template>
	<div :class="$style.headerControls">
		<NcButton
			:variant="isSelectionMode ? 'primary' : 'tertiary'"
			:aria-pressed="isSelectionMode"
			:title="isSelectionMode ? t('sheetmusic', 'Exit selection mode') : t('sheetmusic', 'Select songs')"
			:aria-label="isSelectionMode ? t('sheetmusic', 'Exit selection mode') : t('sheetmusic', 'Select songs')"
			data-test="toggle-selection-mode-btn"
			@click="emit('toggle-selection-mode')">
			<template #icon>
				<CheckboxMarkedOutlineIcon :size="20" />
			</template>
		</NcButton>
		<NcActions
			:aria-label="t('sheetmusic', 'Catalog import and export')"
			data-test="catalog-spreadsheet-menu">
			<template #icon>
				<FileExcelOutlineIcon :size="20" />
			</template>
			<NcActionButton
				v-if="canWrite"
				:close-after-click="true"
				data-test="public-domain-import-open-btn"
				@click="emit('open-public-domain-import')">
				{{ t('sheetmusic', 'Search public-domain scores (IMSLP / Mutopia)') }}
			</NcActionButton>
			<NcActionButton
				v-if="canWrite"
				:close-after-click="true"
				data-test="catalog-import-open-btn"
				@click="emit('open-catalog-import')">
				{{ t('sheetmusic', 'Import spreadsheet (.xlsx / .ods / .csv)') }}
			</NcActionButton>
			<NcActionButton
				v-if="hasSongs"
				:close-after-click="true"
				data-test="catalog-export-xlsx-btn"
				@click="emit('export-catalog', 'xlsx')">
				{{ t('sheetmusic', 'Export catalog (.xlsx)') }}
			</NcActionButton>
			<NcActionButton
				v-if="hasSongs"
				:close-after-click="true"
				data-test="catalog-export-csv-btn"
				@click="emit('export-catalog', 'csv')">
				{{ t('sheetmusic', 'Export catalog (.csv)') }}
			</NcActionButton>
		</NcActions>
		<SongListDisplayMenu
			:visible-columns="visibleColumns"
			:sort-key="sortKey"
			:sort-order="sortOrder"
			:view-mode="viewMode"
			:song-click-mode="songClickMode"
			:group-related-songs="groupRelatedSongs"
			@update:visible-columns="emit('update:visibleColumns', $event)"
			@update:sort-key="emit('update:sortKey', $event)"
			@update:sort-order="emit('update:sortOrder', $event)"
			@update:view-mode="emit('update:viewMode', $event)"
			@update:song-click-mode="emit('update:songClickMode', $event)"
			@update:group-related-songs="emit('update:groupRelatedSongs', $event)" />
	</div>
</template>

<style module>
.headerControls {
	display: flex;
	align-items: center;
	gap: 8px;
}
</style>
