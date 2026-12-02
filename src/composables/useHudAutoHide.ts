import { onUnmounted, ref, watch } from 'vue'

/**
 * Manages auto-hiding HUD visibility with inactivity timeout, temporary pause/resume guards,
 * and an explicit Rehearsal Mode "Pin HUD" user lock.
 *
 * @param timeoutMs - Inactivity delay in milliseconds before hiding the HUD.
 * @param isBlocked - Reactive getter returning true while a drawer or popover keeps the HUD open.
 */
export function useHudAutoHide(
	timeoutMs = 3000,
	isBlocked: () => boolean = () => false,
) {
	const isHudVisible = ref(true)
	const isHudUserPinned = ref(false)
	let hudHideTimer: ReturnType<typeof setTimeout> | null = null
	let isHoverOrPopoverPaused = false

	function isEffectivelyPinned(): boolean {
		return isHudUserPinned.value || isHoverOrPopoverPaused || isBlocked()
	}

	function clearHudTimer() {
		if (hudHideTimer !== null) {
			clearTimeout(hudHideTimer)
			hudHideTimer = null
		}
	}

	function scheduleHudAutoHide() {
		clearHudTimer()
		if (isEffectivelyPinned()) return
		hudHideTimer = setTimeout(() => {
			if (!isEffectivelyPinned()) {
				isHudVisible.value = false
			}
		}, timeoutMs)
	}

	function showHudTemporarily() {
		isHudVisible.value = true
		scheduleHudAutoHide()
	}

	function hideHud() {
		if (isHudUserPinned.value) return
		clearHudTimer()
		isHudVisible.value = false
	}

	function toggleHud() {
		if (isHudUserPinned.value) {
			isHudVisible.value = true
			return
		}
		if (isHudVisible.value) {
			hideHud()
		} else {
			showHudTemporarily()
		}
	}

	function togglePinHud() {
		isHudUserPinned.value = !isHudUserPinned.value
		if (isHudUserPinned.value) {
			clearHudTimer()
			isHudVisible.value = true
		} else if (isHudVisible.value) {
			scheduleHudAutoHide()
		}
	}

	function pauseHudAutoHide() {
		isHoverOrPopoverPaused = true
		clearHudTimer()
	}

	function resumeHudAutoHide() {
		isHoverOrPopoverPaused = false
		if (isHudVisible.value && !isHudUserPinned.value) {
			scheduleHudAutoHide()
		}
	}

	watch(isBlocked, (blocked, wasBlocked) => {
		if (blocked) {
			clearHudTimer()
		} else if (wasBlocked && isHudVisible.value && !isHudUserPinned.value) {
			scheduleHudAutoHide()
		}
	})

	onUnmounted(() => {
		clearHudTimer()
	})

	return {
		isHudVisible,
		isHudUserPinned,
		clearHudTimer,
		scheduleHudAutoHide,
		showHudTemporarily,
		hideHud,
		toggleHud,
		togglePinHud,
		pauseHudAutoHide,
		resumeHudAutoHide,
	}
}
