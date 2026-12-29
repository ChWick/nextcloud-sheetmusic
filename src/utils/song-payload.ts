import type { Song } from '../types/song'
import { getSongBookNumbers } from './song-formatter'
import { getSongWorkNumbers } from './work-meta'

function toPositiveNumberOrNull(value: unknown): number | null {
	const num = Number(value)
	return Number.isFinite(num) && num > 0 ? num : null
}

/**
 * Build a complete `POST /api/songs/{id}` save payload from an existing `Song`,
 * preserving all metadata, relations, notes, tempos, bookmarks, audio, and MIDI fields,
 * and applying any targeted field overrides.
 */
export function buildSongSavePayload(
	libraryId: number,
	song: Song,
	overrides: Record<string, any> = {},
): Record<string, any> {
	return {
		libraryId,
		title: song.title,
		sortTitle: song.sortTitle ?? '',
		composerIds: (song.composers ?? []).map((c) => c.id),
		bookIds: (song.books ?? []).map((b) => b.id),
		workIds: (song.works ?? []).map((w) => w.id),
		artistIds: (song.artists ?? []).map((a) => a.id),
		genreIds: (song.genres ?? []).map((g) => g.id),
		keyIds: (song.keys ?? []).map((k) => k.id),
		tagIds: (song.tags ?? []).map((t) => t.id),
		yearIds: (song.years ?? []).map((y) => y.id),
		signatureIds: (song.signatures ?? []).map((sig) => sig.id),
		versionLabelIds: (song.versionLabels ?? []).map((vl) => vl.id),
		instrumentIds: (song.voices ?? []).map((v) => v.id),
		arrangerIds: (song.arrangers ?? []).map((a) => a.id),
		bookNumbers: getSongBookNumbers(song),
		...(Object.keys(getSongWorkNumbers(song)).length > 0 ? { workNumbers: getSongWorkNumbers(song) } : {}),
		opus: song.opus ?? '',
		catalogNumber: song.catalogNumber ?? '',
		songNumber: song.songNumber ?? '',
		stars: toPositiveNumberOrNull(song.stars),
		difficulty: toPositiveNumberOrNull(song.difficulty),
		duration: toPositiveNumberOrNull(song.duration),
		keywords: song.keywords ?? '',
		publisher: song.publisher ?? '',
		proId: song.proId ?? '',
		medleyContents: song.medleyContents ?? '',
		custom: song.custom ?? '',
		custom2: song.custom2 ?? '',
		notes: (song.notes ?? []).map((n) => ({ id: n.id, note: n.note, title: n.title ?? '' })),
		tempos: (song.tempos ?? []).map((tp) => tp.tempo).filter((val) => Number(val) > 0),
		bookmarks: song.bookmarks ?? [],
		audioFiles: song.audioFiles ?? [],
		referenceAudioLinks: song.referenceAudioLinks ?? [],
		externalIds: song.externalIds ?? {},
		midiCommands: song.midiCommands ?? [],
		...overrides,
	}
}
