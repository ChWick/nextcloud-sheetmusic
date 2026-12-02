<script setup lang="ts">
import { computed, ref } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import ArrowExpandAll from 'vue-material-design-icons/ArrowExpandAll.vue'
import ChevronLeft from 'vue-material-design-icons/ChevronLeft.vue'
import ChevronRight from 'vue-material-design-icons/ChevronRight.vue'
import Eraser from 'vue-material-design-icons/Eraser.vue'
import Marker from 'vue-material-design-icons/Marker.vue'
import Pencil from 'vue-material-design-icons/Pencil.vue'
import Redo from 'vue-material-design-icons/Redo.vue'
import Undo from 'vue-material-design-icons/Undo.vue'
import type { EditorTool, EditorToolStyle } from '../../composables/useAnnotationEditor'
import type { LineStyle } from '../../types/annotation'

const props = withDefaults(defineProps<{
	activeTool: EditorTool
	toolStyle: EditorToolStyle
	canUndo?: boolean
	canRedo?: boolean
	initialCollapsed?: boolean
}>(), {
	canUndo: false,
	canRedo: false,
	initialCollapsed: false,
})

const emit = defineEmits<{
	'update:activeTool': [tool: EditorTool]
	'update:toolStyle': [style: EditorToolStyle]
	undo: []
	redo: []
	'expand-studio': []
}>()

const isCollapsed = ref(props.initialCollapsed)

const PEN_COLORS = [
	{ color: '#000000', label: 'Black' },
	{ color: '#e53935', label: 'Red' },
	{ color: '#1e88e5', label: 'Blue' },
	{ color: '#43a047', label: 'Green' },
]

const HIGHLIGHT_COLORS = [
	{ color: '#ffeb3b', label: 'Yellow' },
	{ color: '#76ff03', label: 'Lime' },
	{ color: '#40c4ff', label: 'Cyan' },
	{ color: '#ff80ab', label: 'Pink' },
]

const PEN_WIDTHS = [1.5, 2.5, 4, 6.5]
const HIGHLIGHT_WIDTHS = [10, 18, 28, 38]

const LINE_STYLES: Array<{ id: LineStyle; label: string; dash: string }> = [
	{ id: 'solid', label: 'Solid', dash: 'none' },
	{ id: 'dashed', label: 'Dashed', dash: '5,3' },
	{ id: 'dotted', label: 'Dotted', dash: '1.8,2.6' },
]

const effectiveQuickTool = computed<'drawing' | 'highlight' | 'eraser'>(() => {
	if (props.activeTool === 'highlight' || props.activeTool === 'eraser') {
		return props.activeTool
	}
	return 'drawing'
})

const isHighlight = computed(() => effectiveQuickTool.value === 'highlight')
const isPen = computed(() => effectiveQuickTool.value === 'drawing')

const swatches = computed(() => (isHighlight.value ? HIGHLIGHT_COLORS : PEN_COLORS))
const activeColor = computed(() => (isHighlight.value ? props.toolStyle.highlightColor : props.toolStyle.color) ?? '')
const widthPresets = computed(() => (isHighlight.value ? HIGHLIGHT_WIDTHS : PEN_WIDTHS))
const activeWidth = computed(() => (isHighlight.value ? props.toolStyle.highlightWidth : props.toolStyle.strokeWidth))

function selectQuickTool(tool: 'drawing' | 'highlight' | 'eraser') {
	emit('update:activeTool', tool)
}

function selectColor(color: string) {
	if (isHighlight.value) {
		emit('update:toolStyle', { ...props.toolStyle, highlightColor: color })
	} else {
		if (effectiveQuickTool.value === 'eraser') {
			emit('update:activeTool', 'drawing')
		}
		emit('update:toolStyle', { ...props.toolStyle, color })
	}
}

function selectWidth(width: number) {
	if (isHighlight.value) {
		emit('update:toolStyle', { ...props.toolStyle, highlightWidth: width })
	} else {
		emit('update:toolStyle', { ...props.toolStyle, strokeWidth: width })
	}
}

function selectLineStyle(lineStyle: LineStyle) {
	emit('update:toolStyle', { ...props.toolStyle, lineStyle })
}
</script>

<template>
	<div
		:class="[$style.palette, isCollapsed && $style.paletteCollapsed]"
		role="toolbar"
		:aria-label="t('sheetmusic', 'Active pen quick tools')"
		data-test="stylus-floating-palette"
		@click.stop
		@pointerdown.stop>
		<button
			type="button"
			:class="$style.collapseBtn"
			:title="isCollapsed ? t('sheetmusic', 'Expand pen tools') : t('sheetmusic', 'Collapse pen tools')"
			:aria-label="isCollapsed ? t('sheetmusic', 'Expand pen tools') : t('sheetmusic', 'Collapse pen tools')"
			data-test="stylus-palette-collapse"
			@click="isCollapsed = !isCollapsed">
			<span :class="$style.activeInkDot" :style="{ backgroundColor: activeColor }" />
			<ChevronRight v-if="isCollapsed" :size="16" />
			<ChevronLeft v-else :size="16" />
		</button>

		<template v-if="!isCollapsed">
			<!-- Tool switcher: Pen / Highlighter / Eraser -->
			<div :class="$style.group">
				<button
					type="button"
					:class="[$style.iconBtn, effectiveQuickTool === 'drawing' && $style.active]"
					:title="t('sheetmusic', 'Pen')"
					:aria-label="t('sheetmusic', 'Pen')"
					:aria-pressed="effectiveQuickTool === 'drawing'"
					data-test="stylus-tool-drawing"
					@click="selectQuickTool('drawing')">
					<Pencil :size="17" />
				</button>
				<button
					type="button"
					:class="[$style.iconBtn, effectiveQuickTool === 'highlight' && $style.active]"
					:title="t('sheetmusic', 'Highlighter')"
					:aria-label="t('sheetmusic', 'Highlighter')"
					:aria-pressed="effectiveQuickTool === 'highlight'"
					data-test="stylus-tool-highlight"
					@click="selectQuickTool('highlight')">
					<Marker :size="17" />
				</button>
				<button
					type="button"
					:class="[$style.iconBtn, effectiveQuickTool === 'eraser' && $style.active]"
					:title="t('sheetmusic', 'Eraser')"
					:aria-label="t('sheetmusic', 'Eraser')"
					:aria-pressed="effectiveQuickTool === 'eraser'"
					data-test="stylus-tool-eraser"
					@click="selectQuickTool('eraser')">
					<Eraser :size="17" />
				</button>
			</div>

			<span :class="$style.divider" aria-hidden="true" />

			<!-- Quick Colors -->
			<div v-if="effectiveQuickTool !== 'eraser'" :class="$style.group" data-test="stylus-color-group">
				<button
					v-for="swatch in swatches"
					:key="swatch.color"
					type="button"
					:class="[$style.swatchBtn, activeColor.toLowerCase() === swatch.color.toLowerCase() && $style.swatchActive]"
					:style="{ '--swatch-color': swatch.color }"
					:title="swatch.label"
					:aria-label="swatch.label"
					:data-test="`stylus-color-${swatch.label.toLowerCase()}`"
					@click="selectColor(swatch.color)" />
			</div>

			<span v-if="effectiveQuickTool !== 'eraser'" :class="$style.divider" aria-hidden="true" />

			<!-- Stroke Widths -->
			<div v-if="effectiveQuickTool !== 'eraser'" :class="$style.group" data-test="stylus-width-group">
				<button
					v-for="(w, idx) in widthPresets"
					:key="w"
					type="button"
					:class="[$style.iconBtn, Math.abs(activeWidth - w) < 0.3 && $style.active]"
					:title="t('sheetmusic', 'Width {w}', { w })"
					:aria-label="t('sheetmusic', 'Width {w}', { w })"
					:data-test="`stylus-width-${idx}`"
					@click="selectWidth(w)">
					<span
						:class="$style.widthDot"
						:style="{
							width: `${Math.min(16, 4 + idx * 3.5)}px`,
							height: `${Math.min(16, 4 + idx * 3.5)}px`,
						}" />
				</button>
			</div>

			<!-- Line Style (Pen only) -->
			<template v-if="isPen">
				<span :class="$style.divider" aria-hidden="true" />
				<div :class="$style.group" data-test="stylus-linestyle-group">
					<button
						v-for="ls in LINE_STYLES"
						:key="ls.id"
						type="button"
						:class="[$style.iconBtn, toolStyle.lineStyle === ls.id && $style.active]"
						:title="ls.label"
						:aria-label="ls.label"
						:data-test="`stylus-linestyle-${ls.id}`"
						@click="selectLineStyle(ls.id)">
						<svg width="18" height="10" viewBox="0 0 18 10" aria-hidden="true">
							<line
								x1="1"
								y1="5"
								x2="17"
								y2="5"
								stroke="currentColor"
								stroke-width="2"
								stroke-linecap="round"
								:stroke-dasharray="ls.dash" />
						</svg>
					</button>
				</div>
			</template>

			<span :class="$style.divider" aria-hidden="true" />

			<!-- Undo / Redo + Expand Full Studio -->
			<div :class="$style.group">
				<button
					type="button"
					:class="$style.iconBtn"
					:disabled="!canUndo"
					:title="t('sheetmusic', 'Undo')"
					:aria-label="t('sheetmusic', 'Undo')"
					data-test="stylus-undo"
					@click="emit('undo')">
					<Undo :size="16" />
				</button>
				<button
					type="button"
					:class="$style.iconBtn"
					:disabled="!canRedo"
					:title="t('sheetmusic', 'Redo')"
					:aria-label="t('sheetmusic', 'Redo')"
					data-test="stylus-redo"
					@click="emit('redo')">
					<Redo :size="16" />
				</button>
				<button
					type="button"
					:class="[$style.iconBtn, $style.expandBtn]"
					:title="t('sheetmusic', 'Open Full Annotation Studio')"
					:aria-label="t('sheetmusic', 'Open Full Annotation Studio')"
					data-test="stylus-expand-studio"
					@click="emit('expand-studio')">
					<ArrowExpandAll :size="16" />
				</button>
			</div>
		</template>
	</div>
</template>

<style module>
.palette {
	position: absolute;
	top: 10px;
	left: 50%;
	transform: translateX(-50%);
	z-index: 28;
	display: inline-flex;
	align-items: center;
	gap: 6px;
	max-width: calc(100% - 20px);
	overflow-x: auto;
	padding: 4px 8px;
	border: 1px solid var(--color-border-dark, rgba(148, 163, 184, 0.45));
	border-radius: 999px;
	background: color-mix(in srgb, var(--color-main-background, #ffffff) 92%, transparent);
	backdrop-filter: blur(10px);
	box-shadow: 0 6px 20px rgba(15, 23, 42, 0.22);
	color: var(--color-main-text, #111827);
}

.paletteCollapsed {
	left: 12px;
	transform: none;
	padding: 4px 6px;
}

.group {
	display: inline-flex;
	align-items: center;
	gap: 3px;
	flex-shrink: 0;
}

.divider {
	width: 1px;
	height: 18px;
	background: var(--color-border-dark, rgba(148, 163, 184, 0.45));
	flex-shrink: 0;
}

button[type='button'].collapseBtn,
button[type='button'].iconBtn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 2px;
	min-width: 30px;
	min-height: 30px;
	width: auto;
	margin: 0;
	padding: 4px;
	border: 1px solid transparent;
	border-radius: 999px;
	background: transparent;
	color: inherit;
	cursor: pointer;
}

button[type='button'].iconBtn:hover:not(:disabled),
button[type='button'].collapseBtn:hover {
	background: var(--color-background-hover);
}

button[type='button'].iconBtn:disabled {
	opacity: 0.38;
	cursor: default;
}

button[type='button'].iconBtn.active {
	background: var(--color-primary-light, #e6f4fa);
	border-color: var(--color-primary-element, #0082c9);
	color: var(--color-primary-element, #0082c9);
}

button[type='button'].expandBtn {
	color: var(--color-primary-element, #0082c9);
}

.activeInkDot {
	width: 10px;
	height: 10px;
	border-radius: 50%;
	border: 1px solid rgba(0, 0, 0, 0.25);
	flex-shrink: 0;
}

button[type='button'].swatchBtn {
	width: 20px;
	height: 20px;
	min-width: 20px;
	min-height: 20px;
	margin: 0 1px;
	padding: 0;
	border-radius: 50%;
	border: 2px solid rgba(0, 0, 0, 0.2);
	background: var(--swatch-color, #000000);
	cursor: pointer;
	transition: transform 0.12s ease, box-shadow 0.12s ease;
}

button[type='button'].swatchBtn.swatchActive {
	transform: scale(1.15);
	border-color: var(--color-main-background, #ffffff);
	box-shadow: 0 0 0 2px var(--color-primary-element, #0082c9);
}

.widthDot {
	display: inline-block;
	border-radius: 50%;
	background: currentColor;
}
</style>
