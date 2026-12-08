<script setup lang="ts">
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import CheckAllIcon from 'vue-material-design-icons/CheckAll.vue'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import DeleteIcon from 'vue-material-design-icons/Delete.vue'
import LinkVariantPlusIcon from 'vue-material-design-icons/LinkVariantPlus.vue'
import MergeIcon from 'vue-material-design-icons/Merge.vue'
import PencilIcon from 'vue-material-design-icons/Pencil.vue'
import PlaylistPlusIcon from 'vue-material-design-icons/PlaylistPlus.vue'

withDefaults(defineProps<{
	selectedCount: number
	canWrite: boolean
	totalInView?: number
	allInViewSelected?: boolean
}>(), {
	totalInView: 0,
	allInViewSelected: false,
})

const emit = defineEmits<{
	selectAllInView: []
	addToSetlist: []
	clusterSelected: []
	compareMerge: []
	editSelected: []
	deleteSelected: []
	clearSelection: []
}>()
</script>

<template>
	<div :class="$style.selectionBanner" data-test="song-selection-banner">
		<span :class="$style.selectionCount">
			{{ t('sheetmusic', '{count} songs selected', { count: selectedCount }, { escape: false }) }}
		</span>
		<NcButton
			v-if="totalInView > 0 && !allInViewSelected"
			size="small"
			variant="tertiary"
			:title="t('sheetmusic', 'Select all {count} songs in view', { count: totalInView }, { escape: false })"
			:aria-label="t('sheetmusic', 'Select all {count} songs in view', { count: totalInView }, { escape: false })"
			data-test="select-all-in-view-btn"
			@click="emit('selectAllInView')">
			<template #icon>
				<CheckAllIcon :size="18" />
			</template>
			{{ t('sheetmusic', 'Select all ({count})', { count: totalInView }, { escape: false }) }}
		</NcButton>
		<NcButton
			v-if="canWrite"
			size="small"
			variant="secondary"
			:title="t('sheetmusic', 'Add selected songs to setlist')"
			:aria-label="t('sheetmusic', 'Add selected songs to setlist')"
			data-test="batch-add-to-setlist-btn"
			@click="emit('addToSetlist')">
			<template #icon>
				<PlaylistPlusIcon :size="18" />
			</template>
			{{ t('sheetmusic', 'Add to setlist') }}
		</NcButton>
		<NcButton
			v-if="canWrite"
			size="small"
			variant="secondary"
			:disabled="selectedCount < 2"
			:title="selectedCount >= 2
				? t('sheetmusic', 'Link selected songs into a new or existing cluster')
				: t('sheetmusic', 'Select at least 2 songs to link into a cluster')"
			:aria-label="t('sheetmusic', 'Link selected songs into a cluster')"
			data-test="batch-cluster-songs-btn"
			@click="emit('clusterSelected')">
			<template #icon>
				<LinkVariantPlusIcon :size="18" />
			</template>
			{{ t('sheetmusic', 'Cluster') }}
		</NcButton>
		<NcButton
			v-if="canWrite"
			size="small"
			variant="secondary"
			:disabled="selectedCount !== 2"
			:title="selectedCount === 2
				? t('sheetmusic', 'Compare & Merge selected 2 songs')
				: t('sheetmusic', 'Select exactly 2 songs to compare & merge')"
			:aria-label="t('sheetmusic', 'Compare & Merge selected 2 songs')"
			data-test="compare-merge-btn"
			@click="emit('compareMerge')">
			<template #icon>
				<MergeIcon :size="18" />
			</template>
			{{ t('sheetmusic', 'Compare / Merge') }}
		</NcButton>
		<NcButton
			v-if="canWrite"
			size="small"
			variant="primary"
			:title="t('sheetmusic', 'Edit selected ({count})', { count: selectedCount }, { escape: false })"
			:aria-label="t('sheetmusic', 'Edit selected ({count})', { count: selectedCount }, { escape: false })"
			@click="emit('editSelected')">
			<template #icon>
				<PencilIcon :size="18" />
			</template>
		</NcButton>
		<NcButton
			v-if="canWrite"
			size="small"
			variant="error"
			:title="t('sheetmusic', 'Delete selected ({count})', { count: selectedCount }, { escape: false })"
			:aria-label="t('sheetmusic', 'Delete selected ({count})', { count: selectedCount }, { escape: false })"
			@click="emit('deleteSelected')">
			<template #icon>
				<DeleteIcon :size="18" />
			</template>
		</NcButton>
		<NcButton
			size="small"
			:title="t('sheetmusic', 'Clear selection')"
			:aria-label="t('sheetmusic', 'Clear selection')"
			@click="emit('clearSelection')">
			<template #icon>
				<CloseIcon :size="18" />
			</template>
		</NcButton>
	</div>
</template>

<style module>
.selectionBanner {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 8px;
	padding: 10px 16px;
	background-color: var(--color-background-hover);
	border: 1px solid var(--color-primary-element);
	border-radius: var(--border-radius-large, 8px);
}

.selectionCount {
	font-weight: 600;
	font-size: 0.9rem;
	color: var(--color-main-text);
	margin-right: auto;
}
</style>
