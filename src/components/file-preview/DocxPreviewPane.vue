<script setup lang="ts">
import { nextTick, onUnmounted, ref, watch } from 'vue'

const props = defineProps<{
	binaryData: Uint8Array | null
}>()

const emit = defineEmits<{
	renderError: [error: unknown]
}>()

const containerRef = ref<HTMLElement>()
let renderGeneration = 0

async function renderDocx(data: Uint8Array | null) {
	const generation = ++renderGeneration
	await nextTick()
	if (generation !== renderGeneration || !containerRef.value) return
	containerRef.value.replaceChildren()
	if (!data || data.byteLength === 0) return

	try {
		const { renderAsync } = await import('docx-preview')
		if (generation !== renderGeneration || !containerRef.value) return
		await renderAsync(data.slice().buffer, containerRef.value, undefined, {
			inWrapper: true,
			ignoreWidth: false,
			ignoreHeight: false,
		})
	} catch (error) {
		if (generation === renderGeneration) {
			emit('renderError', error)
		}
	}
}

watch(
	() => props.binaryData,
	(data) => {
		void renderDocx(data)
	},
	{ immediate: true },
)

onUnmounted(() => {
	renderGeneration++
	containerRef.value?.replaceChildren()
})
</script>

<template>
	<div ref="containerRef" :class="$style.docxContainer" data-test="docx-preview-pane" />
</template>

<style module>
.docxContainer {
	flex: 1;
	min-height: 0;
	overflow: auto;
	padding: 16px;
	background-color: var(--color-background-dark, #f5f5f5);
}

.docxContainer :global(.docx-wrapper) {
	background: transparent;
	padding: 8px;
}

.docxContainer :global(.docx-wrapper > section.docx) {
	margin-bottom: 16px;
	box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);
}
</style>
