<script setup lang="ts">
import { ref } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import { showError } from '@nextcloud/dialogs'
import NcButton from '@nextcloud/vue/components/NcButton'
import FolderOutlineIcon from 'vue-material-design-icons/FolderOutline.vue'
import UploadIcon from 'vue-material-design-icons/Upload.vue'
import { pickNextcloudNodesWithAction } from '../../utils/nextcloudFilePicker'

const props = withDefaults(defineProps<{
	disabled?: boolean
	compact?: boolean
	multiSelect?: boolean
	uploadLabel?: string
	nextcloudLabel?: string
	targetName?: string
	accept?: string
	allowedExtensions?: string[]
}>(), {
	disabled: false,
	compact: false,
	multiSelect: false,
	uploadLabel: '',
	nextcloudLabel: '',
	targetName: '',
	accept: undefined,
	allowedExtensions: undefined,
})

const emit = defineEmits<{
	upload: [files: File[]]
	'attach-nextcloud': [payload: { files: Array<{ path: string; name: string }>; action: 'copy' | 'move' }]
}>()

const uploadInputRef = ref<HTMLInputElement | null>(null)

function triggerUpload() {
	uploadInputRef.value?.click()
}

function onFileInputChange(event: Event) {
	const input = event.target as HTMLInputElement
	const files = Array.from(input.files ?? [])
	input.value = ''
	if (files.length > 0) {
		emit('upload', files)
	}
}

async function openNextcloudPicker() {
	try {
		const result = await pickNextcloudNodesWithAction({
			title: props.multiSelect
				? t('sheetmusic', 'Select files from Nextcloud')
				: t('sheetmusic', 'Select file from Nextcloud'),
			multiSelect: props.multiSelect,
			canPick: (n) => {
				if (n.type !== 'file') return false
				if (props.allowedExtensions && props.allowedExtensions.length > 0) {
					const lower = n.basename.toLowerCase()
					return props.allowedExtensions.some((ext) => lower.endsWith(ext))
				}
				return true
			},
			copyLabel: t('sheetmusic', 'Copy'),
			moveLabel: t('sheetmusic', 'Move'),
		})
		const files = (result?.nodes ?? [])
			.filter((node) => Boolean(node?.path))
			.map((node) => ({
				path: node.path,
				name: node.basename || node.path,
			}))
		if (!result || files.length === 0) return
		emit('attach-nextcloud', {
			files,
			action: result.action,
		})
	} catch (err) {
		showError(err instanceof Error ? err.message : t('sheetmusic', 'Failed to open Nextcloud file picker.'))
	}
}
</script>

<template>
	<div :class="$style.actionsWrap">
		<input
			ref="uploadInputRef"
			type="file"
			:accept="accept"
			multiple
			hidden
			@change="onFileInputChange">

		<template v-if="compact">
			<button
				type="button"
				:class="$style.iconMiniBtn"
				:disabled="disabled"
				:title="uploadLabel || (targetName ? t('sheetmusic', 'Upload file to {target}', { target: targetName }) : t('sheetmusic', 'Upload file'))"
				:aria-label="uploadLabel || (targetName ? t('sheetmusic', 'Upload file to {target}', { target: targetName }) : t('sheetmusic', 'Upload file'))"
				data-test="song-file-add-upload"
				@click="triggerUpload">
				<UploadIcon :size="16" />
			</button>
			<button
				type="button"
				:class="$style.iconMiniBtn"
				:disabled="disabled"
				:title="nextcloudLabel || (targetName ? t('sheetmusic', 'Select from Nextcloud for {target}', { target: targetName }) : t('sheetmusic', 'Select from Nextcloud'))"
				:aria-label="nextcloudLabel || (targetName ? t('sheetmusic', 'Select from Nextcloud for {target}', { target: targetName }) : t('sheetmusic', 'Select from Nextcloud'))"
				data-test="song-file-add-nextcloud"
				@click="openNextcloudPicker">
				<FolderOutlineIcon :size="16" />
			</button>
		</template>

		<template v-else>
			<NcButton
				size="small"
				variant="tertiary"
				:disabled="disabled"
				data-test="song-file-add-upload"
				@click="triggerUpload">
				<template #icon><UploadIcon :size="16" /></template>
				{{ uploadLabel || t('sheetmusic', 'Upload') }}
			</NcButton>
			<NcButton
				size="small"
				variant="tertiary"
				:disabled="disabled"
				data-test="song-file-add-nextcloud"
				@click="openNextcloudPicker">
				<template #icon><FolderOutlineIcon :size="16" /></template>
				{{ nextcloudLabel || t('sheetmusic', 'Select from Nextcloud') }}
			</NcButton>
		</template>
	</div>
</template>

<style module>
.actionsWrap {
	display: inline-flex;
	align-items: center;
	gap: 4px;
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

button[type='button'].iconMiniBtn:hover:not(:disabled) {
	background: var(--color-background-hover);
}
</style>
