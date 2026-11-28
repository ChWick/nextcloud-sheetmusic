/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import PracticeHeatmapCard from '../../../src/components/practice/PracticeHeatmapCard.vue'

describe('PracticeHeatmapCard', () => {
	it('renders 90d (84 cells) by default, switches to 30d (28 cells), and emits reminder toggle', async () => {
		const now = Date.now()
		const wrapper = mount(PracticeHeatmapCard, {
			props: {
				sessions: [
					{
						id: '1',
						songId: 5,
						startedAt: now - 900_000,
						endedAt: now,
						durationSeconds: 900,
					},
				],
				goals: { dailyGoalMinutes: 30, weeklyGoalMinutes: 180, reminderEnabled: false },
				todaySeconds: 900,
			},
		})

		expect(wrapper.findAll('[data-test="practice-heatmap-cell"]')).toHaveLength(84)
		expect(wrapper.find('[data-test="practice-goal-status"]').text()).toContain('15 min left')

		await wrapper.find('[data-test="practice-heatmap-range-30"]').trigger('click')
		expect(wrapper.findAll('[data-test="practice-heatmap-cell"]')).toHaveLength(28)

		const toggle = wrapper.find('[data-test="practice-reminder-toggle"]')
		await toggle.setValue(true)
		expect(wrapper.emitted('update:reminder-enabled')).toEqual([[true]])
	})

	it('shows goal reached banner when daily target is met', () => {
		const wrapper = mount(PracticeHeatmapCard, {
			props: {
				sessions: [],
				goals: { dailyGoalMinutes: 20, weeklyGoalMinutes: 140, reminderEnabled: true },
				todaySeconds: 1500,
			},
		})
		expect(wrapper.find('[data-test="practice-goal-status"]').text()).toContain('Daily practice goal reached!')
	})
})
