import { computed, reactive, ref, watch, type Ref } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import { resolveBookmarkForFile } from '../utils/bookmarks'
import {
	isVoiceTacetForSong,
	resolveOrderedSongScoreFiles,
	resolveSongScoreFile,
	resolveSongSupplementalFiles,
} from './useActiveVoicePreference'
import { getSongPrimaryFileId } from './usePerformanceAnnotations'
import { isPdfFile } from '../utils/file'
import { preloadCachedBinaryFile } from '../utils/file-binary'
import { getFileVersionToken, getVersionedFileUrl } from '../utils/file-version'
import { resolveBookmarkPageBounds } from '../utils/page-order'
import type { SetlistStripSong } from '../components/setlists/SetlistPerformancePageStrip.vue'
import type { SetlistFile, SetlistItem, Song, SongFile, Voice } from '../types/song'

export interface ScorePlayerPlaylistOptions {
	getItems: () => SetlistItem[]
	getSongs: () => Song[]
	getVoices: () => Voice[] | undefined
	getSetlistId: () => number | undefined
	getSetlistFiles: () => SetlistFile[] | undefined
	getPreferredFileId: () => string | number | undefined
	currentIndex: Ref<number>
	activeVoiceId: Ref<number | null>
	startAtEnd: Ref<boolean>
	skipFirstPageOnNextSong: Ref<boolean>
	jumpTargetPage: Ref<number | null>
}

export function buildVersionedScorePath(file: SongFile | null, song?: Song | null): string {
	if (!file?.path) return ''
	return getVersionedFileUrl(file.path, getFileVersionToken(file, song))
}

export function useScorePlayerPlaylist(options: ScorePlayerPlaylistOptions) {
	const perSongFileOverride = reactive<Record<number, number>>({})
	const tacetOverride = ref(false)

	const songsById = computed(() => {
		const map = new Map<number, Song>()
		for (const song of options.getSongs()) {
			map.set(song.id, song)
		}
		return map
	})

	const allVoices = computed<Voice[]>(() => {
		const provided = options.getVoices()
		if (provided && provided.length > 0) return provided
		const map = new Map<number, Voice>()
		for (const s of options.getSongs()) {
			for (const v of s.voices ?? []) {
				map.set(v.id, v)
			}
		}
		return Array.from(map.values())
	})

	const activeVoiceName = computed(() =>
		allVoices.value.find((v) => v.id === options.activeVoiceId.value)?.name ?? null,
	)

	const currentItem = computed<SetlistItem | null>(() => options.getItems()[options.currentIndex.value] ?? null)

	const currentSong = computed<Song | null>(() => {
		if (!currentItem.value) return null
		return songsById.value.get(currentItem.value.songId) ?? null
	})

	watch([() => currentSong.value?.id, options.activeVoiceId], () => {
		tacetOverride.value = false
	})

	const isCurrentSongTacet = computed(() =>
		!tacetOverride.value
		&& Boolean(activeVoiceName.value)
		&& isVoiceTacetForSong(currentSong.value, options.activeVoiceId.value),
	)

	const currentSongTitle = computed(() => {
		return currentSong.value?.title || currentItem.value?.songTitle || t('sheetmusic', 'Unknown Song')
	})

	const isSingleSongMode = computed(() => !options.getSetlistId() && options.getItems().length === 1)

	function pickBestScoreFileForItem(song: Song | null, item: SetlistItem | null, itemIdx: number): SongFile | null {
		if (!song) return null
		const manualOverride = perSongFileOverride[song.id]
		if (manualOverride) {
			const found = song.files?.find((f) => f.id === manualOverride)
			if (found) return found
		}
		const explicitPref = isSingleSongMode.value && itemIdx === 0
			? (options.getPreferredFileId() ?? item?.preferredFileId)
			: item?.preferredFileId
		return resolveSongScoreFile(song, options.activeVoiceId.value, explicitPref)
	}

	function resolveItemBounds(item: SetlistItem | null, song: Song | null, file: SongFile | null) {
		const matchedBookmark = item?.bookmarkId
			? song?.bookmarks?.find((b) => b.id === item.bookmarkId) ?? null
			: null
		const scoreCount = song ? resolveOrderedSongScoreFiles(song, options.activeVoiceId.value).length : 0
		const resolvedBm = matchedBookmark
			? resolveBookmarkForFile(matchedBookmark, file?.id, scoreCount)
			: null
		const startPage = matchedBookmark
			? (resolvedBm?.mapped ? resolvedBm.pageNum : null)
			: (item?.pageNum ?? null)
		const endPage = matchedBookmark
			? (resolvedBm?.mapped ? resolvedBm.endPage : null)
			: (item?.endPage ?? null)
		return resolveBookmarkPageBounds({
			basePageOrder: file?.pageOrder ?? null,
			startPage,
			endPage,
		})
	}

	const currentScoreFiles = computed(() =>
		resolveOrderedSongScoreFiles(currentSong.value, options.activeVoiceId.value),
	)
	const currentFile = computed(() =>
		pickBestScoreFileForItem(currentSong.value, currentItem.value, options.currentIndex.value),
	)
	const currentFileId = computed(() => getSongPrimaryFileId(currentSong.value, currentFile.value))
	const isCurrentFilePdf = computed(() => isPdfFile(currentFile.value?.path))
	const currentFilePath = computed(() => buildVersionedScorePath(currentFile.value, currentSong.value))
	const currentItemBounds = computed(() => resolveItemBounds(currentItem.value, currentSong.value, currentFile.value))
	const currentPageOrder = computed(() => currentItemBounds.value.pageOrder)
	const currentTargetPage = computed(() => {
		if (options.startAtEnd.value) return undefined
		if (options.jumpTargetPage.value !== null && options.jumpTargetPage.value >= 1) {
			return options.jumpTargetPage.value
		}
		const base = currentItemBounds.value.targetPage
		return options.skipFirstPageOnNextSong.value ? base + 1 : base
	})

	const currentSongSupplementalFiles = computed(() =>
		resolveSongSupplementalFiles(currentSong.value, options.activeVoiceId.value),
	)
	const hasAnySupplementalFiles = computed(() =>
		(options.getSetlistFiles()?.length ?? 0) > 0 || currentSongSupplementalFiles.value.length > 0,
	)

	function selectScoreFileForCurrentSong(fileId: number) {
		if (!currentSong.value) return
		perSongFileOverride[currentSong.value.id] = fileId
		options.jumpTargetPage.value = 1
	}

	const resolvedPerformanceBookmarks = computed(() =>
		(currentSong.value?.bookmarks ?? []).map((bm) => ({
			...bm,
			resolved: resolveBookmarkForFile(bm, currentFile.value?.id, currentScoreFiles.value.length),
		})),
	)

	const unmappedSetlistBookmark = computed(() => {
		const bmId = currentItem.value?.bookmarkId
		if (!bmId || !currentSong.value) return null
		const bm = currentSong.value.bookmarks?.find((b) => b.id === bmId)
		if (!bm) return null
		const res = resolveBookmarkForFile(bm, currentFile.value?.id, currentScoreFiles.value.length)
		return res.mapped ? null : { id: bm.id ?? bmId, name: bm.name }
	})

	const setlistStripSongs = computed<SetlistStripSong[]>(() => {
		return options.getItems().map((item, idx) => {
			const song = songsById.value.get(item.songId) ?? null
			const file = pickBestScoreFileForItem(song, item, idx)
			const filePath = buildVersionedScorePath(file, song)
			const title = song?.title || item.songTitle || t('sheetmusic', 'Unknown Song')
			const bounds = resolveItemBounds(item, song, file)
			const pageCount = bounds.boundedPageCount ?? (file?.pageCount && file.pageCount > 0 ? file.pageCount : 1)
			return {
				itemIndex: idx,
				title,
				bookmarkName: item.bookmarkName,
				filePath,
				fileId: file?.fileId ?? file?.id,
				pageOrder: bounds.pageOrder,
				pageCount,
			}
		})
	})

	const nextItem = computed<SetlistItem | null>(() => options.getItems()[options.currentIndex.value + 1] ?? null)
	const nextSong = computed<Song | null>(() => {
		if (!nextItem.value) return null
		return songsById.value.get(nextItem.value.songId) ?? null
	})
	const nextFile = computed(() => pickBestScoreFileForItem(nextSong.value, nextItem.value, options.currentIndex.value + 1))
	const nextFilePath = computed(() => buildVersionedScorePath(nextFile.value, nextSong.value))
	const nextItemBounds = computed(() => resolveItemBounds(nextItem.value, nextSong.value, nextFile.value))
	const nextPageOrder = computed(() => nextItemBounds.value.pageOrder)
	const nextTargetPage = computed(() => nextItemBounds.value.targetPage)

	const hasPrevSong = computed(() => options.currentIndex.value > 0)
	const hasNextSong = computed(() => options.currentIndex.value < options.getItems().length - 1)

	function preloadAdjacentSongs(
		preloadSongAnnotations: (song: Song | null, file: SongFile | null, seenKeys: Set<string>) => void,
	) {
		const candidateIndices = [
			options.currentIndex.value + 1,
			options.currentIndex.value - 1,
			options.currentIndex.value + 2,
		]
		const seenPaths = new Set<string>()
		const seenAnnotationKeys = new Set<string>()
		const items = options.getItems()
		for (const idx of candidateIndices) {
			const item = items[idx]
			if (!item) continue
			const song = songsById.value.get(item.songId) ?? null
			const file = pickBestScoreFileForItem(song, item, idx)
			const filePath = buildVersionedScorePath(file, song)
			if (filePath && isPdfFile(filePath) && !seenPaths.has(filePath)) {
				seenPaths.add(filePath)
				void preloadCachedBinaryFile(filePath, { requirePdfHeader: true })
			}
			preloadSongAnnotations(song, file, seenAnnotationKeys)
		}
	}

	return {
		songsById,
		allVoices,
		activeVoiceName,
		currentItem,
		currentSong,
		tacetOverride,
		isCurrentSongTacet,
		currentSongTitle,
		isSingleSongMode,
		currentScoreFiles,
		currentFile,
		currentFileId,
		isCurrentFilePdf,
		currentFilePath,
		currentItemBounds,
		currentPageOrder,
		currentTargetPage,
		currentSongSupplementalFiles,
		hasAnySupplementalFiles,
		selectScoreFileForCurrentSong,
		resolvedPerformanceBookmarks,
		unmappedSetlistBookmark,
		setlistStripSongs,
		nextItem,
		nextSong,
		nextFile,
		nextFilePath,
		nextItemBounds,
		nextPageOrder,
		nextTargetPage,
		hasPrevSong,
		hasNextSong,
		preloadAdjacentSongs,
	}
}
