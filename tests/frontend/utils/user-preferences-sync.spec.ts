/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as ocsApi from '../../../src/api/ocs'
import {
	canSyncUserPreferences,
	hydrateUserPreferences,
	onUserPreferencesHydrated,
	queueUserPreferencesUpdate,
	resetUserPreferencesSyncForTests,
} from '../../../src/utils/user-preferences-sync'

describe('user-preferences-sync (fake timers)', () => {
	beforeEach(() => {
		vi.useFakeTimers()
		resetUserPreferencesSyncForTests()
	})

	afterEach(() => {
		resetUserPreferencesSyncForTests()
		delete (window as any).OC
		vi.restoreAllMocks()
		vi.useRealTimers()
	})

	it('skips network calls when no Nextcloud user session is active', async () => {
		const getSpy = vi.spyOn(ocsApi, 'ocsGet')
		const putSpy = vi.spyOn(ocsApi, 'ocsPut')

		expect(canSyncUserPreferences()).toBe(false)
		await hydrateUserPreferences()
		queueUserPreferencesUpdate({ song_view_mode: 'cards' })
		vi.advanceTimersByTime(500)

		expect(getSpy).not.toHaveBeenCalled()
		expect(putSpy).not.toHaveBeenCalled()
	})

	it('hydrates once and debounces rapid preference updates into a single PUT request', async () => {
		;(window as any).OC = { requestToken: 'tok-123', currentUser: 'alice' }

		const getSpy = vi.spyOn(ocsApi, 'ocsGet').mockResolvedValue({
			song_view_mode: 'list',
			songs_page_size: 25,
		})
		const putSpy = vi.spyOn(ocsApi, 'ocsPut').mockImplementation(async (_url, body: any) => body.preferences)

		const hydrated: unknown[] = []
		onUserPreferencesHydrated((prefs) => hydrated.push(prefs))

		const res = await hydrateUserPreferences()
		expect(getSpy).toHaveBeenCalledTimes(1)
		expect(res.song_view_mode).toBe('list')
		expect(hydrated).toHaveLength(1)

		// Rapid updates coalesce across the 350ms debounce window
		queueUserPreferencesUpdate({ song_view_mode: 'cards' })
		vi.advanceTimersByTime(150)
		queueUserPreferencesUpdate({ songs_page_size: 100, song_group_related: true })
		expect(putSpy).not.toHaveBeenCalled()

		vi.advanceTimersByTime(350)
		await Promise.resolve()

		expect(putSpy).toHaveBeenCalledTimes(1)
		expect(putSpy).toHaveBeenCalledWith(
			'/api/user/preferences',
			{
				preferences: {
					song_view_mode: 'cards',
					songs_page_size: 100,
					song_group_related: true,
				},
			},
			expect.any(Object),
		)
	})
})
