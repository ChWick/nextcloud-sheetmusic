<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { computed } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import BookOpenPageVariantOutlineIcon from 'vue-material-design-icons/BookOpenPageVariantOutline.vue'
import ContentSaveOutlineIcon from 'vue-material-design-icons/ContentSaveOutline.vue'
import SwapHorizontalIcon from 'vue-material-design-icons/SwapHorizontal.vue'
import type { Book, Song } from '../../types/song'
import {
	findBookWorkConflicts,
	formatBookConvertToWorkTitle,
	type BookMetaSavePayload,
} from '../../composables/useEntityMetaMutations'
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
	/** Whether the currently edited song already has a work assigned in the open editor form. */
	currentSongHasWork?: boolean
}>(), {
	isSaving: false,
	suggestedPublisher: '',
	allSongs: () => [],
	currentSongId: null,
	docked: false,
	canConvert: false,
	currentSongHasWork: false,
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

const bookWorkConflicts = computed(() => {
	const bid = props.book?.id
	if (!bid || bid <= 0) return []
	return findBookWorkConflicts(bid, props.allSongs ?? [])
})

const convertButtonTitle = computed(() => {
	if (bookWorkConflicts.value.length > 0) {
		return formatBookConvertToWorkTitle(bookWorkConflicts.value)
	}
	if (props.currentSongHasWork) {
		return t('sheetmusic', 'Convert to work (this song already has a work assigned)')
	}
	return t('sheetmusic', 'Convert to work')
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
			<NcTextField
				v-model="bookTitle"
				:label="t('sheetmusic', 'Book / Album Title')"
				:placeholder="t('sheetmusic', 'e.g. Real Book Vol. 1')"
				data-test="book-sidebar-title-input"
				required />

			<NcCheckboxRadioSwitch
				v-if="hasSuggestedPublisher"
				:model-value="movePublisherFromSong"
				type="checkbox"
				data-test="book-sidebar-move-publisher-checkbox"
				@update:model-value="movePublisherFromSong = Boolean($event)">
				{{ t('sheetmusic', 'Move Publisher from song to this book (avoid duplicate)') }}
			</NcCheckboxRadioSwitch>

			<NcTextField
				v-model="publisher"
				:label="t('sheetmusic', 'Publisher')"
				:placeholder="t('sheetmusic', 'e.g. Schott, Hal Leonard')"
				data-test="book-sidebar-publisher-input" />

			<NcTextField
				v-model="edition"
				:label="t('sheetmusic', 'Edition / Volume')"
				:placeholder="t('sheetmusic', 'e.g. 6th Ed., Medium High')"
				data-test="book-sidebar-edition-input" />

			<NcTextField
				v-model="editor"
				:label="t('sheetmusic', 'Editor / Author')"
				:placeholder="t('sheetmusic', 'e.g. John Glenn Paton')"
				data-test="book-sidebar-editor-input" />

			<NcTextField
				v-model="isbn"
				:label="t('sheetmusic', 'ISBN / Catalog No.')"
				:placeholder="t('sheetmusic', 'e.g. ED 1234, 978-…')"
				data-test="book-sidebar-isbn-input" />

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
					:title="convertButtonTitle"
					:aria-label="convertButtonTitle"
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
