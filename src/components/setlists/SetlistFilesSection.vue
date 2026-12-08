<template>
	<div :class="$style.section">
		<div :class="$style.header">
			<div :class="$style.titleRow">
				<PaperclipIcon :size="16" :class="$style.headerIcon" />
				<span :class="$style.title">{{ t('sheetmusic', 'Supplemental Files / Notes') }}</span>
				<span v-if="files.length > 0" :class="$style.count">({{ files.length }})</span>
			</div>
			<div v-if="canWrite !== false" :class="$style.uploadActions">
				<SongFileAddActions
					:disabled="isUploading"
					accept=".pdf,.docx,.xlsx"
					:allowed-extensions="ALLOWED_EXTENSIONS"
					:upload-label="isUploading ? t('sheetmusic', 'Uploading…') : t('sheetmusic', 'Upload File')"
					:nextcloud-label="t('sheetmusic', 'Choose from Nextcloud')"
					@upload="emit('upload', $event)"
					@attach-nextcloud="$event.files[0] && emit('attach', { sourcePath: $event.files[0].path, action: $event.action })" />
			</div>
		</div>

		<p v-if="uploadError" :class="$style.error" role="alert">
			{{ uploadError }}
		</p>

		<div v-if="files.length > 0" :class="$style.fileList">
			<div
				v-for="file in files"
				:key="file.id"
				:class="$style.fileChip">
				<button
					type="button"
					:class="$style.filePreviewBtn"
					:title="t('sheetmusic', 'Preview {name}', { name: file.filename })"
					@click="emit('preview', file)">
					<FileDocumentOutlineIcon :size="16" :class="$style.fileIcon" />
					<span :class="$style.fileName">{{ file.filename }}</span>
					<span v-if="file.fileSize > 0" :class="$style.fileSize">{{ formatFileSize(file.fileSize) }}</span>
				</button>
				<button
					v-if="canWrite !== false"
					type="button"
					:class="$style.deleteBtn"
					:aria-label="t('sheetmusic', 'Remove {name}', { name: file.filename })"
					:title="t('sheetmusic', 'Remove')"
					@click="emit('remove', file.id)">
					<CloseIcon :size="14" />
				</button>
			</div>
		</div>
	</div>
</template>

<script setup lang="ts">
import { translate as t } from '@nextcloud/l10n'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import FileDocumentOutlineIcon from 'vue-material-design-icons/FileDocumentOutline.vue'
import PaperclipIcon from 'vue-material-design-icons/Paperclip.vue'
import SongFileAddActions from '../song-viewer/SongFileAddActions.vue'
import type { SetlistFile } from '../../types/song'
import { formatFileSize } from '../../utils/file'

const ALLOWED_EXTENSIONS = ['.pdf', '.docx', '.xlsx']

withDefaults(
	defineProps<{
		files: SetlistFile[]
		canWrite?: boolean
		isUploading?: boolean
		uploadError?: string
	}>(),
	{
		canWrite: true,
		isUploading: false,
		uploadError: '',
	},
)

const emit = defineEmits<{
	upload: [files: File[]]
	attach: [payload: { sourcePath: string; action: 'copy' | 'move' }]
	preview: [file: SetlistFile]
	remove: [fileId: number]
}>()
</script>

<style module>
.section {
	container-type: inline-size;
	display: flex;
	flex-direction: column;
	gap: 8px;
	padding: 8px 12px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large);
	background-color: var(--color-background-hover);
}

.header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
}

.titleRow {
	display: flex;
	align-items: center;
	gap: 6px;
	min-width: 0;
	flex: 1 1 auto;
	font-size: 0.9rem;
	font-weight: 600;
	color: var(--color-main-text);
}

.headerIcon {
	flex-shrink: 0;
	color: var(--color-text-maxcontrast);
}

.title {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.count {
	flex-shrink: 0;
	color: var(--color-text-maxcontrast);
	font-weight: 400;
}

.uploadActions {
	display: flex;
	align-items: center;
	flex-shrink: 0;
	gap: 8px;
}

.hiddenInput {
	display: none;
}

.error {
	margin: 0;
	font-size: 0.85rem;
	color: var(--color-error-text);
}

.fileList {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
}

.fileChip {
	display: inline-flex;
	align-items: center;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-pill);
	background-color: var(--color-main-background);
	overflow: hidden;
	max-width: 100%;
}

.filePreviewBtn {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	padding: 5px 10px;
	border: none;
	background: transparent;
	color: var(--color-main-text);
	cursor: pointer;
	font-size: 0.85rem;
	min-width: 0;
}

.filePreviewBtn:hover {
	background-color: var(--color-background-dark);
}

.fileIcon {
	color: var(--color-primary-element);
	flex-shrink: 0;
}

.fileName {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	max-width: 240px;
}

.fileSize {
	color: var(--color-text-maxcontrast);
	font-size: 0.75rem;
	flex-shrink: 0;
}

.deleteBtn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	padding: 5px 8px;
	border: none;
	border-left: 1px solid var(--color-border);
	background: transparent;
	color: var(--color-text-maxcontrast);
	cursor: pointer;
}

.deleteBtn:hover {
	color: var(--color-error-text);
	background-color: var(--color-background-dark);
}
</style>
