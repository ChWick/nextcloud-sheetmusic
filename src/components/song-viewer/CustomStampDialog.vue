<!--
  SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
  SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import ArrowDown from 'vue-material-design-icons/ArrowDown.vue'
import ArrowUp from 'vue-material-design-icons/ArrowUp.vue'
import Check from 'vue-material-design-icons/Check.vue'
import CodeTags from 'vue-material-design-icons/CodeTags.vue'
import DeleteOutline from 'vue-material-design-icons/DeleteOutline.vue'
import Download from 'vue-material-design-icons/Download.vue'
import Draw from 'vue-material-design-icons/Draw.vue'
import Eraser from 'vue-material-design-icons/Eraser.vue'
import FormatText from 'vue-material-design-icons/FormatText.vue'
import ImageOutline from 'vue-material-design-icons/ImageOutline.vue'
import PencilOutline from 'vue-material-design-icons/PencilOutline.vue'
import Plus from 'vue-material-design-icons/Plus.vue'
import Undo from 'vue-material-design-icons/Undo.vue'
import Upload from 'vue-material-design-icons/Upload.vue'
import { useCustomStamps } from '../../composables/useCustomStamps'
import type { CustomStamp, CustomStampKind } from '../../types/annotation'
import {
	buildCustomStampPreviewSrc,
	buildDrawingStampSvg,
	buildTextBadgeStampSvg,
	DEFAULT_CUSTOM_STAMP_CATEGORY,
	exportCustomStampPackJson,
	extractSvgAspectRatio,
	MAX_CUSTOM_STAMP_BYTES,
	normalizeImageFileToCustomStamp,
	parseCustomStampPackJson,
	removeLightBackgroundFromImageDataUrl,
	sanitizeSvgMarkup,
	type DrawingStrokePoint,
	type TextBadgeFrame,
} from '../../utils/customStamps'

const props = withDefaults(defineProps<{
	open: boolean
	activeColor?: string
	initialDraft?: { svg: string; aspectRatio: number; name?: string } | null
}>(), {
	activeColor: '#e53935',
	initialDraft: null,
})

const emit = defineEmits<{
	close: []
	select: [stamp: CustomStamp]
}>()

const { stamps, categories, saveStamp, saveAllStamps, deleteStamp, reorderStamp } = useCustomStamps()

type DialogTab = 'create' | 'library'
type CreatorMode = 'drawing' | 'badge' | 'upload' | 'svg'

const BADGE_PRESETS = ['SOLO', 'VAMP', 'TACET', 'OPT.', 'A', 'B', 'Capo 2']
const BADGE_FRAMES: Array<{ id: TextBadgeFrame; label: string }> = [
	{ id: 'rounded', label: t('sheetmusic', 'Rounded') },
	{ id: 'box', label: t('sheetmusic', 'Box') },
	{ id: 'circle', label: t('sheetmusic', 'Circle') },
	{ id: 'none', label: t('sheetmusic', 'Plain') },
]

const activeTab = ref<DialogTab>('create')
const creatorMode = ref<CreatorMode>('drawing')
const editingStampId = ref<string | null>(null)
const stampName = ref('')
const stampCategory = ref(DEFAULT_CUSTOM_STAMP_CATEGORY)
const tintable = ref(true)
const errorMessage = ref('')
const statusMessage = ref('')
const isSaving = ref(false)

// Drawing mode state
const drawCanvasRef = ref<SVGSVGElement | null>(null)
const strokes = ref<DrawingStrokePoint[][]>([])
const activeStroke = ref<DrawingStrokePoint[] | null>(null)
const drawStrokeWidth = ref(5)
const DRAW_WIDTH = 320
const DRAW_HEIGHT = 180

// Text / Badge mode state
const badgeText = ref('')
const badgeFrame = ref<TextBadgeFrame>('rounded')
const badgeBold = ref(true)
const badgeItalic = ref(false)

// Upload mode state
const fileInputRef = ref<HTMLInputElement | null>(null)
const uploadedKind = ref<CustomStampKind>('image')
const uploadedRawContent = ref('')
const uploadedContent = ref('')
const uploadedAspectRatio = ref(1)
const stripWhiteBackground = ref(false)

// SVG code mode state
const svgCode = ref('')

// Library tab state
const filterCategory = ref<string>('__all__')
const packImportInputRef = ref<HTMLInputElement | null>(null)

function resetForm() {
	editingStampId.value = null
	stampName.value = ''
	stampCategory.value = DEFAULT_CUSTOM_STAMP_CATEGORY
	tintable.value = true
	errorMessage.value = ''
	statusMessage.value = ''
	strokes.value = []
	activeStroke.value = null
	badgeText.value = ''
	badgeFrame.value = 'rounded'
	badgeBold.value = true
	badgeItalic.value = false
	uploadedKind.value = 'image'
	uploadedRawContent.value = ''
	uploadedContent.value = ''
	uploadedAspectRatio.value = 1
	stripWhiteBackground.value = false
	svgCode.value = ''
}

watch(
	() => props.open,
	(isOpen) => {
		if (isOpen) {
			resetForm()
			if (props.initialDraft?.svg) {
				activeTab.value = 'create'
				creatorMode.value = 'svg'
				svgCode.value = props.initialDraft.svg
				stampName.value = props.initialDraft.name || t('sheetmusic', 'Drawing Stamp')
				tintable.value = true
			} else {
				activeTab.value = stamps.value.length > 0 ? 'library' : 'create'
			}
			filterCategory.value = '__all__'
		}
	},
	{ immediate: true },
)

const drawingResult = computed(() => {
	const allStrokes = activeStroke.value
		? [...strokes.value, activeStroke.value]
		: strokes.value
	return buildDrawingStampSvg(allStrokes, {
		strokeWidth: drawStrokeWidth.value,
		color: props.activeColor,
		tintable: tintable.value,
	})
})

const badgeResult = computed(() =>
	buildTextBadgeStampSvg({
		text: badgeText.value,
		frame: badgeFrame.value,
		bold: badgeBold.value,
		italic: badgeItalic.value,
		tintable: tintable.value,
		color: props.activeColor,
	}),
)

const liveDrawingPaths = computed(() => {
	const all = activeStroke.value ? [...strokes.value, activeStroke.value] : strokes.value
	return all
		.filter((s) => s.length > 0)
		.map((stroke) => {
			if (stroke.length === 1) {
				const p = stroke[0]
				return `M ${p.x} ${p.y} L ${p.x + 0.1} ${p.y + 0.1}`
			}
			return stroke.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
		})
})

const resolvedDraft = computed<{
	kind: CustomStampKind
	content: string
	aspectRatio: number
	tintable: boolean
} | null>(() => {
	if (creatorMode.value === 'drawing') {
		if (!drawingResult.value) return null
		return {
			kind: 'drawing',
			content: drawingResult.value.svg,
			aspectRatio: drawingResult.value.aspectRatio,
			tintable: tintable.value,
		}
	}
	if (creatorMode.value === 'badge') {
		if (!badgeResult.value) return null
		return {
			kind: 'svg',
			content: badgeResult.value.svg,
			aspectRatio: badgeResult.value.aspectRatio,
			tintable: tintable.value,
		}
	}
	if (creatorMode.value === 'upload') {
		if (!uploadedContent.value) return null
		return {
			kind: uploadedKind.value,
			content: uploadedContent.value,
			aspectRatio: uploadedAspectRatio.value,
			tintable: uploadedKind.value !== 'image' && tintable.value,
		}
	}
	const cleanSvg = sanitizeSvgMarkup(svgCode.value)
	if (!cleanSvg || cleanSvg.length > MAX_CUSTOM_STAMP_BYTES) return null
	return {
		kind: 'svg',
		content: cleanSvg,
		aspectRatio: extractSvgAspectRatio(cleanSvg),
		tintable: tintable.value,
	}
})

const previewSrc = computed(() => {
	if (!resolvedDraft.value) return ''
	return buildCustomStampPreviewSrc(resolvedDraft.value, props.activeColor)
})

const filteredLibraryStamps = computed(() => {
	if (filterCategory.value === '__all__') return stamps.value
	return stamps.value.filter(
		(s) => (s.category || DEFAULT_CUSTOM_STAMP_CATEGORY) === filterCategory.value,
	)
})

function getCanvasPoint(event: PointerEvent): DrawingStrokePoint | null {
	const el = drawCanvasRef.value
	if (!el) return null
	const ctm = typeof el.getScreenCTM === 'function' ? el.getScreenCTM() : null
	if (ctm && typeof DOMPoint !== 'undefined') {
		const pt = new DOMPoint(event.clientX, event.clientY).matrixTransform(ctm.inverse())
		if (Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
			return {
				x: Math.max(0, Math.min(DRAW_WIDTH, pt.x)),
				y: Math.max(0, Math.min(DRAW_HEIGHT, pt.y)),
			}
		}
	}
	const rect = el.getBoundingClientRect()
	if (rect.width <= 0 || rect.height <= 0) return null
	const scale = Math.min(rect.width / DRAW_WIDTH, rect.height / DRAW_HEIGHT)
	const renderedW = DRAW_WIDTH * scale
	const renderedH = DRAW_HEIGHT * scale
	const offsetX = rect.left + (rect.width - renderedW) / 2
	const offsetY = rect.top + (rect.height - renderedH) / 2
	return {
		x: Math.max(0, Math.min(DRAW_WIDTH, (event.clientX - offsetX) / scale)),
		y: Math.max(0, Math.min(DRAW_HEIGHT, (event.clientY - offsetY) / scale)),
	}
}

function onPadPointerDown(event: PointerEvent) {
	const pt = getCanvasPoint(event)
	if (!pt) return
	event.preventDefault()
	try {
		drawCanvasRef.value?.setPointerCapture?.(event.pointerId)
	} catch {
		// Ignore synthetic pointer events in tests
	}
	activeStroke.value = [pt]
	errorMessage.value = ''
}

function onPadPointerMove(event: PointerEvent) {
	if (!activeStroke.value) return
	const pt = getCanvasPoint(event)
	if (!pt) return
	activeStroke.value = [...activeStroke.value, pt]
}

function onPadPointerUp() {
	if (!activeStroke.value) return
	if (activeStroke.value.length > 0) {
		strokes.value = [...strokes.value, activeStroke.value]
	}
	activeStroke.value = null
}

function undoDrawingStroke() {
	if (strokes.value.length > 0) {
		strokes.value = strokes.value.slice(0, -1)
	}
}

function clearDrawingPad() {
	strokes.value = []
	activeStroke.value = null
}

function applyBadgePreset(preset: string) {
	badgeText.value = preset
	if (!stampName.value.trim()) {
		stampName.value = preset
	}
}

async function applyStripWhiteBackground(enabled: boolean) {
	stripWhiteBackground.value = enabled
	if (uploadedKind.value !== 'image' || !uploadedRawContent.value) return
	if (!enabled) {
		uploadedContent.value = uploadedRawContent.value
		return
	}
	try {
		uploadedContent.value = await removeLightBackgroundFromImageDataUrl(uploadedRawContent.value)
	} catch {
		uploadedContent.value = uploadedRawContent.value
	}
}

async function onFileSelected(event: Event) {
	const input = event.target as HTMLInputElement | null
	const file = input?.files?.[0]
	if (!file) return
	errorMessage.value = ''
	try {
		const normalized = await normalizeImageFileToCustomStamp(file)
		uploadedKind.value = normalized.kind
		uploadedRawContent.value = normalized.content
		uploadedContent.value = normalized.kind === 'image' && stripWhiteBackground.value
			? await removeLightBackgroundFromImageDataUrl(normalized.content)
			: normalized.content
		uploadedAspectRatio.value = normalized.aspectRatio
		tintable.value = normalized.tintable
		if (!stampName.value.trim()) {
			stampName.value = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim()
		}
	} catch (err) {
		errorMessage.value = err instanceof Error ? err.message : t('sheetmusic', 'Could not load image file')
	} finally {
		if (input) input.value = ''
	}
}

function startCreateNew() {
	resetForm()
	creatorMode.value = 'drawing'
	activeTab.value = 'create'
}

function startEditStamp(stamp: CustomStamp) {
	resetForm()
	editingStampId.value = stamp.id
	stampName.value = stamp.name
	stampCategory.value = stamp.category || DEFAULT_CUSTOM_STAMP_CATEGORY
	tintable.value = stamp.tintable
	if (stamp.kind === 'image') {
		creatorMode.value = 'upload'
		uploadedKind.value = 'image'
		uploadedRawContent.value = stamp.content
		uploadedContent.value = stamp.content
		uploadedAspectRatio.value = stamp.aspectRatio
	} else {
		creatorMode.value = 'svg'
		svgCode.value = stamp.content
	}
	activeTab.value = 'create'
}

async function handleSave(andSelect: boolean) {
	errorMessage.value = ''
	const draft = resolvedDraft.value
	if (!draft) {
		errorMessage.value = creatorMode.value === 'drawing'
			? t('sheetmusic', 'Draw at least one stroke first')
			: creatorMode.value === 'badge'
				? t('sheetmusic', 'Enter badge text first')
				: creatorMode.value === 'upload'
					? t('sheetmusic', 'Upload an image or SVG file first')
					: t('sheetmusic', 'Enter valid SVG markup (<svg ...>...</svg>)')
		return
	}

	const defaultName = creatorMode.value === 'badge' && badgeText.value.trim()
		? badgeText.value.trim()
		: t('sheetmusic', 'Custom Stamp')

	isSaving.value = true
	try {
		const saved = await saveStamp({
			id: editingStampId.value ?? undefined,
			name: stampName.value.trim() || defaultName,
			category: stampCategory.value.trim() || DEFAULT_CUSTOM_STAMP_CATEGORY,
			kind: draft.kind,
			content: draft.content,
			aspectRatio: draft.aspectRatio,
			tintable: draft.tintable,
		})
		if (andSelect) {
			emit('select', saved)
			emit('close')
		} else {
			resetForm()
			activeTab.value = 'library'
		}
	} finally {
		isSaving.value = false
	}
}

async function handleDeleteStamp(stampId: string) {
	await deleteStamp(stampId)
	if (
		filterCategory.value !== '__all__'
		&& !categories.value.includes(filterCategory.value)
	) {
		filterCategory.value = '__all__'
	}
}

function handleExportPack() {
	const toExport = filteredLibraryStamps.value
	if (toExport.length === 0) return
	const json = exportCustomStampPackJson(toExport)
	const blob = new Blob([json], { type: 'application/json' })
	const url = URL.createObjectURL(blob)
	const link = document.createElement('a')
	link.href = url
	const suffix = filterCategory.value === '__all__' ? 'all' : filterCategory.value.toLowerCase().replace(/[^a-z0-9]+/g, '-')
	link.download = `sheetmusic-custom-stamps-${suffix}.json`
	link.click()
	URL.revokeObjectURL(url)
}

async function handleImportPack(event: Event) {
	const input = event.target as HTMLInputElement | null
	const file = input?.files?.[0]
	if (!file) return
	errorMessage.value = ''
	statusMessage.value = ''
	try {
		const raw = await file.text()
		const imported = parseCustomStampPackJson(raw)
		if (imported.length === 0) {
			errorMessage.value = t('sheetmusic', 'No valid stamps found in pack file')
			return
		}
		await saveAllStamps([...stamps.value, ...imported])
		statusMessage.value = t('sheetmusic', 'Imported {count} stamp(s)', { count: imported.length })
	} catch (err) {
		errorMessage.value = err instanceof Error ? err.message : t('sheetmusic', 'Could not import stamp pack')
	} finally {
		if (input) input.value = ''
	}
}

function useStamp(stamp: CustomStamp) {
	emit('select', stamp)
	emit('close')
}

function kindLabel(kind: CustomStampKind): string {
	if (kind === 'drawing') return t('sheetmusic', 'Drawing')
	if (kind === 'svg') return t('sheetmusic', 'SVG')
	return t('sheetmusic', 'Image')
}
</script>

<template>
	<NcDialog
		v-if="open"
		:name="t('sheetmusic', 'Custom Annotation Stamps')"
		size="normal"
		@closing="emit('close')">
		<div :class="$style.body" data-test="custom-stamp-dialog">
			<div :class="$style.topTabs" role="tablist">
				<button
					type="button"
					role="tab"
					:aria-selected="activeTab === 'library'"
					:class="[$style.topTab, activeTab === 'library' && $style.activeTab]"
					data-test="custom-stamp-tab-library"
					@click="activeTab = 'library'">
					{{ t('sheetmusic', 'Saved Stamps ({count})', { count: stamps.length }) }}
				</button>
				<button
					type="button"
					role="tab"
					:aria-selected="activeTab === 'create'"
					:class="[$style.topTab, activeTab === 'create' && $style.activeTab]"
					data-test="custom-stamp-tab-create"
					@click="activeTab = 'create'">
					{{ editingStampId ? t('sheetmusic', 'Edit Stamp') : t('sheetmusic', 'Create Stamp') }}
				</button>
			</div>

			<!-- Library / Organize Tab -->
			<div v-if="activeTab === 'library'" :class="$style.libraryPane" data-test="custom-stamp-library">
				<div :class="$style.libraryToolbar">
					<div v-if="categories.length > 0" :class="$style.categoryPills">
						<button
							type="button"
							:class="[$style.categoryPill, filterCategory === '__all__' && $style.activePill]"
							data-test="library-category-all"
							@click="filterCategory = '__all__'">
							{{ t('sheetmusic', 'All') }}
						</button>
						<button
							v-for="cat in categories"
							:key="cat"
							type="button"
							:class="[$style.categoryPill, filterCategory === cat && $style.activePill]"
							:data-test="`library-category-${cat}`"
							@click="filterCategory = cat">
							{{ cat }}
						</button>
					</div>
					<div :class="$style.libraryActions">
						<input
							ref="packImportInputRef"
							type="file"
							accept="application/json,.json"
							:class="$style.hiddenInput"
							data-test="custom-stamp-import-input"
							@change="handleImportPack">
						<NcButton
							type="secondary"
							:title="t('sheetmusic', 'Import stamp pack (.json)')"
							data-test="custom-stamp-import-btn"
							@click="packImportInputRef?.click()">
							<template #icon>
								<Upload :size="16" />
							</template>
							{{ t('sheetmusic', 'Import') }}
						</NcButton>
						<NcButton
							type="secondary"
							:disabled="filteredLibraryStamps.length === 0"
							:title="t('sheetmusic', 'Export stamp pack (.json)')"
							data-test="custom-stamp-export-btn"
							@click="handleExportPack">
							<template #icon>
								<Download :size="16" />
							</template>
							{{ t('sheetmusic', 'Export') }}
						</NcButton>
						<NcButton
							type="primary"
							data-test="custom-stamp-new-btn"
							@click="startCreateNew">
							<template #icon>
								<Plus :size="18" />
							</template>
							{{ t('sheetmusic', 'New Stamp') }}
						</NcButton>
					</div>
				</div>

				<p v-if="statusMessage" :class="$style.statusMsg" data-test="custom-stamp-status">
					{{ statusMessage }}
				</p>
				<p v-if="errorMessage" :class="$style.errorMsg" data-test="custom-stamp-error">
					{{ errorMessage }}
				</p>

				<div v-if="filteredLibraryStamps.length === 0" :class="$style.emptyState" data-test="custom-stamp-empty">
					<p>{{ t('sheetmusic', 'No custom stamps yet. Draw a marking, build a text badge, or upload an image/SVG to get started.') }}</p>
				</div>

				<div v-else :class="$style.stampList">
					<div
						v-for="(stamp, idx) in filteredLibraryStamps"
						:key="stamp.id"
						:class="$style.stampRow"
						:data-test="`custom-stamp-row-${stamp.id}`">
						<button
							type="button"
							:class="$style.stampThumbBtn"
							:title="t('sheetmusic', 'Use {name}', { name: stamp.name })"
							:data-test="`custom-stamp-use-${stamp.id}`"
							@click="useStamp(stamp)">
							<img
								:src="buildCustomStampPreviewSrc(stamp, props.activeColor)"
								:alt="stamp.name"
								:class="$style.stampThumb">
						</button>
						<div :class="$style.stampMeta">
							<span :class="$style.stampTitle">{{ stamp.name }}</span>
							<span :class="$style.stampBadges">
								<span :class="$style.badge">{{ stamp.category }}</span>
								<span :class="$style.badge">{{ kindLabel(stamp.kind) }}</span>
							</span>
						</div>
						<div :class="$style.stampRowActions">
							<NcButton
								type="tertiary-no-background"
								:disabled="filterCategory !== '__all__' || idx === 0"
								:aria-label="t('sheetmusic', 'Move up')"
								:data-test="`custom-stamp-up-${stamp.id}`"
								@click="reorderStamp(stamp.id, 'up')">
								<template #icon>
									<ArrowUp :size="18" />
								</template>
							</NcButton>
							<NcButton
								type="tertiary-no-background"
								:disabled="filterCategory !== '__all__' || idx === filteredLibraryStamps.length - 1"
								:aria-label="t('sheetmusic', 'Move down')"
								:data-test="`custom-stamp-down-${stamp.id}`"
								@click="reorderStamp(stamp.id, 'down')">
								<template #icon>
									<ArrowDown :size="18" />
								</template>
							</NcButton>
							<NcButton
								type="tertiary-no-background"
								:aria-label="t('sheetmusic', 'Edit stamp')"
								:data-test="`custom-stamp-edit-${stamp.id}`"
								@click="startEditStamp(stamp)">
								<template #icon>
									<PencilOutline :size="18" />
								</template>
							</NcButton>
							<NcButton
								type="tertiary-no-background"
								:aria-label="t('sheetmusic', 'Delete stamp')"
								:data-test="`custom-stamp-delete-${stamp.id}`"
								@click="handleDeleteStamp(stamp.id)">
								<template #icon>
									<DeleteOutline :size="18" />
								</template>
							</NcButton>
						</div>
					</div>
				</div>
			</div>

			<!-- Create / Edit Tab -->
			<div v-else :class="$style.createPane" data-test="custom-stamp-creator">
				<div :class="$style.metaGrid">
					<NcTextField
						v-model="stampName"
						:label="t('sheetmusic', 'Stamp name')"
						:placeholder="t('sheetmusic', 'e.g. Up-bow, Breath, Capo')"
						data-test="custom-stamp-name-input" />
					<NcTextField
						v-model="stampCategory"
						:label="t('sheetmusic', 'Category')"
						:placeholder="DEFAULT_CUSTOM_STAMP_CATEGORY"
						data-test="custom-stamp-category-input" />
				</div>

				<div v-if="categories.length > 0" :class="$style.categorySuggestions">
					<button
						v-for="cat in categories"
						:key="cat"
						type="button"
						:class="[$style.categoryPill, stampCategory === cat && $style.activePill]"
						@click="stampCategory = cat">
						{{ cat }}
					</button>
				</div>

				<div :class="$style.modeSwitcher" role="tablist">
					<button
						type="button"
						role="tab"
						:aria-selected="creatorMode === 'drawing'"
						:class="[$style.modeBtn, creatorMode === 'drawing' && $style.activeMode]"
						data-test="custom-stamp-mode-drawing"
						@click="creatorMode = 'drawing'">
						<Draw :size="16" />
						{{ t('sheetmusic', 'Draw') }}
					</button>
					<button
						type="button"
						role="tab"
						:aria-selected="creatorMode === 'badge'"
						:class="[$style.modeBtn, creatorMode === 'badge' && $style.activeMode]"
						data-test="custom-stamp-mode-badge"
						@click="creatorMode = 'badge'">
						<FormatText :size="16" />
						{{ t('sheetmusic', 'Text Badge') }}
					</button>
					<button
						type="button"
						role="tab"
						:aria-selected="creatorMode === 'upload'"
						:class="[$style.modeBtn, creatorMode === 'upload' && $style.activeMode]"
						data-test="custom-stamp-mode-upload"
						@click="creatorMode = 'upload'">
						<ImageOutline :size="16" />
						{{ t('sheetmusic', 'Image / SVG') }}
					</button>
					<button
						type="button"
						role="tab"
						:aria-selected="creatorMode === 'svg'"
						:class="[$style.modeBtn, creatorMode === 'svg' && $style.activeMode]"
						data-test="custom-stamp-mode-svg"
						@click="creatorMode = 'svg'">
						<CodeTags :size="16" />
						{{ t('sheetmusic', 'SVG Code') }}
					</button>
				</div>

				<!-- Draw Mode -->
				<div v-if="creatorMode === 'drawing'" :class="$style.drawSection">
					<div :class="$style.drawControls">
						<div :class="$style.strokeWidths">
							<button
								v-for="w in [3, 5, 8]"
								:key="w"
								type="button"
								:class="[$style.widthBtn, drawStrokeWidth === w && $style.activePill]"
								:aria-label="t('sheetmusic', 'Stroke width {w}', { w })"
								@click="drawStrokeWidth = w">
								<span :style="{ width: `${w + 3}px`, height: `${w + 3}px` }" :class="$style.widthDot" />
							</button>
						</div>
						<div :class="$style.padActions">
							<NcButton
								type="tertiary"
								:disabled="strokes.length === 0"
								data-test="custom-stamp-draw-undo"
								@click="undoDrawingStroke">
								<template #icon>
									<Undo :size="16" />
								</template>
								{{ t('sheetmusic', 'Undo') }}
							</NcButton>
							<NcButton
								type="tertiary"
								:disabled="strokes.length === 0"
								data-test="custom-stamp-draw-clear"
								@click="clearDrawingPad">
								<template #icon>
									<Eraser :size="16" />
								</template>
								{{ t('sheetmusic', 'Clear') }}
							</NcButton>
						</div>
					</div>
					<svg
						ref="drawCanvasRef"
						:viewBox="`0 0 ${DRAW_WIDTH} ${DRAW_HEIGHT}`"
						:class="$style.drawPad"
						data-test="custom-stamp-draw-pad"
						@pointerdown="onPadPointerDown"
						@pointermove="onPadPointerMove"
						@pointerup="onPadPointerUp"
						@pointercancel="onPadPointerUp">
						<path
							v-for="(d, idx) in liveDrawingPaths"
							:key="idx"
							:d="d"
							fill="none"
							:stroke="props.activeColor"
							:stroke-width="drawStrokeWidth"
							stroke-linecap="round"
							stroke-linejoin="round" />
					</svg>
				</div>

				<!-- Text Badge Mode -->
				<div v-else-if="creatorMode === 'badge'" :class="$style.badgeSection">
					<NcTextField
						v-model="badgeText"
						:label="t('sheetmusic', 'Badge text')"
						:placeholder="t('sheetmusic', 'e.g. SOLO, VAMP, A, Capo 2')"
						data-test="custom-stamp-badge-text-input" />
					<div :class="$style.categorySuggestions">
						<button
							v-for="preset in BADGE_PRESETS"
							:key="preset"
							type="button"
							:class="[$style.categoryPill, badgeText === preset && $style.activePill]"
							:data-test="`badge-preset-${preset}`"
							@click="applyBadgePreset(preset)">
							{{ preset }}
						</button>
					</div>
					<div :class="$style.badgeOptionsRow">
						<div :class="$style.categorySuggestions">
							<button
								v-for="fr in BADGE_FRAMES"
								:key="fr.id"
								type="button"
								:class="[$style.categoryPill, badgeFrame === fr.id && $style.activePill]"
								:data-test="`badge-frame-${fr.id}`"
								@click="badgeFrame = fr.id">
								{{ fr.label }}
							</button>
						</div>
						<div :class="$style.badgeChecks">
							<NcCheckboxRadioSwitch
								:model-value="badgeBold"
								data-test="badge-bold-toggle"
								@update:model-value="badgeBold = Boolean($event)">
								{{ t('sheetmusic', 'Bold') }}
							</NcCheckboxRadioSwitch>
							<NcCheckboxRadioSwitch
								:model-value="badgeItalic"
								data-test="badge-italic-toggle"
								@update:model-value="badgeItalic = Boolean($event)">
								{{ t('sheetmusic', 'Italic') }}
							</NcCheckboxRadioSwitch>
						</div>
					</div>
				</div>

				<!-- Upload Mode -->
				<div v-else-if="creatorMode === 'upload'" :class="$style.uploadSection">
					<input
						ref="fileInputRef"
						type="file"
						accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg,.png,.jpg,.jpeg,.webp"
						:class="$style.hiddenInput"
						data-test="custom-stamp-file-input"
						@change="onFileSelected">
					<NcButton
						type="secondary"
						data-test="custom-stamp-upload-btn"
						@click="fileInputRef?.click()">
						<template #icon>
							<Upload :size="18" />
						</template>
						{{ t('sheetmusic', 'Choose PNG, JPEG, WebP, or SVG') }}
					</NcButton>
					<NcCheckboxRadioSwitch
						v-if="uploadedKind === 'image'"
						:model-value="stripWhiteBackground"
						data-test="custom-stamp-strip-bg"
						@update:model-value="applyStripWhiteBackground(Boolean($event))">
						{{ t('sheetmusic', 'Strip light background (transparent PNG)') }}
					</NcCheckboxRadioSwitch>
				</div>

				<!-- SVG Code Mode -->
				<div v-else :class="$style.svgSection">
					<textarea
						v-model="svgCode"
						rows="4"
						:class="$style.svgTextarea"
						:placeholder="t('sheetmusic', '<svg viewBox=&quot;0 0 24 24&quot;>...</svg>')"
						data-test="custom-stamp-svg-input" />
				</div>

				<!-- Tintable toggle + Live Preview -->
				<div :class="$style.previewRow">
					<div :class="$style.previewBox">
						<img
							v-if="previewSrc"
							:src="previewSrc"
							:alt="stampName || t('sheetmusic', 'Stamp preview')"
							:class="$style.previewImg"
							data-test="custom-stamp-preview-img">
						<span v-else :class="$style.previewPlaceholder">
							{{ t('sheetmusic', 'Preview') }}
						</span>
					</div>
					<div :class="$style.previewOptions">
						<NcCheckboxRadioSwitch
							v-if="creatorMode !== 'upload' || uploadedKind !== 'image'"
							:model-value="tintable"
							data-test="custom-stamp-tintable"
							@update:model-value="tintable = Boolean($event)">
							{{ t('sheetmusic', 'Adopt active annotation color') }}
						</NcCheckboxRadioSwitch>
						<p v-if="errorMessage" :class="$style.errorMsg" data-test="custom-stamp-error">
							{{ errorMessage }}
						</p>
					</div>
				</div>

				<div :class="$style.createFooter">
					<NcButton
						type="secondary"
						:disabled="isSaving"
						data-test="custom-stamp-save-btn"
						@click="handleSave(false)">
						{{ editingStampId ? t('sheetmusic', 'Save Changes') : t('sheetmusic', 'Save to Library') }}
					</NcButton>
					<NcButton
						type="primary"
						:disabled="isSaving"
						data-test="custom-stamp-save-use-btn"
						@click="handleSave(true)">
						<template #icon>
							<Check :size="18" />
						</template>
						{{ t('sheetmusic', 'Save & Use') }}
					</NcButton>
				</div>
			</div>
		</div>
	</NcDialog>
</template>

<style module>
:global(.modal-mask:has([data-test='custom-stamp-dialog'])) {
	z-index: 100040 !important;
}

.body {
	display: flex;
	flex-direction: column;
	gap: 12px;
	padding: 8px 4px 4px;
	min-width: 0;
}

.topTabs {
	display: flex;
	gap: 4px;
	border-bottom: 1px solid var(--color-border);
	padding-bottom: 8px;
}

.topTab {
	flex: 1 1 0;
	min-height: 36px;
	padding: 6px 12px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 8px);
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-weight: 500;
	cursor: pointer;
}

.topTab:hover {
	background: var(--color-background-hover);
}

.activeTab {
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
	border-color: var(--color-primary-element);
	font-weight: 600;
}

.libraryPane,
.createPane {
	display: flex;
	flex-direction: column;
	gap: 12px;
	min-width: 0;
}

.libraryToolbar {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.libraryActions {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px;
}

.categoryPills,
.categorySuggestions {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
}

.categoryPill {
	padding: 4px 10px;
	border: 1px solid var(--color-border);
	border-radius: 999px;
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.85rem;
	cursor: pointer;
}

.categoryPill:hover {
	background: var(--color-background-hover);
}

.activePill {
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
	border-color: var(--color-primary-element);
	font-weight: 600;
}

.emptyState {
	padding: 24px 12px;
	text-align: center;
	color: var(--color-text-maxcontrast);
	border: 1px dashed var(--color-border);
	border-radius: var(--border-radius-large, 8px);
}

.stampList {
	display: flex;
	flex-direction: column;
	gap: 8px;
	max-height: 360px;
	overflow-y: auto;
}

.stampRow {
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 8px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 8px);
	background: var(--color-main-background);
}

.stampThumbBtn {
	flex: 0 0 48px;
	width: 48px;
	height: 48px;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 4px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 4px);
	background: #ffffff;
	cursor: pointer;
}

.stampThumbBtn:hover {
	border-color: var(--color-primary-element);
}

.stampThumb {
	max-width: 100%;
	max-height: 100%;
	object-fit: contain;
}

.stampMeta {
	flex: 1 1 auto;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 4px;
}

.stampTitle {
	font-weight: 600;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.stampBadges {
	display: flex;
	flex-wrap: wrap;
	gap: 4px;
}

.badge {
	padding: 1px 6px;
	font-size: 0.75rem;
	border-radius: 999px;
	background: var(--color-background-hover);
	color: var(--color-text-maxcontrast);
}

.stampRowActions {
	flex: 0 0 auto;
	display: flex;
	align-items: center;
	gap: 2px;
}

.metaGrid {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
	gap: 10px;
}

.modeSwitcher {
	display: flex;
	gap: 6px;
	flex-wrap: wrap;
}

.modeBtn {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	padding: 6px 12px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 4px);
	background: var(--color-main-background);
	color: var(--color-main-text);
	cursor: pointer;
}

.modeBtn:hover {
	background: var(--color-background-hover);
}

.activeMode {
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
	border-color: var(--color-primary-element);
	font-weight: 600;
}

.drawSection,
.badgeSection {
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.badgeOptionsRow {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.badgeChecks {
	display: flex;
	align-items: center;
	gap: 12px;
}

.drawControls {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	flex-wrap: wrap;
}

.strokeWidths,
.padActions {
	display: flex;
	align-items: center;
	gap: 6px;
}

.widthBtn {
	width: 32px;
	height: 32px;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 4px);
	background: var(--color-main-background);
	cursor: pointer;
}

.widthDot {
	display: block;
	border-radius: 50%;
	background: var(--color-main-text);
}

.drawPad {
	width: 100%;
	max-width: 100%;
	aspect-ratio: 16 / 9;
	height: auto;
	max-height: 220px;
	display: block;
	border: 1px solid var(--color-border-dark, var(--color-border));
	border-radius: var(--border-radius-large, 8px);
	background: #ffffff;
	touch-action: none;
	cursor: crosshair;
}

.uploadSection {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 8px;
}

.hiddenInput {
	display: none;
}

.svgSection {
	display: flex;
	flex-direction: column;
}

.svgTextarea {
	width: 100%;
	font-family: monospace;
	font-size: 0.85rem;
	padding: 8px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 4px);
	background: var(--color-main-background);
	color: var(--color-main-text);
	resize: vertical;
}

.previewRow {
	display: flex;
	align-items: center;
	gap: 12px;
	flex-wrap: wrap;
}

.previewBox {
	width: 64px;
	height: 64px;
	flex: 0 0 64px;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 4px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 4px);
	background: #ffffff;
}

.previewImg {
	max-width: 100%;
	max-height: 100%;
	object-fit: contain;
}

.previewPlaceholder {
	font-size: 0.75rem;
	color: var(--color-text-maxcontrast);
}

.previewOptions {
	flex: 1 1 200px;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.statusMsg {
	margin: 0;
	color: var(--color-element-success, var(--color-success-text));
	font-size: 0.85rem;
}

.errorMsg {
	margin: 0;
	color: var(--color-element-error, var(--color-error-text));
	font-size: 0.85rem;
}

.createFooter {
	display: flex;
	justify-content: flex-end;
	gap: 8px;
	flex-wrap: wrap;
	padding-top: 8px;
	border-top: 1px solid var(--color-border);
}
</style>
