<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, shallowRef, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import { showError, showSuccess } from '@nextcloud/dialogs'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import BookmarkOutlineIcon from 'vue-material-design-icons/BookmarkOutline.vue'
import CheckCircleOutlineIcon from 'vue-material-design-icons/CheckCircleOutline.vue'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import DeleteOutlineIcon from 'vue-material-design-icons/DeleteOutline.vue'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import { apiPost } from '../../api/client'
import { formatFileVoicesLabel } from '../../composables/useActiveVoicePreference'
import type { BookmarkFilePage, LibraryData, Song, SongFile, Voice } from '../../types/song'
import { describeRequestFailure } from '../../utils/api'
import { getFileName, getPdfFiles } from '../../utils/file'
import { fetchCachedBinaryFile } from '../../utils/file-binary'
import { getFileVersionToken, getVersionedFileUrl } from '../../utils/file-version'
import { destroyPdfJsDocument, loadPdfJsDocument } from '../../utils/pdfjs'
import type { BookmarkPageSummary } from '../song-pdf/SongPdfPageCard.vue'
import SongPageOrderZoomModal from '../song-pdf/SongPageOrderZoomModal.vue'
import SongPdfPageGrid from '../song-pdf/SongPdfPageGrid.vue'
import { usePdfThumbnails } from '../song-pdf/usePdfThumbnails'
import { usePdfZoomLightbox } from '../song-pdf/usePdfZoomLightbox'
import { ENTITY_COLUMNS } from '../songs/song-view-columns'

interface DraftBookmark {
	localId: string
	id?: number
	name: string
	pageNum: number
	endPage: number | null
	showInLibrary?: number
	filePages: Record<string, BookmarkFilePage>
}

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

const pdfFiles = computed<SongFile[]>(() => {
	const raw = getPdfFiles(props.song?.files ?? [])
	return [...raw].sort((a, b) => {
		const aGlobal = !a.voiceIds || a.voiceIds.length === 0
		const bGlobal = !b.voiceIds || b.voiceIds.length === 0
		if (aGlobal !== bGlobal) return aGlobal ? -1 : 1
		return getPartLabel(a).localeCompare(getPartLabel(b))
	})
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

const activeFileId = ref<number | null>(null)
const draftBookmarks = ref<DraftBookmark[]>([])
const selectedBookmarkIndex = ref<number>(0)
const thumbnailSize = ref<'small' | 'medium' | 'large'>('medium')
const isSaving = ref(false)
const isLoadingPdf = ref(false)
const pdfLoadError = ref<string | null>(null)
const totalPages = ref(0)

const activePdfDoc = shallowRef<any>(null)
let loadSequence = 0
let localIdCounter = 0

const activeFile = computed<SongFile | null>(() => {
	if (pdfFiles.value.length === 0) return null
	return pdfFiles.value.find((f) => Number(f.id) === Number(activeFileId.value)) ?? pdfFiles.value[0]
})

const selectedBookmark = computed<DraftBookmark | null>(() => {
	if (selectedBookmarkIndex.value < 0 || selectedBookmarkIndex.value >= draftBookmarks.value.length) {
		return null
	}
	return draftBookmarks.value[selectedBookmarkIndex.value] ?? null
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

function getPartLabel(file: SongFile): string {
	return formatFileVoicesLabel(file, props.voices) || file.displayName || getFileName(file.path)
}

function getBookmarkEntryForFile(bm: DraftBookmark, fileId: number | null): BookmarkFilePage | null {
	if (!fileId) return null
	const entry = bm.filePages[String(fileId)]
	if (!entry || !Number.isFinite(entry.pageNum) || entry.pageNum < 1) return null
	return entry
}

function getPartProgress(fileId: number): { mapped: number; total: number; isComplete: boolean } {
	const total = draftBookmarks.value.length
	const mapped = draftBookmarks.value.filter((bm) => getBookmarkEntryForFile(bm, fileId) !== null).length
	return {
		mapped,
		total,
		isComplete: total > 0 && mapped === total,
	}
}

function getBookmarkCoverageCount(bm: DraftBookmark): number {
	return pdfFiles.value.filter((file) => getBookmarkEntryForFile(bm, file.id) !== null).length
}

const activeBookmarkSelectedPages = computed<number[]>(() => {
	const bm = selectedBookmark.value
	const file = activeFile.value
	if (!bm || !file) return []
	const entry = getBookmarkEntryForFile(bm, file.id)
	if (!entry) return []
	const start = Math.max(1, Math.floor(entry.pageNum))
	const end = entry.endPage && entry.endPage >= start ? Math.floor(entry.endPage) : start
	const maxPage = totalPages.value > 0 ? Math.min(end, totalPages.value) : end
	const pages: number[] = []
	for (let p = start; p <= maxPage; p++) {
		pages.push(p)
	}
	return pages
})

function getPageBookmarksSummary(pageNum: number): BookmarkPageSummary[] {
	const file = activeFile.value
	if (!file) return []
	const summaries: BookmarkPageSummary[] = []
	draftBookmarks.value.forEach((bm, idx) => {
		const entry = getBookmarkEntryForFile(bm, file.id)
		if (!entry) return
		const start = entry.pageNum
		const end = entry.endPage && entry.endPage >= start ? entry.endPage : start
		if (pageNum >= start && pageNum <= end) {
			summaries.push({
				id: bm.localId,
				name: bm.name.trim() || t('sheetmusic', 'Bookmark {num}', { num: idx + 1 }),
				index: idx,
			})
		}
	})
	return summaries
}

function initDrafts() {
	const song = props.song
	const files = pdfFiles.value
	const singleFileId = files.length === 1 ? String(files[0].id) : null

	draftBookmarks.value = (song?.bookmarks ?? []).map((bm) => {
		const clonedPages: Record<string, BookmarkFilePage> = {}
		if (bm.filePages) {
			for (const [k, v] of Object.entries(bm.filePages)) {
				if (v && Number.isFinite(v.pageNum) && v.pageNum >= 1) {
					clonedPages[String(k)] = {
						pageNum: v.pageNum,
						endPage: v.endPage ?? null,
					}
				}
			}
		}
		if (singleFileId && Object.keys(clonedPages).length === 0 && bm.pageNum >= 1) {
			clonedPages[singleFileId] = {
				pageNum: bm.pageNum,
				endPage: bm.endPage ?? null,
			}
		}
		return {
			localId: `draft-bm-${++localIdCounter}`,
			...(bm.id ? { id: bm.id } : {}),
			name: bm.name ?? '',
			pageNum: bm.pageNum || 1,
			endPage: bm.endPage ?? null,
			showInLibrary: bm.showInLibrary ?? 1,
			filePages: clonedPages,
		}
	})

	selectedBookmarkIndex.value = draftBookmarks.value.length > 0 ? 0 : -1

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

onUnmounted(() => {
	++loadSequence
	void releasePdf()
})

function addBookmark() {
	if (!props.canWrite) return
	const nextNum = draftBookmarks.value.length + 1
	draftBookmarks.value.push({
		localId: `draft-bm-${++localIdCounter}`,
		name: t('sheetmusic', 'Bookmark {num}', { num: nextNum }),
		pageNum: 1,
		endPage: null,
		showInLibrary: 1,
		filePages: {},
	})
	selectedBookmarkIndex.value = draftBookmarks.value.length - 1
}

function deleteBookmark(idx: number) {
	if (!props.canWrite) return
	draftBookmarks.value.splice(idx, 1)
	if (draftBookmarks.value.length === 0) {
		selectedBookmarkIndex.value = -1
	} else if (selectedBookmarkIndex.value >= draftBookmarks.value.length) {
		selectedBookmarkIndex.value = draftBookmarks.value.length - 1
	}
}

function unmapBookmarkForActiveFile(idx: number) {
	if (!props.canWrite || !activeFile.value) return
	const bm = draftBookmarks.value[idx]
	if (!bm) return
	const nextPages = { ...bm.filePages }
	delete nextPages[String(activeFile.value.id)]
	bm.filePages = nextPages
}

function updateStartPage(idx: number, rawValue: string) {
	if (!props.canWrite || !activeFile.value) return
	const bm = draftBookmarks.value[idx]
	if (!bm) return
	const parsed = Number.parseInt(rawValue, 10)
	if (!Number.isFinite(parsed) || parsed < 1) return
	const key = String(activeFile.value.id)
	const prev = bm.filePages[key]
	const nextEnd = prev?.endPage && prev.endPage >= parsed ? prev.endPage : null
	bm.filePages = {
		...bm.filePages,
		[key]: { pageNum: parsed, endPage: nextEnd },
	}
}

function updateEndPage(idx: number, rawValue: string) {
	if (!props.canWrite || !activeFile.value) return
	const bm = draftBookmarks.value[idx]
	if (!bm) return
	const key = String(activeFile.value.id)
	const prev = bm.filePages[key]
	if (!prev) return
	const trimmed = rawValue.trim()
	const parsed = trimmed === '' ? null : Number.parseInt(trimmed, 10)
	bm.filePages = {
		...bm.filePages,
		[key]: {
			pageNum: prev.pageNum,
			endPage: parsed && Number.isFinite(parsed) && parsed >= prev.pageNum ? parsed : null,
		},
	}
}

function handlePageClick(pageNum: number) {
	if (!props.canWrite || !activeFile.value) return
	const bm = selectedBookmark.value
	if (!bm) return
	const key = String(activeFile.value.id)
	const prev = bm.filePages[key]
	// 2-click continuous range: if a single start page is currently set, clicking another page selects the full range start..end
	if (prev && prev.pageNum >= 1 && (prev.endPage === null || prev.endPage === undefined || prev.endPage === prev.pageNum) && pageNum !== prev.pageNum) {
		bm.filePages = {
			...bm.filePages,
			[key]: {
				pageNum: Math.min(prev.pageNum, pageNum),
				endPage: Math.max(prev.pageNum, pageNum),
			},
		}
		return
	}
	// Otherwise start a fresh single-page selection at the clicked page
	bm.filePages = {
		...bm.filePages,
		[key]: { pageNum, endPage: pageNum },
	}
}

function handlePageRangeSelect(pageNum: number) {
	if (!props.canWrite || !activeFile.value) return
	const bm = selectedBookmark.value
	if (!bm) return
	const key = String(activeFile.value.id)
	const prev = bm.filePages[key]
	const start = prev ? Math.min(prev.pageNum, pageNum) : pageNum
	const end = prev ? Math.max(prev.pageNum, pageNum) : pageNum
	bm.filePages = {
		...bm.filePages,
		[key]: { pageNum: start, endPage: end },
	}
}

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
	if (typeof window !== 'undefined') {
		window.removeEventListener('keydown', handleKeydown)
	}
})

async function handleSave() {
	if (!props.song || !props.canWrite || isSaving.value) return
	isSaving.value = true
	try {
		const validBookmarks = draftBookmarks.value.filter((bm) => bm.name.trim() !== '')
		const payload: Record<string, unknown> = {
			libraryId: props.libraryId,
			title: props.song.title,
			sortTitle: props.song.sortTitle ?? '',
			...Object.fromEntries(
				ENTITY_COLUMNS.map((col) => [col.idField, col.getItems(props.song!).map((item) => item.id)]),
			),
			stars: Number(props.song.stars) > 0 ? Number(props.song.stars) : null,
			difficulty: Number(props.song.difficulty) > 0 ? Number(props.song.difficulty) : null,
			duration: Number(props.song.duration) > 0 ? Number(props.song.duration) : null,
			keywords: props.song.keywords ?? '',
			custom: props.song.custom ?? '',
			custom2: props.song.custom2 ?? '',
			opus: props.song.opus ?? '',
			catalogNumber: props.song.catalogNumber ?? '',
			songNumber: props.song.songNumber ?? '',
			audioFiles: props.song.audioFiles ?? [],
			bookmarks: validBookmarks.map((bm, idx) => {
				const firstEntry = Object.values(bm.filePages).find((entry) => entry && entry.pageNum >= 1)
				return {
					...(bm.id ? { id: bm.id } : {}),
					name: bm.name.trim(),
					pageNum: firstEntry?.pageNum ?? bm.pageNum ?? 1,
					endPage: firstEntry?.endPage ?? bm.endPage ?? null,
					position: idx,
					showInLibrary: bm.showInLibrary ?? 1,
					filePages: bm.filePages,
				}
			}),
		}

		const response = await apiPost<any>(`/api/songs/${props.song.id}`, payload)
		const libraryData: LibraryData = response?.data?.ocs?.data ?? response?.data
		showSuccess(t('sheetmusic', 'Bookmarks saved'))
		emit('updated', libraryData)
		emit('close')
	} catch (err) {
		showError(describeRequestFailure(err, t('sheetmusic', 'Failed to save bookmarks.')))
	} finally {
		isSaving.value = false
	}
}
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
				<aside :class="$style.sidebar">
					<div :class="$style.sidebarHeader">
						<span :class="$style.sidebarTitle">{{ t('sheetmusic', 'Bookmarks') }}</span>
						<NcButton
							v-if="canWrite"
							size="small"
							variant="secondary"
							data-test="bm-dialog-add"
							@click="addBookmark">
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
							@click="selectedBookmarkIndex = idx">
							<div :class="$style.bookmarkCardTop">
								<input
									v-model="bm.name"
									type="text"
									:disabled="!canWrite"
									:placeholder="t('sheetmusic', 'Bookmark name…')"
									:class="$style.nameInput"
									:data-test="`bm-dialog-name-${idx}`"
									@click.stop="selectedBookmarkIndex = idx">
								<button
									v-if="canWrite"
									type="button"
									:class="$style.iconBtn"
									:title="t('sheetmusic', 'Delete bookmark')"
									:data-test="`bm-dialog-delete-${idx}`"
									@click.stop="deleteBookmark(idx)">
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
											@change="updateStartPage(idx, ($event.target as HTMLInputElement).value)">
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
											@change="updateEndPage(idx, ($event.target as HTMLInputElement).value)">
									</label>
									<button
										v-if="canWrite"
										type="button"
										:class="$style.iconBtn"
										:title="t('sheetmusic', 'Clear mapping for this voice')"
										:data-test="`bm-dialog-unmap-${idx}`"
										@click.stop="unmapBookmarkForActiveFile(idx)">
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

							<div v-if="pdfFiles.length > 1" :class="$style.coverageRow">
								{{ t('sheetmusic', '{mapped}/{total} voices mapped', {
									mapped: getBookmarkCoverageCount(bm),
									total: pdfFiles.length,
								}) }}
							</div>
						</div>
					</div>
				</aside>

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
	color: var(--color-success, #46ba61);
	flex-shrink: 0;
}

.partPill {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	padding: 6px 12px;
	border-radius: 999px;
	border: 1.5px solid var(--color-border);
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 13px;
	font-weight: 600;
	cursor: pointer;
	transition: border-color 0.15s ease, background-color 0.15s ease, box-shadow 0.15s ease;
}

.partComplete {
	border-color: var(--color-success, #2e7d32);
	background: color-mix(in srgb, var(--color-success, #2e7d32) 14%, var(--color-main-background));
	color: var(--color-success, #2e7d32);
}

.partIncomplete {
	border-color: var(--color-border-dark);
	background: var(--color-main-background);
}

.partActive {
	box-shadow: 0 0 0 2px var(--color-primary-element);
}

.partName {
	max-width: 160px;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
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

	.sidebar {
		width: 100%;
		max-height: 40vh;
		border-right: none;
		border-bottom: 1px solid var(--color-border);
	}
}
</style>
