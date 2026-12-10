/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { ocsDelete, ocsGet, ocsPost } from './ocs'

export interface SongComment {
	id: string
	authorId: string
	authorDisplayName: string
	message: string
	createdAt: string
	canDelete: boolean
}

export async function fetchSongComments(songId: number): Promise<SongComment[]> {
	return (await ocsGet<SongComment[]>(`/api/songs/${songId}/comments`)) ?? []
}

export async function createSongComment(songId: number, message: string): Promise<SongComment> {
	return (await ocsPost<SongComment>(`/api/songs/${songId}/comments`, { message })) as SongComment
}

export async function deleteSongComment(songId: number, commentId: string): Promise<void> {
	await ocsDelete(`/api/songs/${songId}/comments/${encodeURIComponent(commentId)}`)
}
