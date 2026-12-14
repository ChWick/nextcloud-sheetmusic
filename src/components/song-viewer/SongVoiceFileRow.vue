<script setup lang="ts">
import { computed, type Component } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcActionButton from '@nextcloud/vue/components/NcActionButton'
import NcActions from '@nextcloud/vue/components/NcActions'
import NcActionSeparator from '@nextcloud/vue/components/NcActionSeparator'
import NcButton from '@nextcloud/vue/components/NcButton'
import ArrowRightBoldBoxOutlineIcon from 'vue-material-design-icons/ArrowRightBoldBoxOutline.vue'
import BookmarkOutlineIcon from 'vue-material-design-icons/BookmarkOutline.vue'
import CheckIcon from 'vue-material-design-icons/Check.vue'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import DeleteOutlineIcon from 'vue-material-design-icons/DeleteOutline.vue'
import EyeOutlineIcon from 'vue-material-design-icons/EyeOutline.vue'
import FileDocumentEditOutlineIcon from 'vue-material-design-icons/FileDocumentEditOutline.vue'
import FileDocumentOutlineIcon from 'vue-material-design-icons/FileDocumentOutline.vue'
import FileExcelBoxIcon from 'vue-material-design-icons/FileExcelBox.vue'
import FileImageOutlineIcon from 'vue-material-design-icons/FileImageOutline.vue'
import FileMusicOutlineIcon from 'vue-material-design-icons/FileMusicOutline.vue'
import FileOutlineIcon from 'vue-material-design-icons/FileOutline.vue'
import FilePdfBoxIcon from 'vue-material-design-icons/FilePdfBox.vue'
import FileWordBoxIcon from 'vue-material-design-icons/FileWordBox.vue'
import MusicClefTrebleIcon from 'vue-material-design-icons/MusicClefTreble.vue'
import PauseIcon from 'vue-material-design-icons/Pause.vue'
import PencilOutlineIcon from 'vue-material-design-icons/PencilOutline.vue'
import PianoIcon from 'vue-material-design-icons/Piano.vue'
import PlayIcon from 'vue-material-design-icons/Play.vue'
import SchoolOutlineIcon from 'vue-material-design-icons/SchoolOutline.vue'
import ViewportPopover from '../ViewportPopover.vue'
import { formatFileVoicesLabel } from '../../composables/useActiveVoicePreference'
import type { Bookmark, SongFile, Voice } from '../../types/song'
import { formatBookmarkPageBadge, resolveBookmarkForFile } from '../../utils/bookmarks'
import {
	getFileName,
	isImageFile,
	isMidiFile,
	isPdfFile,
	isPlaybackFile,
	isScorePlayableFile,
} from '../../utils/file'

const props = defineProps<{
	file: SongFile
	groupKey: string
	libraryId: number
	bookmarks: Bookmark[]
	scoreFilesCount: number
	catalogVoices: Voice[]
	selected: boolean
	isRenaming: boolean
	renameDraft: string
	renameExt: string
	isPlayingThisFile: boolean
	canWrite: boolean
	isSaving: boolean
	isBookmarksOpen: boolean
}>()

const emit = defineEmits<{
	'select': []
	'update:renameDraft': [value: string]
	'commit-rename': []
	'cancel-rename': []
	'play-score': [pageNum?: number]
	'practice-score': []
	'play-audio': []
	'preview-file': []
	'open-bookmarks': []
	'update:bookmarksOpen': [open: boolean]
	'modify-pdf': []
	'convert-image-to-pdf': []
	'assign-voices': []
	'start-rename': []
	'move-file': []
	'delete-file': []
	'edit-bookmarks': []
}>()

function getFileTypeIcon(path: string): Component {
	const lower = path.toLowerCase()
	if (isPdfFile(path)) return FilePdfBoxIcon
	if (isMidiFile(path)) return PianoIcon
	if (/\.(mp3|wav|flac|ogg|m4a|aac|opus)$/i.test(lower)) return FileMusicOutlineIcon
	if (/\.(png|jpe?g|webp|gif|svg|bmp|tiff?)$/i.test(lower)) return FileImageOutlineIcon
	if (/\.docx?$/i.test(lower)) return FileWordBoxIcon
	if (/\.xlsx?$/i.test(lower)) return FileExcelBoxIcon
	if (/\.(txt|md|cho|chopro|crd|pro|abc|xml|musicxml|mxml|mxl|mscz|mscx|gp|gp3|gp4|gp5|gpx|gtp|ptb)$/i.test(lower)) return FileDocumentOutlineIcon
	return FileOutlineIcon
}

const resolvedBookmarks = computed(() =>
	props.bookmarks.map((bm) => ({
		bookmark: bm,
		resolved: resolveBookmarkForFile(bm, props.file.id, props.scoreFilesCount),
	})),
)
</script>

<template>
	<div
		:class="[$style.fileRow, selected && $style.fileRowSelected]"
		@click="emit('select')">
		<div :class="$style.fileMain">
			<template v-if="isRenaming">
				<input
					:value="renameDraft"
					type="text"
					:class="$style.renameInput"
					@click.stop
					@input="emit('update:renameDraft', ($event.target as HTMLInputElement).value)"
					@keydown.enter.prevent="emit('commit-rename')"
					@keydown.esc.prevent="emit('cancel-rename')">
				<span v-if="renameExt" :class="$style.metaHint">{{ renameExt }}</span>
				<button type="button" :class="$style.iconMiniBtn" @click.stop="emit('commit-rename')">
					<CheckIcon :size="16" />
				</button>
				<button type="button" :class="$style.iconMiniBtn" @click.stop="emit('cancel-rename')">
					<CloseIcon :size="16" />
				</button>
			</template>
			<template v-else>
				<component :is="getFileTypeIcon(file.path)" :size="18" :class="$style.fileTypeIcon" aria-hidden="true" />
				<span :class="$style.fileName">{{ getFileName(file.path) }}</span>
				<span v-if="file.pageCount && file.pageCount > 0" :class="$style.metaHint">{{ file.pageCount }} p.</span>
				<span v-if="(file.voiceIds?.length ?? 0) > 1" :class="$style.multiVoiceHint">
					{{ formatFileVoicesLabel(file, catalogVoices) }}
				</span>
				<span
					v-if="file.provenance?.edition"
					:class="$style.provenanceBadge"
					:title="file.provenance.editor ? `${file.provenance.edition} (${file.provenance.editor})` : file.provenance.edition"
					:data-test="`file-edition-badge-${file.id}`">
					{{ file.provenance.edition }}
				</span>
				<span
					v-if="file.provenance?.license"
					:class="$style.licenseBadge"
					:data-test="`file-license-badge-${file.id}`">
					{{ file.provenance.license }}
				</span>
			</template>
		</div>

		<div :class="$style.fileActions" @click.stop>
			<button
				v-if="isScorePlayableFile(file)"
				type="button"
				:class="$style.iconMiniBtn"
				:title="t('sheetmusic', 'Open in ScorePlayer')"
				:aria-label="t('sheetmusic', 'Open in ScorePlayer')"
				:data-test="`play-score-file-${file.id}`"
				@click="emit('play-score')">
				<PlayIcon :size="16" />
			</button>
			<NcButton
				v-else-if="isPlaybackFile(file)"
				size="small"
				variant="secondary"
				:data-test="`play-audio-file-${file.id}`"
				@click="emit('play-audio')">
				<template #icon>
					<PauseIcon v-if="isPlayingThisFile" :size="16" />
					<PlayIcon v-else :size="16" />
				</template>
				{{ isPlayingThisFile ? t('sheetmusic', 'Pause') : t('sheetmusic', 'Preview') }}
			</NcButton>
			<NcButton
				v-else
				size="small"
				variant="tertiary"
				@click="emit('preview-file')">
				<template #icon><EyeOutlineIcon :size="16" /></template>
			</NcButton>

			<button
				v-if="isScorePlayableFile(file) && libraryId > 0"
				type="button"
				:class="$style.iconMiniBtn"
				:title="t('sheetmusic', 'Practice this score')"
				:aria-label="t('sheetmusic', 'Practice this score')"
				:data-test="`practice-score-file-${file.id}`"
				@click="emit('practice-score')">
				<SchoolOutlineIcon :size="16" />
			</button>

			<NcActions
				v-if="canWrite || (isPdfFile(file.path) && bookmarks.length > 0)"
				:aria-label="t('sheetmusic', 'More file actions')"
				:data-test="`file-actions-menu-${file.id}`">
				<NcActionButton
					v-if="isPdfFile(file.path) && (bookmarks.length > 0 || canWrite)"
					:close-after-click="true"
					:data-test="`bookmarks-menu-file-${file.id}`"
					@click="emit('open-bookmarks')">
					<template #icon><BookmarkOutlineIcon :size="20" /></template>
					{{ t('sheetmusic', 'Bookmarks') }}
				</NcActionButton>

				<NcActionButton
					v-if="canWrite && isPdfFile(file.path)"
					:close-after-click="true"
					:data-test="`modify-pdf-file-${file.id}`"
					@click="emit('modify-pdf')">
					<template #icon><FileDocumentEditOutlineIcon :size="20" /></template>
					{{ t('sheetmusic', 'Modify / Enhance PDF') }}
				</NcActionButton>

				<NcActionButton
					v-if="canWrite && isImageFile(file.path)"
					:close-after-click="true"
					:disabled="isSaving"
					:data-test="`convert-image-to-pdf-${file.id}`"
					@click="emit('convert-image-to-pdf')">
					<template #icon><FilePdfBoxIcon :size="20" /></template>
					{{ t('sheetmusic', 'Convert to PDF') }}
				</NcActionButton>

				<NcActionButton
					v-if="canWrite"
					:close-after-click="true"
					:data-test="`assign-voice-btn-${file.id}`"
					@click="emit('assign-voices')">
					<template #icon><MusicClefTrebleIcon :size="20" /></template>
					{{ t('sheetmusic', 'Assign voices ({voices})', { voices: formatFileVoicesLabel(file, catalogVoices) }) }}
				</NcActionButton>

				<NcActionButton
					v-if="canWrite"
					:close-after-click="true"
					@click="emit('start-rename')">
					<template #icon><PencilOutlineIcon :size="20" /></template>
					{{ t('sheetmusic', 'Rename short filename') }}
				</NcActionButton>

				<NcActionButton
					v-if="canWrite"
					:close-after-click="true"
					:data-test="`move-file-btn-${file.id}`"
					@click="emit('move-file')">
					<template #icon><ArrowRightBoldBoxOutlineIcon :size="20" /></template>
					{{ t('sheetmusic', 'Move to another song…') }}
				</NcActionButton>

				<NcActionSeparator v-if="canWrite" />

				<NcActionButton
					v-if="canWrite"
					:close-after-click="true"
					:data-test="`delete-file-btn-${file.id}`"
					@click="emit('delete-file')">
					<template #icon><DeleteOutlineIcon :size="20" /></template>
					{{ t('sheetmusic', 'Delete file') }}
				</NcActionButton>
			</NcActions>

			<ViewportPopover
				v-if="isPdfFile(file.path) && (bookmarks.length > 0 || canWrite)"
				:open="isBookmarksOpen"
				:pane-class="$style.popoverPane"
				:pane-test-id="`bookmarks-popover-file-${file.id}`"
				@update:open="emit('update:bookmarksOpen', $event)">
				<div :class="$style.popoverSectionTitle">{{ t('sheetmusic', 'Bookmarks') }}</div>
				<template v-if="bookmarks.length > 0">
					<button
						v-for="({ bookmark: bm, resolved }, bIdx) in resolvedBookmarks"
						:key="bm.id ?? bIdx"
						type="button"
						:class="$style.popoverOption"
						:data-test="`jump-bookmark-file-${file.id}-${bm.id ?? bIdx}`"
						@click="emit('update:bookmarksOpen', false); emit('play-score', resolved.pageNum)">
						<span>{{ bm.name }}</span>
						<span :class="$style.metaHint">{{ formatBookmarkPageBadge(resolved) }}</span>
					</button>
				</template>
				<div v-else :class="$style.emptyHint">{{ t('sheetmusic', 'No bookmarks yet.') }}</div>
				<button
					v-if="canWrite"
					type="button"
					:class="$style.popoverOption"
					:data-test="`edit-bookmarks-file-${file.id}`"
					@click="emit('update:bookmarksOpen', false); emit('edit-bookmarks')">
					<span>{{ t('sheetmusic', 'Edit bookmarks…') }}</span>
					<PencilOutlineIcon :size="14" />
				</button>
			</ViewportPopover>
		</div>
	</div>
</template>

<style module>
.fileRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
	padding: 7px 10px;
	border: 1px solid var(--color-border);
	border-radius: 6px;
	background: var(--color-background-hover);
	cursor: pointer;
	transition: border-color 0.15s ease, background-color 0.15s ease;
}

.fileRow:hover {
	border-color: var(--color-primary-element);
}

.fileRowSelected {
	border-color: var(--color-primary-element, #0082c9);
	background: var(--color-primary-element-light);
}

.fileMain {
	display: flex;
	align-items: center;
	gap: 8px;
	min-width: 0;
	flex: 1;
}

.fileName {
	font-size: 0.9rem;
	font-weight: 500;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.fileTypeIcon {
	flex-shrink: 0;
	color: var(--color-text-maxcontrast);
	display: inline-flex;
	align-items: center;
}

.metaHint,
.multiVoiceHint {
	font-size: 0.75rem;
	color: var(--color-text-maxcontrast);
	white-space: nowrap;
}

.fileActions {
	display: flex;
	align-items: center;
	gap: 6px;
	min-width: 0;
	max-width: 100%;
	flex-wrap: wrap;
}

button[type='button'].iconMiniBtn {
	width: 28px;
	height: 28px;
	min-height: 28px;
	margin: 0;
	padding: 0;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	border: 1px solid var(--color-border);
	border-radius: 6px;
	background: var(--color-main-background);
	color: var(--color-main-text);
	cursor: pointer;
}

button[type='button'].iconMiniBtn:hover {
	background: var(--color-background-hover);
}

.renameInput {
	flex: 1;
	height: 28px;
	padding: 0 8px;
	border: 1px solid var(--color-primary-element, #0082c9);
	border-radius: 6px;
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.86rem;
}

.popoverPane {
	width: 240px;
	padding: 10px;
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.popoverSectionTitle {
	font-size: 0.74rem;
	font-weight: 700;
	text-transform: uppercase;
	color: var(--color-text-maxcontrast);
}

button[type='button'].popoverOption {
	width: 100%;
	min-height: 28px;
	margin: 0;
	padding: 4px 6px;
	display: flex;
	align-items: center;
	justify-content: space-between;
	border: none;
	border-radius: 4px;
	background: transparent;
	color: var(--color-main-text);
	font-size: 0.84rem;
	cursor: pointer;
}

button[type='button'].popoverOption:hover {
	background: var(--color-background-hover);
}

.emptyHint {
	font-size: 0.82rem;
	color: var(--color-text-maxcontrast);
}

.provenanceBadge,
.licenseBadge {
	font-size: 0.72rem;
	padding: 1px 7px;
	border-radius: 999px;
	white-space: nowrap;
	max-width: 180px;
	overflow: hidden;
	text-overflow: ellipsis;
}

.provenanceBadge {
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
}

.licenseBadge {
	background: var(--color-success);
	color: var(--color-success-text, var(--color-main-text));
}

@media (max-width: 640px) {
	.fileRow {
		flex-direction: column;
		align-items: stretch;
	}

	.fileActions {
		justify-content: flex-end;
	}
}
</style>
