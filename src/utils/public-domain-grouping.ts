import { PDFDocument } from 'pdf-lib'
import type {
	PublicDomainBookmarkInput,
	PublicDomainDownloadFile,
	PublicDomainSearchResult,
} from '../api/publicDomain'

export interface ParsedWorkMovement {
	workTitle: string
	movementLabel: string
	movementOrder: number
}

export interface GroupedPublicDomainWork {
	groupKey: string
	workTitle: string
	composer: string
	opus: string
	key: string
	year: string
	genre: string
	publisher: string
	license: string
	source: 'mutopia' | 'imslp'
	sourceUrl: string
	items: Array<{
		result: PublicDomainSearchResult
		movementLabel: string
		movementOrder: number
	}>
}

const ROMAN_ORDER: Record<string, number> = {
	i: 1,
	ii: 2,
	iii: 3,
	iv: 4,
	v: 5,
	vi: 6,
	vii: 7,
	viii: 8,
	ix: 9,
	x: 10,
}

/**
 * Extract the base work title, movement label, and numeric movement order from
 * titles such as "Sonata No. 1 (1st Movement: Allegro)".
 */
export function parseWorkAndMovement(title: string): ParsedWorkMovement {
	const trimmed = title.trim()

	// Pattern 1: "Sonata No. 1 (1st Movement: Allegro)" or "... (Movement 2 - Adagio)"
	const parenMatch = trimmed.match(/^(.+?)\s*\(([^()]+)\)\s*$/)
	if (parenMatch) {
		const base = parenMatch[1].trim()
		const inside = parenMatch[2].trim()
		const ordMatch = inside.match(/(\d+)(?:st|nd|rd|th)?\s*(?:mvt\.?|movement)|(?:mvt\.?|movement)\s*(\d+)/i)
		if (ordMatch) {
			const order = Number.parseInt(ordMatch[1] ?? ordMatch[2], 10)
			return {
				workTitle: base,
				movementLabel: inside,
				movementOrder: Number.isFinite(order) ? order : 999,
			}
		}
		const romanMatch = inside.match(/^([ivx]+)[.\s:-]+(.+)$/i)
		if (romanMatch && ROMAN_ORDER[romanMatch[1].toLowerCase()]) {
			return {
				workTitle: base,
				movementLabel: inside,
				movementOrder: ROMAN_ORDER[romanMatch[1].toLowerCase()],
			}
		}
	}

	// Pattern 2: "Sonata No. 1 - 1st Movement: Allegro"
	const dashMatch = trimmed.match(/^(.+?)\s+[-–—]\s+((?:\d+(?:st|nd|rd|th)?\s*(?:mvt\.?|movement)|(?:mvt\.?|movement)\s*\d+).*)$/i)
	if (dashMatch) {
		const ordMatch = dashMatch[2].match(/(\d+)/)
		return {
			workTitle: dashMatch[1].trim(),
			movementLabel: dashMatch[2].trim(),
			movementOrder: ordMatch ? Number.parseInt(ordMatch[1], 10) : 999,
		}
	}

	return {
		workTitle: trimmed,
		movementLabel: trimmed,
		movementOrder: 999,
	}
}

function normalizeKeyPart(val: string): string {
	return val.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

/**
 * Group selected public-domain results into logical works (1 song per work),
 * sorting movements within each work in natural movement order.
 */
export function groupResultsByWork(items: PublicDomainSearchResult[]): GroupedPublicDomainWork[] {
	const groups = new Map<string, GroupedPublicDomainWork>()

	for (const result of items) {
		const parsed = parseWorkAndMovement(result.title)
		const normComposer = normalizeKeyPart(result.composer)
		const normOpus = normalizeKeyPart(result.opus)
		const normWork = normalizeKeyPart(parsed.workTitle)
		const groupKey = `${result.source}|${normComposer}|${normOpus || normWork}`

		let group = groups.get(groupKey)
		if (!group) {
			group = {
				groupKey,
				workTitle: parsed.workTitle,
				composer: result.composer,
				opus: result.opus,
				key: result.key,
				year: result.year,
				genre: result.genre,
				publisher: result.publisher,
				license: result.license,
				source: result.source,
				sourceUrl: result.sourceUrl,
				items: [],
			}
			groups.set(groupKey, group)
		}

		group.items.push({
			result,
			movementLabel: parsed.movementLabel,
			movementOrder: parsed.movementOrder,
		})
	}

	const list = Array.from(groups.values())
	for (const group of list) {
		group.items.sort((a, b) => a.movementOrder - b.movementOrder || a.movementLabel.localeCompare(b.movementLabel))
	}
	return list
}

export function pickPreferredPdfFile(
	files: PublicDomainDownloadFile[],
	paperPreference: 'a4' | 'letter' = 'a4',
): PublicDomainDownloadFile | null {
	const pdfs = files.filter((f) => f.format === 'pdf')
	if (pdfs.length === 0) return null
	return pdfs.find((f) => f.paperSize === paperPreference) ?? pdfs[0]
}

export interface MergedMovementPdfResult {
	mergedBytes: Uint8Array
	totalPages: number
	bookmarks: PublicDomainBookmarkInput[]
	fileName: string
}

/**
 * Download and merge multiple movement PDFs into a single PDF document using pdf-lib,
 * returning exact start/end page bookmarks for every movement.
 */
export async function mergeMovementPdfsWithBookmarks(
	workTitle: string,
	movements: Array<{ label: string; pdfUrl: string }>,
	fetchBytes: (url: string) => Promise<Uint8Array>,
): Promise<MergedMovementPdfResult> {
	const mergedDoc = await PDFDocument.create()
	const bookmarks: PublicDomainBookmarkInput[] = []
	let currentPage = 1

	for (const mvt of movements) {
		const rawBytes = await fetchBytes(mvt.pdfUrl)
		const srcDoc = await PDFDocument.load(rawBytes)
		const pageCount = srcDoc.getPageCount()
		if (pageCount === 0) continue

		const indices = Array.from({ length: pageCount }, (_, i) => i)
		const copied = await mergedDoc.copyPages(srcDoc, indices)
		for (const page of copied) {
			mergedDoc.addPage(page)
		}

		const startPage = currentPage
		const endPage = currentPage + pageCount - 1
		bookmarks.push({
			name: mvt.label,
			pageNum: startPage,
			endPage,
		})
		currentPage = endPage + 1
	}

	const mergedBytes = await mergedDoc.save()
	const safeSlug = workTitle
		.replace(/[^\p{L}\p{N}\s._-]+/gu, '')
		.trim()
		.replace(/\s+/g, '_') || 'score'

	return {
		mergedBytes,
		totalPages: mergedDoc.getPageCount(),
		bookmarks,
		fileName: `${safeSlug}.pdf`,
	}
}
