/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import PracticeSessionRow from '../../../src/components/practice/PracticeSessionRow.vue'

describe('PracticeSessionRow', () => {
	const session = {
		id: '42',
		songId: 5,
		songTitle: 'Symphony No. 5',
		startedAt: 1700000000000,
		endedAt: 1700000900000,
		durationSeconds: 900,
		tempoBpm: 108,
		notes: 'Coda dynamics',
	}

	it('renders journal mode with clickable song title, BPM, notes, and delete event', async () => {
		const wrapper = mount(PracticeSessionRow, {
			props: {
				session,
				showSongTitle: true,
				deleteTestPrefix: 'practice-log-delete',
			},
		})
		expect(wrapper.text()).toContain('Symphony No. 5')
		expect(wrapper.text()).toContain('108 BPM')
		expect(wrapper.text()).toContain('Coda dynamics')
		expect(wrapper.text()).toContain('15m')

		await wrapper.find('button').trigger('click')
		expect(wrapper.emitted('open-song')).toEqual([[5]])

		await wrapper.find('[data-test="practice-log-delete-42"]').trigger('click')
		expect(wrapper.emitted('delete')).toEqual([['42']])
	})

	it('renders compact popover mode without song title', () => {
		const wrapper = mount(PracticeSessionRow, {
			props: {
				session,
				compact: true,
			},
		})
		expect(wrapper.text()).not.toContain('Symphony No. 5')
		expect(wrapper.text()).toContain('15m')
		expect(wrapper.text()).toContain('108 BPM')
	})
})
