import type { Route } from '@playwright/test'

/**
 * Fulfill a Playwright route with a standard Nextcloud OCS v2 OK JSON envelope.
 */
export async function fulfillOcs(route: Route, data: unknown): Promise<void> {
	await route.fulfill({
		status: 200,
		contentType: 'application/json',
		body: JSON.stringify({
			ocs: { meta: { status: 'ok', statuscode: 200 }, data },
		}),
	})
}
