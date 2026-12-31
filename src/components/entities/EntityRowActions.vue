<!--
  SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
  SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { computed } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcActionButton from '@nextcloud/vue/components/NcActionButton'
import NcActionSeparator from '@nextcloud/vue/components/NcActionSeparator'
import NcActions from '@nextcloud/vue/components/NcActions'
import NcButton from '@nextcloud/vue/components/NcButton'
import CheckIcon from 'vue-material-design-icons/Check.vue'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import ContentCopyIcon from 'vue-material-design-icons/ContentCopy.vue'
import DeleteIcon from 'vue-material-design-icons/Delete.vue'
import FormTextboxIcon from 'vue-material-design-icons/FormTextbox.vue'
import MergeIcon from 'vue-material-design-icons/Merge.vue'
import PencilIcon from 'vue-material-design-icons/Pencil.vue'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import SwapHorizontalIcon from 'vue-material-design-icons/SwapHorizontal.vue'

export type EntityRowKind = 'book' | 'work' | 'voice' | 'default'

const props = withDefaults(defineProps<{
	entityKind: EntityRowKind
	singular: string
	isEditing?: boolean
	isUpdating?: boolean
	canSaveEdit?: boolean
	deleteRevealed?: boolean
}>(), {
	isEditing: false,
	isUpdating: false,
	canSaveEdit: false,
	deleteRevealed: false,
})

const emit = defineEmits<{
	'save-edit': []
	'cancel-edit': []
	'edit-meta': []
	'duplicate-book': []
	'add-song-to-work': []
	convert: []
	rename: []
	merge: []
	delete: []
}>()

const usesEllipsisMenu = computed(() =>
	props.entityKind === 'book' || props.entityKind === 'work' || props.entityKind === 'voice',
)

const editMetaConfig = computed(() => {
	if (props.entityKind === 'book') {
		return { label: t('sheetmusic', 'Edit book details'), testId: 'edit-book-meta-btn' }
	}
	if (props.entityKind === 'work') {
		return { label: t('sheetmusic', 'Edit work details'), testId: 'edit-work-meta-btn' }
	}
	return { label: t('sheetmusic', 'Edit part variant'), testId: 'edit-voice-variant-btn' }
})
</script>

<template>
	<div :class="[$style.rowActions, deleteRevealed && $style.deleteRevealed]">
		<template v-if="isEditing">
			<NcButton
				variant="primary"
				:class="$style.actionButton"
				:disabled="isUpdating || !canSaveEdit"
				:aria-label="t('sheetmusic', 'Save {entity}', { entity: singular }, { escape: false })"
				:title="t('sheetmusic', 'Save {entity}', { entity: singular }, { escape: false })"
				@click="emit('save-edit')">
				<template #icon>
					<CheckIcon :size="20" />
				</template>
			</NcButton>
			<NcButton
				:class="$style.actionButton"
				:disabled="isUpdating"
				:aria-label="t('sheetmusic', 'Cancel')"
				:title="t('sheetmusic', 'Cancel')"
				@click="emit('cancel-edit')">
				<template #icon>
					<CloseIcon :size="20" />
				</template>
			</NcButton>
		</template>

		<template v-else-if="usesEllipsisMenu">
			<NcButton
				:class="$style.actionButton"
				:aria-label="editMetaConfig.label"
				:title="editMetaConfig.label"
				:data-test="editMetaConfig.testId"
				@click="emit('edit-meta')">
				<template #icon>
					<PencilIcon :size="20" />
				</template>
			</NcButton>
			<NcActions
				:aria-label="t('sheetmusic', 'More actions')"
				data-test="entity-actions-menu">
				<NcActionButton
					v-if="entityKind === 'book'"
					:close-after-click="true"
					data-test="duplicate-book-version-btn"
					@click="emit('duplicate-book')">
					<template #icon>
						<ContentCopyIcon :size="20" />
					</template>
					{{ t('sheetmusic', 'Duplicate as new version') }}
				</NcActionButton>
				<NcActionButton
					v-if="entityKind === 'work'"
					:close-after-click="true"
					data-test="add-song-to-work-btn"
					@click="emit('add-song-to-work')">
					<template #icon>
						<PlusIcon :size="20" />
					</template>
					{{ t('sheetmusic', 'Add song to this work') }}
				</NcActionButton>
				<NcActionButton
					v-if="entityKind === 'book'"
					:close-after-click="true"
					data-test="convert-book-to-work-btn"
					@click="emit('convert')">
					<template #icon>
						<SwapHorizontalIcon :size="20" />
					</template>
					{{ t('sheetmusic', 'Convert to work') }}
				</NcActionButton>
				<NcActionButton
					v-if="entityKind === 'work'"
					:close-after-click="true"
					data-test="convert-work-to-book-btn"
					@click="emit('convert')">
					<template #icon>
						<SwapHorizontalIcon :size="20" />
					</template>
					{{ t('sheetmusic', 'Convert to book') }}
				</NcActionButton>
				<NcActionButton
					:close-after-click="true"
					data-test="rename-entity-btn"
					@click="emit('rename')">
					<template #icon>
						<FormTextboxIcon :size="20" />
					</template>
					{{ t('sheetmusic', 'Rename {entity}', { entity: singular }, { escape: false }) }}
				</NcActionButton>
				<NcActionButton
					:close-after-click="true"
					data-test="merge-entity-btn"
					@click="emit('merge')">
					<template #icon>
						<MergeIcon :size="20" />
					</template>
					{{ t('sheetmusic', 'Merge {entity}', { entity: singular }, { escape: false }) }}
				</NcActionButton>
				<NcActionSeparator />
				<NcActionButton
					:close-after-click="true"
					class="sheetmusic-destructive-action"
					data-test="delete-entity-btn"
					@click="emit('delete')">
					<template #icon>
						<DeleteIcon :size="20" />
					</template>
					{{ t('sheetmusic', 'Delete {entity}', { entity: singular }, { escape: false }) }}
				</NcActionButton>
			</NcActions>
		</template>

		<template v-else>
			<NcButton
				:class="$style.actionButton"
				:aria-label="t('sheetmusic', 'Rename {entity}', { entity: singular }, { escape: false })"
				:title="t('sheetmusic', 'Rename {entity}', { entity: singular }, { escape: false })"
				data-test="rename-entity-btn"
				@click="emit('rename')">
				<template #icon>
					<FormTextboxIcon :size="20" />
				</template>
			</NcButton>
			<NcButton
				:class="$style.actionButton"
				:aria-label="t('sheetmusic', 'Merge {entity}', { entity: singular }, { escape: false })"
				:title="t('sheetmusic', 'Merge {entity}', { entity: singular }, { escape: false })"
				@click="emit('merge')">
				<template #icon>
					<MergeIcon :size="20" />
				</template>
			</NcButton>
			<NcButton
				variant="error"
				:class="$style.deleteButton"
				:aria-label="t('sheetmusic', 'Delete {entity}', { entity: singular }, { escape: false })"
				:title="t('sheetmusic', 'Delete {entity}', { entity: singular }, { escape: false })"
				@click="emit('delete')">
				<template #icon>
					<DeleteIcon :size="20" />
				</template>
			</NcButton>
		</template>
	</div>
</template>

<style module>
.rowActions {
	display: flex;
	align-items: center;
	gap: 4px;
}

.deleteButton,
.actionButton {
	flex-shrink: 0;
}

@media (max-width: 768px) {
	.deleteButton {
		visibility: hidden;
	}

	.deleteRevealed .deleteButton {
		visibility: visible;
	}
}
</style>
