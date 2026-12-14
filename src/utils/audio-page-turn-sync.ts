import type { AudioPageTurnCue, AudioPageTurnCuesMap } from '../types/song'

const MERGE_WINDOW_SECONDS = 0.25

/**
 * Normalize and sort a list of audio-synced page-turn cues ascending by timestamp.
 */
export function sanitizeAudioPageTurnCueList(cues: AudioPageTurnCue[] | null | undefined): AudioPageTurnCue[] {
	if (!Array.isArray(cues)) return []
	const cleaned: AudioPageTurnCue[] = []
	for (const item of cues) {
		if (!item || !Number.isFinite(item.time) || !Number.isFinite(item.page)) continue
		const time = Math.round(Math.max(0, item.time) * 100) / 100
		const page = Math.max(1, Math.round(item.page))
		cleaned.push({ time, page })
	}
	cleaned.sort((a, b) => (a.time !== b.time ? a.time - b.time : a.page - b.page))

	const deduped: AudioPageTurnCue[] = []
	for (const cue of cleaned) {
		const prev = deduped[deduped.length - 1]
		if (prev && Math.abs(prev.time - cue.time) < 0.01) {
			deduped[deduped.length - 1] = cue
		} else {
			deduped.push(cue)
		}
	}
	return deduped
}

/**
 * Insert or update a cue near `time` (within 0.25s) for `page`, keeping cues sorted.
 */
export function upsertAudioPageTurnCue(
	cues: AudioPageTurnCue[],
	time: number,
	page: number,
): AudioPageTurnCue[] {
	const cleanTime = Math.round(Math.max(0, Number.isFinite(time) ? time : 0) * 100) / 100
	const cleanPage = Math.max(1, Math.round(Number.isFinite(page) ? page : 1))
	const next = sanitizeAudioPageTurnCueList(cues)

	const existingIdx = next.findIndex((c) => Math.abs(c.time - cleanTime) <= MERGE_WINDOW_SECONDS)
	if (existingIdx >= 0) {
		next[existingIdx] = { time: cleanTime, page: cleanPage }
	} else {
		next.push({ time: cleanTime, page: cleanPage })
	}
	return sanitizeAudioPageTurnCueList(next)
}

/**
 * Remove a cue at `index` from a sorted cue list.
 */
export function removeAudioPageTurnCue(cues: AudioPageTurnCue[], index: number): AudioPageTurnCue[] {
	if (index < 0 || index >= cues.length) return [...cues]
	return cues.filter((_, idx) => idx !== index)
}

/**
 * Resolve the index of the active cue for `currentTime` (the last cue with `cue.time <= currentTime`).
 * Returns -1 when there are no cues or `currentTime` is before the first cue.
 */
export function resolveActivePageTurnCueIndex(
	cues: AudioPageTurnCue[],
	currentTime: number,
): number {
	if (!cues.length || !Number.isFinite(currentTime)) return -1
	let activeIdx = -1
	for (let i = 0; i < cues.length; i++) {
		if (cues[i].time <= currentTime + 0.05) {
			activeIdx = i
		} else {
			break
		}
	}
	return activeIdx
}

/**
 * Build a clean copy of the full cues map with the given source key replaced or deleted.
 */
export function withUpdatedSourceCues(
	map: AudioPageTurnCuesMap | null | undefined,
	sourceKey: string,
	cues: AudioPageTurnCue[],
): AudioPageTurnCuesMap {
	const next: AudioPageTurnCuesMap = {}
	if (map && typeof map === 'object') {
		for (const [key, list] of Object.entries(map)) {
			const cleanList = sanitizeAudioPageTurnCueList(list)
			if (cleanList.length > 0) {
				next[key] = cleanList
			}
		}
	}
	const cleanNew = sanitizeAudioPageTurnCueList(cues)
	if (sourceKey) {
		if (cleanNew.length > 0) {
			next[sourceKey] = cleanNew
		} else {
			delete next[sourceKey]
		}
	}
	return next
}
