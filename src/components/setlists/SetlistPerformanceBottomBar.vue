<script setup lang="ts">
import { computed, ref, watch, type Component } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import BookOpenPageVariantOutlineIcon from 'vue-material-design-icons/BookOpenPageVariantOutline.vue'
import ChevronLeftIcon from 'vue-material-design-icons/ChevronLeft.vue'
import ChevronRightIcon from 'vue-material-design-icons/ChevronRight.vue'
import CompareHorizontalIcon from 'vue-material-design-icons/CompareHorizontal.vue'
import CropIcon from 'vue-material-design-icons/Crop.vue'
import FileDocumentOutlineIcon from 'vue-material-design-icons/FileDocumentOutline.vue'
import FormatListBulletedIcon from 'vue-material-design-icons/FormatListBulleted.vue'
import MagnifyIcon from 'vue-material-design-icons/Magnify.vue'
import MagnifyMinusIcon from 'vue-material-design-icons/MagnifyMinus.vue'
import MagnifyPlusIcon from 'vue-material-design-icons/MagnifyPlus.vue'
import SkipNextIcon from 'vue-material-design-icons/SkipNext.vue'
import SkipPreviousIcon from 'vue-material-design-icons/SkipPrevious.vue'
import TabletIcon from 'vue-material-design-icons/Tablet.vue'
import ViewGridOutlineIcon from 'vue-material-design-icons/ViewGridOutline.vue'
import ViewSequentialOutlineIcon from 'vue-material-design-icons/ViewSequentialOutline.vue'
import ViewportPopover from '../ViewportPopover.vue'
import DoublePageTurnModeSelector from '../file-preview/DoublePageTurnModeSelector.vue'
import NightModeSplitButton from '../song-viewer/NightModeSplitButton.vue'
import PerformanceAutoScrollControl from './PerformanceAutoScrollControl.vue'
import type { AutoScrollMode } from '../../composables/useAutoScroll'
import type { DoublePageTurnMode } from '../../utils/page-turn'
import type { PerformanceLayoutChoice, PerformanceZoomChoice, ScoreColorMode } from '../../utils/performance-settings'

const props = withDefaults(defineProps<{
	visible: boolean
	hasPrevSong: boolean
	hasNextSong: boolean
	canGoPrevPage: boolean
	canGoNextPage: boolean
	currentPageDisplay: string
	totalPages: number
	layoutChoice: PerformanceLayoutChoice
	effectiveLayout: 'continuous' | 'single' | 'double'
	doublePageTurnMode: DoublePageTurnMode
	zoomChoice: PerformanceZoomChoice
	zoomMode?: 'fit-width' | 'fit-page' | 'custom'
	zoomScale?: number
	interleaveSongs?: boolean
	tightCrop?: boolean
	scoreColorMode?: ScoreColorMode
	scoreBrightness?: number
	scoreSepia?: number
	isAppearancePopoverOpen?: boolean
	autoScrollMode?: AutoScrollMode
	autoScrollSpeed?: number
	autoScrollDelay?: number
	autoScrollRunning?: boolean
	autoScrollPaused?: boolean
	autoScrollCountdown?: number
	songDurationSeconds?: number | null
	isAutoScrollPopoverOpen?: boolean
	isPagePickerOpen?: boolean
	isDrawerOpen?: boolean
	showSetlistControls?: boolean
}>(), {
	zoomMode: undefined,
	zoomScale: 1,
	interleaveSongs: false,
	tightCrop: false,
	scoreColorMode: 'normal',
	scoreBrightness: 100,
	scoreSepia: 0,
	isAppearancePopoverOpen: undefined,
	autoScrollMode: 'speed',
	autoScrollSpeed: 35,
	autoScrollDelay: 0,
	autoScrollRunning: false,
	autoScrollPaused: false,
	autoScrollCountdown: 0,
	songDurationSeconds: null,
	isAutoScrollPopoverOpen: undefined,
	isPagePickerOpen: false,
	isDrawerOpen: false,
	showSetlistControls: true,
})

const emit = defineEmits<{
	prevSong: []
	prevPage: []
	nextPage: []
	nextSong: []
	changeLayout: [choice: PerformanceLayoutChoice]
	changeDoublePageTurnMode: [mode: DoublePageTurnMode]
	toggleZoom: []
	zoomIn: []
	zoomOut: []
	selectZoom: [value: string]
	toggleInterleave: []
	toggleTightCrop: []
	toggleNightMode: []
	'update:scoreColorMode': [mode: ScoreColorMode]
	'update:scoreBrightness': [brightness: number]
	'update:scoreSepia': [sepia: number]
	'update:appearancePopoverOpen': [open: boolean]
	toggleAutoScroll: []
	resetAutoScrollTop: []
	'update:autoScrollMode': [mode: AutoScrollMode]
	'update:autoScrollSpeed': [speed: number]
	adjustAutoScrollSpeed: [delta: number]
	'update:autoScrollDelay': [delay: number]
	'update:autoScrollPopoverOpen': [open: boolean]
	togglePagePicker: []
	toggleDrawer: []
	pauseAutoHide: []
	resumeAutoHide: []
}>()

interface LayoutOption {
	value: PerformanceLayoutChoice
	label: string
	icon: Component
}

const layoutOptions = computed<LayoutOption[]>(() => [
	{ value: 'auto', label: t('sheetmusic', 'Auto (Tablet)'), icon: TabletIcon },
	{ value: 'single', label: t('sheetmusic', 'Single page'), icon: FileDocumentOutlineIcon },
	{ value: 'double', label: t('sheetmusic', 'Two pages'), icon: BookOpenPageVariantOutlineIcon },
	{ value: 'continuous', label: t('sheetmusic', 'Scroll'), icon: ViewSequentialOutlineIcon },
])

const selectedLayoutOption = computed<LayoutOption>(
	() => layoutOptions.value.find((o) => o.value === props.layoutChoice) ?? layoutOptions.value[0],
)

const isLayoutPopoverOpen = ref(false)

function handleSelectLayout(value: PerformanceLayoutChoice) {
	emit('changeLayout', value)
	isLayoutPopoverOpen.value = false
}

watch(isLayoutPopoverOpen, (open) => {
	if (open) {
		emit('pauseAutoHide')
	} else {
		emit('resumeAutoHide')
	}
})
const turnModeSelectorRef = ref<InstanceType<typeof DoublePageTurnModeSelector> | null>(null)
const isZoomPopoverOpen = ref(false)

const effectiveZoomMode = computed<'fit-width' | 'fit-page' | 'custom'>(() => props.zoomMode ?? props.zoomChoice)
const zoomPercent = computed(() => Math.round((props.zoomScale || 1) * 100))
const zoomButtonLabel = computed(() => {
	if (effectiveZoomMode.value === 'fit-page') return t('sheetmusic', 'Fit Page')
	if (effectiveZoomMode.value === 'fit-width') return t('sheetmusic', 'Fit Width')
	return `${zoomPercent.value}%`
})

const ZOOM_PRESETS = computed(() => [
	{ value: 'fit-page', label: t('sheetmusic', 'Fit Page') },
	{ value: 'fit-width', label: t('sheetmusic', 'Fit Width') },
	{ value: '0.75', label: '75%' },
	{ value: '1', label: '100%' },
	{ value: '1.25', label: '125%' },
	{ value: '1.5', label: '150%' },
	{ value: '2', label: '200%' },
])

function isZoomPresetActive(value: string): boolean {
	if (value === 'fit-page' || value === 'fit-width') {
		return effectiveZoomMode.value === value
	}
	return effectiveZoomMode.value === 'custom' && Math.abs((props.zoomScale || 1) - Number(value)) < 0.02
}

function handleSelectZoomPreset(value: string) {
	emit('selectZoom', value)
	isZoomPopoverOpen.value = false
}

watch(isZoomPopoverOpen, (open) => {
	if (open) {
		emit('pauseAutoHide')
	} else {
		emit('resumeAutoHide')
	}
})

watch(() => props.visible, (visible) => {
	if (!visible) {
		turnModeSelectorRef.value?.close()
		isLayoutPopoverOpen.value = false
		isZoomPopoverOpen.value = false
	}
})

function onTurnModeMenuOpenChange(open: boolean) {
	if (open) {
		emit('pauseAutoHide')
	} else {
		emit('resumeAutoHide')
	}
}
</script>

<template>
	<footer
		v-show="visible"
		:class="$style.bottomBar"
		@mouseenter="emit('pauseAutoHide')"
		@mouseleave="emit('resumeAutoHide')"
		@focusin="emit('pauseAutoHide')"
		@focusout="emit('resumeAutoHide')">
		<div :class="$style.navGroup">
			<NcButton
				v-if="showSetlistControls"
				variant="secondary"
				:disabled="!hasPrevSong"
				:title="t('sheetmusic', 'Previous song')"
				:aria-label="t('sheetmusic', 'Previous song')"
				@click="emit('prevSong')">
				<template #icon><SkipPreviousIcon :size="20" /></template>
			</NcButton>
			<NcButton
				variant="secondary"
				:disabled="!hasPrevSong && !canGoPrevPage"
				:title="t('sheetmusic', 'Previous page')"
				:aria-label="t('sheetmusic', 'Previous page')"
				@click="emit('prevPage')">
				<template #icon><ChevronLeftIcon :size="20" /></template>
			</NcButton>
			<span :class="$style.pageStatus">
				{{ t('sheetmusic', 'Page {current} of {total}', { current: currentPageDisplay, total: totalPages || 1 }, { escape: false }) }}
			</span>
			<NcButton
				variant="secondary"
				:disabled="!hasNextSong && !canGoNextPage"
				:title="t('sheetmusic', 'Next page')"
				:aria-label="t('sheetmusic', 'Next page')"
				@click="emit('nextPage')">
				<template #icon><ChevronRightIcon :size="20" /></template>
			</NcButton>
			<NcButton
				v-if="showSetlistControls"
				variant="secondary"
				:disabled="!hasNextSong"
				:title="t('sheetmusic', 'Next song')"
				:aria-label="t('sheetmusic', 'Next song')"
				@click="emit('nextSong')">
				<template #icon><SkipNextIcon :size="20" /></template>
			</NcButton>
			<NcButton
				v-if="totalPages > 1 || hasPrevSong || hasNextSong"
				:variant="isPagePickerOpen ? 'primary' : 'secondary'"
				:aria-pressed="isPagePickerOpen"
				:aria-label="t('sheetmusic', 'Jump to page')"
				:title="t('sheetmusic', 'Jump to page')"
				@click="emit('togglePagePicker')">
				<template #icon><ViewGridOutlineIcon :size="20" /></template>
			</NcButton>
			<NcButton
				v-if="showSetlistControls"
				:variant="isDrawerOpen ? 'primary' : 'secondary'"
				:aria-pressed="isDrawerOpen"
				:aria-label="t('sheetmusic', 'Setlist items')"
				:title="t('sheetmusic', 'Setlist items')"
				@click="emit('toggleDrawer')">
				<template #icon><FormatListBulletedIcon :size="20" /></template>
			</NcButton>
		</div>

		<div :class="$style.modeGroup">
			<ViewportPopover
				v-model:open="isLayoutPopoverOpen"
				pane-test-id="performance-layout-popover"
				:pane-class="$style.zoomPopover"
				:gap="8">
				<template #trigger="{ toggle }">
					<NcButton
						:variant="isLayoutPopoverOpen ? 'primary' : 'secondary'"
						:aria-expanded="isLayoutPopoverOpen"
						:aria-label="t('sheetmusic', 'Page layout: {layout}', { layout: selectedLayoutOption.label })"
						:title="t('sheetmusic', 'Page layout')"
						data-test="performance-layout-select"
						@click="toggle">
						<template #icon><component :is="selectedLayoutOption.icon" :size="20" /></template>
						<span :class="$style.zoomBtnLabel">{{ selectedLayoutOption.label }}</span>
					</NcButton>
				</template>

				<div :class="$style.zoomPresetList">
					<button
						v-for="opt in layoutOptions"
						:key="opt.value"
						type="button"
						:class="[$style.zoomPresetBtn, $style.layoutOptionBtn, layoutChoice === opt.value && $style.zoomPresetActive]"
						:data-test="`performance-layout-option-${opt.value}`"
						@click="handleSelectLayout(opt.value)">
						<component :is="opt.icon" :size="18" />
						<span>{{ opt.label }}</span>
					</button>
				</div>
			</ViewportPopover>

			<ViewportPopover
				v-model:open="isZoomPopoverOpen"
				pane-test-id="performance-zoom-popover"
				:pane-class="$style.zoomPopover"
				:gap="8">
				<template #trigger="{ toggle }">
					<NcButton
						:variant="isZoomPopoverOpen ? 'primary' : 'secondary'"
						:aria-expanded="isZoomPopoverOpen"
						:aria-label="t('sheetmusic', 'Zoom: {zoom}', { zoom: zoomButtonLabel })"
						:title="t('sheetmusic', 'Zoom')"
						data-test="performance-zoom-button"
						@click="toggle">
						<template #icon><MagnifyIcon :size="20" /></template>
						<span :class="$style.zoomBtnLabel">{{ zoomButtonLabel }}</span>
					</NcButton>
				</template>

				<div :class="$style.zoomStepRow">
					<button
						type="button"
						:class="$style.zoomStepBtn"
						:aria-label="t('sheetmusic', 'Zoom out')"
						:title="t('sheetmusic', 'Zoom out')"
						data-test="performance-zoom-out"
						@click="emit('zoomOut')">
						<MagnifyMinusIcon :size="18" />
					</button>
					<span :class="$style.zoomReadout" data-test="performance-zoom-readout">{{ zoomPercent }}%</span>
					<button
						type="button"
						:class="$style.zoomStepBtn"
						:aria-label="t('sheetmusic', 'Zoom in')"
						:title="t('sheetmusic', 'Zoom in')"
						data-test="performance-zoom-in"
						@click="emit('zoomIn')">
						<MagnifyPlusIcon :size="18" />
					</button>
				</div>

				<div :class="$style.zoomPresetList">
					<button
						v-for="preset in ZOOM_PRESETS"
						:key="preset.value"
						type="button"
						:class="[$style.zoomPresetBtn, isZoomPresetActive(preset.value) && $style.zoomPresetActive]"
						:data-test="`performance-zoom-preset-${preset.value}`"
						@click="handleSelectZoomPreset(preset.value)">
						{{ preset.label }}
					</button>
				</div>
			</ViewportPopover>

			<DoublePageTurnModeSelector
				v-if="layoutChoice === 'auto' || effectiveLayout === 'double'"
				ref="turnModeSelectorRef"
				:model-value="doublePageTurnMode"
				@update:model-value="emit('changeDoublePageTurnMode', $event)"
				@update:open="onTurnModeMenuOpenChange" />

			<NcButton
				v-if="showSetlistControls && (layoutChoice === 'auto' || effectiveLayout === 'double')"
				:variant="interleaveSongs ? 'primary' : 'secondary'"
				:aria-pressed="interleaveSongs"
				:aria-label="t('sheetmusic', 'Interleave last page of current song with first page of next song')"
				:title="t('sheetmusic', 'Interleave last page of current song with first page of next song')"
				@click="emit('toggleInterleave')">
				<template #icon><CompareHorizontalIcon :size="20" /></template>
			</NcButton>

			<NcButton
				:variant="tightCrop ? 'primary' : 'secondary'"
				:aria-pressed="tightCrop"
				:aria-label="t('sheetmusic', 'Tight on-the-fly crop')"
				:title="t('sheetmusic', 'Tight on-the-fly crop')"
				data-test="performance-bottom-crop-toggle"
				@click="emit('toggleTightCrop')">
				<template #icon><CropIcon :size="20" /></template>
			</NcButton>

			<PerformanceAutoScrollControl
				:open="isAutoScrollPopoverOpen"
				:mode="autoScrollMode"
				:speed-px-per-sec="autoScrollSpeed"
				:start-delay-seconds="autoScrollDelay"
				:is-running="autoScrollRunning"
				:is-paused="autoScrollPaused"
				:countdown-remaining="autoScrollCountdown"
				:song-duration-seconds="songDurationSeconds"
				@toggle="emit('toggleAutoScroll')"
				@reset-to-top="emit('resetAutoScrollTop')"
				@update:mode="emit('update:autoScrollMode', $event)"
				@update:speed-px-per-sec="emit('update:autoScrollSpeed', $event)"
				@adjust-speed="emit('adjustAutoScrollSpeed', $event)"
				@update:start-delay-seconds="emit('update:autoScrollDelay', $event)"
				@update:open="emit('update:autoScrollPopoverOpen', $event)" />

			<NightModeSplitButton
				:open="isAppearancePopoverOpen"
				:score-color-mode="scoreColorMode"
				:score-brightness="scoreBrightness"
				:score-sepia="scoreSepia"
				toggle-test-id="performance-bottom-night-toggle"
				@toggle-night-mode="emit('toggleNightMode')"
				@update:score-color-mode="emit('update:scoreColorMode', $event)"
				@update:score-brightness="emit('update:scoreBrightness', $event)"
				@update:score-sepia="emit('update:scoreSepia', $event)"
				@update:open="emit('update:appearancePopoverOpen', $event)" />
		</div>
	</footer>
</template>

<style module>
.bottomBar {
	position: absolute;
	bottom: 0;
	left: 0;
	right: 0;
	z-index: 30;
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	padding: 8px 16px;
	border-top: 1px solid var(--color-border);
	background-color: var(--color-main-background);
	box-shadow: 0 -2px 12px rgba(0, 0, 0, 0.12);
}

.navGroup {
	display: flex;
	align-items: center;
	gap: 6px;
}

.pageStatus {
	font-size: 0.9rem;
	font-weight: 500;
	padding: 0 8px;
	white-space: nowrap;
}

.modeGroup {
	display: flex;
	align-items: center;
	gap: 8px;
	flex-wrap: wrap;
}

.layoutSelect {
	width: 156px;
	min-width: 146px;
}

.zoomBtnLabel {
	font-size: 0.85rem;
	font-variant-numeric: tabular-nums;
	white-space: nowrap;
}

.zoomPopover {
	width: 176px;
	padding: 8px;
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.zoomStepRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 6px;
	padding-bottom: 6px;
	border-bottom: 1px solid var(--color-border);
}

button[type='button'].zoomStepBtn {
	width: 32px;
	height: 32px;
	min-height: 32px;
	margin: 0;
	padding: 0;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 6px);
	background: var(--color-main-background);
	color: var(--color-main-text);
	cursor: pointer;
}

button[type='button'].zoomStepBtn:hover {
	background: var(--color-background-hover);
}

.zoomReadout {
	font-size: 0.85rem;
	font-weight: 600;
	font-variant-numeric: tabular-nums;
	color: var(--color-main-text);
}

.zoomPresetList {
	display: flex;
	flex-direction: column;
	gap: 2px;
}

button[type='button'].zoomPresetBtn {
	width: 100%;
	min-height: 30px;
	margin: 0;
	padding: 4px 10px;
	border: none;
	border-radius: var(--border-radius, 6px);
	background: transparent;
	color: var(--color-main-text);
	font-size: 0.84rem;
	text-align: left;
	cursor: pointer;
}

button[type='button'].zoomPresetBtn:hover {
	background: var(--color-background-hover);
}

button[type='button'].zoomPresetActive {
	background: var(--color-primary-element-light, rgba(0, 130, 201, 0.14));
	color: var(--color-primary-element, #0082c9);
	font-weight: 600;
}

button[type='button'].layoutOptionBtn {
	display: inline-flex;
	align-items: center;
	gap: 8px;
}

.layoutSelect :deep(.vs__selected),
.layoutSelect :deep(.vs__search) {
	color: var(--color-main-text);
}

.layoutSelect :deep(.vs__open-indicator) {
	fill: var(--color-main-text);
}

:global(.vs__dropdown-menu) {
	z-index: 100030 !important;
}

@media (max-width: 640px) {
	.bottomBar {
		flex-wrap: nowrap;
		overflow-x: auto;
		padding: 6px 8px;
		gap: 6px;
		scrollbar-width: none;
	}

	.bottomBar::-webkit-scrollbar {
		display: none;
	}

	.modeGroup {
		flex-wrap: nowrap;
		flex-shrink: 0;
		gap: 6px;
	}

	.navGroup {
		flex-shrink: 0;
		gap: 4px;
	}

	.pageStatus {
		font-size: 0.8rem;
		padding: 0 4px;
	}

	.layoutSelect {
		width: 128px;
		min-width: 118px;
	}
}
</style>
