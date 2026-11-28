/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import PracticeJournalCard from '../../../src/components/practice/PracticeJournalCard.vue'

describe('PracticeJournalCard', () => {
	it('disables export buttons when there are no sessions', () => {
		const wrapper = mount(PracticeJournalCard, {
			props: { sessions: [] },
		})
		expect(wrapper.find('[data-test="practice-export-csv"]').attributes('disabled')).toBeDefined()
		expect(wrapper.find('[data-test="practice-export-json"]').attributes('disabled')).toBeDefined()
	})

	it('emits export events for CSV and JSON when sessions exist', async () => {
		const wrapper = mount(PracticeJournalCard, {
			props: {
				sessions: [
					{
						id: '1',
						songId: 5,
						songTitle: 'Symphony No. 5',
						startedAt: 1700000000000,
						endedAt: 1700000600000,
						durationSeconds: 600,
						tempoBpm: 108,
					},
				],
			},
		})
		await wrapper.find('[data-test="practice-export-csv"]').trigger('click')
		await wrapper.find('[data-test="practice-export-json"]').trigger('click')
		expect(wrapper.emitted('export')).toEqual([['csv'], ['json']])
	})
})
