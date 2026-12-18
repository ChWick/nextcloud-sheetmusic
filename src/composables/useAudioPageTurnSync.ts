import { computed, ref, watch } from 'vue'
import type { AudioPageTurnCue, AudioPageTurnCuesMap, LibraryData, Song } from '../types/song'
import { updateSongAudioPageTurnCues } from '../api/songFiles'
import {
	removeAudioPageTurnCue,
	resolveActivePageTurnCueIndex,
	sanitizeAudioPageTurnCueList,
	upsertAudioPageTurnCue,
	withUpdatedSourceCues,
} from '../utils/audio-page-turn-sync'

export interface UseAudioPageTurnSyncOptions {
	song: () => Song | null | undefined
	libraryId: () => number | null | undefined
	canWrite: () => boolean
	sourceKey: () => string
	currentTime: () => number
	isPlaying: () => boolean
	currentPage: () => number
	totalPages: () => number
	goToPage: (page: number) => void
	onLibraryUpdated?: (data: LibraryData) => void
}

export function useAudioPageTurnSync(options: UseAudioPageTurnSyncOptions) {
	const enabled = ref(true)
	const isRecording = ref(false)
	const isSaving = ref(false)
	const localCuesMap = ref<AudioPageTurnCuesMap>({})

	let lastTriggeredCueIndex = -1
	let suppressRecordUntilMs = 0

	// Sync local map whenever the song or its stored cues change
	watch(
		() => [options.song()?.id, options.song()?.audioPageTurnCues] as const,
		([, stored]) => {
			const copy: AudioPageTurnCuesMap = {}
			if (stored && typeof stored === 'object') {
				for (const [k, v] of Object.entries(stored)) {
					const clean = sanitizeAudioPageTurnCueList(v)
					if (clean.length > 0) {
						copy[k] = clean
					}
				}
			}
			localCuesMap.value = copy
			lastTriggeredCueIndex = -1
		},
		{ immediate: true, deep: true },
	)

	// Reset trigger cursor & recording state when song or source changes
	watch(
		() => [options.song()?.id, options.sourceKey()] as const,
		() => {
			lastTriggeredCueIndex = -1
			isRecording.value = false
		},
	)

	const cues = computed<AudioPageTurnCue[]>(() => {
		const key = options.sourceKey()
		if (!key) return []
		return localCuesMap.value[key] ?? []
	})

	async function persistMap(nextMap: AudioPageTurnCuesMap): Promise<void> {
		localCuesMap.value = nextMap
		const song = options.song()
		const libId = options.libraryId()
		if (!song || !libId || libId <= 0 || !options.canWrite()) {
			return
		}
		isSaving.value = true
		try {
			const data = await updateSongAudioPageTurnCues(libId, song.id, nextMap)
			options.onLibraryUpdated?.(data)
		} catch {
			// Keep local cues even if transient network error occurs
		} finally {
			isSaving.value = false
		}
	}

	async function markCueAt(time: number, page: number): Promise<void> {
		const key = options.sourceKey()
		if (!key) return
		const maxPage = Math.max(1, options.totalPages())
		const clampedPage = Math.max(1, Math.min(maxPage, Math.round(page)))
		const updatedList = upsertAudioPageTurnCue(cues.value, time, clampedPage)
		const nextMap = withUpdatedSourceCues(localCuesMap.value, key, updatedList)
		await persistMap(nextMap)
	}

	async function markCurrentPage(): Promise<void> {
		await markCueAt(options.currentTime(), options.currentPage())
	}

	async function removeCue(index: number): Promise<void> {
		const key = options.sourceKey()
		if (!key) return
		const updatedList = removeAudioPageTurnCue(cues.value, index)
		const nextMap = withUpdatedSourceCues(localCuesMap.value, key, updatedList)
		lastTriggeredCueIndex = -1
		await persistMap(nextMap)
	}

	async function clearCues(): Promise<void> {
		const key = options.sourceKey()
		if (!key) return
		const nextMap = withUpdatedSourceCues(localCuesMap.value, key, [])
		lastTriggeredCueIndex = -1
		await persistMap(nextMap)
	}

	function toggleEnabled(): void {
		enabled.value = !enabled.value
		if (enabled.value) {
			lastTriggeredCueIndex = -1
		}
	}

	function toggleRecording(): void {
		if (!options.canWrite()) return
		isRecording.value = !isRecording.value
	}

	// Auto-turn pages during playback when sync is enabled and not recording
	watch(
		() => [options.isPlaying(), options.currentTime(), enabled.value, isRecording.value, cues.value] as const,
		([playing, time, isEnabled, recording, activeCues]) => {
			if (!playing || !isEnabled || recording || activeCues.length === 0) {
				if (!playing) {
					lastTriggeredCueIndex = -1
				}
				return
			}
			const idx = resolveActivePageTurnCueIndex(activeCues, time)
			if (idx === lastTriggeredCueIndex) {
				return
			}
			const prevIdx = lastTriggeredCueIndex
			lastTriggeredCueIndex = idx
			if (idx >= 0) {
				const targetPage = activeCues[idx].page
				if (targetPage !== options.currentPage()) {
					suppressRecordUntilMs = Date.now() + 250
					options.goToPage(targetPage)
				}
			} else if (prevIdx >= 0 && activeCues[0].page > 1 && options.currentPage() !== 1) {
				// Rewound / looped before the first cue (e.g. first cue is p. 2 at 0:14) -> return to p. 1
				suppressRecordUntilMs = Date.now() + 250
				options.goToPage(1)
			}
		},
	)

	// Capture manual page turns while recording is active during playback
	watch(
		() => options.currentPage(),
		(nextPage, prevPage) => {
			if (!isRecording.value || !options.isPlaying()) return
			if (nextPage === prevPage || !nextPage || nextPage < 1) return
			if (Date.now() < suppressRecordUntilMs) return
			void markCueAt(options.currentTime(), nextPage)
		},
	)

	return {
		enabled,
		isRecording,
		isSaving,
		cues,
		toggleEnabled,
		toggleRecording,
		markCurrentPage,
		markCueAt,
		removeCue,
		clearCues,
	}
}
