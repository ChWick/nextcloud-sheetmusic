<script setup lang="ts">
import { computed, defineAsyncComponent } from 'vue'
import { getFileName } from '../../utils/file'
import type { PreviewFileKind } from '../../utils/file-preview-kind'
import { isNightScoreMode, type ScoreColorMode } from '../../utils/performance-settings'
import type { XlsxSheet } from '../../types/ui-contracts'
import AudioMidiPreviewPane from './AudioMidiPreviewPane.vue'
import ChordProTextPreviewPane from './ChordProTextPreviewPane.vue'
import FileFallbackPreviewCard from './FileFallbackPreviewCard.vue'
import ImagePreviewPane from './ImagePreviewPane.vue'
import XlsxPreviewPane from './XlsxPreviewPane.vue'

const DocxPreviewPane = defineAsyncComponent(() => import('./DocxPreviewPane.vue'))
const MusicXmlAbcPreviewPane = defineAsyncComponent(() => import('./MusicXmlAbcPreviewPane.vue'))

const props = defineProps<{
	kind: PreviewFileKind
	filePath: string
	fileName?: string
	imageStyle: Record<string, string>
	stageStyle: Record<string, string>
	scoreColorMode: ScoreColorMode
	scoreBrightness: number
	scoreSepia: number
	docxBinary: Uint8Array | null
	xlsxSheets: XlsxSheet[]
	textContent: string
	notationBinary: Uint8Array | null
	midiBinary: Uint8Array | null
	fileSizeBytes: number | null
	showExternalButton: boolean
}>()

const emit = defineEmits<{
	'image-error': []
	'docx-error': []
	'open-external': []
}>()

const displayFileName = computed(() => props.fileName || getFileName(props.filePath))
const nightMode = computed(() => isNightScoreMode(props.scoreColorMode))
</script>

<template>
	<ImagePreviewPane
		v-if="kind === 'image'"
		:file-path="filePath"
		:image-style="imageStyle"
		:stage-style="stageStyle"
		:score-color-mode="scoreColorMode"
		:score-brightness="scoreBrightness"
		:score-sepia="scoreSepia"
		@error="emit('image-error')" />

	<DocxPreviewPane
		v-else-if="kind === 'docx'"
		:binary-data="docxBinary"
		@render-error="emit('docx-error')" />

	<XlsxPreviewPane
		v-else-if="kind === 'xlsx'"
		:sheets="xlsxSheets" />

	<ChordProTextPreviewPane
		v-else-if="kind === 'text'"
		:text="textContent"
		:file-name="displayFileName"
		:night-mode="nightMode"
		:stage-style="stageStyle" />

	<MusicXmlAbcPreviewPane
		v-else-if="kind === 'notation'"
		:binary-data="notationBinary"
		:file-name="displayFileName"
		:file-path="filePath"
		:night-mode="nightMode"
		:stage-style="stageStyle"
		@open-external="emit('open-external')" />

	<AudioMidiPreviewPane
		v-else-if="kind === 'midi' || kind === 'audio'"
		:kind="kind"
		:file-path="filePath"
		:file-name="displayFileName"
		:binary-data="midiBinary"
		:file-size-bytes="fileSizeBytes"
		:show-external-button="showExternalButton"
		@open-external="emit('open-external')" />

	<FileFallbackPreviewCard
		v-else-if="kind === 'source' || kind === 'unsupported'"
		:variant="kind"
		:file-path="filePath"
		:file-name="displayFileName"
		:file-size-bytes="fileSizeBytes"
		:show-external-button="showExternalButton"
		@open-external="emit('open-external')" />
</template>
