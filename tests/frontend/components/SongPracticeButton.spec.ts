/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import SongPracticeButton from '../../../src/components/song-viewer/SongPracticeButton.vue'
import { isManualPracticeTimerActive } from '../../../src/composables/usePracticeSessionTracker'

// Use offline mode so real localStorage persistence runs without network mocks
vi.mock('../../../src/composables/useOnlineStatus', () => ({
	isEffectivelyOffline: () => true,
}))

describe('SongPracticeButton', () => {
	beforeEach(() => {
		window.localStorage.clear()
	})

	afterEach(() => {
		vi.useRealTimers()
	})

	it('syncs tempo input two-way with syncedBpm prop (metronome BPM)', async () => {
		const wrapper = mount(SongPracticeButton, {
			props: {
				libraryId: 1,
				songId: 5,
				songTitle: 'Symphony No. 5',
				syncedBpm: 120,
			},
			global: {
				stubs: { Teleport: true },
			},
		})

		await wrapper.find('[data-test="song-practice-button"]').trigger('click')
		const input = wrapper.find('[data-test="song-practice-bpm-input"]')
		expect((input.element as HTMLInputElement).value).toBe('120')

		await wrapper.setProps({ syncedBpm: 96 })
		expect((input.element as HTMLInputElement).value).toBe('96')

		await input.setValue('132')
		expect(wrapper.emitted('update:syncedBpm')).toEqual([[132]])
		wrapper.unmount()
	})

	it('acquires manual timer lock while running and releases on stop or unmount', async () => {
		vi.useFakeTimers()
		const wrapper = mount(SongPracticeButton, {
			props: {
				libraryId: 1,
				songId: 5,
				songTitle: 'Symphony No. 5',
			},
			global: {
				stubs: { Teleport: true },
			},
		})

		expect(isManualPracticeTimerActive.value).toBe(false)
		await wrapper.find('[data-test="song-practice-button"]').trigger('click')
		await wrapper.find('[data-test="song-practice-start"]').trigger('click')
		expect(isManualPracticeTimerActive.value).toBe(true)

		vi.advanceTimersByTime(3000)
		await wrapper.find('[data-test="song-practice-stop"]').trigger('click')
		expect(isManualPracticeTimerActive.value).toBe(false)
		wrapper.unmount()
	})
})
