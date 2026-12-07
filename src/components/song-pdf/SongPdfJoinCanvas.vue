<!--
  - SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { computed, ref } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import type { JoinLayout, JoinPagePlacementBox } from './pdf-join-engine'

type SlotKey = 'a' | 'b'
type ResizeHandle = 'nw' | 'ne' | 'sw' | 'se'

const props = defineProps<{
	pageA: number
	pageB: number
	targetDim: { width: number; height: number }
	layout: JoinLayout
	boxA: JoinPagePlacementBox
	boxB: JoinPagePlacementBox
	selectedSlot: SlotKey
}>()

const emit = defineEmits<{
	'update:boxA': [box: JoinPagePlacementBox]
	'update:boxB': [box: JoinPagePlacementBox]
	'update:selectedSlot': [slot: SlotKey]
}>()

const sheetRef = ref<HTMLElement>()
const canvasARef = ref<HTMLCanvasElement>()
const canvasBRef = ref<HTMLCanvasElement>()

defineExpose({
	canvasARef,
	canvasBRef,
})

const sheetStyle = computed(() => {
	const aspect = props.targetDim.width / Math.max(1, props.targetDim.height)
	if (aspect >= 1) {
		return {
			width: '440px',
			height: `${Math.round(440 / aspect)}px`,
		}
	}
	return {
		height: '400px',
		width: `${Math.round(400 * aspect)}px`,
	}
})

function boxStyle(box: JoinPagePlacementBox, slot: SlotKey) {
	return {
		left: `${box.x * 100}%`,
		top: `${box.y * 100}%`,
		width: `${box.width * 100}%`,
		height: `${box.height * 100}%`,
		zIndex: props.selectedSlot === slot ? 3 : 2,
	}
}

interface ActiveDrag {
	slot: SlotKey
	mode: 'move' | ResizeHandle
	pointerId: number
	startClientX: number
	startClientY: number
	sheetWidth: number
	sheetHeight: number
	origBox: JoinPagePlacementBox
	/** Normalized aspect ratio in sheet space: (width / height) */
	normAspect: number
}

const activeDrag = ref<ActiveDrag | null>(null)

function getBox(slot: SlotKey): JoinPagePlacementBox {
	return slot === 'a' ? props.boxA : props.boxB
}

function emitBox(slot: SlotKey, box: JoinPagePlacementBox) {
	if (slot === 'a') {
		emit('update:boxA', box)
	} else {
		emit('update:boxB', box)
	}
}

function startInteraction(slot: SlotKey, mode: 'move' | ResizeHandle, event: PointerEvent) {
	if (event.button !== 0 && event.pointerType === 'mouse') return
	event.stopPropagation()
	emit('update:selectedSlot', slot)

	const sheetEl = sheetRef.value
	const rect = sheetEl?.getBoundingClientRect()
	const sheetWidth = Math.max(1, rect?.width || 300)
	const sheetHeight = Math.max(1, rect?.height || 400)
	const orig = getBox(slot)

	activeDrag.value = {
		slot,
		mode,
		pointerId: event.pointerId,
		startClientX: event.clientX,
		startClientY: event.clientY,
		sheetWidth,
		sheetHeight,
		origBox: { ...orig },
		normAspect: orig.width / Math.max(0.001, orig.height),
	}

	const target = event.currentTarget as HTMLElement | null
	if (target && typeof target.setPointerCapture === 'function') {
		try {
			target.setPointerCapture(event.pointerId)
		} catch {
			// Ignore in synthetic test environments
		}
	}
}

function onPointerMove(event: PointerEvent) {
	const drag = activeDrag.value
	if (!drag || event.pointerId !== drag.pointerId) return

	const dx = (event.clientX - drag.startClientX) / drag.sheetWidth
	const dy = (event.clientY - drag.startClientY) / drag.sheetHeight
	const orig = drag.origBox

	if (drag.mode === 'move') {
		const nextX = Math.max(0, Math.min(1 - orig.width, orig.x + dx))
		const nextY = Math.max(0, Math.min(1 - orig.height, orig.y + dy))
		emitBox(drag.slot, {
			...orig,
			x: nextX,
			y: nextY,
		})
		return
	}

	// Corner resize preserving aspect ratio, anchored at opposite corner
	const minDim = 0.08
	const aspect = drag.normAspect
	const anchorRight = drag.mode === 'nw' || drag.mode === 'sw'
	const anchorBottom = drag.mode === 'nw' || drag.mode === 'ne'

	const anchorX = anchorRight ? orig.x + orig.width : orig.x
	const anchorY = anchorBottom ? orig.y + orig.height : orig.y

	const rawW = anchorRight ? orig.width - dx : orig.width + dx
	const rawH = anchorBottom ? orig.height - dy : orig.height + dy

	// Pick whichever axis moved more proportionally so diagonal dragging feels natural
	const scaleW = rawW / Math.max(0.001, orig.width)
	const scaleH = rawH / Math.max(0.001, orig.height)
	const chosenScale = Math.abs(scaleW - 1) >= Math.abs(scaleH - 1) ? scaleW : scaleH

	let nextW = orig.width * chosenScale
	let nextH = nextW / aspect

	// Enforce minimum size while keeping aspect ratio
	if (nextW < minDim) {
		nextW = minDim
		nextH = nextW / aspect
	}
	if (nextH < minDim) {
		nextH = minDim
		nextW = nextH * aspect
	}

	// Clamp to available space from anchor to sheet edge while keeping aspect ratio
	const maxW = anchorRight ? anchorX : 1 - anchorX
	const maxH = anchorBottom ? anchorY : 1 - anchorY
	if (nextW > maxW) {
		nextW = maxW
		nextH = nextW / aspect
	}
	if (nextH > maxH) {
		nextH = maxH
		nextW = nextH * aspect
	}

	const nextX = anchorRight ? anchorX - nextW : anchorX
	const nextY = anchorBottom ? anchorY - nextH : anchorY

	emitBox(drag.slot, {
		x: Math.max(0, nextX),
		y: Math.max(0, nextY),
		width: Math.max(minDim * 0.5, nextW),
		height: Math.max(minDim * 0.5, nextH),
	})
}

function onPointerUp(event: PointerEvent) {
	const drag = activeDrag.value
	if (!drag || event.pointerId !== drag.pointerId) return
	const target = event.currentTarget as HTMLElement | null
	if (target && typeof target.releasePointerCapture === 'function') {
		try {
			target.releasePointerCapture(drag.pointerId)
		} catch {
			// Ignore
		}
	}
	activeDrag.value = null
}

const HANDLES: ResizeHandle[] = ['nw', 'ne', 'sw', 'se']
</script>

<template>
	<div :class="$style.canvasStage">
		<div
			ref="sheetRef"
			:class="$style.sheet"
			:style="sheetStyle"
			data-test="join-target-sheet">
			<!-- 50% Midpoint Guide -->
			<div
				:class="layout === 'vertical' ? $style.midlineH : $style.midlineV"
				aria-hidden="true" />

			<!-- Page A Bounding Box -->
			<div
				:class="[
					$style.pageBox,
					selectedSlot === 'a' && $style.pageBoxSelected,
					activeDrag?.slot === 'a' && $style.pageBoxDragging,
				]"
				:style="boxStyle(boxA, 'a')"
				data-test="join-box-a"
				@pointerdown="startInteraction('a', 'move', $event)"
				@pointermove="onPointerMove"
				@pointerup="onPointerUp"
				@pointercancel="onPointerUp">
				<span :class="$style.slotTag">{{ t('sheetmusic', 'p. {p}', { p: pageA }, { escape: false }) }}</span>
				<canvas ref="canvasARef" :class="$style.previewCanvas" />
				<button
					v-for="handle in HANDLES"
					:key="`a-${handle}`"
					type="button"
					:class="[$style.handle, $style[`handle_${handle}`]]"
					:aria-label="t('sheetmusic', 'Resize page {p}', { p: pageA }, { escape: false })"
					:data-test="`join-box-a-handle-${handle}`"
					@pointerdown="startInteraction('a', handle, $event)"
					@pointermove="onPointerMove"
					@pointerup="onPointerUp"
					@pointercancel="onPointerUp" />
			</div>

			<!-- Page B Bounding Box -->
			<div
				:class="[
					$style.pageBox,
					selectedSlot === 'b' && $style.pageBoxSelected,
					activeDrag?.slot === 'b' && $style.pageBoxDragging,
				]"
				:style="boxStyle(boxB, 'b')"
				data-test="join-box-b"
				@pointerdown="startInteraction('b', 'move', $event)"
				@pointermove="onPointerMove"
				@pointerup="onPointerUp"
				@pointercancel="onPointerUp">
				<span :class="$style.slotTag">{{ t('sheetmusic', 'p. {p}', { p: pageB }, { escape: false }) }}</span>
				<canvas ref="canvasBRef" :class="$style.previewCanvas" />
				<button
					v-for="handle in HANDLES"
					:key="`b-${handle}`"
					type="button"
					:class="[$style.handle, $style[`handle_${handle}`]]"
					:aria-label="t('sheetmusic', 'Resize page {p}', { p: pageB }, { escape: false })"
					:data-test="`join-box-b-handle-${handle}`"
					@pointerdown="startInteraction('b', handle, $event)"
					@pointermove="onPointerMove"
					@pointerup="onPointerUp"
					@pointercancel="onPointerUp" />
			</div>
		</div>

		<span :class="$style.stageHint">
			{{ t('sheetmusic', 'Drag pages to reposition · Drag corners to resize') }}
		</span>
	</div>
</template>

<style module>
.canvasStage {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 8px;
	background-color: var(--color-background-hover);
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 8px);
	padding: 16px;
	width: 100%;
	min-height: 430px;
	box-sizing: border-box;
}

.sheet {
	position: relative;
	background-color: #ffffff;
	border: 1px solid var(--color-border-dark, var(--color-border));
	box-shadow: 0 4px 14px var(--color-box-shadow, rgba(0, 0, 0, 0.14));
	overflow: visible;
	user-select: none;
	touch-action: none;
	max-width: 100%;
}

.midlineH {
	position: absolute;
	left: 0;
	right: 0;
	top: 50%;
	border-top: 1px dashed var(--color-border-maxcontrast, var(--color-border-dark));
	opacity: 0.45;
	pointer-events: none;
	z-index: 1;
}

.midlineV {
	position: absolute;
	top: 0;
	bottom: 0;
	left: 50%;
	border-left: 1px dashed var(--color-border-maxcontrast, var(--color-border-dark));
	opacity: 0.45;
	pointer-events: none;
	z-index: 1;
}

.pageBox {
	position: absolute;
	box-sizing: border-box;
	border: 1.5px dashed var(--color-border-maxcontrast, var(--color-border-dark));
	cursor: grab;
	touch-action: none;
	background-color: rgba(255, 255, 255, 0.85);
}

.pageBoxSelected {
	border: 2px solid var(--color-primary-element);
	box-shadow: 0 2px 8px var(--color-box-shadow, rgba(0, 0, 0, 0.16));
}

.pageBoxDragging {
	cursor: grabbing;
}

.slotTag {
	position: absolute;
	top: 3px;
	left: 3px;
	background-color: var(--color-primary-element);
	color: var(--color-primary-element-text);
	font-size: 10px;
	font-weight: 700;
	padding: 1px 5px;
	border-radius: 3px;
	z-index: 2;
	pointer-events: none;
}

.previewCanvas {
	width: 100%;
	height: 100%;
	display: block;
	pointer-events: none;
}

.handle {
	position: absolute;
	width: 12px;
	height: 12px;
	padding: 0;
	border-radius: 50%;
	border: 2px solid var(--color-primary-element);
	background-color: var(--color-main-background);
	z-index: 4;
	box-sizing: border-box;
	opacity: 0.75;
	transition: transform 0.1s ease, opacity 0.1s ease;
}

.pageBoxSelected .handle {
	opacity: 1;
}

.handle:hover {
	transform: scale(1.2);
	background-color: var(--color-primary-element);
}

.handle_nw {
	top: -6px;
	left: -6px;
	cursor: nwse-resize;
}

.handle_ne {
	top: -6px;
	right: -6px;
	cursor: nesw-resize;
}

.handle_sw {
	bottom: -6px;
	left: -6px;
	cursor: nesw-resize;
}

.handle_se {
	bottom: -6px;
	right: -6px;
	cursor: nwse-resize;
}

.stageHint {
	font-size: 11px;
	color: var(--color-text-maxcontrast);
}
</style>
