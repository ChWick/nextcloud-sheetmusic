import type { AudioPageTurnCuesMap, AudioRole, FileCategory, FileProvenance, LibraryData } from '../types/song'
import { apiPost } from './client'

export interface UploadSongFileOptions {
	pageCount?: number
	pageOrder?: string
	category?: FileCategory
	audioRole?: AudioRole | null
	voiceIds?: number[]
	provenance?: FileProvenance
}

function buildSongFileFormData(file: File, options?: UploadSongFileOptions): FormData {
	const formData = new FormData()
	formData.append('file', file)
	if (options?.pageCount !== undefined) {
		formData.append('pageCount', String(options.pageCount))
	}
	if (options?.pageOrder !== undefined) {
		formData.append('pageOrder', options.pageOrder)
	}
	if (options?.category !== undefined) {
		formData.append('category', options.category)
	}
	if (options?.audioRole !== undefined && options.audioRole !== null) {
		formData.append('audioRole', options.audioRole)
	}
	if (options?.voiceIds !== undefined) {
		formData.append('voiceIds', JSON.stringify(options.voiceIds))
	}
	if (options?.provenance !== undefined) {
		formData.append('provenance', JSON.stringify(options.provenance))
	}
	return formData
}

/**
 * Uploads a new file (PDF, image, audio, MIDI, source, etc.) to a song via the Sheet Music OCS API.
 */
export function uploadSongFile(
	libraryId: number,
	songId: number,
	file: File,
	options?: UploadSongFileOptions,
) {
	const formData = buildSongFileFormData(file, options)
	return apiPost('/api/libraries/{libraryId}/songs/{id}/file/upload', formData as any, {
		pathParams: { libraryId, id: songId },
	})
}

export interface MergeSongFilesOptions extends UploadSongFileOptions {
	deleteFileIds?: Array<number | string>
}

/**
 * Replaces an existing song file in-place (triggering Nextcloud file versioning).
 */
export function updateSongFile(
	libraryId: number,
	songId: number,
	fileId: number | string,
	file: File,
) {
	const formData = buildSongFileFormData(file)
	return (apiPost as any)('/api/libraries/{libraryId}/songs/{id}/file/{fileId}/update', formData, {
		pathParams: { libraryId, id: songId, fileId },
	})
}

/**
 * Saves a merged PDF for a song, optionally deletes the merged source PDFs,
 * and recomputes all song file paths according to library naming rules.
 */
export function mergeSongFiles(
	libraryId: number,
	songId: number,
	file: File,
	options?: MergeSongFilesOptions,
) {
	const formData = buildSongFileFormData(file, options)
	if (options?.deleteFileIds && options.deleteFileIds.length > 0) {
		formData.append('deleteFileIds', JSON.stringify(options.deleteFileIds.map((id) => Number(id))))
	}
	return (apiPost as any)('/api/libraries/{libraryId}/songs/{id}/file/merge', formData, {
		pathParams: { libraryId, id: songId },
	})
}

export interface UpdateSongFileMetaPayload {
	category?: FileCategory
	audioRole?: AudioRole | null
	voiceIds?: number[]
	newFilename?: string
}

/**
 * Updates per-file category, audio role, multi-voice assignment, and/or short filename.
 */
export async function updateSongFileMeta(
	libraryId: number,
	songId: number,
	fileId: number | string,
	payload: UpdateSongFileMetaPayload,
): Promise<LibraryData> {
	const response = await (apiPost as any)(
		'/api/songs/{id}/file/{fileId}/meta',
		{
			libraryId,
			...payload,
		},
		{
			pathParams: { id: songId, fileId },
		},
	)
	return (response?.data?.ocs?.data ?? response) as LibraryData
}

export interface ReassignSongFilePayload {
	targetSongId?: number | null
	newSongTitle?: string
}

/**
 * Moves a file into another existing song's folder OR splits it into a new song + folder.
 */
export async function reassignSongFile(
	libraryId: number,
	songId: number,
	fileId: number | string,
	payload: ReassignSongFilePayload,
): Promise<LibraryData & { createdSongId?: number }> {
	const response = await (apiPost as any)(
		'/api/songs/{id}/file/{fileId}/reassign',
		{
			libraryId,
			...payload,
		},
		{
			pathParams: { id: songId, fileId },
		},
	)
	return (response?.data?.ocs?.data ?? response) as LibraryData & { createdSongId?: number }
}

/**
 * Pins or unpins a global song bookmark to a specific score file's page range.
 */
export async function setSongBookmarkFilePage(
	libraryId: number,
	songId: number,
	bookmarkId: number,
	songFileId: number,
	pageNum: number | null,
	endPage?: number | null,
): Promise<LibraryData> {
	const response = await (apiPost as any)(
		'/api/songs/{id}/bookmarks/{bookmarkId}/file-page',
		{
			libraryId,
			songFileId,
			pageNum,
			endPage: endPage ?? null,
		},
		{
			pathParams: { id: songId, bookmarkId },
		},
	)
	return (response?.data?.ocs?.data ?? response) as LibraryData
}

/**
 * Persists audio-synced page-turn cue timestamps per audio source on a song.
 */
export async function updateSongAudioPageTurnCues(
	libraryId: number,
	songId: number,
	audioPageTurnCues: AudioPageTurnCuesMap,
): Promise<LibraryData> {
	const response = await (apiPost as any)(
		'/api/songs/{id}/audio-cues',
		{
			libraryId,
			audioPageTurnCues,
		},
		{
			pathParams: { id: songId },
		},
	)
	return (response?.data?.ocs?.data ?? response) as LibraryData
}
