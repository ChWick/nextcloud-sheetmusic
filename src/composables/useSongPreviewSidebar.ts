import { computed, ref } from 'vue'
import type { Bookmark, Song, SongFile } from '../types/song'
import { resolveBookmarkForFile, type ResolvedBookmarkPage } from '../utils/bookmarks'
import { isScorePlayableFile } from '../utils/file'
import { getFileVersionToken, getVersionedFileUrl } from '../utils/file-version'

export interface UseSongPreviewSidebarOptions {
	activeVoiceId?: () => number | null | undefined
}

export interface OpenSongPreviewOptions {
	bookmarkId?: number | null
	fallbackPage?: number
	fileId?: number | null
}

/**
 * Shared state and file/bookmark resolution for SongFilePreviewSidebar across views
 * (e.g. SongsView and SetlistsView).
 *
 * @param options Optional reactive callbacks (e.g. activeVoiceId).
 */
export function useSongPreviewSidebar(options: UseSongPreviewSidebarOptions = {}) {
	const previewSong = ref<Song | null>(null)
	const previewFileId = ref<number | null>(null)
	const previewBookmarkId = ref<number | null>(null)
	const previewFallbackPage = ref<number | undefined>(undefined)

	const previewFiles = computed<SongFile[]>(() => previewSong.value?.files ?? [])

	const scoreFileCount = computed(() => (
		previewFiles.value.filter((f) => isScorePlayableFile(f.path)).length
	))

	const previewFile = computed<SongFile | null>(() => {
		const files = previewFiles.value
		if (files.length === 0) return null

		if (previewFileId.value !== null) {
			const explicit = files.find((f) => f.id === previewFileId.value)
			if (explicit) return explicit
		}

		const activeVoice = options.activeVoiceId?.() ?? null
		if (activeVoice !== null) {
			const voiceMatch = files.find((f) => (
				isScorePlayableFile(f.path) && (f.voiceIds?.includes(activeVoice) ?? false)
			))
			if (voiceMatch) return voiceMatch
		}

		return files.find((f) => isScorePlayableFile(f.path)) ?? files[0]
	})

	const previewFileUrl = computed(() => {
		if (!previewFile.value || !previewSong.value) return ''
		return getVersionedFileUrl(
			previewFile.value.path,
			getFileVersionToken(previewFile.value, previewSong.value.lastModified),
		)
	})

	const previewBookmarks = computed<Array<{ bookmark: Bookmark; resolved: ResolvedBookmarkPage }>>(() => {
		const bms = previewSong.value?.bookmarks ?? []
		const fileId = previewFile.value?.id ?? null
		const scoreCount = scoreFileCount.value
		return bms.map((bookmark) => ({
			bookmark,
			resolved: resolveBookmarkForFile(bookmark, fileId, scoreCount),
		}))
	})

	const previewTargetPage = computed<number | undefined>(() => {
		if (previewBookmarkId.value !== null) {
			const match = previewBookmarks.value.find((entry) => entry.bookmark.id === previewBookmarkId.value)
			if (match && match.resolved.mapped) {
				return match.resolved.pageNum
			}
		}
		if (previewFallbackPage.value && previewFallbackPage.value >= 1) {
			return previewFallbackPage.value
		}
		return undefined
	})

	const previewSubname = computed(() => {
		const title = previewSong.value?.title ?? ''
		if (previewBookmarkId.value !== null) {
			const match = previewBookmarks.value.find((entry) => entry.bookmark.id === previewBookmarkId.value)
			if (match?.bookmark.name) {
				return `${title} · ${match.bookmark.name}`
			}
		}
		return title
	})

	function openPreview(song: Song, opts: OpenSongPreviewOptions = {}) {
		previewSong.value = song
		previewFileId.value = opts.fileId ?? null
		previewBookmarkId.value = opts.bookmarkId ?? null
		previewFallbackPage.value = opts.fallbackPage
	}

	function selectPreviewFile(file: SongFile | number) {
		previewFileId.value = typeof file === 'number' ? file : file.id
	}

	function closePreview() {
		previewSong.value = null
		previewFileId.value = null
		previewBookmarkId.value = null
		previewFallbackPage.value = undefined
	}

	return {
		previewSong,
		previewFileId,
		previewFiles,
		previewFile,
		previewFileUrl,
		previewBookmarks,
		previewTargetPage,
		previewSubname,
		openPreview,
		selectPreviewFile,
		closePreview,
	}
}
