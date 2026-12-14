<script setup lang="ts">
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import DeleteOutlineIcon from 'vue-material-design-icons/DeleteOutline.vue'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import type { SongFile } from '../../types/song'
import { getBookmarkEntryForFile, type DraftBookmark } from './useSongBookmarksEditor'

defineProps<{
	draftBookmarks: DraftBookmark[]
	selectedBookmarkIndex: number
	activeFile: SongFile | null
	totalPages: number
	pdfFilesCount: number
	canWrite: boolean
	getBookmarkCoverageCount: (bm: DraftBookmark) => number
}>()

const emit = defineEmits<{
	'select-bookmark': [idx: number]
	'add-bookmark': []
	'delete-bookmark': [idx: number]
	'update-name': [idx: number, name: string]
	'update-start-page': [idx: number, rawValue: string]
	'update-end-page': [idx: number, rawValue: string]
	'unmap-bookmark': [idx: number]
}>()
</script>

<template>
	<aside :class="$style.sidebar">
		<div :class="$style.sidebarHeader">
			<span :class="$style.sidebarTitle">{{ t('sheetmusic', 'Bookmarks') }}</span>
			<NcButton
				v-if="canWrite"
				size="small"
				variant="secondary"
				data-test="bm-dialog-add"
				@click="emit('add-bookmark')">
				<template #icon><PlusIcon :size="16" /></template>
				{{ t('sheetmusic', 'Add Bookmark') }}
			</NcButton>
		</div>

		<p :class="$style.hintText">
			{{ t('sheetmusic', 'Select a bookmark, then click Start and End page thumbnails.') }}
		</p>

		<div v-if="draftBookmarks.length === 0" :class="$style.emptySidebar" data-test="bm-dialog-empty">
			{{ t('sheetmusic', 'No bookmarks yet. Click "Add Bookmark" to create one.') }}
		</div>

		<div v-else :class="$style.bookmarkList">
			<div
				v-for="(bm, idx) in draftBookmarks"
				:key="bm.localId"
				:class="[$style.bookmarkCard, selectedBookmarkIndex === idx && $style.bookmarkCardActive]"
				:data-test="`bm-dialog-bookmark-${idx}`"
				@click="emit('select-bookmark', idx)">
				<div :class="$style.bookmarkCardTop">
					<input
						:value="bm.name"
						type="text"
						:disabled="!canWrite"
						:placeholder="t('sheetmusic', 'Bookmark name…')"
						:class="$style.nameInput"
						:data-test="`bm-dialog-name-${idx}`"
						@input="emit('update-name', idx, ($event.target as HTMLInputElement).value)"
						@click.stop="emit('select-bookmark', idx)">
					<button
						v-if="canWrite"
						type="button"
						:class="$style.iconBtn"
						:title="t('sheetmusic', 'Delete bookmark')"
						:data-test="`bm-dialog-delete-${idx}`"
						@click.stop="emit('delete-bookmark', idx)">
						<DeleteOutlineIcon :size="16" />
					</button>
				</div>

				<div v-if="activeFile" :class="$style.bookmarkCardMeta">
					<template v-if="getBookmarkEntryForFile(bm, activeFile.id)">
						<label :class="$style.pageInputLabel" @click.stop>
							<span>{{ t('sheetmusic', 'Start') }}</span>
							<input
								type="number"
								min="1"
								:max="totalPages || undefined"
								:disabled="!canWrite"
								:value="getBookmarkEntryForFile(bm, activeFile.id)?.pageNum"
								:class="$style.pageInput"
								:data-test="`bm-dialog-start-${idx}`"
								@change="emit('update-start-page', idx, ($event.target as HTMLInputElement).value)">
						</label>
						<label :class="$style.pageInputLabel" @click.stop>
							<span>{{ t('sheetmusic', 'End') }}</span>
							<input
								type="number"
								min="1"
								:max="totalPages || undefined"
								:disabled="!canWrite"
								:value="getBookmarkEntryForFile(bm, activeFile.id)?.endPage ?? ''"
								placeholder="—"
								:class="$style.pageInput"
								:data-test="`bm-dialog-end-${idx}`"
								@change="emit('update-end-page', idx, ($event.target as HTMLInputElement).value)">
						</label>
						<button
							v-if="canWrite"
							type="button"
							:class="$style.iconBtn"
							:title="t('sheetmusic', 'Clear mapping for this voice')"
							:data-test="`bm-dialog-unmap-${idx}`"
							@click.stop="emit('unmap-bookmark', idx)">
							<CloseIcon :size="14" />
						</button>
					</template>
					<template v-else>
						<span :class="$style.unmappedPill" :data-test="`bm-dialog-unmapped-${idx}`">
							{{ t('sheetmusic', 'Unmapped') }}
						</span>
						<span :class="$style.clickCue">
							{{ t('sheetmusic', 'Click a page →') }}
						</span>
					</template>
				</div>

				<div v-if="pdfFilesCount > 1" :class="$style.coverageRow">
					{{ t('sheetmusic', '{mapped}/{total} voices mapped', {
						mapped: getBookmarkCoverageCount(bm),
						total: pdfFilesCount,
					}) }}
				</div>
			</div>
		</div>
	</aside>
</template>

<style module>
.sidebar {
	width: 320px;
	flex-shrink: 0;
	display: flex;
	flex-direction: column;
	gap: 10px;
	padding: 14px;
	border-right: 1px solid var(--color-border);
	background: var(--color-main-background);
	overflow-y: auto;
}

.sidebarHeader {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.sidebarTitle {
	font-size: 14px;
	font-weight: 700;
}

.hintText {
	margin: 0;
	font-size: 12px;
	line-height: 1.4;
	color: var(--color-text-maxcontrast);
}

.emptySidebar {
	padding: 20px 12px;
	text-align: center;
	font-size: 13px;
	color: var(--color-text-maxcontrast);
	border: 1px dashed var(--color-border);
	border-radius: var(--border-radius-large);
}

.bookmarkList {
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.bookmarkCard {
	display: flex;
	flex-direction: column;
	gap: 8px;
	padding: 10px;
	border-radius: var(--border-radius-large);
	border: 1px solid var(--color-border);
	background: var(--color-main-background);
	cursor: pointer;
	transition: border-color 0.15s ease, background-color 0.15s ease;
}

.bookmarkCard:hover {
	background: var(--color-background-hover);
}

.bookmarkCardActive {
	border-color: var(--color-primary-element);
	box-shadow: 0 0 0 1px var(--color-primary-element);
	background: var(--color-background-hover);
}

.bookmarkCardTop {
	display: flex;
	align-items: center;
	gap: 6px;
}

.nameInput {
	flex: 1;
	min-width: 0;
	padding: 4px 8px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius);
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 13px;
	font-weight: 600;
}

.iconBtn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	padding: 4px;
	border: none;
	border-radius: var(--border-radius);
	background: transparent;
	color: var(--color-text-maxcontrast);
	cursor: pointer;
}

.iconBtn:hover {
	background: var(--color-background-dark);
	color: var(--color-main-text);
}

.bookmarkCardMeta {
	display: flex;
	align-items: center;
	gap: 8px;
	flex-wrap: wrap;
}

.pageInputLabel {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	font-size: 12px;
	color: var(--color-text-maxcontrast);
}

.pageInput {
	width: 56px;
	padding: 2px 6px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius);
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 12px;
}

.unmappedPill {
	font-size: 11px;
	font-weight: 700;
	padding: 2px 8px;
	border-radius: 999px;
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
}

.clickCue {
	font-size: 11px;
	color: var(--color-text-maxcontrast);
}

.coverageRow {
	font-size: 11px;
	color: var(--color-text-maxcontrast);
}

@media (max-width: 768px) {
	.sidebar {
		width: 100%;
		max-height: 40vh;
		border-right: none;
		border-bottom: 1px solid var(--color-border);
	}
}
</style>
