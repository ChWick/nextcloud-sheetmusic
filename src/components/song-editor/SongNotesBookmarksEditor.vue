<script setup lang="ts">
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import DeleteOutlineIcon from 'vue-material-design-icons/DeleteOutline.vue'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import type { SongFile, Voice } from '../../types/song'
import SongBookmarksMatrixEditor, { type EditableBookmark } from './SongBookmarksMatrixEditor.vue'

export type { EditableBookmark }

export interface EditableNote {
	id?: number
	title?: string
	note: string
}

const props = withDefaults(defineProps<{
	notes: EditableNote[]
	bookmarks: EditableBookmark[]
	scoreFiles?: SongFile[]
	voices?: Voice[]
}>(), {
	scoreFiles: () => [],
	voices: () => [],
})

const emit = defineEmits<{
	'update:notes': [notes: EditableNote[]]
	'update:bookmarks': [bookmarks: EditableBookmark[]]
}>()

function addNote() {
	emit('update:notes', [...props.notes, { title: '', note: '' }])
}

function updateNote(index: number, patch: Partial<EditableNote>) {
	emit('update:notes', props.notes.map((n, idx) => (idx === index ? { ...n, ...patch } : n)))
}

function removeNote(index: number) {
	emit('update:notes', props.notes.filter((_, idx) => idx !== index))
}
</script>

<template>
	<div :class="$style.container" data-test="song-notes-bookmarks-editor">
		<SongBookmarksMatrixEditor
			:bookmarks="bookmarks"
			:score-files="scoreFiles"
			:voices="voices"
			@update:bookmarks="emit('update:bookmarks', $event)" />

		<section :class="$style.section">
			<div :class="$style.sectionHeader">
				<strong>{{ t('sheetmusic', 'Notes') }}</strong>
				<NcButton type="button" size="small" variant="secondary" @click="addNote">
					<template #icon><PlusIcon :size="16" /></template>
					{{ t('sheetmusic', 'Add Note') }}
				</NcButton>
			</div>
			<div v-if="notes.length === 0" :class="$style.empty">
				{{ t('sheetmusic', 'No performance notes yet.') }}
			</div>
			<div v-for="(n, idx) in notes" :key="idx" :class="$style.noteCard">
				<div :class="$style.row">
					<input
						:value="n.title ?? ''"
						type="text"
						:placeholder="t('sheetmusic', 'Note title (optional)')"
						:class="$style.inputFlex"
						@input="updateNote(idx, { title: ($event.target as HTMLInputElement).value })">
					<button type="button" :class="$style.deleteBtn" @click="removeNote(idx)">
						<DeleteOutlineIcon :size="18" />
					</button>
				</div>
				<textarea
					:value="n.note"
					rows="2"
					:placeholder="t('sheetmusic', 'Performance note…')"
					:class="$style.textarea"
					@input="updateNote(idx, { note: ($event.target as HTMLTextAreaElement).value })" />
			</div>
		</section>
	</div>
</template>

<style module>
.container {
	display: flex;
	flex-direction: column;
	gap: 18px;
}

.section {
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.sectionHeader {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.empty {
	padding: 12px;
	border: 1px dashed var(--color-border);
	border-radius: 6px;
	color: var(--color-text-maxcontrast);
	font-size: 0.84rem;
}

.row {
	display: flex;
	align-items: center;
	gap: 8px;
	flex-wrap: wrap;
}

.noteCard {
	display: flex;
	flex-direction: column;
	gap: 6px;
	padding: 8px;
	border: 1px solid var(--color-border);
	border-radius: 8px;
	background: var(--color-background-hover);
}

.inputFlex {
	flex: 1;
	min-width: 140px;
	height: 32px;
	padding: 0 8px;
	border: 1px solid var(--color-border);
	border-radius: 6px;
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.86rem;
}

.textarea {
	width: 100%;
	padding: 8px;
	border: 1px solid var(--color-border);
	border-radius: 6px;
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.86rem;
	resize: vertical;
	box-sizing: border-box;
}

button[type='button'].deleteBtn {
	width: 32px;
	height: 32px;
	min-height: 32px;
	margin: 0;
	padding: 0;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	border: 1px solid var(--color-border);
	border-radius: 6px;
	background: var(--color-main-background);
	color: var(--color-error-text);
	cursor: pointer;
}
</style>
