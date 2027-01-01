import { onMounted, onUnmounted, type Ref } from 'vue'
import { isLikelyPalmTouch } from '../utils/stylus-settings'

export interface PdfTouchZoomOptions {
	containerRef: Ref<HTMLElement | undefined>
	stageRef: Ref<HTMLElement | undefined>
	getCurrentScale: () => number
	isEnabled: () => boolean
	isAnnotating?: () => boolean
	/** When true, touch pinch-zoom and two-finger pan are ignored (e.g. stylus palm-lock mode). */
	isTouchZoomLocked?: () => boolean
	onCommitZoom: (scale: number, onBeforeSwap?: () => void) => Promise<boolean | void> | boolean | void
	minScale?: number
	maxScale?: number
}

const PINCH_DIST_DEADZONE_PX = 14
const PINCH_PAN_DEADZONE_PX = 16
const PEN_PROXIMITY_COOLDOWN_MS = 500
const MIN_EFFECTIVE_SCALE = 0.01

interface CapturedZoomAnchor {
	pageIndex: string | null
	pageNum: string | null
	canvasIndex: number | null
	relX: number
	relY: number
	targetX: number | null
	targetY: number | null
}

function getTouchDistance(t0: Touch, t1: Touch): number {
	return Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY)
}

function getTouchMidpoint(t0: Touch, t1: Touch): { x: number; y: number } {
	return {
		x: (t0.clientX + t1.clientX) / 2,
		y: (t0.clientY + t1.clientY) / 2,
	}
}

function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value))
}

function distanceToRect(x: number, y: number, rect: DOMRect): number {
	const dx = x < rect.left ? rect.left - x : (x > rect.right ? x - rect.right : 0)
	const dy = y < rect.top ? rect.top - y : (y > rect.bottom ? y - rect.bottom : 0)
	return Math.hypot(dx, dy)
}

function getStageCanvases(stage: HTMLElement | undefined): HTMLCanvasElement[] {
	if (!stage) return []
	return Array.from(stage.querySelectorAll<HTMLCanvasElement>('canvas.sheetmusic-pdf-page'))
}

function getFallbackAnchor(stage: HTMLElement | undefined): HTMLElement | undefined {
	if (!stage) return undefined
	return (stage.firstElementChild as HTMLElement | null) ?? stage
}

function captureStageZoomAnchor(
	stage: HTMLElement | undefined,
	container: HTMLElement | undefined,
	focalPoint?: { viewportX: number; viewportY: number },
): CapturedZoomAnchor {
	const containerRect = container?.getBoundingClientRect()
	if (!containerRect) {
		return { pageIndex: null, pageNum: null, canvasIndex: null, relX: 0, relY: 0, targetX: null, targetY: null }
	}
	const canvases = getStageCanvases(stage)
	if (canvases.length > 0) {
		const focalClientX = focalPoint
			? containerRect.left + focalPoint.viewportX
			: containerRect.left + containerRect.width / 2
		const focalClientY = focalPoint
			? containerRect.top + focalPoint.viewportY
			: containerRect.top + containerRect.height / 2

		let bestIdx = 0
		let bestDist = Infinity
		let bestRect = canvases[0].getBoundingClientRect()
		for (let i = 0; i < canvases.length; i++) {
			const r = canvases[i].getBoundingClientRect()
			const d = distanceToRect(focalClientX, focalClientY, r)
			if (d < bestDist) {
				bestDist = d
				bestIdx = i
				bestRect = r
			}
		}
		const bestCanvas = canvases[bestIdx]
		const placeholderEl = bestCanvas.closest?.<HTMLElement>('[data-page-index], [data-page-num]') ?? null
		const relX = bestRect.width > 0 ? clamp((focalClientX - bestRect.left) / bestRect.width, 0, 1) : 0
		const relY = bestRect.height > 0 ? clamp((focalClientY - bestRect.top) / bestRect.height, 0, 1) : 0
		return {
			pageIndex: placeholderEl?.dataset.pageIndex ?? null,
			pageNum: placeholderEl?.dataset.pageNum ?? null,
			canvasIndex: bestIdx,
			relX,
			relY,
			targetX: (bestRect.left - containerRect.left) + relX * bestRect.width,
			targetY: (bestRect.top - containerRect.top) + relY * bestRect.height,
		}
	}
	const fallback = getFallbackAnchor(stage)
	const rect = fallback?.getBoundingClientRect()
	return {
		pageIndex: null,
		pageNum: null,
		canvasIndex: null,
		relX: 0,
		relY: 0,
		targetX: rect ? rect.left - containerRect.left : null,
		targetY: rect ? rect.top - containerRect.top : null,
	}
}

function resolveStageZoomAnchorAfterSwap(
	stage: HTMLElement | undefined,
	anchor: CapturedZoomAnchor,
): HTMLElement | undefined {
	if (stage && anchor.pageIndex !== null) {
		const byIndex = stage.querySelector<HTMLElement>(
			`[data-page-index="${anchor.pageIndex}"] canvas.sheetmusic-pdf-page`,
		) ?? stage.querySelector<HTMLElement>(`[data-page-index="${anchor.pageIndex}"]`)
		if (byIndex) return byIndex
	}
	if (stage && anchor.pageNum !== null) {
		const byNum = stage.querySelector<HTMLElement>(
			`[data-page-num="${anchor.pageNum}"] canvas.sheetmusic-pdf-page`,
		) ?? stage.querySelector<HTMLElement>(`[data-page-num="${anchor.pageNum}"]`)
		if (byNum) return byNum
	}
	const afterCanvases = getStageCanvases(stage)
	if (anchor.canvasIndex !== null && afterCanvases[anchor.canvasIndex]) {
		return afterCanvases[anchor.canvasIndex]
	}
	return afterCanvases[0] ?? getFallbackAnchor(stage)
}

/**
 * Enables two-finger pinch-to-zoom/pan, Ctrl/Cmd+wheel zoom, and mouse-drag
 * panning on a scrollable PDF container with live CSS transform preview and
 * crisp PDF re-render on release.
 */
export function usePdfTouchZoom(options: PdfTouchZoomOptions) {
	const minScale = options.minScale ?? 0.25
	const maxScale = options.maxScale ?? 4.0

	let isPinching = false
	let hasExceededPinchDeadzone = false
	let waitingForPinchAllReleased = false
	let startDist = 0
	let startScale = 1
	let pinchBaseScale = 1
	let liveScale = 1
	let focalViewportX = 0
	let focalViewportY = 0
	let focalContentX = 0
	let focalContentY = 0
	let startMidClientX = 0
	let startMidClientY = 0
	let startScrollLeft = 0
	let startScrollTop = 0
	let committedPanX = 0
	let committedPanY = 0
	let livePanX = 0
	let livePanY = 0
	let lastPinchEndTime = 0
	let lastPenEventTime = 0

	// Active CSS scale & commit coordination state
	let activeCssScale = 1
	let activeOriginX = 0
	let activeOriginY = 0
	let pendingCommits = 0
	let commitGeneration = 0

	// Mouse pan state
	let isMousePanning = false
	let hasDragged = false
	let lastDragEndTime = 0
	let mouseStartX = 0
	let mouseStartY = 0
	let mouseStartScrollLeft = 0
	let mouseStartScrollTop = 0

	// Wheel zoom state
	let wheelCommitTimer: ReturnType<typeof setTimeout> | null = null
	let wheelStartScale = 0
	let wheelTargetScale = 0
	let wheelFocalViewportX = 0
	let wheelFocalViewportY = 0
	let wheelFocalContentX = 0
	let wheelFocalContentY = 0

	function getRenderedBaseScale(): number {
		const raw = options.getCurrentScale()
		return Number.isFinite(raw) && raw > MIN_EFFECTIVE_SCALE ? raw : Math.max(MIN_EFFECTIVE_SCALE, minScale)
	}

	function getEffectiveMinScale(baseScale: number): number {
		return Math.max(MIN_EFFECTIVE_SCALE, Math.min(minScale, baseScale))
	}

	function applyStageTransform(scaleFactor: number, panX: number, panY: number) {
		const stage = options.stageRef.value
		if (!stage) return
		const hasPan = Math.abs(panX) > 0.5 || Math.abs(panY) > 0.5
		const hasScale = Math.abs(scaleFactor - 1) > 0.001
		activeCssScale = hasScale ? scaleFactor : 1
		if (!hasPan && !hasScale) {
			stage.style.transform = ''
			stage.style.transformOrigin = ''
			activeOriginX = 0
			activeOriginY = 0
		} else if (!hasPan) {
			stage.style.transform = `scale(${scaleFactor})`
		} else if (!hasScale) {
			stage.style.transformOrigin = ''
			activeOriginX = 0
			activeOriginY = 0
			stage.style.transform = `translate(${Math.round(panX)}px, ${Math.round(panY)}px)`
		} else {
			stage.style.transform = `translate(${Math.round(panX)}px, ${Math.round(panY)}px) scale(${scaleFactor})`
		}
	}

	function resetStageTransform() {
		applyStageTransform(1, committedPanX, committedPanY)
	}

	function setTransformOriginKeepingPosition(stage: HTMLElement, newOriginX: number, newOriginY: number) {
		if (Math.abs(activeCssScale - 1) > 0.001) {
			committedPanX += (activeOriginX - newOriginX) * (1 - activeCssScale)
			committedPanY += (activeOriginY - newOriginY) * (1 - activeCssScale)
			livePanX = committedPanX
			livePanY = committedPanY
		}
		activeOriginX = newOriginX
		activeOriginY = newOriginY
		stage.style.transformOrigin = `${newOriginX}px ${newOriginY}px`
	}

	function captureFocalPoint(container: HTMLElement, clientX: number, clientY: number) {
		const rect = container.getBoundingClientRect()
		const stageRect = options.stageRef.value?.getBoundingClientRect()
		const viewportX = clientX - rect.left
		const viewportY = clientY - rect.top
		const scaleDivisor = Math.abs(activeCssScale - 1) > 0.001 ? activeCssScale : 1
		return {
			viewportX,
			viewportY,
			contentX: stageRect ? ((clientX - stageRect.left) / scaleDivisor) : (viewportX + container.scrollLeft),
			contentY: stageRect ? ((clientY - stageRect.top) / scaleDivisor) : (viewportY + container.scrollTop),
		}
	}

	function cancelActivePinch() {
		if (!isPinching) return
		isPinching = false
		hasExceededPinchDeadzone = false
		liveScale = startScale
		livePanX = committedPanX
		livePanY = committedPanY
		resetStageTransform()
	}

	function handlePenPointerActivity(event: PointerEvent) {
		if (event.pointerType !== 'pen') return
		lastPenEventTime = Date.now()
		cancelActivePinch()
	}

	function handleTouchStart(event: TouchEvent) {
		if (!options.isEnabled()) {
			return
		}
		if (event.touches.length !== 2) {
			return
		}
		waitingForPinchAllReleased = false
		if (options.isAnnotating?.() && options.isTouchZoomLocked?.()) {
			return
		}
		if (lastPenEventTime > 0 && Date.now() - lastPenEventTime < PEN_PROXIMITY_COOLDOWN_MS) {
			return
		}
		const container = options.containerRef.value
		if (!container) {
			return
		}

		const t0 = event.touches[0]
		const t1 = event.touches[1]
		if (isLikelyPalmTouch(t0) || isLikelyPalmTouch(t1)) {
			return
		}
		const dist = getTouchDistance(t0, t1)
		if (dist <= 0) {
			return
		}

		const mid = getTouchMidpoint(t0, t1)
		const focal = captureFocalPoint(container, mid.x, mid.y)
		const stage = options.stageRef.value
		if (stage && Math.abs(activeCssScale - 1) > 0.001) {
			setTransformOriginKeepingPosition(stage, focal.contentX, focal.contentY)
		}
		startMidClientX = mid.x
		startMidClientY = mid.y
		startScrollLeft = container.scrollLeft
		startScrollTop = container.scrollTop
		livePanX = committedPanX
		livePanY = committedPanY
		focalViewportX = focal.viewportX
		focalViewportY = focal.viewportY
		focalContentX = focal.contentX
		focalContentY = focal.contentY

		isPinching = true
		hasExceededPinchDeadzone = false
		startDist = dist
		pinchBaseScale = getRenderedBaseScale()
		startScale = clamp(+(pinchBaseScale * activeCssScale).toFixed(3), getEffectiveMinScale(pinchBaseScale), maxScale)
		liveScale = startScale
	}

	function computeAxisPan(startScroll: number, maxScroll: number, panDelta: number, committedPan: number) {
		const desiredScroll = startScroll - panDelta
		const clampedScroll = clamp(desiredScroll, 0, maxScroll)
		return {
			scroll: Math.round(clampedScroll),
			livePan: committedPan + (clampedScroll - desiredScroll),
		}
	}

	function applyContainerPan(
		container: HTMLElement,
		startLeft: number,
		startTop: number,
		panDeltaX: number,
		panDeltaY: number,
	) {
		const xPan = computeAxisPan(
			startLeft,
			Math.max(0, container.scrollWidth - container.clientWidth),
			panDeltaX,
			committedPanX,
		)
		container.scrollLeft = xPan.scroll
		livePanX = xPan.livePan

		const yPan = computeAxisPan(
			startTop,
			Math.max(0, container.scrollHeight - container.clientHeight),
			panDeltaY,
			committedPanY,
		)
		container.scrollTop = yPan.scroll
		livePanY = yPan.livePan
	}

	function handleTouchMove(event: TouchEvent) {
		// Suppress native 1-finger scroll/fling from the leftover finger during a staggered pinch release
		if (waitingForPinchAllReleased && event.touches.length > 0) {
			if (event.cancelable) {
				event.preventDefault()
			}
			return
		}
		if (!isPinching || event.touches.length !== 2) {
			return
		}
		const t0 = event.touches[0]
		const t1 = event.touches[1]
		if (isLikelyPalmTouch(t0) || isLikelyPalmTouch(t1)) {
			cancelActivePinch()
			return
		}

		// Prevent native browser pinch/scroll immediately on two-finger movement so
		// Chrome/Safari never lock the touch sequence into compositor scrolling.
		if (event.cancelable) {
			event.preventDefault()
		}

		const dist = getTouchDistance(t0, t1)
		const mid = getTouchMidpoint(t0, t1)
		if (!hasExceededPinchDeadzone) {
			const distDelta = Math.abs(dist - startDist)
			const midDelta = Math.hypot(mid.x - startMidClientX, mid.y - startMidClientY)
			if (distDelta < PINCH_DIST_DEADZONE_PX && midDelta < PINCH_PAN_DEADZONE_PX) {
				return
			}
			hasExceededPinchDeadzone = true
		}

		const ratio = dist / Math.max(1, startDist)
		liveScale = clamp(+(startScale * ratio).toFixed(3), getEffectiveMinScale(pinchBaseScale), maxScale)

		const container = options.containerRef.value
		const dx = mid.x - startMidClientX
		const dy = mid.y - startMidClientY
		if (container) {
			const rect = container.getBoundingClientRect()
			focalViewportX = mid.x - rect.left
			focalViewportY = mid.y - rect.top
		}

		const stage = options.stageRef.value
		if (stage) {
			const factor = liveScale / Math.max(MIN_EFFECTIVE_SCALE, pinchBaseScale)
			const prevScrollLeft = container?.scrollLeft ?? startScrollLeft
			const prevScrollTop = container?.scrollTop ?? startScrollTop
			livePanX = committedPanX + dx + (prevScrollLeft - startScrollLeft)
			livePanY = committedPanY + dy + (prevScrollTop - startScrollTop)
			activeOriginX = focalContentX
			activeOriginY = focalContentY
			stage.style.transformOrigin = `${focalContentX}px ${focalContentY}px`
			applyStageTransform(factor, livePanX, livePanY)

			// If zooming out shrank scrollWidth/scrollHeight and the browser clamped
			// scrollLeft/scrollTop, immediately compensate before paint so the stage never jumps.
			if (container && (container.scrollLeft !== prevScrollLeft || container.scrollTop !== prevScrollTop)) {
				livePanX = committedPanX + dx + (container.scrollLeft - startScrollLeft)
				livePanY = committedPanY + dy + (container.scrollTop - startScrollTop)
				applyStageTransform(factor, livePanX, livePanY)
			}
		}
	}

	async function commitZoomAtCurrentVisualPosition(
		targetScale: number,
		container: HTMLElement | undefined,
		focalPoint?: { viewportX: number; viewportY: number },
	) {
		const stage = options.stageRef.value
		const myCommitId = ++commitGeneration
		pendingCommits++

		let targetAnchor = captureStageZoomAnchor(stage, container, focalPoint)
		let didRunBeforeSwap = false

		const computeRemainingScale = () => {
			const hasActiveGesture = isPinching || wheelCommitTimer !== null || myCommitId !== commitGeneration
			const desiredScale = isPinching
				? liveScale
				: (wheelCommitTimer !== null ? wheelTargetScale : targetScale)
			const remainingFactor = hasActiveGesture
				? desiredScale / Math.max(MIN_EFFECTIVE_SCALE, targetScale)
				: 1
			return {
				keepScale: hasActiveGesture && Math.abs(remainingFactor - 1) > 0.001,
				remainingFactor,
			}
		}

		const applyPostSwapTransform = (keepScale: boolean, remainingFactor: number) => {
			if (keepScale && stage) {
				pinchBaseScale = targetScale
				wheelStartScale = targetScale
				activeOriginX = 0
				activeOriginY = 0
				wheelFocalContentX = 0
				wheelFocalContentY = 0
				stage.style.transformOrigin = '0px 0px'
				applyStageTransform(remainingFactor, committedPanX, committedPanY)
			} else {
				committedPanX = 0
				committedPanY = 0
				livePanX = 0
				livePanY = 0
				resetStageTransform()
			}
		}

		const handleBeforeSwap = () => {
			// Refresh visual anchor right before the DOM swap in case the user kept
			// zooming or scrolling while this render was in flight, and preserve any
			// remaining relative scale atomically so the swap never snaps backwards.
			didRunBeforeSwap = true
			targetAnchor = captureStageZoomAnchor(stage, container, focalPoint)
			const { keepScale, remainingFactor } = computeRemainingScale()
			applyPostSwapTransform(keepScale, remainingFactor)
		}

		try {
			const commitResult = await options.onCommitZoom(targetScale, handleBeforeSwap)
			if (commitResult === false) {
				// Render was superseded/aborted before swapping — preserve the live transform.
				return
			}

			const { keepScale, remainingFactor } = computeRemainingScale()
			if (!didRunBeforeSwap) {
				applyPostSwapTransform(keepScale, remainingFactor)
			}

			if (!container || targetAnchor.targetX === null || targetAnchor.targetY === null) {
				return
			}
			const anchorAfter = resolveStageZoomAnchorAfterSwap(stage, targetAnchor)
			if (!anchorAfter) {
				return
			}

			const afterRect = anchorAfter.getBoundingClientRect()
			const afterContainerRect = container.getBoundingClientRect()
			const afterX = (afterRect.left - afterContainerRect.left) + targetAnchor.relX * afterRect.width
			const afterY = (afterRect.top - afterContainerRect.top) + targetAnchor.relY * afterRect.height
			const diffX = afterX - targetAnchor.targetX
			const diffY = afterY - targetAnchor.targetY

			applyContainerPan(container, container.scrollLeft, container.scrollTop, -diffX, -diffY)
			committedPanX = livePanX
			committedPanY = livePanY

			if (keepScale) {
				applyStageTransform(remainingFactor, committedPanX, committedPanY)
			} else {
				resetStageTransform()
			}
		} finally {
			pendingCommits = Math.max(0, pendingCommits - 1)
		}
	}

	async function handleTouchEnd(event: TouchEvent) {
		if (!isPinching) {
			if (waitingForPinchAllReleased && event.touches.length === 0) {
				waitingForPinchAllReleased = false
				lastPinchEndTime = Date.now()
			}
			return
		}
		if (event.touches.length >= 2) {
			return
		}

		const didPinch = hasExceededPinchDeadzone
		isPinching = false
		hasExceededPinchDeadzone = false
		waitingForPinchAllReleased = event.touches.length > 0
		if (!didPinch) {
			if (pendingCommits === 0) {
				resetStageTransform()
			}
			return
		}

		lastPinchEndTime = Date.now()
		const targetScale = liveScale
		const container = options.containerRef.value
		const scaleChanged = Math.abs(targetScale - pinchBaseScale) > 0.01

		if (!scaleChanged) {
			if (container) {
				const totalPanX = livePanX - (container.scrollLeft - startScrollLeft)
				const totalPanY = livePanY - (container.scrollTop - startScrollTop)
				committedPanX = 0
				committedPanY = 0
				applyContainerPan(container, startScrollLeft, startScrollTop, totalPanX, totalPanY)
			}
			committedPanX = livePanX
			committedPanY = livePanY
			if (pendingCommits === 0) {
				resetStageTransform()
			}
			return
		}

		committedPanX = livePanX
		committedPanY = livePanY

		await commitZoomAtCurrentVisualPosition(targetScale, container, {
			viewportX: focalViewportX,
			viewportY: focalViewportY,
		})
	}

	function handleTouchCancel() {
		waitingForPinchAllReleased = false
		if (!isPinching) {
			return
		}
		isPinching = false
		hasExceededPinchDeadzone = false
		lastPinchEndTime = Date.now()
		if (pendingCommits === 0) {
			resetStageTransform()
		}
	}

	function handleWheel(event: WheelEvent) {
		if (!options.isEnabled() || !(event.ctrlKey || event.metaKey)) {
			return
		}
		const container = options.containerRef.value
		if (!container) return

		event.preventDefault()

		if (wheelCommitTimer === null) {
			const renderedScale = getRenderedBaseScale()
			wheelStartScale = renderedScale
			wheelTargetScale = clamp(+(renderedScale * activeCssScale).toFixed(3), getEffectiveMinScale(renderedScale), maxScale)
			const focal = captureFocalPoint(container, event.clientX, event.clientY)
			wheelFocalViewportX = focal.viewportX
			wheelFocalViewportY = focal.viewportY
			wheelFocalContentX = focal.contentX
			wheelFocalContentY = focal.contentY
			const stage = options.stageRef.value
			if (stage) {
				setTransformOriginKeepingPosition(stage, wheelFocalContentX, wheelFocalContentY)
			}
		} else {
			clearTimeout(wheelCommitTimer)
		}

		const zoomFactor = clamp(Math.exp(-event.deltaY * 0.002), 0.75, 1.35)
		wheelTargetScale = clamp(+(wheelTargetScale * zoomFactor).toFixed(3), getEffectiveMinScale(wheelStartScale), maxScale)

		const stage = options.stageRef.value
		if (stage) {
			const factor = wheelTargetScale / Math.max(MIN_EFFECTIVE_SCALE, wheelStartScale)
			if (activeOriginX !== wheelFocalContentX || activeOriginY !== wheelFocalContentY) {
				activeOriginX = wheelFocalContentX
				activeOriginY = wheelFocalContentY
				stage.style.transformOrigin = `${wheelFocalContentX}px ${wheelFocalContentY}px`
			}
			applyStageTransform(factor, committedPanX, committedPanY)
		}

		wheelCommitTimer = setTimeout(async () => {
			wheelCommitTimer = null
			const targetScale = wheelTargetScale

			if (Math.abs(targetScale - wheelStartScale) <= 0.005) {
				if (pendingCommits === 0) {
					resetStageTransform()
				}
				return
			}

			await commitZoomAtCurrentVisualPosition(targetScale, container, {
				viewportX: wheelFocalViewportX,
				viewportY: wheelFocalViewportY,
			})
		}, 120)
	}

	function handleMouseDown(event: MouseEvent) {
		if (!options.isEnabled()) return
		const isMiddle = event.button === 1
		const isModifierDrag = event.button === 0 && (event.ctrlKey || event.metaKey)
		const targetEl = event.target as HTMLElement | null
		const isInteractiveTarget = Boolean(targetEl?.closest?.('a, button, input, select, textarea, .sheetmusic-annotation-link'))
		const isPlainViewDrag = event.button === 0 && !options.isAnnotating?.() && !isInteractiveTarget

		if (!isMiddle && !isModifierDrag && !isPlainViewDrag) {
			return
		}
		const container = options.containerRef.value
		if (!container) return

		event.preventDefault()
		isMousePanning = true
		hasDragged = false
		mouseStartX = event.clientX
		mouseStartY = event.clientY
		mouseStartScrollLeft = container.scrollLeft
		mouseStartScrollTop = container.scrollTop
		livePanX = committedPanX
		livePanY = committedPanY
		container.style.cursor = 'grabbing'
		document.documentElement.classList.add('sheetmusic-panning')
	}

	function handleMouseMove(event: MouseEvent) {
		if (!isMousePanning) return
		const container = options.containerRef.value
		if (!container) return

		const dx = event.clientX - mouseStartX
		const dy = event.clientY - mouseStartY
		if (!hasDragged && Math.hypot(dx, dy) > 5) {
			hasDragged = true
		}

		applyContainerPan(
			container,
			mouseStartScrollLeft,
			mouseStartScrollTop,
			dx,
			dy,
		)
		applyStageTransform(1, livePanX, livePanY)
	}

	function stopMousePan() {
		if (!isMousePanning) return
		isMousePanning = false
		if (hasDragged) {
			lastDragEndTime = Date.now()
			hasDragged = false
		}
		committedPanX = livePanX
		committedPanY = livePanY
		resetStageTransform()
		document.documentElement.classList.remove('sheetmusic-panning')
		const container = options.containerRef.value
		if (container) {
			container.style.cursor = ''
		}
	}

	function handleModifierKey(event: KeyboardEvent) {
		const el = options.containerRef.value
		if (!el) return
		const active = options.isEnabled() && (event.ctrlKey || event.metaKey)
		el.classList.toggle('sheetmusic-pan-ready', active)
	}

	function clearModifierCursor() {
		options.containerRef.value?.classList.remove('sheetmusic-pan-ready')
	}

	onMounted(() => {
		const el = options.containerRef.value
		if (!el) return
		el.addEventListener('touchstart', handleTouchStart, { passive: true })
		el.addEventListener('touchmove', handleTouchMove, { passive: false })
		el.addEventListener('touchend', handleTouchEnd, { passive: true })
		el.addEventListener('touchcancel', handleTouchCancel, { passive: true })
		el.addEventListener('pointerdown', handlePenPointerActivity, { passive: true })
		el.addEventListener('pointermove', handlePenPointerActivity, { passive: true })
		el.addEventListener('wheel', handleWheel, { passive: false })
		el.addEventListener('mousedown', handleMouseDown)
		window.addEventListener('mousemove', handleMouseMove)
		window.addEventListener('mouseup', stopMousePan)
		window.addEventListener('keydown', handleModifierKey)
		window.addEventListener('keyup', handleModifierKey)
		window.addEventListener('blur', clearModifierCursor)
	})

	onUnmounted(() => {
		if (wheelCommitTimer !== null) {
			clearTimeout(wheelCommitTimer)
			wheelCommitTimer = null
		}
		const el = options.containerRef.value
		if (el) {
			el.removeEventListener('touchstart', handleTouchStart)
			el.removeEventListener('touchmove', handleTouchMove)
			el.removeEventListener('touchend', handleTouchEnd)
			el.removeEventListener('touchcancel', handleTouchCancel)
			el.removeEventListener('pointerdown', handlePenPointerActivity)
			el.removeEventListener('pointermove', handlePenPointerActivity)
			el.removeEventListener('wheel', handleWheel)
			el.removeEventListener('mousedown', handleMouseDown)
			el.classList.remove('sheetmusic-pan-ready')
		}
		window.removeEventListener('mousemove', handleMouseMove)
		window.removeEventListener('mouseup', stopMousePan)
		window.removeEventListener('keydown', handleModifierKey)
		window.removeEventListener('keyup', handleModifierKey)
		window.removeEventListener('blur', clearModifierCursor)
		document.documentElement.classList.remove('sheetmusic-panning')
	})

	function resetPan() {
		waitingForPinchAllReleased = false
		committedPanX = 0
		committedPanY = 0
		livePanX = 0
		livePanY = 0
		applyStageTransform(1, 0, 0)
	}

	return {
		wasRecentlyPinching: () => isPinching || waitingForPinchAllReleased || Date.now() - lastPinchEndTime < 350,
		wasRecentlyDragging: () => hasDragged || Date.now() - lastDragEndTime < 350,
		isZoomActive: () => isPinching || waitingForPinchAllReleased || wheelCommitTimer !== null || pendingCommits > 0,
		resetPan,
	}
}
