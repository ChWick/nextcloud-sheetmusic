<script setup lang="ts">
import { computed } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import DeleteOutlineIcon from 'vue-material-design-icons/DeleteOutline.vue'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import { formatFileVoicesLabel } from '../../composables/useActiveVoicePreference'
import type { BookmarkFilePage, SongFile, Voice } from '../../types/song'
import { resolveBookmarkForFile, setBookmarkFilePage } from '../../utils/bookmarks'
import { getFileName, isScorePlayableFile } from '../../utils/file'

export interface EditableBookmark {
	id?: number
	name: string
	pageNum: number
	endPage?: number | null
	filePages?: Record<string, BookmarkFilePage>
}

const props = withDefaults(defineProps<{
	bookmarks: EditableBookmark[]
	scoreFiles?: SongFile[]
	voices?: Voice[]
}>(), {
	scoreFiles: () => [],
	voices: () => [],
})

const emit = defineEmits<{
	'update:bookmarks': [bookmarks: EditableBookmark[]]
}>()

const playableScoreFiles = computed(() =>
	props.scoreFiles.filter((f) => isScorePlayableFile(f) && typeof f.id === 'number' && f.id > 0),
)

function addBookmark() {
	emit('update:bookmarks', [...props.bookmarks, { name: '', pageNum: 1, endPage: null, filePages: {} }])
}

function updateBookmark(index: number, patch: Partial<EditableBookmark>) {
	emit('update:bookmarks', props.bookmarks.map((b, idx) => (idx === index ? { ...b, ...patch } : b)))
}

function removeBookmark(index: number) {
	emit('update:bookmarks', props.bookmarks.filter((_, idx) => idx !== index))
}

function syncFallbackPages(bm: EditableBookmark): EditableBookmark {
	for (const sf of playableScoreFiles.value) {
		const entry = bm.filePages?.[String(sf.id)]
		if (entry && entry.pageNum >= 1) {
			return {
				...bm,
				pageNum: entry.pageNum,
				endPage: entry.endPage ?? null,
			}
		}
	}
	return bm
}

function getFileMapping(bm: EditableBookmark, fileId: number | string) {
	return resolveBookmarkForFile(bm, fileId, playableScoreFiles.value.length)
}

function countMappedFiles(bm: EditableBookmark): number {
	return playableScoreFiles.value.filter((sf) => getFileMapping(bm, sf.id).mapped).length
}

function setFileStartPage(bmIndex: number, file: SongFile, raw: string) {
	const bm = props.bookmarks[bmIndex]
	if (!bm) return
	if (raw.trim() === '') {
		const cleared = syncFallbackPages(setBookmarkFilePage(bm, file.id, null))
		emit('update:bookmarks', props.bookmarks.map((b, idx) => (idx === bmIndex ? cleared : b)))
		return
	}
	const maxP = file.pageCount && file.pageCount > 0 ? file.pageCount : undefined
	let pageNum = Math.max(1, Number(raw) || 1)
	if (maxP) pageNum = Math.min(maxP, pageNum)
	const existing = getFileMapping(bm, file.id)
	const endPage = existing.mapped && existing.endPage !== null ? Math.max(pageNum, existing.endPage) : null
	const updated = syncFallbackPages(setBookmarkFilePage(bm, file.id, pageNum, endPage))
	emit('update:bookmarks', props.bookmarks.map((b, idx) => (idx === bmIndex ? updated : b)))
}

function setFileEndPage(bmIndex: number, file: SongFile, raw: string) {
	const bm = props.bookmarks[bmIndex]
	if (!bm) return
	const existing = getFileMapping(bm, file.id)
	const pageNum = existing.mapped ? existing.pageNum : 1
	const maxP = file.pageCount && file.pageCount > 0 ? file.pageCount : undefined
	let endPage = raw.trim() === '' ? null : Math.max(pageNum, Number(raw) || pageNum)
	if (endPage !== null && maxP) endPage = Math.min(maxP, endPage)
	const updated = syncFallbackPages(setBookmarkFilePage(bm, file.id, pageNum, endPage))
	emit('update:bookmarks', props.bookmarks.map((b, idx) => (idx === bmIndex ? updated : b)))
}

function unmapFile(bmIndex: number, fileId: number | string) {
	const bm = props.bookmarks[bmIndex]
	if (!bm) return
	const cleared = syncFallbackPages(setBookmarkFilePage(bm, fileId, null))
	emit('update:bookmarks', props.bookmarks.map((b, idx) => (idx === bmIndex ? cleared : b)))
}
</script>

<template>
	<section :class="$style.section" data-test="song-bookmarks-matrix-editor">
		<div :class="$style.sectionHeader">
			<div>
				<strong>{{ t('sheetmusic', 'Bookmarks') }}</strong>
				<p :class="$style.subtitle">
					{{ t('sheetmusic', 'Define song sections (movements, cues) and map each section to its pages in every score PDF.') }}
				</p>
			</div>
			<NcButton
				type="button"
				size="small"
				variant="secondary"
				data-test="add-bookmark-button"
				@click="addBookmark">
				<template #icon><PlusIcon :size="16" /></template>
				{{ t('sheetmusic', 'Add Bookmark') }}
			</NcButton>
		</div>

		<div v-if="bookmarks.length === 0" :class="$style.emptyCard" data-test="bookmarks-empty-state">
			<p :class="$style.emptyText">
				{{ t('sheetmusic', 'No bookmarks yet. Add a section bookmark (e.g. "I. Allegro" or "Coda") and map its pages for each voice PDF.') }}
			</p>
			<NcButton type="button" size="small" variant="primary" @click="addBookmark">
				<template #icon><PlusIcon :size="16" /></template>
				{{ t('sheetmusic', 'Add Bookmark') }}
			</NcButton>
		</div>

		<div
			v-for="(bm, idx) in bookmarks"
			:key="bm.id ?? idx"
			:class="$style.bookmarkCard"
			:data-test="`bookmark-card-${idx}`">
			<div :class="$style.bookmarkHeaderRow">
				<input
					:value="bm.name"
					type="text"
					:placeholder="t('sheetmusic', 'Section name (e.g. II. Andante, Coda)')"
					:aria-label="t('sheetmusic', 'Bookmark name')"
					:class="$style.nameInput"
					:data-test="`bookmark-name-input-${idx}`"
					@input="updateBookmark(idx, { name: ($event.target as HTMLInputElement).value })">

				<span
					v-if="playableScoreFiles.length > 0"
					:class="[
						$style.coverageBadge,
						countMappedFiles(bm) === playableScoreFiles.length ? $style.coverageComplete : $style.coveragePartial,
					]"
					:data-test="`bookmark-coverage-${idx}`">
					{{ t('sheetmusic', '{mapped}/{total} mapped', { mapped: countMappedFiles(bm), total: playableScoreFiles.length }) }}
				</span>

				<button
					type="button"
					:class="$style.deleteBtn"
					:title="t('sheetmusic', 'Delete bookmark')"
					:aria-label="t('sheetmusic', 'Delete bookmark')"
					:data-test="`delete-bookmark-btn-${idx}`"
					@click="removeBookmark(idx)">
					<DeleteOutlineIcon :size="18" />
				</button>
			</div>

			<div v-if="playableScoreFiles.length > 0" :class="$style.partsGrid">
				<div
					v-for="sf in playableScoreFiles"
					:key="sf.id"
					:class="[$style.partRow, !getFileMapping(bm, sf.id).mapped && $style.partRowUnmapped]"
					:data-test="`bookmark-file-row-${idx}-${sf.id}`">
					<div :class="$style.partIdentity">
						<span :class="$style.voiceChip">{{ formatFileVoicesLabel(sf, voices) }}</span>
						<span :class="$style.fileName">{{ getFileName(sf.path) }}</span>
						<span v-if="sf.pageCount && sf.pageCount > 0" :class="$style.pageCountHint">
							({{ sf.pageCount }} p.)
						</span>
					</div>

					<div :class="$style.partControls">
						<span
							v-if="!getFileMapping(bm, sf.id).mapped"
							:class="$style.unmappedPill"
							:data-test="`bookmark-unmapped-pill-${idx}-${sf.id}`">
							{{ t('sheetmusic', 'Unmapped') }}
						</span>

						<label :class="$style.numWrap">
							<span>{{ t('sheetmusic', 'Start') }}</span>
							<input
								:value="getFileMapping(bm, sf.id).mapped ? getFileMapping(bm, sf.id).pageNum : ''"
								type="number"
								min="1"
								:max="sf.pageCount && sf.pageCount > 0 ? sf.pageCount : undefined"
								placeholder="—"
								:class="$style.numInput"
								:data-test="`bookmark-start-${idx}-${sf.id}`"
								@input="setFileStartPage(idx, sf, ($event.target as HTMLInputElement).value)">
						</label>

						<label :class="$style.numWrap">
							<span>{{ t('sheetmusic', 'End') }}</span>
							<input
								:value="getFileMapping(bm, sf.id).mapped && getFileMapping(bm, sf.id).endPage !== null ? getFileMapping(bm, sf.id).endPage : ''"
								type="number"
								min="1"
								:max="sf.pageCount && sf.pageCount > 0 ? sf.pageCount : undefined"
								placeholder="—"
								:class="$style.numInput"
								:data-test="`bookmark-end-${idx}-${sf.id}`"
								@input="setFileEndPage(idx, sf, ($event.target as HTMLInputElement).value)">
						</label>

						<button
							v-if="getFileMapping(bm, sf.id).mapped"
							type="button"
							:class="$style.unmapBtn"
							:title="t('sheetmusic', 'Unmap from this part')"
							:aria-label="t('sheetmusic', 'Unmap from this part')"
							:data-test="`bookmark-unmap-${idx}-${sf.id}`"
							@click="unmapFile(idx, sf.id)">
							<CloseIcon :size="14" />
						</button>
					</div>
				</div>
			</div>

			<p v-else :class="$style.noFilesHint">
				{{ t('sheetmusic', 'Attach score PDFs in "Files & Voices" to map pages for each part.') }}
			</p>
		</div>
	</section>
</template>

<style module>
.section {
	display: flex;
	flex-direction: column;
	gap: 10px;
}

.sectionHeader {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 12px;
}

.subtitle {
	margin: 2px 0 0;
	font-size: 0.8rem;
	color: var(--color-text-maxcontrast);
}

.emptyCard {
	padding: 16px;
	border: 1px dashed var(--color-border);
	border-radius: 8px;
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 10px;
	background: var(--color-background-hover);
}

.emptyText {
	margin: 0;
	font-size: 0.85rem;
	color: var(--color-text-maxcontrast);
}

.bookmarkCard {
	display: flex;
	flex-direction: column;
	gap: 8px;
	padding: 10px;
	border: 1px solid var(--color-border);
	border-radius: 8px;
	background: var(--color-background-hover);
}

.bookmarkHeaderRow {
	display: flex;
	align-items: center;
	gap: 8px;
}

.nameInput {
	flex: 1;
	min-width: 160px;
	height: 32px;
	padding: 0 8px;
	border: 1px solid var(--color-border);
	border-radius: 6px;
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.88rem;
	font-weight: 600;
}

.coverageBadge {
	padding: 2px 8px;
	border-radius: 999px;
	font-size: 0.74rem;
	font-weight: 600;
	white-space: nowrap;
}

.coverageComplete {
	background: var(--color-success);
	color: var(--color-success-text, var(--color-element-success));
}

.coveragePartial {
	background: var(--color-warning);
	color: var(--color-warning-text, var(--color-element-warning));
}

.partsGrid {
	display: flex;
	flex-direction: column;
	gap: 4px;
}

.partRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
	flex-wrap: wrap;
	padding: 6px 8px;
	border: 1px solid var(--color-border);
	border-radius: 6px;
	background: var(--color-main-background);
}

.partRowUnmapped {
	border-style: dashed;
	opacity: 0.88;
}

.partIdentity {
	display: flex;
	align-items: center;
	gap: 6px;
	min-width: 0;
	flex: 1;
}

.voiceChip {
	padding: 1px 7px;
	border-radius: 999px;
	background: var(--color-background-dark);
	font-size: 0.74rem;
	font-weight: 600;
	white-space: nowrap;
}

.fileName {
	font-size: 0.82rem;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.pageCountHint {
	font-size: 0.75rem;
	color: var(--color-text-maxcontrast);
	white-space: nowrap;
}

.partControls {
	display: flex;
	align-items: center;
	gap: 8px;
}

.unmappedPill {
	padding: 1px 6px;
	border-radius: 999px;
	background: var(--color-warning);
	color: var(--color-warning-text, var(--color-element-warning));
	font-size: 0.72rem;
	font-weight: 600;
	white-space: nowrap;
}

.numWrap {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	font-size: 0.76rem;
	color: var(--color-text-maxcontrast);
}

.numInput {
	width: 56px;
	height: 28px;
	padding: 0 6px;
	border: 1px solid var(--color-border);
	border-radius: 6px;
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.84rem;
}

button[type='button'].unmapBtn {
	width: 26px;
	height: 26px;
	min-height: 26px;
	margin: 0;
	padding: 0;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	border: 1px solid var(--color-border);
	border-radius: 6px;
	background: transparent;
	color: var(--color-text-maxcontrast);
	cursor: pointer;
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

.noFilesHint {
	margin: 0;
	font-size: 0.8rem;
	color: var(--color-text-maxcontrast);
}
</style>
