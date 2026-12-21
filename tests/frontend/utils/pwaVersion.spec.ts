import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
	APP_RELOAD_GUARD_KEY,
	APP_VERSION_STORAGE_KEY,
	applyPendingAppUpdate,
	attachPreloadErrorRecovery,
	attachServiceWorkerUpdateChecks,
	checkForAppUpdate,
	getAppAssetVersion,
	getAppShellCacheName,
	getAppUpdateProgress,
	getAppVersionMetadata,
	purgeStaleAppShellCaches,
	resetServiceWorkerWatcherForTest,
	setActiveServiceWorkerRegistration,
	subscribeAppUpdateProgress,
	syncAppVersionAndReloadIfNeeded,
	watchServiceWorkerProgress,
	watchServiceWorkerUpdate,
} from '../../../src/utils/pwaVersion'

vi.mock('@nextcloud/router', () => ({
	generateUrl: (path: string) => `/index.php${path}`,
}))

describe('pwaVersion utils', () => {
	beforeEach(() => {
		document.body.innerHTML = ''
		localStorage.clear()
		sessionStorage.clear()
		resetServiceWorkerWatcherForTest()
	})

	afterEach(() => {
		document.body.innerHTML = ''
		localStorage.clear()
		sessionStorage.clear()
	})

	it('reads asset version from #sheetmusic data attribute or falls back to v1', () => {
		expect(getAppAssetVersion()).toBe('v1')
		expect(getAppShellCacheName()).toBe('sheetmusic-app-shell-v1')

		document.body.innerHTML = '<div id="sheetmusic" data-asset-version="abc123def456"></div>'
		expect(getAppAssetVersion()).toBe('abc123def456')
		expect(getAppShellCacheName()).toBe('sheetmusic-app-shell-abc123def456')
	})

	it('purges only stale app-shell caches and preserves offline setlist caches', async () => {
		const deleted: string[] = []
		Object.defineProperty(globalThis, 'caches', {
			configurable: true,
			value: {
				keys: vi.fn().mockResolvedValue([
					'sheetmusic-app-shell-v1',
					'sheetmusic-app-shell-oldhash',
					'sheetmusic-app-shell-newhash',
					'sheetmusic-offline-setlists-v1',
				]),
				delete: vi.fn(async (key: string) => {
					deleted.push(key)
					return true
				}),
			},
		})

		await purgeStaleAppShellCaches('newhash')

		expect(deleted).toEqual(['sheetmusic-app-shell-v1', 'sheetmusic-app-shell-oldhash'])
	})

	it('does not reload on first visit, reloads once on version change, and prevents reload loops', async () => {
		Object.defineProperty(globalThis, 'caches', {
			configurable: true,
			value: {
				keys: vi.fn().mockResolvedValue([]),
				delete: vi.fn().mockResolvedValue(true),
			},
		})
		const reload = vi.fn()

		// First visit stores version without reloading
		expect(await syncAppVersionAndReloadIfNeeded('ver1', reload)).toBe(false)
		expect(localStorage.getItem(APP_VERSION_STORAGE_KEY)).toBe('ver1')
		expect(reload).not.toHaveBeenCalled()

		// Same version does not reload
		expect(await syncAppVersionAndReloadIfNeeded('ver1', reload)).toBe(false)
		expect(reload).not.toHaveBeenCalled()

		// New version triggers a one-shot reload
		expect(await syncAppVersionAndReloadIfNeeded('ver2', reload)).toBe(true)
		expect(localStorage.getItem(APP_VERSION_STORAGE_KEY)).toBe('ver2')
		expect(sessionStorage.getItem(APP_RELOAD_GUARD_KEY)).toBe('ver2')
		expect(reload).toHaveBeenCalledTimes(1)

		// Even if localStorage reverted, reload guard prevents infinite loop for ver2
		localStorage.setItem(APP_VERSION_STORAGE_KEY, 'ver1')
		expect(await syncAppVersionAndReloadIfNeeded('ver2', reload)).toBe(false)
		expect(reload).toHaveBeenCalledTimes(1)
	})

	it('reloads once when a new service worker takes over an already-controlled page', () => {
		let controllerChangeCb: (() => void) | undefined
		Object.defineProperty(window.navigator, 'serviceWorker', {
			configurable: true,
			value: {
				controller: { scriptURL: '/apps/sheetmusic/sw.js' },
				addEventListener: (event: string, cb: () => void) => {
					if (event === 'controllerchange') {
						controllerChangeCb = cb
					}
				},
			},
		})

		const reload = vi.fn()
		watchServiceWorkerUpdate('ver2', reload)
		controllerChangeCb?.()
		controllerChangeCb?.()

		expect(reload).toHaveBeenCalledTimes(1)
	})

	it('triggers throttled SW update checks on visibilitychange and immediate checks on online', () => {
		vi.useFakeTimers()
		const update = vi.fn().mockResolvedValue(undefined)
		const cleanup = attachServiceWorkerUpdateChecks({ update }, 60_000)

		Object.defineProperty(document, 'visibilityState', {
			configurable: true,
			value: 'visible',
		})

		// Within throttle window: skipped
		document.dispatchEvent(new Event('visibilitychange'))
		expect(update).not.toHaveBeenCalled()

		// After throttle window: triggers update
		vi.advanceTimersByTime(60_000)
		document.dispatchEvent(new Event('visibilitychange'))
		expect(update).toHaveBeenCalledTimes(1)

		// Online event triggers immediately regardless of throttle
		window.dispatchEvent(new Event('online'))
		expect(update).toHaveBeenCalledTimes(2)

		// Cleanup removes listeners
		cleanup()
		vi.advanceTimersByTime(60_000)
		document.dispatchEvent(new Event('visibilitychange'))
		window.dispatchEvent(new Event('online'))
		expect(update).toHaveBeenCalledTimes(2)

		vi.useRealTimers()
	})

	it('reads full app version metadata from #sheetmusic dataset', () => {
		document.body.innerHTML = '<div id="sheetmusic" data-asset-version="abc123def456" data-app-version="0.0.3-rc6" data-release-date="2026-11-17" data-build-date="2026-11-21T20:35:35Z"></div>'
		expect(getAppVersionMetadata()).toEqual({
			appVersion: '0.0.3-rc6',
			assetVersion: 'abc123def456',
			releaseDate: '2026-11-17',
			buildDate: '2026-11-21T20:35:35Z',
		})
	})

	it('ignores initial SW claim when uncontrolled, then reloads on subsequent controllerchange', () => {
		let controllerChangeCb: (() => void) | undefined
		Object.defineProperty(window.navigator, 'serviceWorker', {
			configurable: true,
			value: {
				controller: null,
				addEventListener: (event: string, cb: () => void) => {
					if (event === 'controllerchange') {
						controllerChangeCb = cb
					}
				},
			},
		})

		const reload = vi.fn()
		watchServiceWorkerUpdate('ver1', reload)

		// First controllerchange is the initial SW claiming an uncontrolled page -> no reload
		controllerChangeCb?.()
		expect(reload).not.toHaveBeenCalled()

		// Second controllerchange is a real update -> triggers reload
		controllerChangeCb?.()
		expect(reload).toHaveBeenCalledTimes(1)
	})

	it('tracks SW_UPDATE_PROGRESS messages from an installing service worker', () => {
		let messageCb: ((event: MessageEvent) => void) | undefined
		Object.defineProperty(window.navigator, 'serviceWorker', {
			configurable: true,
			value: {
				controller: { scriptURL: '/apps/sheetmusic/sw.js' },
				addEventListener: (event: string, cb: (ev: MessageEvent) => void) => {
					if (event === 'message') {
						messageCb = cb
					}
				},
			},
		})

		document.body.innerHTML = '<div id="sheetmusic" data-asset-version="ver1"></div>'
		const updates: number[] = []
		const unsubscribe = subscribeAppUpdateProgress((p) => {
			if (p.active) updates.push(p.percent)
		})
		watchServiceWorkerProgress()

		// Same-version progress (e.g. initial SW install/claim) must be ignored
		messageCb?.({
			data: {
				type: 'SW_UPDATE_PROGRESS',
				version: 'ver1',
				stage: 'activated',
				percent: 100,
			},
		} as MessageEvent)
		expect(getAppUpdateProgress().active).toBe(false)

		messageCb?.({
			data: {
				type: 'SW_UPDATE_PROGRESS',
				version: 'ver2',
				stage: 'downloading',
				percent: 45,
				completedFiles: 3,
				totalFiles: 8,
				loadedBytes: 1_500_000,
				totalBytes: 3_500_000,
			},
		} as MessageEvent)

		expect(getAppUpdateProgress()).toEqual({
			active: true,
			dismissed: false,
			stage: 'downloading',
			version: 'ver2',
			percent: 45,
			completedFiles: 3,
			totalFiles: 8,
			loadedBytes: 1_500_000,
			totalBytes: 3_500_000,
		})

		messageCb?.({
			data: {
				type: 'SW_UPDATE_PROGRESS',
				version: 'ver2',
				stage: 'activated',
				percent: 100,
			},
		} as MessageEvent)

		expect(getAppUpdateProgress().stage).toBe('reloading')
		expect(getAppUpdateProgress().percent).toBe(100)
		expect(updates).toEqual([45, 100])
		unsubscribe()
	})

	it('detects server version change in checkForAppUpdate even without active SW update', async () => {
		document.body.innerHTML = '<div id="sheetmusic" data-asset-version="ver1"></div>'
		Object.defineProperty(window.navigator, 'onLine', { configurable: true, value: true })
		Object.defineProperty(window.navigator, 'serviceWorker', {
			configurable: true,
			value: {
				getRegistration: vi.fn().mockResolvedValue(null),
			},
		})
		Object.defineProperty(globalThis, 'caches', {
			configurable: true,
			value: {
				keys: vi.fn().mockResolvedValue([]),
				delete: vi.fn().mockResolvedValue(true),
			},
		})
		const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				appVersion: '0.0.4',
				assetVersion: 'ver2',
				releaseDate: '2026-11-22',
				buildDate: '2026-11-22T12:00:00Z',
			}),
		} as Response)

		const reload = vi.fn()
		const result = await checkForAppUpdate()

		// Surfaces a non-interrupting "ready" prompt instead of force-reloading immediately
		expect(result).toBe('ready')
		expect(getAppUpdateProgress().stage).toBe('waiting')
		expect(reload).not.toHaveBeenCalled()

		// Applying the pending update triggers the guarded reload
		await applyPendingAppUpdate(reload)
		expect(reload).toHaveBeenCalledTimes(1)
		fetchSpy.mockRestore()
	})

	it('posts SKIP_WAITING to a waiting service worker when applying a pending update', async () => {
		vi.useFakeTimers()
		const postMessage = vi.fn()
		setActiveServiceWorkerRegistration({ waiting: { postMessage } } as unknown as ServiceWorkerRegistration)

		const reload = vi.fn()
		const applied = await applyPendingAppUpdate(reload)
		expect(applied).toBe(true)
		expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
		expect(getAppUpdateProgress().stage).toBe('reloading')
		expect(reload).not.toHaveBeenCalled()

		// Fallback reload fires if controllerchange never arrives
		vi.advanceTimersByTime(1500)
		expect(reload).toHaveBeenCalledTimes(1)
		vi.useRealTimers()
	})

	it('reloads on controllerchange after a hard reload (controller initially null) when a newer version activates', async () => {
		let controllerChangeCb: (() => void) | undefined
		let messageCb: ((event: MessageEvent) => void) | undefined
		Object.defineProperty(window.navigator, 'serviceWorker', {
			configurable: true,
			value: {
				controller: null,
				addEventListener: (event: string, cb: any) => {
					if (event === 'controllerchange') controllerChangeCb = cb
					if (event === 'message') messageCb = cb
				},
			},
		})
		document.body.innerHTML = '<div id="sheetmusic" data-asset-version="ver1"></div>'

		const reload = vi.fn()
		watchServiceWorkerUpdate('ver1', reload)
		watchServiceWorkerProgress()

		// Simulate update progress for a newer version arriving on a hard-reloaded tab
		messageCb?.({
			data: {
				type: 'SW_UPDATE_PROGRESS',
				version: 'ver2',
				stage: 'waiting',
				percent: 100,
			},
		} as MessageEvent)

		// Even though initial controller was null, controllerchange for ver2 MUST reload
		controllerChangeCb?.()
		expect(reload).toHaveBeenCalledTimes(1)
	})

	it('still reloads on explicit applyPendingAppUpdate even if reload guard matches or a non-function event is passed', async () => {
		document.body.innerHTML = '<div id="sheetmusic" data-asset-version="ver1"></div>'
		sessionStorage.setItem('sheetmusic_reloaded_version', 'ver1')
		const reloadSpy = vi.fn()
		const originalLocation = window.location
		Object.defineProperty(window, 'location', {
			configurable: true,
			value: { ...originalLocation, reload: reloadSpy },
		})

		try {
			// Simulate Vue @click forwarding a MouseEvent as first arg
			const applied = await applyPendingAppUpdate({ type: 'click' } as unknown as () => void)
			expect(applied).toBe(true)
			expect(reloadSpy).toHaveBeenCalledTimes(1)
		} finally {
			Object.defineProperty(window, 'location', {
				configurable: true,
				value: originalLocation,
			})
		}
	})

	it('recovers from vite:preloadError by purging stale caches and triggering a one-shot reload', async () => {
		document.body.innerHTML = '<div id="sheetmusic" data-asset-version="ver1"></div>'
		Object.defineProperty(window.navigator, 'onLine', { configurable: true, value: true })
		Object.defineProperty(globalThis, 'caches', {
			configurable: true,
			value: {
				keys: vi.fn().mockResolvedValue([]),
				delete: vi.fn().mockResolvedValue(true),
			},
		})
		const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				appVersion: '0.0.4',
				assetVersion: 'ver2',
				releaseDate: '2026-11-22',
				buildDate: null,
			}),
		} as Response)

		const reload = vi.fn()
		const cleanup = attachPreloadErrorRecovery(reload)
		const ev = new Event('vite:preloadError', { cancelable: true })
		window.dispatchEvent(ev)

		await vi.waitFor(() => {
			expect(reload).toHaveBeenCalledTimes(1)
		})
		expect(ev.defaultPrevented).toBe(true)

		cleanup()
		fetchSpy.mockRestore()
	})

	it('does not purge caches or reload on vite:preloadError when offline', async () => {
		document.body.innerHTML = '<div id="sheetmusic" data-asset-version="ver1"></div>'
		Object.defineProperty(window.navigator, 'onLine', { configurable: true, value: false })
		const deleteCache = vi.fn().mockResolvedValue(true)
		Object.defineProperty(globalThis, 'caches', {
			configurable: true,
			value: {
				keys: vi.fn().mockResolvedValue(['sheetmusic-app-shell-ver1']),
				delete: deleteCache,
			},
		})
		const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Offline'))

		const reload = vi.fn()
		const cleanup = attachPreloadErrorRecovery(reload)
		const ev = new Event('vite:preloadError', { cancelable: true })
		window.dispatchEvent(ev)

		await new Promise(resolve => setTimeout(resolve, 20))
		expect(deleteCache).not.toHaveBeenCalled()
		expect(reload).not.toHaveBeenCalled()
		expect(fetchSpy).not.toHaveBeenCalled()

		cleanup()
		fetchSpy.mockRestore()
		Object.defineProperty(window.navigator, 'onLine', { configurable: true, value: true })
	})

	it('does not purge caches or reload on vite:preloadError when server version check fails', async () => {
		document.body.innerHTML = '<div id="sheetmusic" data-asset-version="ver1"></div>'
		Object.defineProperty(window.navigator, 'onLine', { configurable: true, value: true })
		const deleteCache = vi.fn().mockResolvedValue(true)
		Object.defineProperty(globalThis, 'caches', {
			configurable: true,
			value: {
				keys: vi.fn().mockResolvedValue(['sheetmusic-app-shell-ver1']),
				delete: deleteCache,
			},
		})
		const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'))

		const reload = vi.fn()
		const cleanup = attachPreloadErrorRecovery(reload)
		window.dispatchEvent(new Event('vite:preloadError', { cancelable: true }))

		await new Promise(resolve => setTimeout(resolve, 20))
		expect(deleteCache).not.toHaveBeenCalled()
		expect(reload).not.toHaveBeenCalled()

		cleanup()
		fetchSpy.mockRestore()
	})

	it('skips cache purge and reload in syncAppVersionAndReloadIfNeeded when offline', async () => {
		Object.defineProperty(window.navigator, 'onLine', { configurable: true, value: false })
		const deleteCache = vi.fn().mockResolvedValue(true)
		Object.defineProperty(globalThis, 'caches', {
			configurable: true,
			value: {
				keys: vi.fn().mockResolvedValue(['sheetmusic-app-shell-ver1']),
				delete: deleteCache,
			},
		})
		localStorage.setItem(APP_VERSION_STORAGE_KEY, 'ver1')
		const reload = vi.fn()

		expect(await syncAppVersionAndReloadIfNeeded('ver2', reload)).toBe(false)
		expect(deleteCache).not.toHaveBeenCalled()
		expect(reload).not.toHaveBeenCalled()

		Object.defineProperty(window.navigator, 'onLine', { configurable: true, value: true })
	})
})
