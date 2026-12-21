/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import SmartCollectionEditorModal from '../../../src/components/songs/SmartCollectionEditorModal.vue'
import type { Song } from '../../../src/types/song'

const sampleSongs: Song[] = [
	{ id: 1, title: 'Toccata in D minor', stars: 5, composers: [{ id: 1, name: 'Bach' }], files: [{ id: 10, path: '/a.pdf' }] },
	{ id: 2, title: 'Clair de Lune', stars: 3, composers: [{ id: 2, name: 'Debussy' }], files: [] },
] as Song[]

describe('SmartCollectionEditorModal.vue (real @nextcloud/vue components)', () => {
	it('computes live match count, switches matchMode via real NcSelect, adds rules, and emits save', async () => {
		const wrapper = mount(SmartCollectionEditorModal, {
			props: {
				open: true,
				songs: sampleSongs,
			},
			global: {
				stubs: { teleport: true },
			},
		})

		// Default rule is rating-min >= 4 -> matches song 1 only
		expect(wrapper.find('[data-test="smart-collection-preview-count"]').text()).toContain('1')

		// Cannot submit with empty name
		await wrapper.find('[data-test="smart-collection-editor-form"]').trigger('submit')
		expect(wrapper.emitted('save')).toBeUndefined()

		await wrapper.find('[data-test="smart-collection-name-input"]').setValue('Favorites or Missing')

		// Add second rule and switch it to missing-files via real NcSelect
		await wrapper.find('[data-test="smart-collection-add-rule"]').trigger('click')
		const selects = wrapper.findAllComponents({ name: 'NcSelect' })
		// selects[0] = match mode, selects[1] = rule 0, selects[2] = rule 1
		expect(selects.length).toBeGreaterThanOrEqual(3)

		await selects[2].vm.$emit('update:modelValue', { value: 'missing-files', label: 'Missing score files' })
		// In AND mode, no song has both stars >= 4 AND missing files -> 0 matches
		expect(wrapper.find('[data-test="smart-collection-preview-count"]').text()).toContain('0')

		// Switch matchMode to 'any' (OR) -> both songs match -> 2 matches
		await selects[0].vm.$emit('update:modelValue', { value: 'any', label: 'Match any rule (OR)' })
		expect(wrapper.find('[data-test="smart-collection-preview-count"]').text()).toContain('2')

		await wrapper.find('[data-test="smart-collection-editor-form"]').trigger('submit')
		const saved = wrapper.emitted('save')?.[0]?.[0] as any
		expect(saved).toBeDefined()
		expect(saved.name).toBe('Favorites or Missing')
		expect(saved.matchMode).toBe('any')
		expect(saved.rules).toEqual([
			{ type: 'rating-min', value: 4 },
			{ type: 'missing-files' },
		])

		wrapper.unmount()
	})
})
