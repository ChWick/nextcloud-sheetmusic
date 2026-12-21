import axios from '@nextcloud/axios'
import { generateUrl } from '@nextcloud/router'
import type { LibraryData } from '../types/song'
import { apiGet, apiPost } from './client'

export type PublicDomainSource = 'all' | 'mutopia' | 'imslp'

export interface PublicDomainDownloadFile {
	label: string
	url: string
	format: 'pdf' | 'midi'
	paperSize?: string
}

export interface ImslpEditionSummary {
	fileName: string
	description: string
	copyright: string
	imageType: string
	imslpId?: string
	previewUrl?: string
	editor?: string
}

export interface PublicDomainSearchResult {
	source: 'mutopia' | 'imslp'
	externalId: string
	pageTitle?: string
	title: string
	alternativeTitle?: string
	composer: string
	opus: string
	key: string
	year: string
	genre: string
	instrumentation: string
	publisher: string
	license: string
	sourceUrl: string
	previewUrl: string
	directDownloadSupported: boolean
	files: PublicDomainDownloadFile[]
	editions?: ImslpEditionSummary[]
	selectedEditionId?: string
}

export interface PublicDomainSearchResponse {
	results: PublicDomainSearchResult[]
	source: PublicDomainSource
	query: string
	hasMore: boolean
	nextStartAt: number
}

export interface PublicDomainBookmarkInput {
	name: string
	pageNum: number
	endPage?: number | null
}

export interface PublicDomainImportPayload {
	source: 'mutopia' | 'imslp'
	title: string
	composer: string
	opus: string
	key: string
	year: string
	genre: string
	publisher: string
	license: string
	sourceUrl: string
	externalId?: string
	edition?: string
	editor?: string
	fileUrls: string[]
	bookmarks?: PublicDomainBookmarkInput[]
}

export interface PublicDomainImportResponse {
	libraryData: LibraryData
	createdSongId: number
	downloadedFiles: number
	warnings: string[]
}

export async function searchPublicDomainScores(
	query: string,
	source: PublicDomainSource = 'all',
	limit = 20,
	startAt = 0,
): Promise<PublicDomainSearchResponse> {
	const res = await (apiGet as any)('/api/public-domain/search', {
		queryParams: { query, source, limit, startAt },
	})
	const data = res?.data?.ocs?.data ?? res?.data ?? {}
	return {
		results: Array.isArray(data.results) ? data.results : [],
		source: data.source ?? source,
		query: data.query ?? query,
		hasMore: Boolean(data.hasMore),
		nextStartAt: Number(data.nextStartAt ?? 0),
	}
}

export function getPublicDomainAssetUrl(url: string): string {
	if (!url) return ''
	const base = generateUrl('/apps/sheetmusic/public-domain/asset')
	const sep = base.includes('?') ? '&' : '?'
	return `${base}${sep}url=${encodeURIComponent(url)}`
}

export async function fetchPublicDomainAssetBytes(url: string): Promise<Uint8Array> {
	const res = await axios.get<ArrayBuffer>(getPublicDomainAssetUrl(url), {
		responseType: 'arraybuffer',
	})
	return new Uint8Array(res.data)
}

export async function fetchImslpWorkDetails(pageTitle: string): Promise<PublicDomainSearchResult | null> {
	const res = await (apiGet as any)('/api/public-domain/imslp-work', {
		queryParams: { title: pageTitle },
	})
	const data = res?.data?.ocs?.data ?? res?.data ?? null
	return data && typeof data === 'object' ? (data as PublicDomainSearchResult) : null
}

export async function importPublicDomainScore(
	libraryId: number,
	payload: PublicDomainImportPayload,
): Promise<PublicDomainImportResponse> {
	const res = await (apiPost as any)(
		`/api/libraries/${libraryId}/public-domain/import`,
		payload,
	)
	return (res?.data?.ocs?.data ?? res?.data) as PublicDomainImportResponse
}
