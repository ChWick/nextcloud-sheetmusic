import { onMounted, onUnmounted, type Ref } from 'vue'

/**
 * Calls `onClose` when a document click lands outside `targetRef` while `isOpen` is true.
 */
export function useClickOutside(
	targetRef: Ref<HTMLElement | null>,
	isOpen: Ref<boolean>,
	onClose: () => void = () => {
		isOpen.value = false
	},
	extraInsideRef?: Ref<HTMLElement | null>,
) {
	function handleDocumentClick(event: MouseEvent) {
		if (!isOpen.value || !targetRef.value) return
		const target = event.target as Node | null
		if (!target || !target.isConnected) return
		if (!targetRef.value.contains(target) && !extraInsideRef?.value?.contains(target)) {
			onClose()
		}
	}

	onMounted(() => {
		document.addEventListener('click', handleDocumentClick)
	})

	onUnmounted(() => {
		document.removeEventListener('click', handleDocumentClick)
	})
}
