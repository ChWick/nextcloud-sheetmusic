<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { computed, ref, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import type { Book } from '../../types/song'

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
	save: [payload: {
		title?: string
		publisher: string
		edition: string
		editor: string
		isbn: string
		clearSongPublisher?: boolean
	}]
}>()

const isCreateMode = computed(() => !props.book?.id || props.book.id <= 0)
const dialogTitle = computed(() => {
	if (isCreateMode.value) {
		return props.book?.title?.trim()
			? t('sheetmusic', 'New Book — {title}', { title: props.book.title.trim() }, { escape: false })
			: t('sheetmusic', 'New Book')
	}
	return t('sheetmusic', 'Book Details — {title}', { title: props.book?.title ?? '' }, { escape: false })
})

const bookTitle = ref('')
const publisher = ref('')
const edition = ref('')
const editor = ref('')
const isbn = ref('')
const movePublisherFromSong = ref(false)

const hasSuggestedPublisher = computed(() =>
	isCreateMode.value && Boolean(props.suggestedPublisher.trim()),
)

watch(
	() => [props.open, props.book] as const,
	([isOpen, book]) => {
		if (!isOpen || !book) return
		const isNew = !book.id || book.id <= 0
		bookTitle.value = book.title ?? ''
		publisher.value = book.publisher || (isNew ? props.suggestedPublisher.trim() : '')
		movePublisherFromSong.value = isNew && Boolean(props.suggestedPublisher.trim())
		edition.value = book.edition ?? ''
		editor.value = book.editor ?? ''
		isbn.value = book.isbn ?? ''
	},
	{ immediate: true },
)

function handleSave() {
	const trimmedTitle = bookTitle.value.trim()
	const originalTitle = (props.book?.title ?? '').trim()
	const renamed = trimmedTitle !== '' && (isCreateMode.value || trimmedTitle !== originalTitle)
	const clearSongPublisher = Boolean(
		movePublisherFromSong.value
		&& props.suggestedPublisher.trim()
		&& publisher.value.trim().toLocaleLowerCase() === props.suggestedPublisher.trim().toLocaleLowerCase(),
	)

	emit('save', {
		...(renamed ? { title: trimmedTitle } : {}),
		publisher: publisher.value.trim(),
		edition: edition.value.trim(),
		editor: editor.value.trim(),
		isbn: isbn.value.trim(),
		...(clearSongPublisher ? { clearSongPublisher: true } : {}),
	})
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
			<NcTextField
				v-model="bookTitle"
				:label="t('sheetmusic', 'Book / Album Title')"
				:placeholder="t('sheetmusic', 'e.g. Real Book Vol. 1')"
				data-test="book-meta-title-input"
				required />

			<NcCheckboxRadioSwitch
				v-if="hasSuggestedPublisher"
				:model-value="movePublisherFromSong"
				type="checkbox"
				data-test="book-meta-move-publisher-checkbox"
				@update:model-value="movePublisherFromSong = Boolean($event)">
				{{ t('sheetmusic', 'Move Publisher from song to this book (avoid duplicate)') }}
			</NcCheckboxRadioSwitch>

			<div :class="$style.twoColRow">
				<NcTextField
					v-model="publisher"
					:label="t('sheetmusic', 'Publisher')"
					:placeholder="t('sheetmusic', 'e.g. Schott, Hal Leonard')"
					data-test="book-meta-publisher-input" />

				<NcTextField
					v-model="edition"
					:label="t('sheetmusic', 'Edition / Volume')"
					:placeholder="t('sheetmusic', 'e.g. 6th Ed., Medium High')"
					data-test="book-meta-edition-input" />
			</div>

			<NcCheckboxRadioSwitch
				v-if="hasSuggestedPublisher"
				:model-value="movePublisherFromSong"
				type="checkbox"
				data-test="book-meta-move-publisher-checkbox"
				@update:model-value="movePublisherFromSong = Boolean($event)">
				{{ t('sheetmusic', 'Move Publisher from song to this book (avoid duplicate)') }}
			</NcCheckboxRadioSwitch>

			<div :class="$style.twoColRow">
				<NcTextField
					v-model="editor"
					:label="t('sheetmusic', 'Editor / Author')"
					:placeholder="t('sheetmusic', 'e.g. John Glenn Paton')"
					data-test="book-meta-editor-input" />

				<NcTextField
					v-model="isbn"
					:label="t('sheetmusic', 'ISBN / Catalog No.')"
					:placeholder="t('sheetmusic', 'e.g. ED 1234, 978-…')"
					data-test="book-meta-isbn-input" />
			</div>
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

.twoColRow {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
	gap: 10px;
	min-width: 0;
}
</style>
