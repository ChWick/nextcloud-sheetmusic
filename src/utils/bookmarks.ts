import type { Bookmark, BookmarkFilePage } from '../types/song'

export interface ResolvedBookmarkPage {
	pageNum: number
	endPage: number | null
	mapped: boolean
}

/**
 * Resolves a global song bookmark's start/end page for a specific score file.
 *
 * Precedence:
 * 1. Explicit per-file mapping in `bookmark.filePages[String(fileId)]`
 * 2. Single-file / legacy fallback when `scoreFileCount <= 1` and no per-file mappings exist yet
 * 3. Unmapped (`{ pageNum: 1, endPage: null, mapped: false }`) so multi-part songs never jump to another part's page
 */
export function resolveBookmarkForFile(
	bookmark: Bookmark,
	fileId: number | string | null | undefined,
	scoreFileCount: number,
): ResolvedBookmarkPage {
	const filePages = bookmark.filePages
	if (fileId !== null && fileId !== undefined && fileId !== '' && filePages) {
		const entry = filePages[String(fileId)]
		if (entry && Number.isFinite(entry.pageNum) && entry.pageNum >= 1) {
			const pageNum = Math.max(1, Math.round(entry.pageNum))
			const endPage = entry.endPage !== null && entry.endPage !== undefined && entry.endPage >= pageNum
				? Math.round(entry.endPage)
				: null
			return { pageNum, endPage, mapped: true }
		}
	}

	const hasAnyExplicitFilePages = Boolean(filePages && Object.keys(filePages).length > 0)
	if (scoreFileCount <= 1 && !hasAnyExplicitFilePages) {
		const pageNum = Math.max(1, Math.round(bookmark.pageNum || 1))
		const endPage = bookmark.endPage !== null && bookmark.endPage !== undefined && bookmark.endPage >= pageNum
			? Math.round(bookmark.endPage)
			: null
		return { pageNum, endPage, mapped: true }
	}

	return { pageNum: 1, endPage: null, mapped: false }
}

/**
 * Returns a new Bookmark with `filePages[String(fileId)]` updated (or removed when `pageNum === null`).
 */
export function setBookmarkFilePage<T extends Bookmark>(
	bookmark: T,
	fileId: number | string,
	pageNum: number | null,
	endPage?: number | null,
): T {
	const key = String(fileId)
	const nextFilePages: Record<string, BookmarkFilePage> = { ...(bookmark.filePages ?? {}) }

	if (pageNum === null || !Number.isFinite(pageNum) || pageNum < 1) {
		delete nextFilePages[key]
	} else {
		const clampedPage = Math.max(1, Math.round(pageNum))
		const clampedEnd = endPage !== null && endPage !== undefined && Number.isFinite(endPage) && endPage >= clampedPage
			? Math.round(endPage)
			: null
		nextFilePages[key] = {
			pageNum: clampedPage,
			endPage: clampedEnd,
		}
	}

	return {
		...bookmark,
		filePages: nextFilePages,
	}
}

export function formatBookmarkPageBadge(resolved: ResolvedBookmarkPage): string {
	if (!resolved.mapped) {
		return '—'
	}
	if (resolved.endPage && resolved.endPage > resolved.pageNum) {
		return `pp. ${resolved.pageNum}–${resolved.endPage}`
	}
	return `p. ${resolved.pageNum}`
}
