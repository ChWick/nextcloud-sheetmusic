<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { computed } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import type { Composer, Work } from '../../types/song'
import type { WorkMetaSavePayload } from '../../composables/useEntityMetaMutations'
import WorkMetaFields from './WorkMetaFields.vue'
import { useWorkMetaForm, type ComposerEntry } from './useEntityMetaForms'

const props = withDefaults(defineProps<{
	open: boolean
	work: Work | null
	composers: Composer[]
	songCount?: number
	isSaving?: boolean
	/** Pre-fill suggestions when creating/editing a brand-new work from the Song Editor. */
	suggestedComposers?: ComposerEntry[]
	suggestedOpus?: string
	suggestedCatalogNumber?: string
}>(), {
	songCount: 0,
	isSaving: false,
	suggestedComposers: () => [],
	suggestedOpus: '',
	suggestedCatalogNumber: '',
})

const emit = defineEmits<{
	close: []
	save: [payload: WorkMetaSavePayload]
}>()

const {
	isCreateMode,
	workName,
	workType,
	opus,
	catalogNumber,
	altTitles,
	selectedComposers,
	syncSongComposers,
	moveCatalogFromSong,
	hasSuggestedCatalog,
	canSyncSongComposers,
	buildSavePayload,
} = useWorkMetaForm({
	getOpen: () => props.open,
	getWork: () => props.work,
	getComposers: () => props.composers,
	getSuggestedComposers: () => props.suggestedComposers,
	getSuggestedOpus: () => props.suggestedOpus,
	getSuggestedCatalogNumber: () => props.suggestedCatalogNumber,
	getCanSync: () => props.songCount > 0,
})

const dialogTitle = computed(() => {
	if (isCreateMode.value) {
		return props.work?.name?.trim()
			? t('sheetmusic', 'New Work — {name}', { name: props.work.name.trim() }, { escape: false })
			: t('sheetmusic', 'New Work')
	}
	return t('sheetmusic', 'Work Details — {name}', { name: props.work?.name ?? '' }, { escape: false })
})

function handleSave() {
	const payload = buildSavePayload()
	if (payload) {
		emit('save', payload)
	}
}
</script>

<template>
	<NcDialog
		v-if="open && work"
		:name="dialogTitle"
		size="small"
		data-test="work-meta-dialog"
		@closing="emit('close')">
		<div :class="$style.body">
			<WorkMetaFields
				v-model:name="workName"
				v-model:work-type="workType"
				v-model:selected-composers="selectedComposers"
				v-model:sync-song-composers="syncSongComposers"
				v-model:opus="opus"
				v-model:catalog-number="catalogNumber"
				v-model:move-catalog-from-song="moveCatalogFromSong"
				v-model:alt-titles="altTitles"
				:composers="composers"
				:show-sync-composers="canSyncSongComposers"
				:sync-composers-label="t('sheetmusic', 'Also update composer on all {count} song(s) in this work', { count: songCount }, { escape: false })"
				:show-move-catalog="hasSuggestedCatalog"
				two-column
				test-id-prefix="work-meta" />
		</div>

		<template #actions>
			<NcButton variant="tertiary" :disabled="isSaving" @click="emit('close')">
				{{ t('sheetmusic', 'Cancel') }}
			</NcButton>
			<NcButton
				variant="primary"
				:disabled="isSaving || !workName.trim()"
				data-test="work-meta-save-btn"
				@click="handleSave">
				{{ isCreateMode ? t('sheetmusic', 'Create work') : t('sheetmusic', 'Save') }}
			</NcButton>
		</template>
	</NcDialog>
</template>

<style module>
.body {
	display: flex;
	flex-direction: column;
	gap: 12px;
	padding: 8px 4px;
}
</style>
