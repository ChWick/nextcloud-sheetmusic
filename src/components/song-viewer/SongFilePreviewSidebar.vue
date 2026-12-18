<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcActionButton from '@nextcloud/vue/components/NcActionButton'
import NcActions from '@nextcloud/vue/components/NcActions'
import NcAppSidebar from '@nextcloud/vue/components/NcAppSidebar'
import NcAppSidebarTab from '@nextcloud/vue/components/NcAppSidebarTab'
import NcButton from '@nextcloud/vue/components/NcButton'
import BookmarkOutlineIcon from 'vue-material-design-icons/BookmarkOutline.vue'
import ChevronLeftIcon from 'vue-material-design-icons/ChevronLeft.vue'
import ChevronRightIcon from 'vue-material-design-icons/ChevronRight.vue'
import OpenInNewIcon from 'vue-material-design-icons/OpenInNew.vue'
import type { Bookmark, Song, SongFile } from '../../types/song'
import { formatBookmarkPageBadge, type ResolvedBookmarkPage } from '../../utils/bookmarks'
import { getFileName, isPdfFile } from '../../utils/file'
import FilePreviewer from '../FilePreviewer.vue'

const props = withDefaults(defineProps<{
	open?: boolean
	file?: SongFile | null
	fileUrl: string
	song?: Song | null
	files?: SongFile[]
	libraryId?: number
	bookmarks?: Array<{ bookmark: Bookmark; resolved: ResolvedBookmarkPage }>
	canWrite?: boolean
	isAudio?: boolean
	title?: string
	subname?: string
	fileId?: number
	targetPage?: number
	showOpenSong?: boolean
	showTabs?: boolean
	annotationContext?: Record<string, unknown>
}>(), {
	open: false,
	file: null,
	song: null,
	files: () => [],
	libraryId: undefined,
	bookmarks: () => [],
	canWrite: false,
	isAudio: false,
	title: undefined,
	subname: undefined,
	fileId: undefined,
	targetPage: undefined,
	showOpenSong: false,
	showTabs: false,
	annotationContext: undefined,
})

const isOpen = computed(() => Boolean(props.open || (props.file && props.song) || (props.fileUrl && (props.title || props.fileId))))
const hasFile = computed(() => Boolean(props.file || props.fileUrl))
const resolvedTitle = computed(() => props.title ?? (props.file ? getFileName(props.file.path) : (props.song?.title ?? '')))
const resolvedFileName = computed(() => (props.file ? getFileName(props.file.path) : (props.title || undefined)))
const showBookmarks = computed(() => props.bookmarks.length > 0 && isPdfFile(resolvedFileName.value || props.fileUrl))
const resolvedSubname = computed(() => props.subname ?? (props.file ? (props.song?.title ?? '') : ''))
const resolvedFileId = computed(() => props.fileId ?? props.file?.id ?? 0)
const resolvedAnnotationContext = computed(() => props.annotationContext ?? (props.file && props.song
	? {
		libraryId: props.libraryId,
		songId: props.song.id,
		fileId: Number(props.file.fileId ?? props.file.id),
	}
	: undefined))

const emit = defineEmits<{
	close: []
	selectFile: [file: SongFile]
	openSong: []
}>()

const DEFAULT_SIDEBAR_WIDTH = 460
const MIN_SIDEBAR_WIDTH = 280
const NARROW_VIEWPORT_BREAKPOINT = 900
const NARROW_MAX_SIDEBAR_WIDTH = 540

const previewerRef = ref<InstanceType<typeof FilePreviewer> | null>(null)
const activeTab = ref('preview')
const sidebarWidth = ref<number | null>(null)
let cleanupResize: (() => void) | null = null

watch(() => [props.song?.id, props.showTabs], () => {
	activeTab.value = 'preview'
})

function startResize(event: PointerEvent) {
	if (event.button !== 0 && event.pointerType === 'mouse') return
	if (typeof window === 'undefined') return
	event.preventDefault()
	cleanupResize?.()
	const startX = event.clientX
	const shell = (event.currentTarget as HTMLElement | null)?.parentElement
	const startWidth = shell ? shell.getBoundingClientRect().width : DEFAULT_SIDEBAR_WIDTH

	const onMove = (moveEvt: PointerEvent) => {
		const delta = startX - moveEvt.clientX
		const maxW = window.innerWidth <= NARROW_VIEWPORT_BREAKPOINT
			? Math.max(MIN_SIDEBAR_WIDTH, Math.min(NARROW_MAX_SIDEBAR_WIDTH, window.innerWidth))
			: Math.max(320, Math.round(window.innerWidth * 0.75))
		sidebarWidth.value = Math.max(MIN_SIDEBAR_WIDTH, Math.min(maxW, Math.round(startWidth + delta)))
	}
	const onUp = () => {
		window.removeEventListener('pointermove', onMove)
		window.removeEventListener('pointerup', onUp)
		window.removeEventListener('pointercancel', onUp)
		cleanupResize = null
	}
	cleanupResize = onUp
	window.addEventListener('pointermove', onMove)
	window.addEventListener('pointerup', onUp)
	window.addEventListener('pointercancel', onUp)
}

onUnmounted(() => {
	cleanupResize?.()
})

defineExpose({
	currentPage: computed(() => previewerRef.value?.currentPage ?? 1),
	totalPages: computed(() => previewerRef.value?.totalPages ?? 1),
	goToPage: (page: number) => previewerRef.value?.goToPage(page),
})
</script>

<template>
	<div
		v-if="isOpen"
		:class="$style.previewSidebarShell"
		:style="sidebarWidth ? { flexBasis: `${sidebarWidth}px`, width: `${sidebarWidth}px` } : undefined">
		<div
			:class="$style.resizeHandle"
			:title="t('sheetmusic', 'Drag to resize preview width')"
			data-test="song-file-preview-resize"
			@pointerdown="startResize" />
		<NcAppSidebar
			v-model:active="activeTab"
			:name="resolvedTitle"
			:subname="resolvedSubname"
			data-test="song-file-preview-sidebar"
			@close="emit('close')">
			<component
				:is="showTabs ? NcAppSidebarTab : 'div'"
				v-bind="showTabs
					? { id: 'preview', name: t('sheetmusic', 'Preview'), order: 1, icon: 'icon-view' }
					: { class: $style.previewDirectWrap }">
				<div :class="$style.previewSidebarBody">
				<div v-if="files.length > 1 || (showOpenSong && song)" :class="$style.fileSwitcherBar" data-test="preview-file-switcher">
					<NcActions
						v-if="files.length > 1"
						:force-name="true"
						:primary="false"
						:menu-name="resolvedTitle || t('sheetmusic', 'Switch file')"
						:aria-label="t('sheetmusic', 'Switch preview file')">
						<NcActionButton
							v-for="f in files"
							:key="f.id"
							:close-after-click="true"
							@click="emit('selectFile', f)">
							{{ getFileName(f.path) }}
						</NcActionButton>
					</NcActions>
					<NcButton
						v-if="showOpenSong && song"
						size="small"
						variant="tertiary"
						:class="$style.openSongBtn"
						:title="t('sheetmusic', 'Open full song view')"
						data-test="preview-open-song-btn"
						@click="emit('openSong')">
						<template #icon>
							<OpenInNewIcon :size="16" />
						</template>
						{{ t('sheetmusic', 'Open song') }}
					</NcButton>
				</div>
				<div v-if="!hasFile" :class="$style.emptyFilesNotice" data-test="preview-no-files">
					{{ t('sheetmusic', 'No files attached to this song.') }}
				</div>
				<slot v-else-if="isAudio && $slots.audioPlayer" name="audioPlayer" />
				<template v-else>
					<div :class="$style.previewSidebarStage">
						<FilePreviewer
							ref="previewerRef"
							:file-id="resolvedFileId"
							:file-path="fileUrl"
							:file-name="resolvedFileName"
							:target-page="targetPage"
							:page-order="file?.pageOrder"
							:hide-toolbar="true"
							initial-page-layout="continuous"
							initial-zoom-mode="fit-width"
							:annotation-context="resolvedAnnotationContext"
							:can-write="canWrite" />
					</div>
					<div
						v-if="(previewerRef?.totalPages ?? 1) > 1 || showBookmarks"
						:class="$style.previewSidebarBar"
						data-test="song-file-preview-bar">
						<div v-if="(previewerRef?.totalPages ?? 1) > 1" :class="$style.previewPageNav">
							<NcButton
								size="small"
								variant="tertiary"
								:disabled="(previewerRef?.currentPage ?? 1) <= 1"
								:aria-label="t('sheetmusic', 'Previous page')"
								@click="previewerRef?.prevPage()">
								<template #icon><ChevronLeftIcon :size="18" /></template>
							</NcButton>
							<span :class="$style.previewPageCount">
								{{ previewerRef?.currentPage ?? 1 }} / {{ previewerRef?.totalPages ?? 1 }}
							</span>
							<NcButton
								size="small"
								variant="tertiary"
								:disabled="(previewerRef?.currentPage ?? 1) >= (previewerRef?.totalPages ?? 1)"
								:aria-label="t('sheetmusic', 'Next page')"
								@click="previewerRef?.nextPage()">
								<template #icon><ChevronRightIcon :size="18" /></template>
							</NcButton>
						</div>
						<NcActions
							v-if="showBookmarks"
							:force-menu="true"
							:menu-name="t('sheetmusic', 'Bookmarks')"
							:aria-label="t('sheetmusic', 'Jump to bookmark')"
							data-test="song-file-preview-bookmarks">
							<template #icon>
								<BookmarkOutlineIcon :size="18" />
							</template>
							<NcActionButton
								v-for="({ bookmark: bm, resolved }, idx) in bookmarks"
								:key="bm.id ?? idx"
								:close-after-click="true"
								@click="previewerRef?.goToPage(resolved.pageNum)">
								{{ bm.name }} ({{ formatBookmarkPageBadge(resolved) }})
							</NcActionButton>
						</NcActions>
					</div>
				</template>
				</div>
			</component>
			<slot v-if="showTabs" name="tabs" />
		</NcAppSidebar>
	</div>
</template>

<style module>
.previewSidebarShell {
	flex: 0 0 min(460px, 45vw);
	width: min(460px, 45vw);
	align-self: stretch;
	height: 100%;
	max-height: 100%;
	min-height: 0;
	overflow: hidden;
	display: flex;
	box-sizing: border-box;
	border-left: 1px solid var(--color-border);
	background: var(--color-main-background);
}

.resizeHandle {
	width: 6px;
	flex-shrink: 0;
	cursor: ew-resize;
	touch-action: none;
	background: transparent;
	transition: background-color 0.15s ease;
}

.resizeHandle:hover {
	background: color-mix(in srgb, var(--color-primary-element, #0082c9) 35%, transparent);
}

div.previewSidebarShell :global(.app-sidebar) {
	flex: 1 1 0;
	min-width: 0;
	width: auto;
	margin-inline-end: 0;
	position: relative;
	height: 100%;
	max-height: 100%;
	overflow: hidden;
	display: flex;
	flex-direction: column;
}

.previewSidebarShell :global(.app-sidebar-header) {
	flex: 0 0 auto;
}

.previewSidebarShell :global(.app-sidebar-tabs) {
	flex: 1 1 0;
	min-height: 0;
	overflow: hidden;
	display: flex;
	flex-direction: column;
}

.previewSidebarShell :global(.app-sidebar-tabs__content),
.previewSidebarShell :global(.app-sidebar__content) {
	flex: 1 1 0;
	min-height: 0;
	height: auto;
	overflow: hidden;
	display: flex;
	flex-direction: column;
}

.previewDirectWrap {
	flex: 1 1 0;
	min-height: 0;
	display: flex;
	flex-direction: column;
}

.previewSidebarShell :global(.app-sidebar__tab--active) {
	flex: 1 1 0;
	min-height: 0;
	display: flex;
	flex-direction: column;
	overflow: hidden;
}

@media (max-width: 900px) {
	.previewSidebarShell {
		position: fixed;
		top: var(--header-height, 50px);
		right: 0;
		bottom: 0;
		width: min(460px, 100vw);
		height: calc(100vh - var(--header-height, 50px));
		max-height: calc(100vh - var(--header-height, 50px));
		z-index: 1000;
		max-width: min(540px, 100vw);
		box-shadow: -4px 0 20px rgba(0, 0, 0, 0.16);
	}
}

@media (max-width: 768px) {
	.previewSidebarShell {
		left: 0;
		width: 100vw !important;
		max-width: 100vw;
		flex-basis: 100vw !important;
	}

	.resizeHandle {
		display: none;
	}
}

.fileSwitcherBar {
	display: flex;
	align-items: center;
	gap: 8px;
	padding-bottom: 6px;
	border-bottom: 1px solid var(--color-border);
	flex-shrink: 0;
}

.openSongBtn {
	margin-left: auto;
}

.emptyFilesNotice {
	flex: 1 1 0;
	display: flex;
	align-items: center;
	justify-content: center;
	text-align: center;
	padding: 24px 16px;
	color: var(--color-text-maxcontrast);
	font-size: 0.92rem;
}

.previewSidebarBody {
	flex: 1 1 0;
	min-height: 0;
	height: 100%;
	overflow: hidden;
	display: flex;
	flex-direction: column;
	gap: 8px;
	padding: 8px;
}

.previewSidebarStage {
	flex: 1 1 0;
	min-height: 0;
	overflow: auto;
}

.previewSidebarBar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	flex-wrap: wrap;
	padding-top: 8px;
	border-top: 1px solid var(--color-border);
	flex-shrink: 0;
}

.previewPageNav {
	display: inline-flex;
	align-items: center;
	gap: 4px;
}

.previewPageCount {
	font-size: 0.82rem;
	font-variant-numeric: tabular-nums;
	color: var(--color-text-maxcontrast);
	min-width: 44px;
	text-align: center;
}
</style>
