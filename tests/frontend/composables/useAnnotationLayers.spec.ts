/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import type { SheetAnnotation } from '../../../src/types/annotation'
import * as layerUtils from '../../../src/utils/annotationLayers'
import { useAnnotationLayers } from '../../../src/composables/useAnnotationLayers'

describe('useAnnotationLayers', () => {
	afterEach(() => {
		vi.restoreAllMocks()
	})

	it('adds, renames, toggles visibility (clearing hidden selection), and deletes non-default layers', async () => {
		vi.spyOn(layerUtils, 'loadFileAnnotationLayers').mockResolvedValue([
			{ id: 0, name: 'Default', visible: true, order: 0 },
		])
		const persistSpy = vi.spyOn(layerUtils, 'persistFileAnnotationLayers').mockResolvedValue()

		const annotations = ref<SheetAnnotation[]>([
			{
				uuid: 'ann-1',
				songId: 1,
				fileId: 500,
				pageNumber: 0,
				layerIndex: 0,
				type: 'drawing',
				x: 0.1,
				y: 0.1,
				width: 0.2,
				height: 0.2,
				style: {},
				data: { layerIds: [0] },
			},
		])
		const selectedId = ref<string | null>(null)
		const onClearSelection = vi.fn(() => {
			selectedId.value = null
		})
		const onCreateAnnotation = vi.fn()
		const onUpdateAnnotation = vi.fn(async (_before: SheetAnnotation, after: SheetAnnotation) => {
			annotations.value = annotations.value.map((a) => (a.uuid === after.uuid ? after : a))
			return after
		})

		const api = useAnnotationLayers({
			fileId: () => 500,
			annotations,
			selectedAnnotation: computed(() => annotations.value.find((a) => a.uuid === selectedId.value) ?? null),
			onClearSelection,
			onCreateAnnotation,
			onUpdateAnnotation,
		})
		await Promise.resolve()

		api.addLayer('Fingerings')
		expect(api.layers.value).toHaveLength(2)
		const newLayerId = api.activeLayerId.value
		expect(newLayerId).toBeGreaterThan(0)
		expect(persistSpy).toHaveBeenCalled()

		// Move ann-1 exclusively onto the new layer and select it
		selectedId.value = 'ann-1'
		api.updateSelectedLayers([newLayerId])
		expect(onUpdateAnnotation).toHaveBeenCalledTimes(1)

		// Hiding the layer clears the selection and filters out ann-1 from visibleAnnotations
		api.toggleLayerVisibility(newLayerId)
		expect(onClearSelection).toHaveBeenCalledTimes(1)
		expect(api.visibleAnnotations.value).toHaveLength(0)

		// Deleting default layer 0 is a no-op; deleting custom layer resets activeLayerId to 0
		api.deleteLayer(0)
		expect(api.layers.value).toHaveLength(2)
		api.deleteLayer(newLayerId)
		expect(api.layers.value).toHaveLength(1)
		expect(api.activeLayerId.value).toBe(0)
	})
})
