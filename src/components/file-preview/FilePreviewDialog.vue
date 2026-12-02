<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import FullscreenShell from '../FullscreenShell.vue'
import FileViewerContent from './FileViewerContent.vue'
import { useFullscreenBody } from '../../composables/useFullscreenBody'
import type { AnnotationEditorContext } from '../../composables/useAnnotationEditor'
import type { SheetAnnotation } from '../../types/annotation'
import { getFileName, isPdfFile, openFileExternally } from '../../utils/file'

const props = withDefaults(defineProps<{
	fileId: number
	filePath: string
	fileName?: string
	fileSize?: number | null
	annotationContext: AnnotationEditorContext
	annotations?: SheetAnnotation[]
	canWrite?: boolean
}>(), {
	fileName: undefined,
	fileSize: null,
	annotations: () => [],
	canWrite: true,
})

const emit = defineEmits<{
	close: []
	'update:annotations': [annotations: SheetAnnotation[]]
}>()

const viewerRef = ref<InstanceType<typeof FileViewerContent> | null>(null)
const { isFullscreen, toggleFullscreen } = useFullscreenBody()

const resolvedName = computed(() => props.fileName || getFileName(props.filePath))
const isPdf = computed(() => isPdfFile(resolvedName.value))

const toolbarFile = computed(() => ({
	id: props.fileId,
	path: resolvedName.value,
	fileSize: props.fileSize,
}))

function handleClose() {
	viewerRef.value?.exitEditMode()
	if (isFullscreen.value) {
		toggleFullscreen()
	}
	emit('close')
}

function onKeydown(event: KeyboardEvent) {
	if (event.key === 'Escape' && !event.defaultPrevented) {
		handleClose()
	}
}

onMounted(() => {
	window.addEventListener('keydown', onKeydown)
})

onUnmounted(() => {
	window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
	<Teleport to="body">
		<div
			:class="[$style.backdrop, isFullscreen && $style.backdropFullscreen]"
			role="dialog"
			aria-modal="true"
			:aria-label="resolvedName"
			data-test="file-preview-dialog"
			@click.self="handleClose">
			<FullscreenShell :active="isFullscreen">
				<div :class="[$style.panel, isFullscreen && $style.panelFullscreen]">
					<FileViewerContent
						ref="viewerRef"
						:file="toolbarFile"
						:file-path="filePath"
						:file-name="resolvedName"
						:is-pdf="isPdf"
						:annotations="annotations"
						:annotation-context="annotationContext"
						:can-write="canWrite"
						:is-fullscreen="isFullscreen"
						:show-external="true"
						:show-back="true"
						:back-label="t('sheetmusic', 'Close preview')"
						@back="handleClose"
						@open-external="openFileExternally(filePath)"
						@update:annotations="emit('update:annotations', $event)"
						@toggle-fullscreen="toggleFullscreen" />
				</div>
			</FullscreenShell>
		</div>
	</Teleport>
</template>

<style module>
.backdrop {
	position: fixed;
	inset: 0;
	z-index: 10000;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 16px;
	background-color: rgba(0, 0, 0, 0.5);
	box-sizing: border-box;
}

.backdropFullscreen {
	padding: 0;
	z-index: 100000;
}

.panel {
	width: min(1280px, 100%);
	height: 100%;
	display: flex;
	flex-direction: column;
	padding: 8px;
	background-color: var(--color-main-background);
	border-radius: var(--border-radius-large, 8px);
	box-shadow: 0 8px 32px rgba(0, 0, 0, 0.35);
	overflow: hidden;
	box-sizing: border-box;
}

.panelFullscreen {
	width: 100%;
	height: 100%;
	border-radius: 0;
	box-shadow: none;
}

@media (max-width: 640px) {
	.backdrop {
		padding: 0;
	}

	.panel {
		width: 100%;
		border-radius: 0;
	}
}
</style>
