<script setup lang="ts">
import { computed } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import DownloadIcon from 'vue-material-design-icons/Download.vue'
import MusicBoxOutlineIcon from 'vue-material-design-icons/MusicBoxOutline.vue'
import OpenInNewIcon from 'vue-material-design-icons/OpenInNew.vue'
import { formatFileSize, getFileName, getSourceFormatLabel } from '../../utils/file'

const props = withDefaults(defineProps<{
	variant: 'source' | 'unsupported'
	filePath: string
	fileName?: string
	fileSizeBytes?: number | null
	showExternalButton?: boolean
}>(), {
	fileName: '',
	fileSizeBytes: null,
	showExternalButton: true,
})

const emit = defineEmits<{
	openExternal: []
}>()

const displayFileName = computed(() => props.fileName || getFileName(props.filePath))
const sourceBadge = computed(() => getSourceFormatLabel(props.fileName || props.filePath))
const formattedSize = computed(() => (
	props.fileSizeBytes && props.fileSizeBytes > 0 ? formatFileSize(props.fileSizeBytes) : ''
))
</script>

<template>
	<div
		v-if="variant === 'source'"
		:class="$style.sourceCardWrap"
		data-test="source-notation-card">
		<div :class="$style.sourceCard">
			<div :class="$style.sourceIconCircle">
				<MusicBoxOutlineIcon :size="32" />
			</div>
			<span :class="$style.sourceFormatBadge">{{ sourceBadge }}</span>
			<h3 :class="$style.sourceFileName">{{ displayFileName }}</h3>
			<p :class="$style.sourceHint">
				{{ t('sheetmusic', 'Master notation project file stored in this song folder. Download to edit in your notation software or sync via Nextcloud.') }}
			</p>
			<p v-if="formattedSize" :class="$style.sourceMeta">{{ formattedSize }}</p>
			<div :class="$style.actions">
				<a
					:href="filePath"
					:download="displayFileName"
					:class="$style.downloadLinkBtn"
					data-test="source-download-button">
					<DownloadIcon :size="18" />
					<span>{{ t('sheetmusic', 'Download Source File') }}</span>
				</a>
				<NcButton
					v-if="showExternalButton"
					variant="secondary"
					@click="emit('openExternal')">
					<template #icon>
						<OpenInNewIcon :size="18" />
					</template>
					{{ t('sheetmusic', 'Open in Nextcloud') }}
				</NcButton>
			</div>
		</div>
	</div>

	<div v-else :class="$style.unsupported" data-test="unsupported-file-card">
		<p>{{ t('sheetmusic', 'Preview is not available for this file type.') }}</p>
		<div :class="$style.actions">
			<a
				:href="filePath"
				:download="displayFileName"
				:class="$style.downloadLinkBtn"
				data-test="unsupported-download-button">
				<DownloadIcon :size="18" />
				<span>{{ t('sheetmusic', 'Download') }}</span>
			</a>
			<NcButton
				v-if="showExternalButton"
				variant="primary"
				@click="emit('openExternal')">
				<template #icon>
					<OpenInNewIcon :size="18" />
				</template>
				{{ t('sheetmusic', 'Open File Externally') }}
			</NcButton>
		</div>
	</div>
</template>

<style module>
.unsupported {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	padding: 48px 16px;
	gap: 16px;
	color: var(--color-text-maxcontrast);
}

.sourceCardWrap {
	display: flex;
	align-items: center;
	justify-content: center;
	flex: 1;
	min-height: 0;
	padding: 32px 16px;
	background: var(--color-background-dark, #f4f5f7);
}

.sourceCard {
	display: flex;
	flex-direction: column;
	align-items: center;
	text-align: center;
	max-width: 460px;
	padding: 28px 24px;
	border: 1px solid var(--color-border);
	border-radius: 14px;
	background: var(--color-main-background, #ffffff);
	box-shadow: 0 4px 18px rgba(0, 0, 0, 0.08);
	gap: 10px;
}

.sourceIconCircle {
	display: flex;
	align-items: center;
	justify-content: center;
	width: 56px;
	height: 56px;
	border-radius: 50%;
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text);
}

.sourceFormatBadge {
	padding: 2px 10px;
	border-radius: 999px;
	background: var(--color-primary-element);
	color: var(--color-primary-element-text);
	font-size: 0.75rem;
	font-weight: 700;
	letter-spacing: 0.04em;
	text-transform: uppercase;
}

.sourceFileName {
	margin: 2px 0 0;
	font-size: 1.05rem;
	font-weight: 700;
	overflow-wrap: anywhere;
}

.sourceHint {
	margin: 0;
	font-size: 0.86rem;
	line-height: 1.45;
	color: var(--color-text-maxcontrast);
}

.sourceMeta {
	margin: 0;
	font-size: 0.8rem;
	color: var(--color-text-maxcontrast);
}

.actions {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 10px;
	flex-wrap: wrap;
	margin-top: 6px;
}

.downloadLinkBtn {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	padding: 8px 16px;
	border-radius: var(--border-radius-large, 8px);
	background: var(--color-primary-element);
	color: var(--color-primary-element-text) !important;
	font-size: 0.88rem;
	font-weight: 600;
	text-decoration: none;
}

.downloadLinkBtn:hover {
	filter: brightness(1.06);
}
</style>
