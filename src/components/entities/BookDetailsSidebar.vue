<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { computed, ref, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcAppSidebar from '@nextcloud/vue/components/NcAppSidebar'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import BookOpenPageVariantOutlineIcon from 'vue-material-design-icons/BookOpenPageVariantOutline.vue'
import ContentSaveOutlineIcon from 'vue-material-design-icons/ContentSaveOutline.vue'
import MusicNoteIcon from 'vue-material-design-icons/MusicNote.vue'
import type { Book, Song } from '../../types/song'

const props = withDefaults(defineProps<{
	open: boolean
	book: Book | null
	isSaving?: boolean
	suggestedPublisher?: string
	allSongs?: Song[]
	currentSongId?: number | null
	/** Render inline inside a viewport-height flex row (e.g. SongViewer) instead of a right-edge overlay. */
	docked?: boolean
}>(), {
	isSaving: false,
	suggestedPublisher: '',
	allSongs: () => [],
	currentSongId: null,
	docked: false,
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
const sidebarTitle = computed(() => {
	const name = bookTitle.value.trim() || props.book?.title?.trim() || ''
	if (isCreateMode.value) {
		return name || t('sheetmusic', 'New Book')
	}
	return name || t('sheetmusic', 'Book Details')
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

const linkedSongs = computed(() => {
	const bid = props.book?.id
	if (!bid || bid <= 0) return []
	const rows: Array<{ id: number, title: string, songNumber: string }> = []
	for (const song of props.allSongs ?? []) {
		const match = (song.books ?? []).find((b) => b.id === bid)
		if (match) {
			rows.push({
				id: song.id,
				title: song.title,
				songNumber: (match.songNumber ?? '').trim(),
			})
		}
	}
	return rows.sort((a, b) => {
		if (a.songNumber && b.songNumber) {
			const cmp = a.songNumber.localeCompare(b.songNumber, undefined, { numeric: true, sensitivity: 'base' })
			if (cmp !== 0) return cmp
		} else if (a.songNumber || b.songNumber) {
			return a.songNumber ? -1 : 1
		}
		return a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' })
	})
})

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
	if (!trimmedTitle) return
	const originalTitle = (props.book?.title ?? '').trim()
	const renamed = isCreateMode.value || trimmedTitle !== originalTitle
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
	<div
		v-if="open && book"
		:class="docked ? $style.dockedShell : $style.overlayBackdrop"
		data-test="book-details-sidebar"
		@click.self="!docked && emit('close')">
		<div :class="docked ? $style.dockedInner : $style.overlayPanel">
			<NcAppSidebar
				:name="sidebarTitle"
				:subname="t('sheetmusic', 'Book / Album')"
				:class="$style.sidebar"
				@close="emit('close')">
				<template #header>
					<div :class="$style.sidebarHeaderBadge">
						<BookOpenPageVariantOutlineIcon :size="16" />
						<span>{{ t('sheetmusic', 'Changes update this book across all linked songs.') }}</span>
					</div>
				</template>

				<form :class="$style.body" @submit.prevent="handleSave">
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

					<section
						v-if="linkedSongs.length > 0"
						:class="$style.songsSection"
						data-test="book-sidebar-songs-list">
						<h4 :class="$style.songsHeading">
							<MusicNoteIcon :size="16" />
							<span>{{ t('sheetmusic', 'Songs in this book ({count})', { count: String(linkedSongs.length) }) }}</span>
						</h4>
						<ul :class="$style.songsList">
							<li
								v-for="entry in linkedSongs"
								:key="entry.id"
								:class="[$style.songItem, entry.id === currentSongId && $style.songItemCurrent]">
								<span v-if="entry.songNumber" :class="$style.songNumberBadge">
									#{{ entry.songNumber }}
								</span>
								<span :class="$style.songItemTitle" :title="entry.title">{{ entry.title }}</span>
								<span v-if="entry.id === currentSongId" :class="$style.currentPill">
									{{ t('sheetmusic', 'Current') }}
								</span>
							</li>
						</ul>
					</section>
				</form>
			</NcAppSidebar>
		</div>
	</div>
</template>

<style module>
.dockedShell {
	flex: 0 0 380px;
	width: 380px;
	max-width: 45%;
	min-width: 300px;
	height: 100%;
	min-height: 0;
	display: flex;
	border-left: 1px solid var(--color-border);
	background: var(--color-main-background);
}

.dockedInner {
	flex: 1 1 auto;
	min-width: 0;
	min-height: 0;
	display: flex;
}

.overlayBackdrop {
	position: fixed;
	inset: 0;
	z-index: 100030;
	background: rgba(0, 0, 0, 0.35);
	display: flex;
	justify-content: flex-end;
}

.overlayPanel {
	width: min(400px, 92vw);
	max-width: 100vw;
	height: 100%;
	background: var(--color-main-background);
	display: flex;
	box-shadow: -6px 0 24px rgba(0, 0, 0, 0.24);
}

.sidebar {
	flex: 1 1 auto;
	width: 100%;
	min-width: 0;
	height: 100%;
}

.sidebarHeaderBadge {
	display: flex;
	align-items: flex-start;
	gap: 8px;
	margin: 0 14px 8px;
	padding: 8px 10px;
	border-radius: var(--border-radius, 6px);
	background-color: var(--color-background-dark);
	color: var(--color-text-maxcontrast);
	font-size: 0.8rem;
	line-height: 1.35;
}

.body {
	display: flex;
	flex-direction: column;
	gap: 12px;
	padding: 12px 14px 20px;
	min-width: 0;
}

.body :deep(.input-field),
.body :deep(.input-field__main-wrapper) {
	min-width: 0;
	max-width: 100%;
	width: 100%;
	margin: 0;
}

.actions {
	display: flex;
	align-items: center;
	justify-content: flex-end;
	gap: 8px;
	padding-top: 6px;
}

.songsSection {
	display: flex;
	flex-direction: column;
	gap: 8px;
	margin-top: 8px;
	padding-top: 12px;
	border-top: 1px solid var(--color-border);
}

.songsHeading {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	margin: 0;
	font-size: 0.82rem;
	font-weight: 600;
	color: var(--color-text-maxcontrast);
}

.songsList {
	display: flex;
	flex-direction: column;
	list-style: none;
	margin: 0;
	padding: 0;
	gap: 4px;
}

.songItem {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 6px 8px;
	border-radius: var(--border-radius, 6px);
	background-color: var(--color-background-dark);
	font-size: 0.85rem;
	min-width: 0;
}

.songItemCurrent {
	border: 1px solid var(--color-primary-element);
	background-color: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
}

.songNumberBadge {
	flex-shrink: 0;
	font-size: 0.75rem;
	font-weight: 600;
	color: var(--color-text-maxcontrast);
}

.songItemTitle {
	flex: 1 1 auto;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.currentPill {
	flex-shrink: 0;
	padding: 1px 6px;
	border-radius: var(--border-radius-pill, 999px);
	background-color: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.72rem;
	font-weight: 600;
}
</style>
