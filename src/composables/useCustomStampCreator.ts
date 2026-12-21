/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { translate as t } from '@nextcloud/l10n'
import { computed, ref, shallowRef, watch } from 'vue'
import type { CustomStamp, CustomStampKind } from '../types/annotation'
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
} from '../utils/customStamps'
import { useCustomStamps } from './useCustomStamps'

export type StampDialogTab = 'create' | 'library'
export type StampCreatorMode = 'drawing' | 'badge' | 'upload' | 'svg'

export const DRAW_PAD_WIDTH = 320
export const DRAW_PAD_HEIGHT = 180
export const BADGE_PRESETS = ['SOLO', 'VAMP', 'TACET', 'OPT.', 'A', 'B', 'Capo 2']

export interface UseCustomStampCreatorOptions {
	getOpen: () => boolean
	getActiveColor: () => string
	getInitialDraft: () => { svg: string; aspectRatio: number; name?: string } | null
	onSelect: (stamp: CustomStamp) => void
	onClose: () => void
}

export function useCustomStampCreator(options: UseCustomStampCreatorOptions) {
	const { stamps, categories, saveStamp, saveAllStamps, deleteStamp, reorderStamp } = useCustomStamps()

	const badgeFrames: Array<{ id: TextBadgeFrame; label: string }> = [
		{ id: 'rounded', label: t('sheetmusic', 'Rounded') },
		{ id: 'box', label: t('sheetmusic', 'Box') },
		{ id: 'circle', label: t('sheetmusic', 'Circle') },
		{ id: 'none', label: t('sheetmusic', 'Plain') },
	]

	const activeTab = ref<StampDialogTab>('create')
	const creatorMode = ref<StampCreatorMode>('drawing')
	const editingStampId = ref<string | null>(null)
	const stampName = ref('')
	const stampCategory = ref(DEFAULT_CUSTOM_STAMP_CATEGORY)
	const tintable = ref(true)
	const errorMessage = ref('')
	const statusMessage = ref('')
	const isSaving = ref(false)

	const drawCanvasRef = ref<SVGSVGElement | null>(null)
	const strokes = shallowRef<DrawingStrokePoint[][]>([])
	const activeStroke = shallowRef<DrawingStrokePoint[] | null>(null)
	const drawStrokeWidth = ref(5)

	const badgeText = ref('')
	const badgeFrame = ref<TextBadgeFrame>('rounded')
	const badgeBold = ref(true)
	const badgeItalic = ref(false)

	const fileInputRef = ref<HTMLInputElement | null>(null)
	const uploadedKind = ref<CustomStampKind>('image')
	const uploadedRawContent = ref('')
	const uploadedContent = ref('')
	const uploadedAspectRatio = ref(1)
	const stripWhiteBackground = ref(false)

	const svgCode = ref('')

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
		options.getOpen,
		(isOpen) => {
			if (isOpen) {
				resetForm()
				const initialDraft = options.getInitialDraft()
				if (initialDraft?.svg) {
					activeTab.value = 'create'
					creatorMode.value = 'svg'
					svgCode.value = initialDraft.svg
					stampName.value = initialDraft.name || t('sheetmusic', 'Drawing Stamp')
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
			color: options.getActiveColor(),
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
			color: options.getActiveColor(),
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
		return buildCustomStampPreviewSrc(resolvedDraft.value, options.getActiveColor())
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
					x: Math.max(0, Math.min(DRAW_PAD_WIDTH, pt.x)),
					y: Math.max(0, Math.min(DRAW_PAD_HEIGHT, pt.y)),
				}
			}
		}
		const rect = el.getBoundingClientRect()
		if (rect.width <= 0 || rect.height <= 0) return null
		const scale = Math.min(rect.width / DRAW_PAD_WIDTH, rect.height / DRAW_PAD_HEIGHT)
		const renderedW = DRAW_PAD_WIDTH * scale
		const renderedH = DRAW_PAD_HEIGHT * scale
		const offsetX = rect.left + (rect.width - renderedW) / 2
		const offsetY = rect.top + (rect.height - renderedH) / 2
		return {
			x: Math.max(0, Math.min(DRAW_PAD_WIDTH, (event.clientX - offsetX) / scale)),
			y: Math.max(0, Math.min(DRAW_PAD_HEIGHT, (event.clientY - offsetY) / scale)),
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
				options.onSelect(saved)
				options.onClose()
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
		options.onSelect(stamp)
		options.onClose()
	}

	function kindLabel(kind: CustomStampKind): string {
		if (kind === 'drawing') return t('sheetmusic', 'Drawing')
		if (kind === 'svg') return t('sheetmusic', 'SVG')
		return t('sheetmusic', 'Image')
	}

	return {
		stamps,
		categories,
		reorderStamp,
		badgeFrames,
		activeTab,
		creatorMode,
		editingStampId,
		stampName,
		stampCategory,
		tintable,
		errorMessage,
		statusMessage,
		isSaving,
		drawCanvasRef,
		strokes,
		drawStrokeWidth,
		badgeText,
		badgeFrame,
		badgeBold,
		badgeItalic,
		fileInputRef,
		uploadedKind,
		stripWhiteBackground,
		svgCode,
		filterCategory,
		packImportInputRef,
		liveDrawingPaths,
		previewSrc,
		filteredLibraryStamps,
		onPadPointerDown,
		onPadPointerMove,
		onPadPointerUp,
		undoDrawingStroke,
		clearDrawingPad,
		applyBadgePreset,
		applyStripWhiteBackground,
		onFileSelected,
		startCreateNew,
		startEditStamp,
		handleSave,
		handleDeleteStamp,
		handleExportPack,
		handleImportPack,
		useStamp,
		kindLabel,
	}
}
