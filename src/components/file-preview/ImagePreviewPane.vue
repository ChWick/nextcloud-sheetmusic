<script setup lang="ts">
import type { CSSProperties } from 'vue'
import type { ScoreColorMode } from '../../utils/performance-settings'

defineProps<{
	filePath: string
	imageStyle?: CSSProperties
	stageStyle?: Record<string, string>
	scoreColorMode?: ScoreColorMode
	scoreBrightness?: number
	scoreSepia?: number
}>()

const emit = defineEmits<{
	error: []
}>()
</script>

<template>
	<div
		:class="$style.imageViewer"
		:style="stageStyle"
		:data-score-color-mode="scoreColorMode"
		:data-score-brightness="scoreBrightness"
		:data-score-sepia="scoreSepia">
		<img
			:src="filePath"
			:alt="filePath"
			:style="imageStyle"
			:class="$style.previewImage"
			@error="emit('error')">
	</div>
</template>

<style module>
.imageViewer {
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 24px;
	overflow: auto;
	flex: 1;
	min-height: 0;
}

.previewImage {
	max-width: 100%;
	max-height: 100%;
	object-fit: contain;
	filter: var(--sheetmusic-score-filter, none);
	transition: filter 0.15s ease;
}
</style>
