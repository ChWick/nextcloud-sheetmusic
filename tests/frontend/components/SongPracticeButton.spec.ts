/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import SongPracticeButton from '../../../src/components/song-viewer/SongPracticeButton.vue'

vi.mock('../../../src/api/practiceAndSmartCollections', () => ({
	fetchPracticeData: vi.fn().mockResolvedValue({
		goals: { dailyGoalMinutes: 30, weeklyGoalMinutes: 180 },
		sessions: [],
	}),
	persistPracticeSession: vi.fn().mockResolvedValue(null),
	removePracticeSession: vi.fn().mockResolvedValue(undefined),
}))

describe('SongPracticeButton BPM synchronization', () => {
	it('syncs tempo input two-way with syncedBpm prop (metronome BPM)', async () => {
		const wrapper = mount(SongPracticeButton, {
			props: {
				libraryId: 1,
				songId: 5,
				songTitle: 'Symphony No. 5',
				syncedBpm: 120,
			},
			global: {
				stubs: {
					Teleport: true,
				},
			},
		})

		await wrapper.find('[data-test="song-practice-button"]').trigger('click')
		const input = wrapper.find('[data-test="song-practice-bpm-input"]')
		expect((input.element as HTMLInputElement).value).toBe('120')

		// Updating syncedBpm (e.g. from Metronome) updates Practice input
		await wrapper.setProps({ syncedBpm: 96 })
		expect((input.element as HTMLInputElement).value).toBe('96')

		// Editing Practice BPM input emits update:syncedBpm for Metronome
		await input.setValue('132')
		expect(wrapper.emitted('update:syncedBpm')).toEqual([[132]])
	})
})
