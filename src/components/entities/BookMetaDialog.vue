<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { computed } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import type { Book } from '../../types/song'
import type { BookMetaSavePayload } from '../../composables/useEntityMetaMutations'
import BookMetaFields from './BookMetaFields.vue'
import { useBookMetaForm } from './useEntityMetaForms'

const props = withDefaults(defineProps<{
	open: boolean
	book: Book | null
	isSaving?: boolean
	suggestedPublisher?: string
}>(), {
	isSaving: false,
	suggestedPublisher: '',
})

const emit = defineEmits<{
	close: []
	save: [payload: BookMetaSavePayload]
}>()

const {
	isCreateMode,
	bookTitle,
	publisher,
	edition,
	editor,
	isbn,
	movePublisherFromSong,
	hasSuggestedPublisher,
	buildSavePayload,
} = useBookMetaForm({
	getOpen: () => props.open,
	getBook: () => props.book,
	getSuggestedPublisher: () => props.suggestedPublisher,
})

const dialogTitle = computed(() => {
	if (isCreateMode.value) {
		return props.book?.title?.trim()
			? t('sheetmusic', 'New Book — {title}', { title: props.book.title.trim() }, { escape: false })
			: t('sheetmusic', 'New Book')
	}
	return t('sheetmusic', 'Book Details — {title}', { title: props.book?.title ?? '' }, { escape: false })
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
		v-if="open && book"
		:name="dialogTitle"
		size="small"
		data-test="book-meta-dialog"
		@closing="emit('close')">
		<div :class="$style.body">
			<BookMetaFields
				v-model:title="bookTitle"
				v-model:publisher="publisher"
				v-model:edition="edition"
				v-model:editor="editor"
				v-model:isbn="isbn"
				v-model:move-publisher-from-song="movePublisherFromSong"
				:show-move-publisher="hasSuggestedPublisher"
				two-column
				test-id-prefix="book-meta" />
		</div>

		<template #actions>
			<NcButton variant="tertiary" :disabled="isSaving" @click="emit('close')">
				{{ t('sheetmusic', 'Cancel') }}
			</NcButton>
			<NcButton
				variant="primary"
				:disabled="isSaving || !bookTitle.trim()"
				data-test="book-meta-save-btn"
				@click="handleSave">
				{{ isCreateMode ? t('sheetmusic', 'Create book') : t('sheetmusic', 'Save') }}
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
