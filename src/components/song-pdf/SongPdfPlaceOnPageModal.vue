<!--
  - SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import FitToPageOutline from 'vue-material-design-icons/FitToPageOutline.vue'
import CropPortrait from 'vue-material-design-icons/CropPortrait.vue'
import CropLandscape from 'vue-material-design-icons/CropLandscape.vue'
import AlignVerticalTop from 'vue-material-design-icons/AlignVerticalTop.vue'
import AlignVerticalCenter from 'vue-material-design-icons/AlignVerticalCenter.vue'
import AlignVerticalBottom from 'vue-material-design-icons/AlignVerticalBottom.vue'
import AlignHorizontalLeft from 'vue-material-design-icons/AlignHorizontalLeft.vue'
import AlignHorizontalCenter from 'vue-material-design-icons/AlignHorizontalCenter.vue'
import AlignHorizontalRight from 'vue-material-design-icons/AlignHorizontalRight.vue'
import ChevronLeft from 'vue-material-design-icons/ChevronLeft.vue'
import ChevronRight from 'vue-material-design-icons/ChevronRight.vue'
import AlertCircle from 'vue-material-design-icons/AlertCircle.vue'
import CheckCircle from 'vue-material-design-icons/CheckCircle.vue'
import type { PageCrop } from './crop-types'
import { cleanupPdfJsPage, getEffectivePageRotation, releaseCanvas, renderPdfPageToCanvas } from '../../utils/pdfjs'
import { getEffectivePageDimensions } from './pdf-join-engine'
import {
	PAPER_SIZE_LIST,
	computePlacementRect,
	getTargetPageDimensions,
	type HorizontalAlign,
	type PageOrientation,
	type PaperSizeId,
	type PlaceScaleMode,
	type VerticalAlign,
} from './pdf-place-on-page-engine'

export interface PlaceOnPageModalResult {
	scope: 'current' | 'all'
	pageNum: number
	paperSize: PaperSizeId
	orientation: PageOrientation
	verticalAlign: VerticalAlign
	horizontalAlign: HorizontalAlign
	margin: number
	scaleMode: PlaceScaleMode
	scalePercent: number
}

const props = withDefaults(
	defineProps<{
		open: boolean
		pdf: any
		totalPages: number
		initialPage?: number
		pageCrops?: Record<number, PageCrop>
		pageRotations?: number[]
	}>(),
	{
		initialPage: 1,
		pageCrops: () => ({}),
		pageRotations: () => [],
	},
)

const emit = defineEmits<{
	'update:open': [value: boolean]
	'place': [options: PlaceOnPageModalResult]
}>()

const currentPage = ref(props.initialPage || 1)
const scope = ref<'current' | 'all'>(props.totalPages > 1 ? 'all' : 'current')
const paperSize = ref<PaperSizeId>('a4')
const orientation = ref<PageOrientation>('portrait')
const verticalAlign = ref<VerticalAlign>('center')
const horizontalAlign = ref<HorizontalAlign>('center')
const margin = ref(0)
const scaleMode = ref<PlaceScaleMode>('fit')
const scalePercent = ref(100)

const previewCanvasRef = ref<HTMLCanvasElement>()
const isRenderingPreview = ref(false)
const sourcePageDim = ref({ width: 595.28, height: 420 })

const currentCrop = computed(() => props.pageCrops?.[currentPage.value])
const currentRotation = computed(() => props.pageRotations?.[currentPage.value - 1] ?? 0)

const effectiveSourceDim = computed(() =>
	getEffectivePageDimensions(
		sourcePageDim.value.width,
		sourcePageDim.value.height,
		currentCrop.value,
		currentRotation.value,
	),
)

const targetDim = computed(() => getTargetPageDimensions(paperSize.value, orientation.value))

const placement = computed(() =>
	computePlacementRect(
		effectiveSourceDim.value.width,
		effectiveSourceDim.value.height,
		targetDim.value.width,
		targetDim.value.height,
		{
			verticalAlign: verticalAlign.value,
			horizontalAlign: horizontalAlign.value,
			margin: margin.value,
			scaleMode: scaleMode.value,
			scalePercent: scalePercent.value,
		},
	),
)

const sourceOrientationLabel = computed(() => {
	const { width, height } = effectiveSourceDim.value
	if (width > height + 1) return t('sheetmusic', 'Landscape')
	if (height > width + 1) return t('sheetmusic', 'Portrait')
	return t('sheetmusic', 'Square')
})

const targetOrientationLabel = computed(() =>
	orientation.value === 'portrait' ? t('sheetmusic', 'Portrait') : t('sheetmusic', 'Landscape'),
)

const marginMm = computed(() => Math.round((margin.value / 72) * 25.4))

const previewSheetStyle = computed(() => {
	const aspect = targetDim.value.width / targetDim.value.height
	if (aspect >= 1) {
		return {
			width: '260px',
			height: `${Math.round(260 / aspect)}px`,
		}
	}
	return {
		height: '320px',
		width: `${Math.round(320 * aspect)}px`,
	}
})

const previewContentStyle = computed(() => {
	const tw = targetDim.value.width || 1
	const th = targetDim.value.height || 1
	return {
		left: `${(placement.value.x / tw) * 100}%`,
		top: `${(placement.value.y / th) * 100}%`,
		width: `${(placement.value.width / tw) * 100}%`,
		height: `${(placement.value.height / th) * 100}%`,
	}
})

const previewMarginGuideStyle = computed(() => {
	if (margin.value <= 0) return null
	const tw = targetDim.value.width || 1
	const th = targetDim.value.height || 1
	const insetX = (margin.value / tw) * 100
	const insetY = (margin.value / th) * 100
	return {
		left: `${insetX}%`,
		right: `${insetX}%`,
		top: `${insetY}%`,
		bottom: `${insetY}%`,
	}
})

async function renderPreview() {
	if (!props.pdf || !props.open) return
	isRenderingPreview.value = true
	let pdfPage: any = null
	try {
		pdfPage = await props.pdf.getPage(currentPage.value)
		const effectiveRot = getEffectivePageRotation(pdfPage, currentRotation.value)
		const baseVp = pdfPage.getViewport({ scale: 1.0, rotation: effectiveRot })
		sourcePageDim.value = { width: baseVp.width, height: baseVp.height }

		const canvas = previewCanvasRef.value
		if (!canvas) return

		const renderScale = Math.min(1.5, 420 / Math.max(1, baseVp.width, baseVp.height))
		const renderVp = pdfPage.getViewport({ scale: renderScale, rotation: effectiveRot })
		const crop = currentCrop.value
		const hasCrop = Boolean(crop && (crop.left > 0.005 || crop.top > 0.005 || crop.width < 0.995 || crop.height < 0.995))

		if (hasCrop && crop && typeof document !== 'undefined') {
			const offCanvas = document.createElement('canvas')
			try {
				const { pixelWidth, pixelHeight } = await renderPdfPageToCanvas(pdfPage, offCanvas, renderVp, {
					applyCssSize: false,
				})
				const sx = Math.round(crop.left * pixelWidth)
				const sy = Math.round(crop.top * pixelHeight)
				const sw = Math.max(1, Math.round(crop.width * pixelWidth))
				const sh = Math.max(1, Math.round(crop.height * pixelHeight))
				canvas.width = sw
				canvas.height = sh
				const ctx = canvas.getContext('2d')
				if (ctx) {
					ctx.drawImage(offCanvas, sx, sy, sw, sh, 0, 0, sw, sh)
					return
				}
			} finally {
				releaseCanvas(offCanvas)
			}
		}

		await renderPdfPageToCanvas(pdfPage, canvas, renderVp, {
			applyCssSize: false,
			backgroundColor: null,
		})
	} catch (err) {
		console.warn('Failed to render place-on-page preview:', err)
	} finally {
		cleanupPdfJsPage(pdfPage)
		isRenderingPreview.value = false
	}
}

watch(
	() => [props.open, currentPage.value],
	async ([isOpen]) => {
		if (isOpen) {
			await nextTick()
			renderPreview()
		}
	},
	{ immediate: true },
)

watch(
	() => props.initialPage,
	(init) => {
		if (init && init >= 1 && init <= props.totalPages) {
			currentPage.value = init
		}
	},
)

watch(
	() => props.open,
	(isOpen) => {
		if (isOpen) {
			currentPage.value = Math.max(1, Math.min(props.totalPages || 1, props.initialPage || 1))
			scope.value = props.totalPages > 1 ? 'all' : 'current'
		}
	},
)

function stepPage(delta: number) {
	const next = currentPage.value + delta
	if (next >= 1 && next <= props.totalPages) {
		currentPage.value = next
	}
}

function selectFitToPage() {
	scaleMode.value = 'fit'
	scalePercent.value = 100
}

function resetPlacement() {
	verticalAlign.value = 'center'
	horizontalAlign.value = 'center'
	margin.value = 0
	scaleMode.value = 'fit'
	scalePercent.value = 100
}

function handleApply() {
	emit('place', {
		scope: props.totalPages <= 1 ? 'current' : scope.value,
		pageNum: currentPage.value,
		paperSize: paperSize.value,
		orientation: orientation.value,
		verticalAlign: verticalAlign.value,
		horizontalAlign: horizontalAlign.value,
		margin: margin.value,
		scaleMode: scaleMode.value,
		scalePercent: scalePercent.value,
	})
	emit('update:open', false)
}

function handleClose() {
	emit('update:open', false)
}

const applyButtonLabel = computed(() => {
	if (props.totalPages > 1 && scope.value === 'all') {
		return t('sheetmusic', 'Place All {count} Pages', { count: props.totalPages }, { escape: false })
	}
	return t('sheetmusic', 'Place on Page')
})
</script>

<template>
	<NcDialog
		v-if="open"
		:open="open"
		size="large"
		:can-close="true"
		:name="t('sheetmusic', 'Place Score on Blank Page')"
		@update:open="emit('update:open', $event)">
		<div :class="$style.dialogBody">
			<div :class="$style.contentLayout">
				<!-- Left Column: Controls -->
				<div :class="$style.controlsColumn">
					<!-- Scope Selector (only when multi-page) -->
					<div v-if="totalPages > 1" :class="$style.sectionGroup">
						<span :class="$style.sectionLabel">{{ t('sheetmusic', 'Apply to:') }}</span>
						<div :class="$style.segmentedRow" role="group" :aria-label="t('sheetmusic', 'Pages to place')">
							<button
								type="button"
								:class="[$style.segmentBtn, scope === 'current' && $style.segmentBtnActive]"
								data-test="scope-current-btn"
								@click="scope = 'current'">
								{{ t('sheetmusic', 'Page {p} only', { p: currentPage }, { escape: false }) }}
							</button>
							<button
								type="button"
								:class="[$style.segmentBtn, scope === 'all' && $style.segmentBtnActive]"
								data-test="scope-all-btn"
								@click="scope = 'all'">
								{{ t('sheetmusic', 'All {count} pages', { count: totalPages }, { escape: false }) }}
							</button>
						</div>
					</div>

					<!-- Paper Size -->
					<div :class="$style.sectionGroup">
						<span :class="$style.sectionLabel">{{ t('sheetmusic', 'Target Page Size:') }}</span>
						<div :class="$style.paperGrid" role="group" :aria-label="t('sheetmusic', 'Paper size')">
							<button
								v-for="spec in PAPER_SIZE_LIST"
								:key="spec.id"
								type="button"
								:class="[$style.paperBtn, paperSize === spec.id && $style.segmentBtnActive]"
								:data-test="`paper-size-${spec.id}`"
								@click="paperSize = spec.id">
								<span :class="$style.paperName">{{ spec.label }}</span>
								<span :class="$style.paperMetric">{{ spec.metricLabel }}</span>
							</button>
						</div>
					</div>

					<!-- Orientation -->
					<div :class="$style.sectionGroup">
						<span :class="$style.sectionLabel">{{ t('sheetmusic', 'Orientation:') }}</span>
						<div :class="$style.segmentedRow" role="group" :aria-label="t('sheetmusic', 'Page orientation')">
							<button
								type="button"
								:class="[$style.segmentBtn, orientation === 'portrait' && $style.segmentBtnActive]"
								data-test="orientation-portrait-btn"
								@click="orientation = 'portrait'">
								<CropPortrait :size="16" />
								<span>{{ t('sheetmusic', 'Portrait') }}</span>
							</button>
							<button
								type="button"
								:class="[$style.segmentBtn, orientation === 'landscape' && $style.segmentBtnActive]"
								data-test="orientation-landscape-btn"
								@click="orientation = 'landscape'">
								<CropLandscape :size="16" />
								<span>{{ t('sheetmusic', 'Landscape') }}</span>
							</button>
						</div>
					</div>

					<!-- Alignment -->
					<div :class="$style.sectionGroup">
						<span :class="$style.sectionLabel">{{ t('sheetmusic', 'Position on Page:') }}</span>
						<div :class="$style.alignRows">
							<div :class="$style.segmentedRow" role="group" :aria-label="t('sheetmusic', 'Vertical alignment')">
								<button
									type="button"
									:class="[$style.segmentBtn, verticalAlign === 'top' && $style.segmentBtnActive]"
									data-test="valign-top-btn"
									@click="verticalAlign = 'top'">
									<AlignVerticalTop :size="16" />
									<span>{{ t('sheetmusic', 'Top') }}</span>
								</button>
								<button
									type="button"
									:class="[$style.segmentBtn, verticalAlign === 'center' && $style.segmentBtnActive]"
									data-test="valign-center-btn"
									@click="verticalAlign = 'center'">
									<AlignVerticalCenter :size="16" />
									<span>{{ t('sheetmusic', 'Center') }}</span>
								</button>
								<button
									type="button"
									:class="[$style.segmentBtn, verticalAlign === 'bottom' && $style.segmentBtnActive]"
									data-test="valign-bottom-btn"
									@click="verticalAlign = 'bottom'">
									<AlignVerticalBottom :size="16" />
									<span>{{ t('sheetmusic', 'Bottom') }}</span>
								</button>
							</div>
							<div :class="$style.segmentedRow" role="group" :aria-label="t('sheetmusic', 'Horizontal alignment')">
								<button
									type="button"
									:class="[$style.segmentBtn, horizontalAlign === 'left' && $style.segmentBtnActive]"
									data-test="halign-left-btn"
									@click="horizontalAlign = 'left'">
									<AlignHorizontalLeft :size="16" />
									<span>{{ t('sheetmusic', 'Left') }}</span>
								</button>
								<button
									type="button"
									:class="[$style.segmentBtn, horizontalAlign === 'center' && $style.segmentBtnActive]"
									data-test="halign-center-btn"
									@click="horizontalAlign = 'center'">
									<AlignHorizontalCenter :size="16" />
									<span>{{ t('sheetmusic', 'Center') }}</span>
								</button>
								<button
									type="button"
									:class="[$style.segmentBtn, horizontalAlign === 'right' && $style.segmentBtnActive]"
									data-test="halign-right-btn"
									@click="horizontalAlign = 'right'">
									<AlignHorizontalRight :size="16" />
									<span>{{ t('sheetmusic', 'Right') }}</span>
								</button>
							</div>
						</div>
					</div>

					<!-- Scaling & Margin -->
					<div :class="$style.sectionGroup">
						<div :class="$style.sectionHeaderRow">
							<span :class="$style.sectionLabel">{{ t('sheetmusic', 'Sizing & Margins:') }}</span>
							<button
								type="button"
								:class="$style.resetBtn"
								:disabled="verticalAlign === 'center' && horizontalAlign === 'center' && margin === 0 && scaleMode === 'fit' && scalePercent === 100"
								@click="resetPlacement">
								{{ t('sheetmusic', 'Reset') }}
							</button>
						</div>

						<div :class="$style.segmentedRow" role="group" :aria-label="t('sheetmusic', 'Scale mode')">
							<button
								type="button"
								:class="[$style.segmentBtn, scaleMode === 'fit' && $style.segmentBtnActive]"
								data-test="scale-mode-fit-btn"
								@click="selectFitToPage">
								{{ t('sheetmusic', 'Fit to Page') }}
							</button>
							<button
								type="button"
								:class="[$style.segmentBtn, scaleMode === 'original' && $style.segmentBtnActive]"
								data-test="scale-mode-original-btn"
								@click="scaleMode = 'original'">
								{{ t('sheetmusic', 'Original Size') }}
							</button>
						</div>

						<div :class="$style.sliderControlRow">
							<div :class="$style.sliderHeader">
								<span>{{ t('sheetmusic', 'Scale:') }}</span>
								<span :class="$style.sliderValue">{{ scalePercent }}%</span>
							</div>
							<input
								v-model.number="scalePercent"
								type="range"
								min="25"
								max="150"
								step="1"
								:class="$style.slider"
								:aria-label="t('sheetmusic', 'Scale percentage')"
								data-test="place-scale-slider">
						</div>

						<div :class="$style.sliderControlRow">
							<div :class="$style.sliderHeader">
								<span>{{ t('sheetmusic', 'Margin:') }}</span>
								<span :class="$style.sliderValue">{{ margin }} pt ({{ marginMm }} mm)</span>
							</div>
							<input
								v-model.number="margin"
								type="range"
								min="0"
								max="72"
								step="2"
								:class="$style.slider"
								:aria-label="t('sheetmusic', 'Page margin')"
								data-test="place-margin-slider">
						</div>
					</div>

					<!-- Dimensions & Fit Status -->
					<div v-if="placement.exceedsPage" :class="$style.bannerWarning" data-test="exceeds-page-warning">
						<AlertCircle :size="18" :class="$style.bannerWarningIcon" />
						<div>
							<strong>{{ t('sheetmusic', 'Score extends past the page edges') }}</strong>
							<div :class="$style.bannerSub">
								{{ t('sheetmusic', 'Reduce scale or choose "Fit to Page" to prevent clipping.') }}
							</div>
						</div>
					</div>
					<div v-else :class="$style.bannerInfo" data-test="dimensions-summary">
						<CheckCircle :size="18" :class="$style.bannerInfoIcon" />
						<div>
							<strong>
								{{ Math.round(effectiveSourceDim.width) }} × {{ Math.round(effectiveSourceDim.height) }} pt ({{ sourceOrientationLabel }})
								→ {{ Math.round(targetDim.width) }} × {{ Math.round(targetDim.height) }} pt ({{ targetOrientationLabel }})
							</strong>
							<div :class="$style.bannerSub">
								{{ t('sheetmusic', 'Content drawn at {w} × {h} pt on blank {size} {orient} page.', {
									w: Math.round(placement.width),
									h: Math.round(placement.height),
									size: PAPER_SIZE_LIST.find((s) => s.id === paperSize)?.label ?? 'A4',
									orient: targetOrientationLabel.toLowerCase(),
								}, { escape: false }) }}
							</div>
						</div>
					</div>
				</div>

				<!-- Right Column: Live Target Sheet Preview -->
				<div :class="$style.previewColumn">
					<div :class="$style.previewHeader">
						<span :class="$style.previewTitle">{{ t('sheetmusic', 'Page Preview:') }}</span>
						<div v-if="totalPages > 1" :class="$style.pageStepper">
							<button
								type="button"
								:class="$style.stepBtn"
								:disabled="currentPage <= 1"
								:title="t('sheetmusic', 'Previous page')"
								:aria-label="t('sheetmusic', 'Previous page')"
								data-test="preview-prev-page-btn"
								@click="stepPage(-1)">
								<ChevronLeft :size="16" />
							</button>
							<span :class="$style.pageCounter" data-test="preview-page-counter">
								{{ t('sheetmusic', 'p. {current} / {total}', { current: currentPage, total: totalPages }, { escape: false }) }}
							</span>
							<button
								type="button"
								:class="$style.stepBtn"
								:disabled="currentPage >= totalPages"
								:title="t('sheetmusic', 'Next page')"
								:aria-label="t('sheetmusic', 'Next page')"
								data-test="preview-next-page-btn"
								@click="stepPage(1)">
								<ChevronRight :size="16" />
							</button>
						</div>
					</div>
					<div :class="$style.previewCanvasContainer">
						<div
							:class="$style.previewSheet"
							:style="previewSheetStyle"
							data-test="preview-target-sheet">
							<div
								v-if="previewMarginGuideStyle"
								:class="$style.marginGuide"
								:style="previewMarginGuideStyle"
								aria-hidden="true" />
							<div
								:class="$style.previewContentSlot"
								:style="previewContentStyle"
								data-test="preview-content-slot">
								<canvas ref="previewCanvasRef" :class="$style.previewCanvas" />
							</div>
						</div>
					</div>
				</div>
			</div>

			<!-- Dialog Footer -->
			<div :class="$style.dialogFooter">
				<NcButton variant="secondary" @click="handleClose">
					<template #icon>
						<CloseIcon :size="18" />
					</template>
					{{ t('sheetmusic', 'Cancel') }}
				</NcButton>

				<NcButton
					variant="primary"
					data-test="confirm-place-on-page-btn"
					@click="handleApply">
					<template #icon>
						<FitToPageOutline :size="18" />
					</template>
					{{ applyButtonLabel }}
				</NcButton>
			</div>
		</div>
	</NcDialog>
</template>

<style module>
.dialogBody {
	display: flex;
	flex-direction: column;
	gap: 16px;
	padding: 8px 16px 16px;
	width: min(840px, 92vw);
	max-width: 100%;
	box-sizing: border-box;
}

.contentLayout {
	display: flex;
	gap: 24px;
	align-items: flex-start;
}

.controlsColumn {
	flex: 1.15;
	display: flex;
	flex-direction: column;
	gap: 14px;
	min-width: 300px;
}

.previewColumn {
	flex: 0.95;
	display: flex;
	flex-direction: column;
	align-items: center;
	min-width: 260px;
}

.sectionGroup {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.sectionHeaderRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.sectionLabel {
	font-size: 13px;
	font-weight: 600;
	color: var(--color-main-text);
}

.segmentedRow {
	display: flex;
	gap: 6px;
}

.segmentBtn {
	flex: 1;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 5px;
	padding: 6px 10px;
	border: 1px solid var(--color-border);
	border-radius: 6px;
	background-color: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 12px;
	font-weight: 500;
	cursor: pointer;
	transition: background-color 0.15s ease, border-color 0.15s ease;
}

.segmentBtn:hover {
	background-color: var(--color-background-hover);
}

.paperGrid {
	display: grid;
	grid-template-columns: repeat(2, 1fr);
	gap: 6px;
}

.paperBtn {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 1px;
	padding: 6px 10px;
	border: 1px solid var(--color-border);
	border-radius: 6px;
	background-color: var(--color-main-background);
	color: var(--color-main-text);
	cursor: pointer;
	transition: background-color 0.15s ease, border-color 0.15s ease;
	text-align: left;
}

.paperBtn:hover {
	background-color: var(--color-background-hover);
}

.paperName {
	font-size: 12px;
	font-weight: 600;
}

.paperMetric {
	font-size: 11px;
	color: var(--color-text-maxcontrast);
}

.segmentBtnActive {
	border-color: var(--color-primary-element);
	box-shadow: inset 0 0 0 1px var(--color-primary-element);
	background-color: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
	font-weight: 600;
}

.segmentBtnActive:hover {
	background-color: var(--color-primary-element-light-hover, var(--color-primary-element-light));
}

.segmentBtnActive .paperMetric {
	color: var(--color-primary-element-light-text, var(--color-text-maxcontrast));
	opacity: 0.85;
}

.alignRows {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.resetBtn {
	font-size: 11px;
	padding: 2px 8px;
	border: 1px solid var(--color-border);
	border-radius: 4px;
	background-color: var(--color-main-background);
	color: var(--color-text-maxcontrast);
	cursor: pointer;
}

.resetBtn:disabled {
	opacity: 0.45;
	cursor: default;
}

.sliderControlRow {
	display: flex;
	flex-direction: column;
	gap: 4px;
	background-color: var(--color-background-hover);
	padding: 6px 10px;
	border-radius: 6px;
}

.sliderHeader {
	display: flex;
	justify-content: space-between;
	align-items: center;
	font-size: 12px;
	font-weight: 500;
	color: var(--color-main-text);
}

.sliderValue {
	font-size: 11px;
	color: var(--color-text-maxcontrast);
}

.slider {
	width: 100%;
	cursor: pointer;
	height: 5px;
	accent-color: var(--color-primary-element);
}

.bannerInfo {
	display: flex;
	align-items: flex-start;
	gap: 8px;
	padding: 8px 12px;
	background-color: var(--color-background-hover);
	border: 1px solid var(--color-border-dark, var(--color-border));
	border-radius: var(--border-radius, 6px);
	color: var(--color-main-text);
	font-size: 12px;
}

.bannerInfoIcon {
	color: var(--color-element-success, var(--color-success-text));
	flex-shrink: 0;
}

.bannerWarning {
	display: flex;
	align-items: flex-start;
	gap: 8px;
	padding: 8px 12px;
	background-color: var(--color-warning);
	border: 1px solid var(--color-element-warning, var(--color-warning-text));
	border-radius: var(--border-radius, 6px);
	color: var(--color-warning-text);
	font-size: 12px;
}

.bannerWarningIcon {
	color: var(--color-warning-text);
	flex-shrink: 0;
}

.bannerSub {
	font-size: 11px;
	margin-top: 2px;
	opacity: 0.88;
}

.previewHeader {
	display: flex;
	align-items: center;
	justify-content: space-between;
	width: 100%;
	margin-bottom: 8px;
}

.previewTitle {
	font-size: 13px;
	font-weight: 600;
	color: var(--color-main-text);
}

.pageStepper {
	display: inline-flex;
	align-items: center;
	gap: 4px;
}

.stepBtn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 24px;
	height: 24px;
	border: 1px solid var(--color-border);
	border-radius: 4px;
	background-color: var(--color-main-background);
	color: var(--color-main-text);
	cursor: pointer;
	padding: 0;
}

.stepBtn:disabled {
	opacity: 0.4;
	cursor: default;
}

.pageCounter {
	font-size: 12px;
	color: var(--color-text-maxcontrast);
	min-width: 56px;
	text-align: center;
}

.previewCanvasContainer {
	display: flex;
	align-items: center;
	justify-content: center;
	background-color: var(--color-background-hover);
	border: 1px solid var(--color-border);
	border-radius: 8px;
	padding: 18px;
	width: 100%;
	min-height: 360px;
	box-sizing: border-box;
}

.previewSheet {
	position: relative;
	background-color: #ffffff;
	border: 1px solid var(--color-border-dark, var(--color-border));
	box-shadow: 0 4px 14px var(--color-box-shadow, rgba(0, 0, 0, 0.14));
	overflow: hidden;
	transition: width 0.15s ease, height 0.15s ease;
}

.marginGuide {
	position: absolute;
	border: 1px dashed var(--color-primary-element);
	opacity: 0.55;
	pointer-events: none;
	z-index: 2;
}

.previewContentSlot {
	position: absolute;
	display: flex;
	align-items: center;
	justify-content: center;
	outline: 1px solid color-mix(in srgb, var(--color-primary-element) 35%, transparent);
}

.previewCanvas {
	width: 100%;
	height: 100%;
	display: block;
}

.dialogFooter {
	display: flex;
	justify-content: flex-end;
	gap: 12px;
	border-top: 1px solid var(--color-border);
	padding-top: 12px;
	margin-top: 4px;
}

@media (max-width: 768px) {
	.dialogBody {
		width: 100%;
		padding: 8px 10px 12px;
	}

	.contentLayout {
		flex-direction: column;
		gap: 16px;
	}

	.controlsColumn,
	.previewColumn {
		min-width: 0;
		width: 100%;
	}
}
</style>
