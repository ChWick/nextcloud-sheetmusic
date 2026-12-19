<script setup lang="ts">
import type { SheetAnnotation } from '../../types/annotation'
import { getLinkCircleGeometry, getLinkStyle, resolveLinkColors, type LinkJumpPayload } from '../../utils/annotationLinks'
import { computed } from 'vue'
import {
	getAnnotationDashArray,
	getAnnotationDisplaySymbol,
	getAnnotationPath,
	getAnnotationPressurePath,
	getAnnotationTextLayout,
	getStampInkBounds,
	getStampRenderFontSize,
	getStampRenderPosition,
	hasPressurePoints,
	isPathShape,
	resolveAnnotationBlendMode,
	VIEWBOX_WIDTH,
} from '../../utils/annotation'
import { getMusicFontFamily, type MusicFontId } from '../../utils/musicFont'
import { buildCustomStampPreviewSrc, extractCustomStampFromAnnotation, normalizeStampRotation } from '../../utils/customStamps'
import { adaptAnnotationColorForNight } from '../../utils/performance-settings'

const props = withDefaults(defineProps<{
	item: SheetAnnotation
	vbHeight: number
	uiScale?: number
	musicFont?: MusicFontId
	editable: boolean
	nightMode?: boolean
	hoveredSelect: boolean
	hoveredEraser: boolean
}>(), {
	uiScale: 1,
	musicFont: 'bravura',
	nightMode: false,
})

const strokeColor = computed(() => {
	if (props.item.type === 'highlight') {
		return props.item.style?.stroke || '#ffeb3b'
	}
	return adaptAnnotationColorForNight(props.item.style?.stroke, props.nightMode, '#e53935')
})
const inkColor = computed(() =>
	adaptAnnotationColorForNight(props.item.style?.color, props.nightMode, '#000000'),
)
const textBgColor = computed(() =>
	props.item.style?.backgroundColor && props.item.style.backgroundColor !== 'transparent'
		? adaptAnnotationColorForNight(props.item.style.backgroundColor, props.nightMode, 'transparent')
		: 'transparent',
)
const shapeFillColor = computed(() =>
	props.item.style?.fill && props.item.style.fill !== 'transparent'
		? adaptAnnotationColorForNight(props.item.style.fill, props.nightMode, 'transparent')
		: 'transparent',
)
const borderColor = computed(() =>
	props.item.style?.borderColor
		? adaptAnnotationColorForNight(props.item.style.borderColor, props.nightMode, '#000000')
		: 'transparent',
)
const itemBlendMode = computed(() =>
	resolveAnnotationBlendMode(props.item, props.nightMode),
)

const emit = defineEmits<{
	'jump-to-page': [payload: LinkJumpPayload]
	'dblclick-text': [item: SheetAnnotation]
}>()

const linkColors = computed(() =>
	props.item.type === 'link'
		? resolveLinkColors(adaptAnnotationColorForNight(props.item.style?.color, props.nightMode, '#0052cc'))
		: null,
)
const linkCircle = computed(() =>
	props.item.type === 'link' && getLinkStyle(props.item) === 'circle'
		? getLinkCircleGeometry(props.item, props.vbHeight)
		: null,
)

function onLinkClick(event: MouseEvent) {
	if (props.editable) return
	event.stopPropagation()
	emit('jump-to-page', {
		targetPage: props.item.data?.targetPage ?? 0,
		sourcePage: props.item.pageNumber,
		targetX: props.item.data?.targetX,
		targetY: props.item.data?.targetY,
		label: props.item.data?.label,
	})
}

const isPathItem = computed(() =>
	props.item.type === 'drawing'
	|| (props.item.type === 'highlight' && !props.item.data?.rect)
	|| isPathShape(props.item),
)
const usePressurePath = computed(() => isPathItem.value && hasPressurePoints(props.item))
const pathD = computed(() => (isPathItem.value ? getAnnotationPath(props.item, props.vbHeight) : ''))
const pressurePathD = computed(() => (usePressurePath.value ? getAnnotationPressurePath(props.item, props.vbHeight) : ''))
const dashArray = computed(() => getAnnotationDashArray(props.item))

const stampPos = computed(() =>
	props.item.type === 'stamp' ? getStampRenderPosition(props.item, props.vbHeight) : null,
)
const stampBounds = computed(() =>
	props.item.type === 'stamp' ? getStampInkBounds(props.item, props.vbHeight, props.uiScale) : null,
)
const stampFontSize = computed(() => getStampRenderFontSize(props.item))
const stampSymbol = computed(() => getAnnotationDisplaySymbol(props.item))
const customStamp = computed(() => extractCustomStampFromAnnotation(props.item))
const customStampHref = computed(() =>
	customStamp.value ? buildCustomStampPreviewSrc(customStamp.value, inkColor.value) : '',
)
const stampRotation = computed(() =>
	props.item.type === 'stamp' ? normalizeStampRotation(props.item.data?.rotation) : 0,
)
const stampTransform = computed(() => {
	if (!stampRotation.value || !stampBounds.value) return undefined
	const cx = stampBounds.value.x + stampBounds.value.width / 2
	const cy = stampBounds.value.y + stampBounds.value.height / 2
	return `rotate(${stampRotation.value} ${cx.toFixed(1)} ${cy.toFixed(1)})`
})
const musicFontFamily = computed(() => getMusicFontFamily(props.musicFont))

const textLayout = computed(() =>
	props.item.type === 'text' && props.item.data?.text
		? getAnnotationTextLayout(props.item, props.vbHeight)
		: null,
)
</script>

<template>
	<g
		:data-ann-uuid="item.uuid"
		class="sheetmusic-annotation-item"
		:class="{
			'is-hovered-select': hoveredSelect,
			'is-hovered-eraser': hoveredEraser,
		}">
		<!-- Freehand drawing, highlight (path), or path-based shape (line, arrow, hairpin, slur, bracket) -->
		<template v-if="isPathItem">
			<path
				v-if="usePressurePath"
				:d="pressurePathD"
				:fill="strokeColor"
				stroke="none"
				:opacity="item.style?.opacity ?? 1.0"
				:style="{ mixBlendMode: itemBlendMode }"
				:data-ann-uuid="item.uuid"
				data-test="annotation-drawing"
				data-pressure-stroke="true" />
			<path
				v-else
				:d="pathD"
				:stroke="strokeColor"
				:stroke-width="item.style?.strokeWidth || 2.5"
				:stroke-dasharray="dashArray"
				:opacity="item.style?.opacity ?? 1.0"
				:style="{ mixBlendMode: itemBlendMode }"
				fill="none"
				stroke-linecap="round"
				stroke-linejoin="round"
				:data-ann-uuid="item.uuid"
				:data-test="item.type === 'shape' ? 'annotation-shape' : 'annotation-drawing'" />
			<path
				v-if="editable"
				:d="pathD"
				stroke="transparent"
				stroke-width="14"
				vector-effect="non-scaling-stroke"
				fill="none"
				stroke-linecap="round"
				stroke-linejoin="round"
				pointer-events="stroke"
				:data-ann-uuid="item.uuid"
				data-test="annotation-hit-target" />
		</template>

		<!-- Rectangular highlight -->
		<rect
			v-else-if="item.type === 'highlight' && item.data?.rect"
			:x="item.x * VIEWBOX_WIDTH"
			:y="item.y * vbHeight"
			:width="item.width * VIEWBOX_WIDTH"
			:height="item.height * vbHeight"
			:fill="strokeColor"
			:opacity="item.style?.opacity ?? 0.4"
			:style="{ mixBlendMode: itemBlendMode }"
			:data-ann-uuid="item.uuid"
			data-test="annotation-drawing" />

		<!-- Shape: Ellipse -->
		<template v-else-if="item.type === 'shape' && item.data?.shapeType === 'ellipse'">
			<ellipse
				:cx="(item.x + item.width / 2) * VIEWBOX_WIDTH"
				:cy="(item.y + item.height / 2) * vbHeight"
				:rx="Math.max(1, (item.width / 2) * VIEWBOX_WIDTH)"
				:ry="Math.max(1, (item.height / 2) * vbHeight)"
				:stroke="strokeColor"
				:stroke-width="item.style?.strokeWidth || 2.5"
				:stroke-dasharray="dashArray"
				:opacity="item.style?.opacity ?? 1.0"
				:fill="shapeFillColor"
				:data-ann-uuid="item.uuid"
				data-test="annotation-shape" />
			<ellipse
				v-if="editable"
				:cx="(item.x + item.width / 2) * VIEWBOX_WIDTH"
				:cy="(item.y + item.height / 2) * vbHeight"
				:rx="Math.max(1, (item.width / 2) * VIEWBOX_WIDTH)"
				:ry="Math.max(1, (item.height / 2) * vbHeight)"
				stroke="transparent"
				stroke-width="14"
				vector-effect="non-scaling-stroke"
				fill="none"
				pointer-events="stroke"
				:data-ann-uuid="item.uuid"
				data-test="annotation-hit-target" />
		</template>

		<!-- Shape: Rectangle -->
		<template v-else-if="item.type === 'shape'">
			<rect
				:x="item.x * VIEWBOX_WIDTH"
				:y="item.y * vbHeight"
				:width="item.width * VIEWBOX_WIDTH"
				:height="item.height * vbHeight"
				:stroke="strokeColor"
				:stroke-width="item.style?.strokeWidth || 2.5"
				:stroke-dasharray="dashArray"
				:opacity="item.style?.opacity ?? 1.0"
				:fill="shapeFillColor"
				:data-ann-uuid="item.uuid"
				data-test="annotation-shape" />
			<rect
				v-if="editable"
				:x="item.x * VIEWBOX_WIDTH"
				:y="item.y * vbHeight"
				:width="item.width * VIEWBOX_WIDTH"
				:height="item.height * vbHeight"
				stroke="transparent"
				stroke-width="14"
				vector-effect="non-scaling-stroke"
				fill="none"
				pointer-events="stroke"
				:data-ann-uuid="item.uuid"
				data-test="annotation-hit-target" />
		</template>

		<!-- Stamp Annotation: Custom user stamp (image/SVG/drawing) or SMuFL music glyph -->
		<template v-else-if="item.type === 'stamp' && stampPos && stampBounds">
			<rect
				v-if="editable"
				:x="stampBounds.x"
				:y="stampBounds.y"
				:width="stampBounds.width"
				:height="stampBounds.height"
				rx="2"
				fill="transparent"
				:data-ann-uuid="item.uuid"
				data-test="annotation-hit-target" />
			<image
				v-if="customStamp && customStampHref"
				:href="customStampHref"
				:x="stampBounds.x + 1.5 * Math.max(0.1, uiScale)"
				:y="stampBounds.y + 1.5 * Math.max(0.1, uiScale)"
				:width="Math.max(1, stampBounds.width - 3 * Math.max(0.1, uiScale))"
				:height="Math.max(1, stampBounds.height - 3 * Math.max(0.1, uiScale))"
				:transform="stampTransform"
				:opacity="item.style?.opacity ?? 1.0"
				preserveAspectRatio="xMidYMid meet"
				pointer-events="none"
				:data-ann-uuid="item.uuid"
				:data-rotation="stampRotation || undefined"
				data-test="annotation-custom-stamp" />
			<text
				v-else
				:x="stampPos.x"
				:y="stampPos.y"
				:fill="inkColor"
				:opacity="item.style?.opacity ?? 1.0"
				:font-size="stampFontSize"
				:transform="stampTransform"
				text-anchor="middle"
				:dominant-baseline="stampPos.dominantBaseline"
				:font-family="musicFontFamily"
				pointer-events="none"
				:data-ann-uuid="item.uuid"
				:data-rotation="stampRotation || undefined"
				data-test="annotation-stamp">
				{{ stampSymbol }}
			</text>
		</template>

		<!-- Text Annotation -->
		<g
			v-else-if="textLayout"
			:data-ann-uuid="item.uuid"
			@dblclick.stop="emit('dblclick-text', item)">
			<rect
				v-if="editable || (item.style?.backgroundColor && item.style.backgroundColor !== 'transparent') || item.style?.borderColor"
				:x="textLayout.boxX"
				:y="textLayout.boxY"
				:width="textLayout.boxWidth"
				:height="textLayout.boxHeight"
				:fill="textBgColor"
				:stroke="borderColor"
				:stroke-width="item.style?.borderColor ? 1.5 : 10"
				:vector-effect="item.style?.borderColor ? undefined : 'non-scaling-stroke'"
				rx="4"
				:data-ann-uuid="item.uuid" />
			<text
				:x="textLayout.x"
				:y="textLayout.y"
				:fill="inkColor"
				:opacity="item.style?.opacity ?? 1.0"
				:font-size="textLayout.fontSize"
				:font-family="textLayout.fontFamily"
				:font-weight="item.style?.fontWeight || 'normal'"
				:font-style="item.style?.fontStyle || 'normal'"
				:text-anchor="textLayout.textAnchor"
				:data-ann-uuid="item.uuid"
				data-test="annotation-text">
				<tspan
					v-for="(line, lineIdx) in textLayout.lines"
					:key="lineIdx"
					:x="textLayout.x"
					:dy="lineIdx === 0 ? 0 : textLayout.lineHeight">
					{{ line }}
				</tspan>
			</text>
		</g>

		<!-- Navigation jump link -->
		<g
			v-else-if="item.type === 'link'"
			:data-ann-uuid="item.uuid"
			:class="['sheetmusic-annotation-link-group', !editable && 'sheetmusic-annotation-link-shimmer']"
			:data-link-style="item.data?.linkStyle === 'circle' ? 'circle' : 'box'"
			@click="onLinkClick"
			@dblclick="editable && emit('dblclick-text', item)">
			<circle
				v-if="linkCircle"
				:cx="linkCircle.cx"
				:cy="linkCircle.cy"
				:r="linkCircle.r"
				class="sheetmusic-annotation-link sheetmusic-annotation-link-circle"
				:style="linkColors ? { fill: linkColors.fill, stroke: linkColors.stroke } : undefined"
				:data-ann-uuid="item.uuid"
				data-test="annotation-link" />
			<rect
				v-else
				:x="item.x * VIEWBOX_WIDTH"
				:y="item.y * vbHeight"
				:width="item.width * VIEWBOX_WIDTH"
				:height="item.height * vbHeight"
				rx="4"
				class="sheetmusic-annotation-link"
				:style="linkColors ? { fill: linkColors.fill, stroke: linkColors.stroke } : undefined"
				:data-ann-uuid="item.uuid"
				data-test="annotation-link" />
			<text
				v-if="item.data?.label"
				:x="(item.x + item.width / 2) * VIEWBOX_WIDTH"
				:y="(item.y + item.height / 2) * vbHeight"
				text-anchor="middle"
				dominant-baseline="central"
				:font-size="item.style?.fontSize || 14"
				font-weight="600"
				:fill="linkColors?.text || '#0052cc'"
				pointer-events="none"
				:data-ann-uuid="item.uuid">
				{{ item.data.label }}
			</text>
		</g>
	</g>
</template>
