import { OCS_JSON_HEADERS, ocsDelete } from './ocs'

/**
 * Build the OCS endpoint path for a library or sublibrary share collection.
 */
export function buildSharesPath(libraryId: number, sublibraryId?: number | null): string {
	return sublibraryId !== undefined && sublibraryId !== null
		? `/api/libraries/${libraryId}/sublibraries/${sublibraryId}/shares`
		: `/api/libraries/${libraryId}/shares`
}

/**
 * Delete a library or sublibrary share by ID.
 */
export async function deleteLibraryShare(
	libraryId: number,
	shareId: string,
	sublibraryId?: number | null,
): Promise<void> {
	const basePath = buildSharesPath(libraryId, sublibraryId)
	await ocsDelete(`${basePath}/${encodeURIComponent(shareId)}`, {
		headers: OCS_JSON_HEADERS,
	})
}
