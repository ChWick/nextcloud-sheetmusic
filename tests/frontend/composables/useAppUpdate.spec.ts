/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import * as pwaVersion from '../../../src/utils/pwaVersion'
import { useAppUpdate } from '../../../src/composables/useAppUpdate'

describe('useAppUpdate', () => {
	afterEach(() => {
		vi.restoreAllMocks()
	})

	it('tracks update readiness, formats progressDetail, and invokes zero-arg applyPendingAppUpdate safely', async () => {
		let progressListener: ((p: pwaVersion.AppUpdateProgress) => void) | null = null
		vi.spyOn(pwaVersion, 'watchServiceWorkerProgress').mockImplementation(() => {})
		vi.spyOn(pwaVersion, 'subscribeAppUpdateProgress').mockImplementation((cb) => {
			progressListener = cb
			return () => {
				progressListener = null
			}
		})
		const applySpy = vi.spyOn(pwaVersion, 'applyPendingAppUpdate').mockImplementation(() => {})
		vi.spyOn(pwaVersion, 'checkForAppUpdate').mockResolvedValue('update-found')

		let state!: ReturnType<typeof useAppUpdate>
		const Host = defineComponent({
			setup() {
				state = useAppUpdate()
				return () => null
			},
		})
		const wrapper = mount(Host)

		expect(state.isUpdateReady.value).toBe(false)
		progressListener!({
			active: true,
			stage: 'downloading',
			percent: 50,
			loadedBytes: 512 * 1024,
			totalBytes: 1024 * 1024,
			completedFiles: 2,
			totalFiles: 4,
		})
		expect(state.progressDetail.value).toContain('2/4')

		progressListener!({
			active: true,
			stage: 'waiting',
			percent: 100,
			loadedBytes: 1024 * 1024,
			totalBytes: 1024 * 1024,
			completedFiles: 4,
			totalFiles: 4,
		})
		expect(state.isUpdateReady.value).toBe(true)

		// Passing a simulated MouseEvent via @click="applyUpdate" must NOT leak into applyPendingAppUpdate(reloadFn?)
		;(state.applyUpdate as unknown as (e: unknown) => void)(new Event('click'))
		expect(applySpy).toHaveBeenCalledWith()

		const res = await state.checkForUpdate()
		expect(res).toBe('update-found')
		expect(state.lastCheckResult.value).toBe('update-found')

		wrapper.unmount()
		expect(progressListener).toBeNull()
	})
})
