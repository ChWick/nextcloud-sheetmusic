import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import AppBuildDebugOverlay from '../../../src/components/AppBuildDebugOverlay.vue'

vi.mock('@nextcloud/l10n', () => ({
	translate: (_app: string, text: string, vars?: Record<string, string>) => {
		if (!vars) return text
		return Object.entries(vars).reduce((acc, [k, v]) => acc.replace(`{${k}}`, v), text)
	},
}))

describe('AppBuildDebugOverlay.vue', () => {
	beforeEach(() => {
		localStorage.removeItem('sheetmusic_debug_build_overlay')
		window.history.replaceState({}, '', '/')
		document.body.innerHTML = '<div id="sheetmusic" data-app-version="0.2.3" data-asset-version="abc123456789" data-build-date="2026-12-20T22:00:00Z"></div>'
	})

	afterEach(() => {
		localStorage.removeItem('sheetmusic_debug_build_overlay')
		window.history.replaceState({}, '', '/')
		document.body.innerHTML = ''
	})

	it('is hidden by default', async () => {
		const wrapper = mount(AppBuildDebugOverlay)
		await nextTick()
		expect(wrapper.find('[data-test="app-build-debug-overlay"]').exists()).toBe(false)
	})

	it('renders version and build time without interactive controls when enabled via localStorage and hides via ?debugBuild=0', async () => {
		localStorage.setItem('sheetmusic_debug_build_overlay', '1')
		const wrapper = mount(AppBuildDebugOverlay)
		await nextTick()

		const overlay = wrapper.find('[data-test="app-build-debug-overlay"]')
		expect(overlay.exists()).toBe(true)
		expect(overlay.find('button').exists()).toBe(false)
		expect(wrapper.find('[data-test="debug-build-version"]').text()).toContain('v0.2.3 · abc123456789')
		expect(wrapper.find('[data-test="debug-build-time"]').text()).toContain('2026-12-20T22:00:00Z')

		window.location.hash = '#/library/1/songs?debugBuild=0'
		window.dispatchEvent(new HashChangeEvent('hashchange'))
		await nextTick()
		expect(wrapper.find('[data-test="app-build-debug-overlay"]').exists()).toBe(false)
		expect(localStorage.getItem('sheetmusic_debug_build_overlay')).toBeNull()
	})

	it('enables and persists when ?debugBuild=1 query parameter is present', async () => {
		window.history.replaceState({}, '', '/?debugBuild=1')
		const wrapper = mount(AppBuildDebugOverlay)
		await nextTick()

		expect(wrapper.find('[data-test="app-build-debug-overlay"]').exists()).toBe(true)
		expect(localStorage.getItem('sheetmusic_debug_build_overlay')).toBe('1')
	})

	it('reacts to hashchange when ?debugBuild=1 is appended to an already-open hash route', async () => {
		const wrapper = mount(AppBuildDebugOverlay)
		await nextTick()
		expect(wrapper.find('[data-test="app-build-debug-overlay"]').exists()).toBe(false)

		window.location.hash = '#/library/1/songs?debugBuild=1'
		window.dispatchEvent(new HashChangeEvent('hashchange'))
		await nextTick()

		expect(wrapper.find('[data-test="app-build-debug-overlay"]').exists()).toBe(true)
		expect(localStorage.getItem('sheetmusic_debug_build_overlay')).toBe('1')
		wrapper.unmount()
	})
})
