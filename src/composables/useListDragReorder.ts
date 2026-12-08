import { ref } from 'vue'

export type DropPlacement = 'before' | 'after'

export interface UseListDragReorderOptions {
	isEnabled?: () => boolean
	onReorder: (fromIndex: number, toIndex: number) => void
}

/**
 * Computes the destination array index after removing `fromIndex` and inserting
 * it `before` or `after` `targetIndex`, or `null` if the move would be a no-op.
 *
 * @param fromIndex Index of the dragged item before removal.
 * @param targetIndex Index of the hovered target row before removal.
 * @param placement Whether to insert before or after the target row.
 * @returns Destination index for splice insertion, or null if unchanged.
 */
export function resolveDragTargetIndex(
	fromIndex: number,
	targetIndex: number,
	placement: DropPlacement,
): number | null {
	if (fromIndex < 0 || targetIndex < 0 || fromIndex === targetIndex) {
		return null
	}
	let insertAt = placement === 'after' ? targetIndex + 1 : targetIndex
	if (fromIndex < insertAt) {
		insertAt -= 1
	}
	return insertAt === fromIndex ? null : insertAt
}

/**
 * Reusable HTML5 drag-and-drop state machine for vertical list/table reordering.
 *
 * @param options Enable guard and reorder callback.
 */
export function useListDragReorder(options: UseListDragReorderOptions) {
	const dragIndex = ref<number | null>(null)
	const dropTargetIndex = ref<number | null>(null)
	const dropPlacement = ref<DropPlacement>('before')

	function canDrag(): boolean {
		return options.isEnabled ? options.isEnabled() : true
	}

	function reset() {
		dragIndex.value = null
		dropTargetIndex.value = null
		dropPlacement.value = 'before'
	}

	function onDragStart(index: number, event: DragEvent) {
		if (!canDrag()) {
			event.preventDefault()
			return
		}
		dragIndex.value = index
		dropTargetIndex.value = null
		if (event.dataTransfer) {
			event.dataTransfer.effectAllowed = 'move'
			event.dataTransfer.setData('text/plain', String(index))
		}
	}

	function onDragOver(index: number, event: DragEvent) {
		if (dragIndex.value === null || !canDrag()) return
		event.preventDefault()
		if (event.dataTransfer) {
			event.dataTransfer.dropEffect = 'move'
		}
		if (index === dragIndex.value) {
			dropTargetIndex.value = null
			return
		}
		const target = event.currentTarget as HTMLElement | null
		if (target && typeof target.getBoundingClientRect === 'function') {
			const rect = target.getBoundingClientRect()
			const midY = rect.top + rect.height / 2
			dropPlacement.value = event.clientY > midY ? 'after' : 'before'
		} else {
			dropPlacement.value = index > dragIndex.value ? 'after' : 'before'
		}
		dropTargetIndex.value = index
	}

	function onDragLeave(index: number, event: DragEvent) {
		if (dropTargetIndex.value !== index) return
		const target = event.currentTarget as HTMLElement | null
		const related = event.relatedTarget as Node | null
		if (target && related && target.contains(related)) {
			return
		}
		dropTargetIndex.value = null
	}

	function onDrop(index: number, event: DragEvent) {
		event.preventDefault()
		const from = dragIndex.value
		const placement = dropTargetIndex.value === index
			? dropPlacement.value
			: (from !== null && index > from ? 'after' : 'before')
		reset()
		if (from === null || !canDrag()) return
		const to = resolveDragTargetIndex(from, index, placement)
		if (to !== null) {
			options.onReorder(from, to)
		}
	}

	function onDragEnd() {
		reset()
	}

	return {
		dragIndex,
		dropTargetIndex,
		dropPlacement,
		onDragStart,
		onDragOver,
		onDragLeave,
		onDrop,
		onDragEnd,
	}
}
