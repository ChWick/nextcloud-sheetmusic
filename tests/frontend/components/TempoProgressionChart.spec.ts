/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import TempoProgressionChart from '../../../src/components/practice/TempoProgressionChart.vue'

describe('TempoProgressionChart', () => {
	it('renders polyline, dots, delta badge, and target BPM line', () => {
		const wrapper = mount(TempoProgressionChart, {
			props: {
				points: [
					{ sessionId: '1', endedAt: 1700000000000, tempoBpm: 80, label: 'Nov 14' },
					{ sessionId: '2', endedAt: 1700086400000, tempoBpm: 96, label: 'Nov 15' },
					{ sessionId: '3', endedAt: 1700172800000, tempoBpm: 112, label: 'Nov 16' },
				],
				targetBpm: 120,
			},
		})

		expect(wrapper.find('[data-test="tempo-progression-chart"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="tempo-progression-summary"]').text()).toContain('80 → 112 BPM')
		expect(wrapper.find('[data-test="tempo-progression-delta"]').text()).toBe('+32 BPM')
		expect(wrapper.find('[data-test="tempo-progression-line"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="tempo-target-line"]').exists()).toBe(true)
		expect(wrapper.findAll('[data-test="tempo-progression-dot"]')).toHaveLength(3)
	})

	it('renders nothing when points array is empty', () => {
		const wrapper = mount(TempoProgressionChart, {
			props: { points: [] },
		})
		expect(wrapper.find('[data-test="tempo-progression-chart"]').exists()).toBe(false)
	})
})
