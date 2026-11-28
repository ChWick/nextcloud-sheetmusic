/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import PracticeSongListCard from '../../../src/components/practice/PracticeSongListCard.vue'

describe('PracticeSongListCard', () => {
	it('renders empty state when items list is empty', () => {
		const wrapper = mount(PracticeSongListCard, {
			props: {
				title: 'Needs Practice',
				items: [],
				emptyMessage: 'Select a setlist above.',
				testId: 'practice-least-list',
			},
		})
		expect(wrapper.text()).toContain('Needs Practice')
		expect(wrapper.text()).toContain('Select a setlist above.')
		expect(wrapper.findAll('li')).toHaveLength(0)
	})

	it('renders song items and emits open-song on click', async () => {
		const wrapper = mount(PracticeSongListCard, {
			props: {
				title: 'Recently Practiced',
				items: [
					{ songId: 5, title: 'Symphony No. 5', totalSeconds: 900, sessionCount: 2, lastPracticedAt: 1700000000000 },
					{ songId: 6, title: 'Requiem', totalSeconds: 0, sessionCount: 0, lastPracticedAt: null },
				],
				emptyMessage: 'Nothing yet.',
			},
		})
		const buttons = wrapper.findAll('button')
		expect(buttons).toHaveLength(2)
		expect(wrapper.text()).toContain('15m')
		expect(wrapper.text()).toContain('Never')

		await buttons[0].trigger('click')
		expect(wrapper.emitted('open-song')).toEqual([[5]])
	})
})
