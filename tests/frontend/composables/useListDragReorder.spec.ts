import { describe, expect, it, vi } from 'vitest'
import { resolveDragTargetIndex, useListDragReorder } from '../../../src/composables/useListDragReorder'

describe('resolveDragTargetIndex', () => {
	it('computes exact splice target indices for before/after placements', () => {
		// Dragging downwards
		expect(resolveDragTargetIndex(0, 2, 'before')).toBe(1)
		expect(resolveDragTargetIndex(0, 2, 'after')).toBe(2)
		expect(resolveDragTargetIndex(0, 1, 'after')).toBe(1)

		// Dragging upwards
		expect(resolveDragTargetIndex(2, 0, 'before')).toBe(0)
		expect(resolveDragTargetIndex(2, 0, 'after')).toBe(1)
		expect(resolveDragTargetIndex(2, 1, 'before')).toBe(1)
	})

	it('returns null for no-op placements', () => {
		expect(resolveDragTargetIndex(1, 1, 'before')).toBeNull()
		expect(resolveDragTargetIndex(1, 2, 'before')).toBeNull()
		expect(resolveDragTargetIndex(1, 0, 'after')).toBeNull()
		expect(resolveDragTargetIndex(-1, 2, 'before')).toBeNull()
	})
})

describe('useListDragReorder', () => {
	function makeDragEvent(clientY = 0, rectTop = 0, rectHeight = 40): DragEvent {
		return {
			clientY,
			preventDefault: vi.fn(),
			dataTransfer: {
				effectAllowed: '',
				dropEffect: '',
				setData: vi.fn(),
			},
			currentTarget: {
				getBoundingClientRect: () => ({ top: rectTop, height: rectHeight }),
				contains: () => false,
			},
			relatedTarget: null,
		} as unknown as DragEvent
	}

	it('tracks drag/drop placement and invokes onReorder with computed indices', () => {
		const onReorder = vi.fn()
		const dnd = useListDragReorder({ onReorder })

		dnd.onDragStart(0, makeDragEvent())
		expect(dnd.dragIndex.value).toBe(0)

		// Hover bottom half of row 2 -> placement 'after' -> target index 2
		dnd.onDragOver(2, makeDragEvent(135, 100, 40))
		expect(dnd.dropTargetIndex.value).toBe(2)
		expect(dnd.dropPlacement.value).toBe('after')

		dnd.onDrop(2, makeDragEvent(135, 100, 40))
		expect(onReorder).toHaveBeenCalledWith(0, 2)
		expect(dnd.dragIndex.value).toBeNull()
		expect(dnd.dropTargetIndex.value).toBeNull()
	})

	it('prevents drag when disabled', () => {
		const onReorder = vi.fn()
		const dnd = useListDragReorder({ isEnabled: () => false, onReorder })
		const evt = makeDragEvent()

		dnd.onDragStart(0, evt)
		expect(evt.preventDefault).toHaveBeenCalled()
		expect(dnd.dragIndex.value).toBeNull()
	})
})
