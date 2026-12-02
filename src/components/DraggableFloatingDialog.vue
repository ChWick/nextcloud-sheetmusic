<script setup lang="ts">
import { onUnmounted, ref } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import DragHorizontalVariantIcon from 'vue-material-design-icons/DragHorizontalVariant.vue'

withDefaults(defineProps<{
	open: boolean
	title: string
	initialTop?: number
	initialRight?: number
	dialogTestId?: string
}>(), {
	initialTop: 64,
	initialRight: 16,
	dialogTestId: undefined,
})

const emit = defineEmits<{
	close: []
}>()

const dialogRef = ref<HTMLElement | null>(null)
const pos = ref<{ x: number; y: number } | null>(null)
let cleanupDrag: (() => void) | null = null

function onDragStart(event: PointerEvent) {
	if (event.button !== 0 && event.pointerType === 'mouse') return
	const el = dialogRef.value
	if (!el || typeof window === 'undefined') return
	cleanupDrag?.()
	const rect = el.getBoundingClientRect()
	const offsetX = event.clientX - rect.left
	const offsetY = event.clientY - rect.top
	pos.value = { x: rect.left, y: rect.top }

	const onMove = (moveEvt: PointerEvent) => {
		const maxX = Math.max(8, window.innerWidth - rect.width - 8)
		const maxY = Math.max(8, window.innerHeight - rect.height - 8)
		pos.value = {
			x: Math.max(8, Math.min(maxX, moveEvt.clientX - offsetX)),
			y: Math.max(8, Math.min(maxY, moveEvt.clientY - offsetY)),
		}
	}
	const onUp = () => {
		window.removeEventListener('pointermove', onMove)
		window.removeEventListener('pointerup', onUp)
		window.removeEventListener('pointercancel', onUp)
		cleanupDrag = null
	}
	cleanupDrag = onUp
	window.addEventListener('pointermove', onMove)
	window.addEventListener('pointerup', onUp)
	window.addEventListener('pointercancel', onUp)
}

onUnmounted(() => {
	cleanupDrag?.()
})
</script>

<template>
	<Teleport to="body">
		<div
			v-if="open"
			ref="dialogRef"
			:class="$style.floatingDialog"
			:style="pos
				? { left: `${pos.x}px`, top: `${pos.y}px`, right: 'auto' }
				: { top: `${initialTop}px`, right: `${initialRight}px` }"
			:data-test="dialogTestId">
			<div
				:class="$style.headerRow"
				data-test="floating-dialog-drag-handle"
				@pointerdown="onDragStart">
				<div :class="$style.titleGroup">
					<DragHorizontalVariantIcon :size="18" :class="$style.dragIcon" aria-hidden="true" />
					<strong :class="$style.title">{{ title }}</strong>
					<slot name="headerExtra" />
				</div>
				<button
					type="button"
					:class="$style.closeBtn"
					:title="t('sheetmusic', 'Close')"
					:aria-label="t('sheetmusic', 'Close')"
					data-test="floating-dialog-close"
					@pointerdown.stop
					@click="emit('close')">
					<CloseIcon :size="18" />
				</button>
			</div>
			<div :class="$style.body">
				<slot />
			</div>
		</div>
	</Teleport>
</template>

<style module>
.floatingDialog {
	position: fixed;
	z-index: 100050;
	background: var(--color-main-background);
	border: 1px solid var(--color-border-dark);
	border-radius: var(--border-radius-large, 10px);
	box-shadow: 0 8px 28px rgba(0, 0, 0, 0.24);
	max-width: calc(100vw - 16px);
	max-height: calc(100vh - 16px);
	overflow: auto;
}

.headerRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	padding: 8px 10px;
	cursor: grab;
	touch-action: none;
	user-select: none;
	border-bottom: 1px solid var(--color-border);
}

.headerRow:active {
	cursor: grabbing;
}

.titleGroup {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	min-width: 0;
}

.dragIcon {
	color: var(--color-text-maxcontrast);
	flex-shrink: 0;
}

.title {
	font-size: 0.9rem;
	font-weight: 600;
	color: var(--color-main-text);
	white-space: nowrap;
}

button[type='button'].closeBtn {
	width: 28px;
	height: 28px;
	min-height: 28px;
	margin: 0;
	padding: 0;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	border: none;
	border-radius: 6px;
	background: transparent;
	color: var(--color-text-maxcontrast);
	cursor: pointer;
	flex-shrink: 0;
}

button[type='button'].closeBtn:hover {
	background: var(--color-background-hover);
	color: var(--color-main-text);
}

.body {
	padding: 8px;
}
</style>
