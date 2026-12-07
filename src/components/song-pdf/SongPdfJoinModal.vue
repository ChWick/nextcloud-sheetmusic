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
import TableMergeCells from 'vue-material-design-icons/TableMergeCells.vue'
import SongPdfJoinControls from './SongPdfJoinControls.vue'
import SongPdfJoinCanvas from './SongPdfJoinCanvas.vue'
import type { PageCrop } from './crop-types'
import { cleanupPdfJsPage, getEffectivePageRotation, releaseCanvas, renderPdfPageToCanvas } from '../../utils/pdfjs'
import {
	computeInitialHalfPlacements,
	getEffectivePageDimensions,
	type JoinLayout,
	type JoinPagePlacementBox,
} from './pdf-join-engine'
import {
	getTargetPageDimensions,
	type PageOrientation,
	type PaperSizeId,
} from './pdf-place-on-page-engine'

export interface JoinModalResult {
	pageA: number
	pageB: number
	layout: JoinLayout
	paperSize: PaperSizeId
	orientation: PageOrientation
	boxA: JoinPagePlacementBox
	boxB: JoinPagePlacementBox
	fitToStandardPage: boolean
	scaleToFit: boolean
	gap: number
	scaleA: number
	scaleB: number
}

const props = withDefaults(
	defineProps<{
		open: boolean
		pdf: any
		totalPages: number
		initialPageA?: number
		initialPageB?: number
		pageCrops?: Record<number, PageCrop>
		pageRotations?: number[]
	}>(),
	{
		initialPageA: 1,
		initialPageB: 2,
		pageCrops: () => ({}),
		pageRotations: () => [],
	},
)

const emit = defineEmits<{
	'update:open': [value: boolean]
	'join': [options: JoinModalResult]
}>()

const pageA = ref(props.initialPageA || 1)
const pageB = ref(props.initialPageB || Math.min(2, props.totalPages))
const paperSize = ref<PaperSizeId>('a4')
const orientation = ref<PageOrientation>('portrait')
const layout = ref<JoinLayout>('vertical')
const selectedSlot = ref<'a' | 'b'>('a')

const canvasComponentRef = ref<InstanceType<typeof SongPdfJoinCanvas>>()
const isRenderingPreview = ref(false)

const pageDimA = ref({ width: 595.28, height: 841.89 })
const pageDimB = ref({ width: 595.28, height: 841.89 })

const cropA = computed(() => props.pageCrops?.[pageA.value])
const cropB = computed(() => props.pageCrops?.[pageB.value])
const rotA = computed(() => props.pageRotations?.[pageA.value - 1] ?? 0)
const rotB = computed(() => props.pageRotations?.[pageB.value - 1] ?? 0)

const effectiveDimA = computed(() =>
	getEffectivePageDimensions(pageDimA.value.width, pageDimA.value.height, cropA.value, rotA.value),
)
const effectiveDimB = computed(() =>
	getEffectivePageDimensions(pageDimB.value.width, pageDimB.value.height, cropB.value, rotB.value),
)

const targetDim = computed(() => getTargetPageDimensions(paperSize.value, orientation.value))

const boxA = ref<JoinPagePlacementBox>({ x: 0.02, y: 0.02, width: 0.96, height: 0.46 })
const boxB = ref<JoinPagePlacementBox>({ x: 0.02, y: 0.52, width: 0.96, height: 0.46 })

function resetHalfLayout() {
	const initial = computeInitialHalfPlacements(
		effectiveDimA.value,
		effectiveDimB.value,
		targetDim.value,
		layout.value,
	)
	boxA.value = initial.boxA
	boxB.value = initial.boxB
}

function swapPages() {
	const prevA = pageA.value
	pageA.value = pageB.value
	pageB.value = prevA
}

function alignBoxSizes() {
	const a = boxA.value
	const b = boxB.value
	if (layout.value === 'vertical') {
		const targetW = Math.min(0.96, Math.max(a.width, b.width))
		const scaleBoxToWidth = (box: JoinPagePlacementBox): JoinPagePlacementBox => {
			const aspect = box.width / Math.max(0.001, box.height)
			let nextW = targetW
			let nextH = nextW / aspect
			if (nextH > 0.96) {
				nextH = 0.96
				nextW = nextH * aspect
			}
			const cx = box.x + box.width / 2
			const cy = box.y + box.height / 2
			return {
				x: Math.max(0, Math.min(1 - nextW, cx - nextW / 2)),
				y: Math.max(0, Math.min(1 - nextH, cy - nextH / 2)),
				width: nextW,
				height: nextH,
			}
		}
		boxA.value = scaleBoxToWidth(a)
		boxB.value = scaleBoxToWidth(b)
	} else {
		const targetH = Math.min(0.96, Math.max(a.height, b.height))
		const scaleBoxToHeight = (box: JoinPagePlacementBox): JoinPagePlacementBox => {
			const aspect = box.width / Math.max(0.001, box.height)
			let nextH = targetH
			let nextW = nextH * aspect
			if (nextW > 0.96) {
				nextW = 0.96
				nextH = nextW / aspect
			}
			const cx = box.x + box.width / 2
			const cy = box.y + box.height / 2
			return {
				x: Math.max(0, Math.min(1 - nextW, cx - nextW / 2)),
				y: Math.max(0, Math.min(1 - nextH, cy - nextH / 2)),
				width: nextW,
				height: nextH,
			}
		}
		boxA.value = scaleBoxToHeight(a)
		boxB.value = scaleBoxToHeight(b)
	}
}

async function renderThumbnails() {
	if (!props.pdf || !props.open) return
	isRenderingPreview.value = true

	async function renderJoinPagePreview(
		pdfPage: any,
		effectiveRot: number,
		baseVp: { width: number; height: number },
		canvas: HTMLCanvasElement,
		crop: PageCrop | undefined,
	): Promise<void> {
		const renderScale = Math.min(1.5, 420 / Math.max(1, baseVp.width, baseVp.height))
		const renderVp = pdfPage.getViewport({ scale: renderScale, rotation: effectiveRot })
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
	}

	let pdfPageA: any = null
	let pdfPageB: any = null
	try {
		pdfPageA = await props.pdf.getPage(pageA.value)
		const effectiveRotA = getEffectivePageRotation(pdfPageA, rotA.value)
		const vpA = pdfPageA.getViewport({ scale: 1.0, rotation: effectiveRotA })
		pageDimA.value = { width: vpA.width, height: vpA.height }
		const canvasA = canvasComponentRef.value?.canvasARef
		if (canvasA) {
			await renderJoinPagePreview(pdfPageA, effectiveRotA, vpA, canvasA, cropA.value)
		}

		pdfPageB = await props.pdf.getPage(pageB.value)
		const effectiveRotB = getEffectivePageRotation(pdfPageB, rotB.value)
		const vpB = pdfPageB.getViewport({ scale: 1.0, rotation: effectiveRotB })
		pageDimB.value = { width: vpB.width, height: vpB.height }
		const canvasB = canvasComponentRef.value?.canvasBRef
		if (canvasB) {
			await renderJoinPagePreview(pdfPageB, effectiveRotB, vpB, canvasB, cropB.value)
		}

		resetHalfLayout()
	} catch (err) {
		console.warn('Failed to render join preview thumbnails:', err)
	} finally {
		cleanupPdfJsPage(pdfPageA)
		cleanupPdfJsPage(pdfPageB)
		isRenderingPreview.value = false
	}
}

watch(
	() => [props.open, pageA.value, pageB.value],
	async ([isOpen]) => {
		if (isOpen) {
			resetHalfLayout()
			await nextTick()
			renderThumbnails()
		}
	},
	{ immediate: true },
)

watch(
	() => [paperSize.value, orientation.value, layout.value],
	() => {
		resetHalfLayout()
	},
)

watch(
	() => [props.initialPageA, props.initialPageB],
	([initA, initB]) => {
		if (initA) pageA.value = initA
		if (initB) pageB.value = initB
	},
)

function handleJoin() {
	emit('join', {
		pageA: pageA.value,
		pageB: pageB.value,
		layout: layout.value,
		paperSize: paperSize.value,
		orientation: orientation.value,
		boxA: { ...boxA.value },
		boxB: { ...boxB.value },
		fitToStandardPage: true,
		scaleToFit: true,
		gap: 12,
		scaleA: 1.0,
		scaleB: 1.0,
	})
	emit('update:open', false)
}

function handleClose() {
	emit('update:open', false)
}
</script>

<template>
	<NcDialog
		v-if="open"
		:open="open"
		size="large"
		:can-close="true"
		:name="t('sheetmusic', 'Join Two Pages into a Single Page')"
		@update:open="emit('update:open', $event)">
		<div :class="$style.dialogBody">
			<div :class="$style.contentLayout">
				<!-- Left Column: Controls -->
				<SongPdfJoinControls
					v-model:page-a="pageA"
					v-model:page-b="pageB"
					v-model:paper-size="paperSize"
					v-model:orientation="orientation"
					v-model:layout="layout"
					v-model:selected-slot="selectedSlot"
					:total-pages="totalPages"
					:page-crops="pageCrops"
					:target-dim="targetDim"
					:box-a="boxA"
					:box-b="boxB"
					@swap-pages="swapPages"
					@align-sizes="alignBoxSizes"
					@reset-layout="resetHalfLayout" />

				<!-- Right Column: Interactive Resizable & Movable Output Sheet -->
				<div :class="$style.previewColumn">
					<div :class="$style.previewTitle">{{ t('sheetmusic', 'Output Page Layout:') }}</div>
					<SongPdfJoinCanvas
						ref="canvasComponentRef"
						v-model:box-a="boxA"
						v-model:box-b="boxB"
						v-model:selected-slot="selectedSlot"
						:page-a="pageA"
						:page-b="pageB"
						:target-dim="targetDim"
						:layout="layout" />
				</div>
			</div>

			<!-- Dialog Footer Actions -->
			<div :class="$style.dialogFooter">
				<NcButton variant="secondary" @click="handleClose">
					<template #icon>
						<CloseIcon :size="18" />
					</template>
					{{ t('sheetmusic', 'Cancel') }}
				</NcButton>

				<NcButton
					variant="primary"
					:title="t('sheetmusic', 'Join pages {a} and {b} into one page', { a: pageA, b: pageB }, { escape: false })"
					data-test="confirm-join-pages-btn"
					@click="handleJoin">
					<template #icon>
						<TableMergeCells :size="18" />
					</template>
					{{ t('sheetmusic', 'Join Pages') }}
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
	width: min(880px, 94vw);
	max-width: 100%;
	box-sizing: border-box;
}

.contentLayout {
	display: flex;
	gap: 24px;
	align-items: flex-start;
}

.previewColumn {
	flex: 1.2;
	display: flex;
	flex-direction: column;
	align-items: center;
	min-width: 300px;
}

.previewTitle {
	font-size: 13px;
	font-weight: 600;
	margin-bottom: 8px;
	align-self: flex-start;
	color: var(--color-main-text);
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

	.previewColumn {
		min-width: 0;
		width: 100%;
	}
}
</style>
