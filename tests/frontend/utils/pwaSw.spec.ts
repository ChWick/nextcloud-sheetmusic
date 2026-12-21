import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

interface FakeCache {
	entries: Map<string, Response>
	match: (req: Request | string, opts?: CacheQueryOptions) => Promise<Response | undefined>
	put: (req: Request | string, res: Response) => Promise<void>
	keys: () => Promise<Request[]>
}

function createFakeCaches() {
	const stores = new Map<string, FakeCache>()

	function openStore(name: string): FakeCache {
		let store = stores.get(name)
		if (!store) {
			const entries = new Map<string, Response>()
			store = {
				entries,
				async match(req: Request | string, opts?: CacheQueryOptions) {
					const rawUrl = typeof req === 'string' ? req : req.url
					const target = new URL(rawUrl)
					for (const [k, v] of entries.entries()) {
						const candidate = new URL(k)
						if (opts?.ignoreSearch) {
							if (candidate.origin === target.origin && candidate.pathname === target.pathname) {
								return v.clone()
							}
						} else if (k === rawUrl) {
							return v.clone()
						}
					}
					return undefined
				},
				async put(req: Request | string, res: Response) {
					const rawUrl = typeof req === 'string' ? req : req.url
					entries.set(rawUrl, res.clone())
				},
				async keys() {
					return Array.from(entries.keys()).map(u => new Request(u))
				},
			}
			stores.set(name, store)
		}
		return store
	}

	return {
		stores,
		api: {
			open: async (name: string) => openStore(name),
			keys: async () => Array.from(stores.keys()),
			delete: async (name: string) => stores.delete(name),
		},
	}
}

function loadServiceWorker(options: {
	version?: string
	fetchImpl: typeof fetch
}) {
	const swSource = readFileSync(resolve(__dirname, '../../../resources/pwa-sw.js'), 'utf-8')
		.replace('__APP_VERSION__', options.version ?? 'v1')

	const fakeCaches = createFakeCaches()
	const listeners = new Map<string, (event: any) => void>()

	const fakeSelf = {
		location: new URL('https://cloud.test/apps/sheetmusic/sw.js'),
		registration: { active: null },
		clients: {
			matchAll: vi.fn().mockResolvedValue([]),
			claim: vi.fn().mockResolvedValue(undefined),
		},
		skipWaiting: vi.fn().mockResolvedValue(undefined),
		addEventListener(type: string, cb: (event: any) => void) {
			listeners.set(type, cb)
		},
	}

	const fn = new Function(
		'self',
		'caches',
		'fetch',
		'Response',
		'Headers',
		'Blob',
		'URL',
		'File',
		'indexedDB',
		swSource,
	)
	fn(fakeSelf, fakeCaches.api, options.fetchImpl, Response, Headers, Blob, URL, File, {})

	return {
		fakeCaches,
		listeners,
		async dispatchFetch(request: { url: string; method: string; mode: string; destination?: string; headers?: Headers }) {
			let resultPromise: Promise<Response> | undefined
			const event = {
				request: {
					headers: new Headers(),
					destination: '',
					...request,
				},
				respondWith(p: Promise<Response>) {
					resultPromise = p
				},
			}
			listeners.get('fetch')?.(event)
			return resultPromise ? await resultPromise : undefined
		},
		async dispatchInstall() {
			let waitPromise: Promise<void> | undefined
			listeners.get('install')?.({
				waitUntil(p: Promise<void>) {
					waitPromise = p
				},
			})
			if (waitPromise) {
				await waitPromise
			}
		},
	}
}

describe('pwa-sw.js offline behavior', () => {
	it('falls back to another app-shell cache when the active SW cache is empty', async () => {
		const sw = loadServiceWorker({
			version: 'verA',
			fetchImpl: vi.fn().mockRejectedValue(new TypeError('Offline')),
		})

		const newerCache = await sw.fakeCaches.api.open('sheetmusic-app-shell-verB')
		await newerCache.put(
			'https://cloud.test/apps/sheetmusic/',
			new Response('<html><body>Sheet Music Shell</body></html>', {
				status: 200,
				headers: { 'Content-Type': 'text/html; charset=utf-8' },
			}),
		)

		const res = await sw.dispatchFetch({
			url: 'https://cloud.test/apps/sheetmusic/',
			method: 'GET',
			mode: 'navigate',
		})

		expect(res?.status).toBe(200)
		expect(await res?.text()).toContain('Sheet Music Shell')
	})

	it('returns a styled HTML offline fallback page (not plain text) when no cached navigation shell exists', async () => {
		const sw = loadServiceWorker({
			version: 'verA',
			fetchImpl: vi.fn().mockRejectedValue(new TypeError('Offline')),
		})

		const navRes = await sw.dispatchFetch({
			url: 'https://cloud.test/apps/sheetmusic/',
			method: 'GET',
			mode: 'navigate',
		})

		expect(navRes?.status).toBe(503)
		expect(navRes?.headers.get('content-type')).toContain('text/html')
		const body = await navRes?.text()
		expect(body).toContain('You are offline')
		expect(body).toContain('Retry')

		const apiRes = await sw.dispatchFetch({
			url: 'https://cloud.test/ocs/v2.php/apps/sheetmusic/api/libraries',
			method: 'GET',
			mode: 'cors',
		})
		expect(apiRes?.status).toBe(503)
		expect(await apiRes?.text()).toBe('Offline')
	})

	it('recursively precaches transitive .chunk.mjs imports during SW install', async () => {
		const responses: Record<string, { body: string; contentType: string }> = {
			'https://cloud.test/apps/sheetmusic/': {
				body: '<html><head><script src="/apps-extra/sheetmusic/js/sheetmusic-main.mjs"></script></head></html>',
				contentType: 'text/html',
			},
			'https://cloud.test/apps-extra/sheetmusic/js/sheetmusic-main.mjs': {
				body: 'const deps = ["js/SetlistPerformanceViewer-AAA.chunk.mjs"];',
				contentType: 'application/javascript',
			},
			'https://cloud.test/apps-extra/sheetmusic/js/SetlistPerformanceViewer-AAA.chunk.mjs': {
				body: 'import "./NestedViewer-BBB.chunk.mjs"; const extra = ["css/NestedViewer-CCC.chunk.css"];',
				contentType: 'application/javascript',
			},
			'https://cloud.test/apps-extra/sheetmusic/js/NestedViewer-BBB.chunk.mjs': {
				body: 'export const ok = true;',
				contentType: 'application/javascript',
			},
			'https://cloud.test/apps-extra/sheetmusic/css/NestedViewer-CCC.chunk.css': {
				body: '.viewer { display: block; }',
				contentType: 'text/css',
			},
		}

		const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
			const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
			const match = responses[url]
			if (!match) {
				return new Response('Not found', { status: 404 })
			}
			return new Response(match.body, {
				status: 200,
				headers: { 'Content-Type': match.contentType },
			})
		}) as unknown as typeof fetch

		const sw = loadServiceWorker({ version: 'ver1', fetchImpl })
		await sw.dispatchInstall()

		const shellCache = await sw.fakeCaches.api.open('sheetmusic-app-shell-ver1')
		expect(await shellCache.match('https://cloud.test/apps-extra/sheetmusic/js/SetlistPerformanceViewer-AAA.chunk.mjs')).toBeDefined()
		expect(await shellCache.match('https://cloud.test/apps-extra/sheetmusic/js/NestedViewer-BBB.chunk.mjs')).toBeDefined()
		expect(await shellCache.match('https://cloud.test/apps-extra/sheetmusic/css/NestedViewer-CCC.chunk.css')).toBeDefined()
	})
})
