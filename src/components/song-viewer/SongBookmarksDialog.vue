<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, shallowRef, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import BookmarkOutlineIcon from 'vue-material-design-icons/BookmarkOutline.vue'
import CheckCircleOutlineIcon from 'vue-material-design-icons/CheckCircleOutline.vue'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import { formatFileVoicesLabel } from '../../composables/useActiveVoicePreference'
import type { LibraryData, Song, SongFile, Voice } from '../../types/song'
import { describeRequestFailure } from '../../utils/api'
import { getFileName, getPdfFiles } from '../../utils/file'
import { fetchCachedBinaryFile } from '../../utils/file-binary'
import { getFileVersionToken, getVersionedFileUrl } from '../../utils/file-version'
import { destroyPdfJsDocument, loadPdfJsDocument } from '../../utils/pdfjs'
import { naturalCompare } from '../../utils/string'
import SongPageOrderZoomModal from '../song-pdf/SongPageOrderZoomModal.vue'
import SongPdfPageGrid from '../song-pdf/SongPdfPageGrid.vue'
import { usePdfThumbnails } from '../song-pdf/usePdfThumbnails'
import { usePdfZoomLightbox } from '../song-pdf/usePdfZoomLightbox'
import SongBookmarksSidebar from './SongBookmarksSidebar.vue'
import { useSongBookmarksEditor } from './useSongBookmarksEditor'

const props = withDefaults(defineProps<{
	open: boolean
	song: Song | null
	libraryId: number
	voices?: Voice[]
	initialFileId?: number | string | null
	canWrite?: boolean
}>(), {
	voices: () => [],
	initialFileId: null,
	canWrite: true,
})

const emit = defineEmits<{
	close: []
	updated: [data: LibraryData]
}>()

function getPartLabel(file: SongFile): string {
	return formatFileVoicesLabel(file, props.voices) || file.displayName || getFileName(file.path)
}

const pdfFiles = computed<SongFile[]>(() => {
	const raw = getPdfFiles(props.song?.files ?? [])
	return [...raw].sort((a, b) => {
		const aGlobal = !a.voiceIds || a.voiceIds.length === 0
		const bGlobal = !b.voiceIds || b.voiceIds.length === 0
		if (aGlobal !== bGlobal) return aGlobal ? -1 : 1
		return naturalCompare(getPartLabel(a), getPartLabel(b))
	})
})

const activeFileId = ref<number | null>(null)
const thumbnailSize = ref<'small' | 'medium' | 'large'>('medium')
const isLoadingPdf = ref(false)
const pdfLoadError = ref<string | null>(null)
const totalPages = ref(0)

const activePdfDoc = shallowRef<any>(null)
let loadSequence = 0

const activeFile = computed<SongFile | null>(() => {
	if (pdfFiles.value.length === 0) return null
	return pdfFiles.value.find((f) => Number(f.id) === Number(activeFileId.value)) ?? pdfFiles.value[0]
})

const {
	draftBookmarks,
	selectedBookmarkIndex,
	isSaving,
	activeBookmarkSelectedPages,
	getPartProgress,
	getBookmarkCoverageCount,
	getPageBookmarksSummary,
	initDrafts,
	addBookmark,
	deleteBookmark,
	unmapBookmarkForActiveFile,
	updateBookmarkName,
	updateStartPage,
	updateEndPage,
	handlePageClick,
	handlePageRangeSelect,
	handleSave,
} = useSongBookmarksEditor({
	song: computed(() => props.song),
	libraryId: computed(() => props.libraryId),
	canWrite: computed(() => props.canWrite),
	pdfFiles,
	activeFile,
	totalPages,
	onUpdated: (data) => emit('updated', data),
	onClose: () => emit('close'),
})

interface PartSelectOption {
	id: number
	label: string
	isGlobal: boolean
	mapped: number
	total: number
	isComplete: boolean
}

const partSelectOptions = computed<PartSelectOption[]>(() =>
	pdfFiles.value.map((file) => {
		const isGlobal = !file.voiceIds || file.voiceIds.length === 0
		const progress = getPartProgress(file.id)
		const baseLabel = getPartLabel(file)
		return {
			id: file.id,
			label: isGlobal ? `${t('sheetmusic', 'Global')} · ${baseLabel}` : baseLabel,
			isGlobal,
			mapped: progress.mapped,
			total: progress.total,
			isComplete: progress.isComplete,
		}
	}),
)

const selectedPartOption = computed<PartSelectOption | null>({
	get: () => {
		const currentId = activeFile.value?.id
		if (currentId === undefined || currentId === null) return null
		return partSelectOptions.value.find((o) => o.id === currentId) ?? partSelectOptions.value[0] ?? null
	},
	set: (opt) => {
		if (opt) {
			activeFileId.value = opt.id
		}
	},
})

const {
	thumbnailCanvases,
	cleanupThumbnailObserver,
	initThumbnailObserver,
	setContainerRef,
} = usePdfThumbnails(activePdfDoc, ref({}))

const {
	isZoomModalOpen,
	zoomPageNum,
	zoomHighResCache,
	isLoadingZoomHighRes,
	zoomThumbnailUrl,
	goToZoomPage,
	openPageZoom,
} = usePdfZoomLightbox({
	activePdfDoc,
	totalPages,
	thumbnailCanvases,
})

function initActiveFile() {
	const files = pdfFiles.value
	const requestedId = props.initialFileId !== null && props.initialFileId !== undefined && props.initialFileId !== ''
		? Number(props.initialFileId)
		: null
	const matched = requestedId ? files.find((f) => Number(f.id) === requestedId) : null
	activeFileId.value = matched ? matched.id : (files[0]?.id ?? null)
}

async function releasePdf() {
	isZoomModalOpen.value = false
	cleanupThumbnailObserver()
	const currentDoc = activePdfDoc.value
	activePdfDoc.value = null
	totalPages.value = 0
	if (currentDoc) {
		await destroyPdfJsDocument(currentDoc)
	}
}

async function loadActiveFilePdf() {
	const seq = ++loadSequence
	await releasePdf()

	const song = props.song
	const file = activeFile.value
	if (!props.open || !song || !file) {
		isLoadingPdf.value = false
		return
	}

	isLoadingPdf.value = true
	pdfLoadError.value = null

	try {
		const url = getVersionedFileUrl(file.path, getFileVersionToken(file, song))
		const bytes = await fetchCachedBinaryFile(url, {
			isStale: () => seq !== loadSequence || !props.open,
		})
		if (!bytes || seq !== loadSequence || !props.open) return

		const pdf = await loadPdfJsDocument(bytes.slice())
		if (seq !== loadSequence || !props.open) {
			await destroyPdfJsDocument(pdf)
			return
		}

		activePdfDoc.value = pdf
		totalPages.value = pdf.numPages
		isLoadingPdf.value = false
		await nextTick()
		if (seq === loadSequence && props.open) {
			initThumbnailObserver(pdf)
		}
	} catch (err) {
		if (seq !== loadSequence) return
		isLoadingPdf.value = false
		pdfLoadError.value = describeRequestFailure(err, t('sheetmusic', 'Failed to load PDF pages.'))
	}
}

watch(
	() => props.open,
	(isOpen) => {
		if (isOpen && props.song) {
			initDrafts()
			initActiveFile()
			void loadActiveFilePdf()
		} else {
			++loadSequence
			void releasePdf()
		}
	},
	{ immediate: true },
)

watch(
	() => activeFile.value?.id,
	(newId, oldId) => {
		if (props.open && newId && newId !== oldId) {
			void loadActiveFilePdf()
		}
	},
)

function handleKeydown(event: KeyboardEvent) {
	if (props.open && event.key === 'Escape' && !isSaving.value && !isZoomModalOpen.value) {
		event.preventDefault()
		emit('close')
	}
}

watch(
	() => props.open,
	(isOpen) => {
		if (typeof window === 'undefined') return
		if (isOpen) {
			window.addEventListener('keydown', handleKeydown)
		} else {
			window.removeEventListener('keydown', handleKeydown)
		}
	},
	{ immediate: true },
)

onUnmounted(() => {
	++loadSequence
	void releasePdf()
	if (typeof window !== 'undefined') {
		window.removeEventListener('keydown', handleKeydown)
	}
})
</script>

<template>
	<Teleport to="body">
		<div
			v-if="open && song"
			:class="$style.overlay"
			role="dialog"
			aria-modal="true"
			:aria-label="t('sheetmusic', 'Edit Bookmarks')"
			data-test="song-bookmarks-dialog">
			<header :class="$style.header">
				<div :class="$style.headerLeft">
					<BookmarkOutlineIcon :size="20" />
					<div :class="$style.headerTitles">
						<h2 :class="$style.title">{{ t('sheetmusic', 'Edit Bookmarks') }}</h2>
						<span :class="$style.subtitle">{{ song.title }}</span>
					</div>
				</div>

				<div v-if="pdfFiles.length > 0" :class="$style.partsBar" data-test="bm-dialog-parts-bar">
					<NcSelect
						v-model="selectedPartOption"
						:options="partSelectOptions"
						label="label"
						:clearable="false"
						:searchable="true"
						:input-label="t('sheetmusic', 'Select voice / part')"
						:placeholder="t('sheetmusic', 'Search voice / part…')"
						:class="$style.partSelect"
						data-test="bm-dialog-part-select">
						<template #option="option">
							<div :class="$style.partOptionRow">
								<CheckCircleOutlineIcon
									v-if="option.isComplete"
									:size="15"
									:class="$style.partCompleteIcon" />
								<span :class="$style.partOptionLabel">{{ option.label }}</span>
								<span :class="$style.partCount">{{ option.mapped }}/{{ option.total }}</span>
							</div>
						</template>
						<template #selected-option="option">
							<div :class="$style.partOptionRow">
								<CheckCircleOutlineIcon
									v-if="option.isComplete"
									:size="15"
									:class="$style.partCompleteIcon" />
								<span :class="$style.partOptionLabel">{{ option.label }}</span>
								<span :class="$style.partCount">{{ option.mapped }}/{{ option.total }}</span>
							</div>
						</template>
					</NcSelect>
				</div>

				<div :class="$style.headerActions">
					<NcButton
						variant="tertiary"
						:disabled="isSaving"
						data-test="bm-dialog-cancel"
						@click="emit('close')">
						<template #icon><CloseIcon :size="18" /></template>
						{{ t('sheetmusic', 'Cancel') }}
					</NcButton>
					<NcButton
						v-if="canWrite"
						variant="primary"
						:disabled="isSaving"
						data-test="bm-dialog-save"
						@click="handleSave">
						{{ isSaving ? t('sheetmusic', 'Saving…') : t('sheetmusic', 'Save Bookmarks') }}
					</NcButton>
				</div>
			</header>

			<div :class="$style.workspace">
				<SongBookmarksSidebar
					:draft-bookmarks="draftBookmarks"
					:selected-bookmark-index="selectedBookmarkIndex"
					:active-file="activeFile"
					:total-pages="totalPages"
					:pdf-files-count="pdfFiles.length"
					:can-write="canWrite"
					:get-bookmark-coverage-count="getBookmarkCoverageCount"
					@select-bookmark="selectedBookmarkIndex = $event"
					@add-bookmark="addBookmark"
					@delete-bookmark="deleteBookmark"
					@update-name="updateBookmarkName"
					@update-start-page="updateStartPage"
					@update-end-page="updateEndPage"
					@unmap-bookmark="unmapBookmarkForActiveFile" />

				<main :class="$style.main">
					<div v-if="activeFile" :class="$style.pdfToolbar">
						<span :class="$style.activePartTitle">
							{{ getPartLabel(activeFile) }}
							<span v-if="totalPages > 0" :class="$style.pageCountMeta">
								({{ t('sheetmusic', '{count} pages', { count: totalPages }) }})
							</span>
						</span>
						<div :class="$style.sizeToggle">
							<button
								v-for="size in (['small', 'medium', 'large'] as const)"
								:key="size"
								type="button"
								:class="[$style.sizeBtn, thumbnailSize === size && $style.sizeBtnActive]"
								:data-test="`bm-dialog-size-${size}`"
								@click="thumbnailSize = size">
								{{ size === 'small' ? 'S' : size === 'medium' ? 'M' : 'L' }}
							</button>
						</div>
					</div>

					<div v-if="!activeFile" :class="$style.centerState">
						{{ t('sheetmusic', 'No PDF files attached to this song.') }}
					</div>
					<div v-else-if="isLoadingPdf" :class="$style.centerState" data-test="bm-dialog-pdf-loading">
						<NcLoadingIcon :size="32" />
						<span>{{ t('sheetmusic', 'Rendering PDF pages…') }}</span>
					</div>
					<div v-else-if="pdfLoadError" :class="$style.centerState" data-test="bm-dialog-pdf-error">
						{{ pdfLoadError }}
					</div>
					<SongPdfPageGrid
						v-else
						:key="activeFile.id"
						:total-pages="totalPages"
						active-mode="bookmarks"
						:selected-pages="activeBookmarkSelectedPages"
						:thumbnail-size="thumbnailSize"
						:is-page-cropped="() => false"
						:is-page-enhanced="() => false"
						:is-page-deleted="() => false"
						:get-crop-indicator-text="() => ''"
						:get-enhance-indicator-text="() => ''"
						:get-page-segments-summary="() => []"
						:get-page-bookmarks-summary="getPageBookmarksSummary"
						:remaining-pages-count="totalPages"
						@card-click="handlePageClick"
						@card-range-select="handlePageRangeSelect"
						@zoom-page="openPageZoom"
						@set-container-ref="setContainerRef" />
				</main>
			</div>

			<SongPageOrderZoomModal
				v-model:open="isZoomModalOpen"
				:page-num="zoomPageNum"
				:total-pages="totalPages"
				:high-res-url="zoomHighResCache[zoomPageNum] || ''"
				:thumbnail-url="zoomThumbnailUrl"
				:is-loading-high-res="isLoadingZoomHighRes"
				:show-append-action="false"
				@prev="goToZoomPage(zoomPageNum - 1)"
				@next="goToZoomPage(zoomPageNum + 1)" />
		</div>
	</Teleport>
</template>

<style module>
.overlay {
	position: fixed;
	inset: 0;
	z-index: 5000;
	display: flex;
	flex-direction: column;
	background: var(--color-main-background);
	color: var(--color-main-text);
}

.header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16px;
	padding: 10px 16px;
	border-bottom: 1px solid var(--color-border);
	background: var(--color-background-hover);
	flex-wrap: wrap;
}

.headerLeft {
	display: flex;
	align-items: center;
	gap: 10px;
	min-width: 0;
}

.headerTitles {
	display: flex;
	flex-direction: column;
	min-width: 0;
}

.title {
	margin: 0;
	font-size: 16px;
	font-weight: 700;
	line-height: 1.2;
}

.subtitle {
	font-size: 12px;
	color: var(--color-text-maxcontrast);
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.partsBar {
	display: flex;
	align-items: center;
	gap: 8px;
	flex: 1;
	justify-content: center;
	min-width: 220px;
	max-width: 420px;
}

.partSelect {
	width: 100%;
}

.partOptionRow {
	display: flex;
	align-items: center;
	gap: 6px;
	width: 100%;
	min-width: 0;
}

.partOptionLabel {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.partCompleteIcon {
	color: var(--color-text-success, var(--color-success-text));
	flex-shrink: 0;
}

.partCount {
	font-size: 11px;
	font-weight: 700;
	padding: 1px 6px;
	border-radius: 999px;
	background: var(--color-background-dark);
	color: var(--color-main-text);
}

.headerActions {
	display: flex;
	align-items: center;
	gap: 8px;
	flex-shrink: 0;
}

.workspace {
	flex: 1;
	min-height: 0;
	display: flex;
	overflow: hidden;
}

.main {
	flex: 1;
	min-width: 0;
	min-height: 0;
	display: flex;
	flex-direction: column;
	background: var(--color-background-hover);
}

.pdfToolbar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	padding: 8px 16px;
	border-bottom: 1px solid var(--color-border);
	background: var(--color-main-background);
}

.activePartTitle {
	font-size: 13px;
	font-weight: 700;
}

.pageCountMeta {
	font-weight: 400;
	color: var(--color-text-maxcontrast);
}

.sizeToggle {
	display: inline-flex;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius);
	overflow: hidden;
}

.sizeBtn {
	padding: 3px 9px;
	border: none;
	background: var(--color-main-background);
	color: var(--color-text-maxcontrast);
	font-size: 12px;
	font-weight: 600;
	cursor: pointer;
}

.sizeBtnActive {
	background: var(--color-primary-element);
	color: var(--color-primary-element-text);
}

.centerState {
	flex: 1;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 10px;
	padding: 24px;
	color: var(--color-text-maxcontrast);
}

@media (max-width: 768px) {
	.workspace {
		flex-direction: column;
	}
}
</style>
