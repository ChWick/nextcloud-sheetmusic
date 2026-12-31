<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { computed } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import BookOpenPageVariantOutlineIcon from 'vue-material-design-icons/BookOpenPageVariantOutline.vue'
import ContentSaveOutlineIcon from 'vue-material-design-icons/ContentSaveOutline.vue'
import SwapHorizontalIcon from 'vue-material-design-icons/SwapHorizontal.vue'
import type { Book, Song } from '../../types/song'
import type { BookMetaSavePayload } from '../../composables/useEntityMetaMutations'
import BookMetaFields from './BookMetaFields.vue'
import EntityDetailsSidebarShell from './EntityDetailsSidebarShell.vue'
import { sortLinkedEntitySongs, useBookMetaForm } from './useEntityMetaForms'

const props = withDefaults(defineProps<{
	open: boolean
	book: Book | null
	isSaving?: boolean
	suggestedPublisher?: string
	allSongs?: Song[]
	currentSongId?: number | null
	/** Render inline inside a viewport-height flex row (e.g. SongViewer) instead of a right-edge overlay. */
	docked?: boolean
	/** Show the Convert to work action (for existing books when caller supports conversion). */
	canConvert?: boolean
}>(), {
	isSaving: false,
	suggestedPublisher: '',
	allSongs: () => [],
	currentSongId: null,
	docked: false,
	canConvert: false,
})

const emit = defineEmits<{
	close: []
	save: [payload: BookMetaSavePayload]
	convert: []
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

const sidebarTitle = computed(() => {
	const name = bookTitle.value.trim() || props.book?.title?.trim() || ''
	if (isCreateMode.value) {
		return name || t('sheetmusic', 'New Book')
	}
	return name || t('sheetmusic', 'Book Details')
})

const linkedSongs = computed(() => {
	const bid = props.book?.id
	if (!bid || bid <= 0) return []
	const rows: Array<{ id: number, title: string, orderKey: string, badge: string }> = []
	for (const song of props.allSongs ?? []) {
		const match = (song.books ?? []).find((b) => b.id === bid)
		if (match) {
			const num = (match.songNumber ?? '').trim()
			rows.push({
				id: song.id,
				title: song.title,
				orderKey: num,
				badge: num ? `#${num}` : '',
			})
		}
	}
	return sortLinkedEntitySongs(rows)
})

function handleSave() {
	const payload = buildSavePayload()
	if (payload) {
		emit('save', payload)
	}
}
</script>

<template>
	<EntityDetailsSidebarShell
		:open="open && Boolean(book)"
		:title="sidebarTitle"
		:subname="t('sheetmusic', 'Book / Album')"
		:notice="t('sheetmusic', 'Changes update this book across all linked songs.')"
		:docked="docked"
		sidebar-test-id="book-details-sidebar"
		songs-list-test-id="book-sidebar-songs-list"
		:songs-heading="t('sheetmusic', 'Songs in this book ({count})', { count: String(linkedSongs.length) })"
		:linked-songs="linkedSongs"
		:current-song-id="currentSongId"
		@close="emit('close')">
		<template #noticeIcon>
			<BookOpenPageVariantOutlineIcon :size="16" />
		</template>

		<form :class="$style.form" @submit.prevent="handleSave">
			<BookMetaFields
				v-model:title="bookTitle"
				v-model:publisher="publisher"
				v-model:edition="edition"
				v-model:editor="editor"
				v-model:isbn="isbn"
				v-model:move-publisher-from-song="movePublisherFromSong"
				:show-move-publisher="hasSuggestedPublisher"
				test-id-prefix="book-sidebar" />

			<div :class="$style.actions">
				<NcButton
					type="button"
					variant="tertiary"
					:disabled="isSaving"
					data-test="book-sidebar-cancel-btn"
					@click="emit('close')">
					{{ t('sheetmusic', 'Cancel') }}
				</NcButton>
				<NcButton
					type="submit"
					variant="primary"
					:disabled="isSaving || !bookTitle.trim()"
					data-test="book-sidebar-save-btn">
					<template #icon>
						<ContentSaveOutlineIcon :size="20" />
					</template>
					{{ isCreateMode ? t('sheetmusic', 'Create book') : t('sheetmusic', 'Save book') }}
				</NcButton>
			</div>

			<div v-if="canConvert && !isCreateMode" :class="$style.convertRow">
				<NcButton
					type="button"
					variant="secondary"
					:disabled="isSaving"
					data-test="book-sidebar-convert-btn"
					@click="emit('convert')">
					<template #icon>
						<SwapHorizontalIcon :size="20" />
					</template>
					{{ t('sheetmusic', 'Convert to work') }}
				</NcButton>
			</div>
		</form>
	</EntityDetailsSidebarShell>
</template>

<style module>
.form {
	display: flex;
	flex-direction: column;
	gap: 12px;
	min-width: 0;
}

.actions {
	display: flex;
	align-items: center;
	justify-content: flex-end;
	gap: 8px;
	padding-top: 6px;
}

.convertRow {
	display: flex;
	justify-content: flex-end;
	padding-top: 8px;
	border-top: 1px solid var(--color-border);
}
</style>
