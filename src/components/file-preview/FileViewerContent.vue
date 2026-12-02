<script setup lang="ts">
import { computed, ref } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import ArrowLeftIcon from 'vue-material-design-icons/ArrowLeft.vue'
import DrawPenIcon from 'vue-material-design-icons/DrawPen.vue'
import EyeOffOutlineIcon from 'vue-material-design-icons/EyeOffOutline.vue'
import EyeOutlineIcon from 'vue-material-design-icons/EyeOutline.vue'
import FullscreenIcon from 'vue-material-design-icons/Fullscreen.vue'
import FullscreenExitIcon from 'vue-material-design-icons/FullscreenExit.vue'
import OpenInNewIcon from 'vue-material-design-icons/OpenInNew.vue'
import AnnotatableFilePreview from './AnnotatableFilePreview.vue'
import NightModeSplitButton from '../song-viewer/NightModeSplitButton.vue'
import type { AnnotationEditorContext } from '../../composables/useAnnotationEditor'
import type { SheetAnnotation } from '../../types/annotation'
import type { Bookmark, SongFile } from '../../types/song'
import { formatFileSize, getFileName } from '../../utils/file'
import type { ScoreColorMode } from '../../utils/performance-settings'

const props = withDefaults(defineProps<{
	file: Pick<SongFile, 'id' | 'path'> & { fileSize?: number | null }
	files?: SongFile[]
	filePath: string
	fileName?: string
	isPdf: boolean
	pageOrder?: string | null
	targetPage?: number
	previewKey?: string | number
	annotations?: SheetAnnotation[]
	annotationContext: AnnotationEditorContext
	canWrite?: boolean
	isFullscreen?: boolean
	bookmarks?: Bookmark[]
	activeBookmarkPage?: number
	scoreColorMode?: ScoreColorMode
	scoreBrightness?: number
	scoreSepia?: number
	showPlay?: boolean
	showBookmarks?: boolean
	showModifyPdf?: boolean
	showVersions?: boolean
	showExternal?: boolean
	showBack?: boolean
	backLabel?: string
}>(), {
	files: () => [],
	fileName: undefined,
	pageOrder: undefined,
	targetPage: undefined,
	previewKey: undefined,
	annotations: () => [],
	canWrite: true,
	isFullscreen: false,
	bookmarks: () => [],
	activeBookmarkPage: undefined,
	scoreColorMode: 'normal',
	scoreBrightness: 100,
	scoreSepia: 0,
	showPlay: false,
	showBookmarks: false,
	showModifyPdf: false,
	showVersions: false,
	showExternal: true,
	showBack: false,
	backLabel: undefined,
})

const emit = defineEmits<{
	back: []
	'update:annotations': [annotations: SheetAnnotation[]]
	'update:isEditing': [editing: boolean]
	'select-file': [fileId: string]
	play: []
	'open-external': []
	'modify-pdf': []
	'merge-pdfs': []
	'open-versions': []
	'toggle-night-mode': []
	'update:scoreColorMode': [mode: ScoreColorMode]
	'update:scoreBrightness': [brightness: number]
	'update:scoreSepia': [sepia: number]
	'toggle-fullscreen': []
	'jump-to-bookmark': [pageNum: number]
	'edit-bookmarks': []
}>()

const previewRef = ref<InstanceType<typeof AnnotatableFilePreview> | null>(null)
const isEditingAnnotations = ref(false)

function onEditingChange(editing: boolean) {
	isEditingAnnotations.value = editing
	emit('update:isEditing', editing)
}

const currentPage = computed(() => previewRef.value?.currentPage ?? 1)
const displayTitle = computed(() => props.fileName || getFileName(props.file.path))
const displaySize = computed(() => {
	const bytes = props.file.fileSize ?? previewRef.value?.fileSizeBytes ?? 0
	return bytes > 0 ? formatFileSize(bytes) : ''
})
const showAnnotationsState = computed(() => previewRef.value?.showAnnotationsState ?? true)

function exitEditMode() {
	previewRef.value?.exitEditMode()
}

defineExpose({
	currentPage,
	exitEditMode,
})
</script>

<template>
	<div :class="$style.content">
		<header :class="$style.header" data-test="file-viewer-header">
			<div :class="$style.headerLeft">
				<NcButton
					v-if="showBack"
					variant="tertiary"
					:title="backLabel || t('sheetmusic', 'Close preview')"
					:aria-label="backLabel || t('sheetmusic', 'Close preview')"
					data-test="file-viewer-back-button"
					@click="emit('back')">
					<template #icon><ArrowLeftIcon :size="20" /></template>
				</NcButton>
				<strong :class="$style.fileTitle">{{ displayTitle }}</strong>
				<span v-if="displaySize" :class="$style.metaPill">{{ displaySize }}</span>
				<span v-if="isPdf && (previewRef?.totalPages ?? 1) > 1" :class="$style.metaPill">
					{{ t('sheetmusic', 'Page {current} of {total}', { current: previewRef?.currentPage ?? 1, total: previewRef?.totalPages ?? 1 }) }}
				</span>
			</div>

			<div :class="$style.headerRight">
				<slot name="toolbarActions" />

				<template v-if="isPdf">
					<NcButton
						:variant="showAnnotationsState ? 'primary' : 'tertiary'"
						:title="t('sheetmusic', 'Toggle annotations')"
						:aria-label="t('sheetmusic', 'Toggle annotations')"
						data-test="toggle-annotations-button"
						@click="previewRef?.toggleAnnotations()">
						<template #icon>
							<EyeOutlineIcon v-if="showAnnotationsState" :size="20" />
							<EyeOffOutlineIcon v-else :size="20" />
						</template>
					</NcButton>

					<NcButton
						v-if="canWrite"
						:variant="isEditingAnnotations ? 'primary' : 'secondary'"
						:title="t('sheetmusic', 'Annotate')"
						:aria-label="t('sheetmusic', 'Annotate')"
						data-test="edit-annotations-button"
						@click="previewRef?.toggleEditMode()">
						<template #icon><DrawPenIcon :size="18" /></template>
						{{ isEditingAnnotations ? t('sheetmusic', 'Done') : t('sheetmusic', 'Annotate') }}
					</NcButton>

					<NightModeSplitButton
						:score-color-mode="scoreColorMode"
						:score-brightness="scoreBrightness"
						:score-sepia="scoreSepia"
						@toggle-night-mode="emit('toggle-night-mode')"
						@update:score-color-mode="emit('update:scoreColorMode', $event)"
						@update:score-brightness="emit('update:scoreBrightness', $event)"
						@update:score-sepia="emit('update:scoreSepia', $event)" />
				</template>

				<NcButton
					v-if="showExternal"
					variant="tertiary"
					:title="t('sheetmusic', 'Open in new tab / download')"
					:aria-label="t('sheetmusic', 'Open in new tab / download')"
					@click="emit('open-external')">
					<template #icon><OpenInNewIcon :size="20" /></template>
				</NcButton>

				<NcButton
					variant="tertiary"
					:title="isFullscreen ? t('sheetmusic', 'Exit fullscreen') : t('sheetmusic', 'Fullscreen')"
					:aria-label="isFullscreen ? t('sheetmusic', 'Exit fullscreen') : t('sheetmusic', 'Fullscreen')"
					@click="emit('toggle-fullscreen')">
					<template #icon>
						<FullscreenExitIcon v-if="isFullscreen" :size="20" />
						<FullscreenIcon v-else :size="20" />
					</template>
				</NcButton>
			</div>
		</header>

		<AnnotatableFilePreview
			v-if="filePath"
			ref="previewRef"
			:preview-key="previewKey"
			:file-path="filePath"
			:file-name="fileName"
			:page-order="pageOrder"
			:target-page="targetPage"
			:show-external-button="false"
			:annotations="annotations"
			:annotation-context="annotationContext"
			:can-annotate="isPdf && canWrite !== false"
			:bookmarks="bookmarks"
			:score-color-mode="scoreColorMode"
			:score-brightness="scoreBrightness"
			:score-sepia="scoreSepia"
			@update:annotations="emit('update:annotations', $event)"
			@update:is-editing="onEditingChange" />
		<slot v-else name="missingFile" />
	</div>
</template>

<style module>
.content {
	display: flex;
	flex-direction: column;
	width: 100%;
	height: 100%;
	flex: 1;
	min-height: 0;
	overflow: hidden;
}

.header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
	padding: 6px 10px;
	border-bottom: 1px solid var(--color-border);
	background: var(--color-main-background);
	flex-shrink: 0;
}

.headerLeft {
	display: flex;
	align-items: center;
	gap: 8px;
	min-width: 0;
	flex: 1;
}

.fileTitle {
	font-size: 0.95rem;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.metaPill {
	font-size: 0.75rem;
	padding: 2px 8px;
	border-radius: 999px;
	background: var(--color-background-hover);
	color: var(--color-text-maxcontrast);
	white-space: nowrap;
}

.headerRight {
	display: flex;
	align-items: center;
	gap: 6px;
	flex-shrink: 0;
}
</style>
