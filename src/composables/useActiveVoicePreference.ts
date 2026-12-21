import { computed, reactive, toRef } from 'vue'
import {
	hydrateUserPreferences,
	onUserPreferencesHydrated,
	queueUserPreferencesUpdate,
} from '../utils/user-preferences-sync'
import type { Song, SongFile, Voice } from '../types/song'
import {
	inferFileCategory,
	isAudioStreamFile,
	isMidiFile,
	isPdfFile,
	isPlaybackFile,
	isScorePlayableFile,
	pickPrimarySongFile,
} from '../utils/file'

const STORAGE_PREFIX = 'sheetmusic:active-voice:v1:'

const activeVoiceByLibrary = reactive<Record<number, number | null>>({})
const activeVoiceBySetlist = reactive<Record<string, number | null | undefined>>({})

onUserPreferencesHydrated((remote) => {
	if (!remote.active_voices || typeof remote.active_voices !== 'object') return
	for (const [rawKey, val] of Object.entries(remote.active_voices)) {
		if (rawKey.includes(':setlist:')) {
			activeVoiceBySetlist[rawKey] = typeof val === 'number' && val > 0 ? val : null
		} else {
			const libId = Number.parseInt(rawKey, 10)
			if (Number.isFinite(libId) && libId > 0) {
				activeVoiceByLibrary[libId] = typeof val === 'number' && val > 0 ? val : null
			}
		}
	}
})

function syncVoicesToRemote(): void {
	const merged: Record<string, number | null> = {}
	for (const [k, v] of Object.entries(activeVoiceByLibrary)) {
		if (v !== undefined) merged[k] = v
	}
	for (const [k, v] of Object.entries(activeVoiceBySetlist)) {
		if (v !== undefined) merged[k] = v
	}
	queueUserPreferencesUpdate({ active_voices: merged })
}

function setlistKey(libraryId: number, setlistId: number): string {
	return `${libraryId}:setlist:${setlistId}`
}

function readStoredVoiceId(libraryId: number): number | null {
	if (typeof window === 'undefined' || !libraryId) return null
	try {
		const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${libraryId}`)
		if (!raw) return null
		const parsed = Number.parseInt(raw, 10)
		return Number.isFinite(parsed) && parsed > 0 ? parsed : null
	} catch {
		return null
	}
}

function writeStoredVoiceId(libraryId: number, voiceId: number | null): void {
	if (typeof window === 'undefined' || !libraryId) return
	try {
		const key = `${STORAGE_PREFIX}${libraryId}`
		if (voiceId === null || voiceId <= 0) {
			window.localStorage.removeItem(key)
		} else {
			window.localStorage.setItem(key, String(voiceId))
		}
	} catch {
		// Ignore storage quota errors
	}
	syncVoicesToRemote()
	void hydrateUserPreferences()
}

function readStoredSetlistVoiceId(libraryId: number, setlistId: number): number | null | undefined {
	if (typeof window === 'undefined' || !libraryId || !setlistId) return undefined
	try {
		const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${setlistKey(libraryId, setlistId)}`)
		if (raw === null) return undefined
		if (raw === '0' || raw === '') return null
		const parsed = Number.parseInt(raw, 10)
		return Number.isFinite(parsed) && parsed > 0 ? parsed : null
	} catch {
		return undefined
	}
}

function writeStoredSetlistVoiceId(libraryId: number, setlistId: number, voiceId: number | null): void {
	if (typeof window === 'undefined' || !libraryId || !setlistId) return
	try {
		const key = `${STORAGE_PREFIX}${setlistKey(libraryId, setlistId)}`
		if (voiceId === null || voiceId <= 0) {
			window.localStorage.setItem(key, '0')
		} else {
			window.localStorage.setItem(key, String(voiceId))
		}
	} catch {
		// Ignore storage quota errors
	}
	syncVoicesToRemote()
	void hydrateUserPreferences()
}

/**
 * Pure helper to resolve the best visual score file for a song given an active musician voice
 * and an optional explicit setlist/URL preferredFileId.
 */
export function resolveSongScoreFile(
	song?: Pick<Song, 'files'> | null,
	activeVoiceId?: number | null,
	preferredFileId?: string | number | null,
): SongFile | null {
	const files = song?.files ?? []
	if (files.length === 0) return null

	// 1. Explicit file override (e.g. URL ?file= or SetlistItem.preferredFileId)
	if (preferredFileId !== undefined && preferredFileId !== null && preferredFileId !== '') {
		const explicit = files.find((f) => String(f.id) === String(preferredFileId))
		if (explicit && isScorePlayableFile(explicit)) {
			return explicit
		}
	}

	const scoreFiles = files.filter((f) => isScorePlayableFile(f))
	if (scoreFiles.length === 0) {
		return null
	}

	const pickBest = (candidates: SongFile[]): SongFile | null => {
		if (candidates.length === 0) return null
		return candidates.find((f) => isPdfFile(f.path)) ?? candidates[0]
	}

	// 2. Active "My Voice" preference
	if (activeVoiceId && activeVoiceId > 0) {
		// Exact single-voice part first (e.g. [Alto] ahead of [Soprano, Alto])
		const exactSingle = scoreFiles.filter(
			(f) => Array.isArray(f.voiceIds) && f.voiceIds.length === 1 && f.voiceIds[0] === activeVoiceId,
		)
		const pickedSingle = pickBest(exactSingle)
		if (pickedSingle) return pickedSingle

		// Multi-voice combined score containing this voice (e.g. [Soprano, Alto])
		const multiMatch = scoreFiles.filter(
			(f) => Array.isArray(f.voiceIds) && f.voiceIds.length > 1 && f.voiceIds.includes(activeVoiceId),
		)
		const pickedMulti = pickBest(multiMatch)
		if (pickedMulti) return pickedMulti
	}

	// 3. Global score (0 voices = Full Score / Lead Sheet)
	const globalScores = scoreFiles.filter((f) => !f.voiceIds || f.voiceIds.length === 0)
	const pickedGlobal = pickBest(globalScores)
	if (pickedGlobal) return pickedGlobal

	// 4. Fallback to any score file
	return pickPrimarySongFile(scoreFiles)
}

/**
 * Returns true when an active voice is selected, the song has voice-specific score parts,
 * has no global (all-voices) score, and none of the parts include the active voice.
 */
export function isVoiceTacetForSong(
	song?: Pick<Song, 'files'> | null,
	activeVoiceId?: number | null,
): boolean {
	if (!activeVoiceId || activeVoiceId <= 0) return false
	const scoreFiles = (song?.files ?? []).filter((f) => isScorePlayableFile(f))
	if (scoreFiles.length === 0) return false
	const hasMatchingVoice = scoreFiles.some(
		(f) => Array.isArray(f.voiceIds) && f.voiceIds.includes(activeVoiceId),
	)
	if (hasMatchingVoice) return false
	const hasGlobalScore = scoreFiles.some(
		(f) => !Array.isArray(f.voiceIds) || f.voiceIds.length === 0,
	)
	return !hasGlobalScore
}

/**
 * Return all playable visual score files of a song ordered for the active musician voice.
 */
export function resolveOrderedSongScoreFiles(
	song?: Pick<Song, 'files'> | null,
	activeVoiceId?: number | null,
): SongFile[] {
	const scoreFiles = (song?.files ?? []).filter((f) => isScorePlayableFile(f))
	if (!activeVoiceId || activeVoiceId <= 0) {
		return scoreFiles
	}

	const rank = (f: SongFile): number => {
		const vids = f.voiceIds ?? []
		if (vids.length === 1 && vids[0] === activeVoiceId) return 0
		if (vids.includes(activeVoiceId)) return 1
		if (vids.length === 0) return 2
		return 3
	}

	return [...scoreFiles].sort((a, b) => rank(a) - rank(b))
}

export interface ResolvedPlaybackFiles {
	all: SongFile[]
	midiFiles: SongFile[]
	stemFiles: SongFile[]
	backingFiles: SongFile[]
	fullMixFiles: SongFile[]
	voicePracticeFiles: SongFile[]
	defaultSource: SongFile | 'stems' | null
}

/**
 * Classify and prioritize a song's MIDI, Karaoke/Backing, Stem, and Practice audio files.
 */
export function resolveSongPlaybackFiles(
	song?: Pick<Song, 'files'> | null,
	activeVoiceId?: number | null,
): ResolvedPlaybackFiles {
	const all = (song?.files ?? []).filter((f) => isPlaybackFile(f))
	const midiFiles = all.filter((f) => isMidiFile(f.path) || f.audioRole === 'midi')
	const audioStreams = all.filter((f) => isAudioStreamFile(f.path) && f.audioRole !== 'midi')

	const stemFiles = audioStreams.filter((f) => f.audioRole === 'stem')
	const backingFiles = audioStreams.filter((f) => f.audioRole === 'backing')
	const voicePracticeFiles = activeVoiceId
		? audioStreams.filter((f) => (f.voiceIds ?? []).includes(activeVoiceId))
		: []
	const fullMixFiles = audioStreams.filter(
		(f) => !f.audioRole || f.audioRole === 'full_mix' || f.audioRole === 'practice',
	)

	let defaultSource: SongFile | 'stems' | null = null
	if (stemFiles.length >= 2) {
		defaultSource = 'stems'
	} else if (activeVoiceId && voicePracticeFiles.length > 0) {
		defaultSource = voicePracticeFiles[0]
	} else if (backingFiles.length > 0) {
		defaultSource = backingFiles[0]
	} else if (midiFiles.length > 0) {
		defaultSource = midiFiles[0]
	} else if (all.length > 0) {
		defaultSource = all[0]
	}

	return {
		all,
		midiFiles,
		stemFiles,
		backingFiles,
		fullMixFiles,
		voicePracticeFiles,
		defaultSource,
	}
}

/**
 * Return supplemental documents for a song (Global + matching activeVoiceId).
 */
export function resolveSongSupplementalFiles(
	song?: Pick<Song, 'files'> | null,
	activeVoiceId?: number | null,
): SongFile[] {
	return (song?.files ?? []).filter((f) => {
		if (inferFileCategory(f) !== 'supplemental') return false
		const vids = f.voiceIds ?? []
		if (vids.length === 0) return true
		return Boolean(activeVoiceId && vids.includes(activeVoiceId))
	})
}

/**
 * Format a human-readable voice badge label for a file (e.g. "Global" or "Soprano, Alto").
 */
export function formatFileVoicesLabel(
	file: Pick<SongFile, 'voiceIds'>,
	voicesCatalog: Voice[] = [],
	globalLabel = 'Global',
): string {
	const vids = file.voiceIds ?? []
	if (vids.length === 0) return globalLabel
	const byId = new Map(voicesCatalog.map((v) => [v.id, v.name]))
	const names = vids.map((id) => byId.get(id) ?? `#${id}`)
	return names.join(', ')
}

/**
 * Reactive per-library (and optionally per-setlist) "My Voice" preference composable.
 * When `getSetlistId` returns a valid setlist ID, reads/writes the setlist-specific
 * override and falls back to the library default when unset.
 */
export function useActiveVoicePreference(
	getLibraryId: () => number | null | undefined,
	getSetlistId?: () => number | null | undefined,
) {
	const libraryId = computed(() => Number(getLibraryId() ?? 0))
	const setlistId = computed(() => Number(getSetlistId?.() ?? 0))

	const activeVoiceId = computed<number | null>({
		get() {
			const libId = libraryId.value
			if (!libId) return null
			const slId = setlistId.value
			if (slId > 0) {
				const sKey = setlistKey(libId, slId)
				if (!(sKey in activeVoiceBySetlist)) {
					activeVoiceBySetlist[sKey] = readStoredSetlistVoiceId(libId, slId)
				}
				if (activeVoiceBySetlist[sKey] !== undefined) {
					return activeVoiceBySetlist[sKey] ?? null
				}
			}
			if (!(libId in activeVoiceByLibrary)) {
				activeVoiceByLibrary[libId] = readStoredVoiceId(libId)
			}
			return activeVoiceByLibrary[libId] ?? null
		},
		set(next: number | null) {
			const libId = libraryId.value
			if (!libId) return
			const normalized = next && next > 0 ? next : null
			const slId = setlistId.value
			if (slId > 0) {
				const sKey = setlistKey(libId, slId)
				activeVoiceBySetlist[sKey] = normalized
				writeStoredSetlistVoiceId(libId, slId, normalized)
				return
			}
			activeVoiceByLibrary[libId] = normalized
			writeStoredVoiceId(libId, normalized)
		},
	})

	function setActiveVoiceId(voiceId: number | null) {
		activeVoiceId.value = voiceId
	}

	return {
		activeVoiceId,
		setActiveVoiceId,
		activeVoiceByLibrary: toRef(() => activeVoiceByLibrary),
	}
}

export function resetActiveVoicePreferenceForTests(): void {
	for (const key of Object.keys(activeVoiceByLibrary)) {
		delete activeVoiceByLibrary[Number(key)]
	}
	for (const key of Object.keys(activeVoiceBySetlist)) {
		delete activeVoiceBySetlist[key]
	}
}
