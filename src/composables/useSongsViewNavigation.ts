import { computed, type Ref, type ShallowRef } from 'vue'
import { t } from '@nextcloud/l10n'
import { showSuccess } from '@nextcloud/dialogs'
import type { RouteLocationNormalizedLoaded, Router } from 'vue-router'
import { hasQueryParam, parsePositiveIntQueryParam } from '../utils/route'
import type { LibraryData, Song } from '../types/song'

export interface UseSongsViewNavigationOptions {
	route: RouteLocationNormalizedLoaded
	router: Router
	getSelectedLibrary: () => number
	getStandaloneCreate: () => boolean
	songs: ShallowRef<Song[]>
	isLoading: Ref<boolean>
	hasLoaded: Ref<boolean>
	fileError: Ref<string>
	isCreatingSong: Ref<boolean>
	clearImportState: () => void
	handleLibraryDataUpdate: (data: LibraryData) => void
	loadLibraryData: (libraryId: number) => Promise<void>
}

export function useSongsViewNavigation(options: UseSongsViewNavigationOptions) {
	const hasSongParamInUrl = computed(() => hasQueryParam(options.route.query.song))
	const songIdInUrl = computed(() => parsePositiveIntQueryParam(options.route.query.song))
	const openSong = computed(() => options.songs.value.find((song) => song.id === songIdInUrl.value) ?? null)

	const isSongNotFound = computed(() => {
		if (!hasSongParamInUrl.value || openSong.value) return false
		if (songIdInUrl.value === null) return true
		return options.hasLoaded.value && !options.isLoading.value && !options.fileError.value
	})

	const duplicateSourceId = computed(() => parsePositiveIntQueryParam(options.route.query.duplicate))
	const duplicateSourceSong = computed(() =>
		options.getStandaloneCreate() && duplicateSourceId.value !== null
			? options.songs.value.find((song) => song.id === duplicateSourceId.value) ?? null
			: null,
	)

	const isEditInUrl = computed(() => options.route.query.edit !== undefined && options.route.query.edit !== null)
	const isModifyPdfInUrl = computed(() => options.route.query.modifyPdf !== undefined && options.route.query.modifyPdf !== null)
	const isViewingSong = computed(() =>
		songIdInUrl.value !== null && !isEditInUrl.value && !isModifyPdfInUrl.value,
	)

	const headerTitle = computed(() => {
		if (options.getStandaloneCreate()) {
			return duplicateSourceSong.value
				? t('sheetmusic', 'Duplicate: {title}', { title: duplicateSourceSong.value.title }, { escape: false })
				: t('sheetmusic', 'Create Song')
		}
		if (isSongNotFound.value) {
			return t('sheetmusic', 'Song not found')
		}
		if (songIdInUrl.value !== null) {
			if (isModifyPdfInUrl.value) {
				return openSong.value?.title
					? t('sheetmusic', 'Modify PDF: {title}', { title: openSong.value.title }, { escape: false })
					: t('sheetmusic', 'Modify PDF')
			}
			if (isEditInUrl.value) {
				return openSong.value?.title
					? t('sheetmusic', 'Edit: {title}', { title: openSong.value.title }, { escape: false })
					: t('sheetmusic', 'Edit song')
			}
			return openSong.value?.title ?? t('sheetmusic', 'Songs')
		}
		return t('sheetmusic', 'Songs')
	})

	function queryWithoutOpenSong() {
		const query = { ...options.route.query }
		delete query.song
		delete query.edit
		delete query.duplicate
		delete query.modifyPdf
		delete query.fileId
		delete query.pdfMode
		delete query.fullscreen
		delete query.play
		return query
	}

	function openSongView(song: Song) {
		options.isCreatingSong.value = false
		options.router.push({
			name: 'LibraryView',
			params: { library: options.getSelectedLibrary(), view: 'songs' },
			query: { ...queryWithoutOpenSong(), song: String(song.id) },
		})
	}

	function openSongEdit(song: Song) {
		options.isCreatingSong.value = false
		options.router.push({
			name: 'LibraryView',
			params: { library: options.getSelectedLibrary(), view: 'songs' },
			query: { ...queryWithoutOpenSong(), song: String(song.id), edit: '1' },
		})
	}

	function openModifyPdf(song: Song, fileId?: string | number, mode?: string, fullscreen?: boolean) {
		options.isCreatingSong.value = false
		options.router.push({
			name: 'LibraryView',
			params: { library: options.getSelectedLibrary(), view: 'songs' },
			query: {
				...queryWithoutOpenSong(),
				song: String(song.id),
				modifyPdf: '1',
				...(fileId ? { fileId: String(fileId) } : {}),
				...(mode ? { pdfMode: mode } : {}),
				...(fullscreen ? { fullscreen: '1' } : {}),
			},
		})
	}

	function isEditorFullscreenActive(): boolean {
		return (typeof document !== 'undefined' && (
			Boolean(document.fullscreenElement)
			|| document.body.classList.contains('sheetmusic-fullscreen-active')
		)) || options.route.query.fullscreen === '1'
	}

	function returnToSongFromModifier(songId: number, fullscreen: boolean) {
		options.router.push({
			name: 'LibraryView',
			params: { library: options.getSelectedLibrary(), view: 'songs' },
			query: {
				...queryWithoutOpenSong(),
				song: String(songId),
				...(fullscreen ? { fullscreen: '1' } : {}),
			},
		})
	}

	function closeModifyPdf() {
		if (!openSong.value) {
			goBackToSongs()
			return
		}
		returnToSongFromModifier(openSong.value.id, isEditorFullscreenActive())
	}

	function handlePdfModifierSaved(data: LibraryData, songId?: number) {
		const fullscreen = isEditorFullscreenActive()
		options.handleLibraryDataUpdate(data)
		if (!songId) {
			goBackToSongs()
			return
		}
		const targetSong = options.songs.value.find((s) => s.id === songId)
			?? data.songs?.find((s) => s.id === songId)
		if (targetSong && !fullscreen) {
			openSongView(targetSong)
			return
		}
		returnToSongFromModifier(songId, fullscreen)
	}

	function goBackToSongs() {
		if (options.getStandaloneCreate()) {
			options.router.push({
				name: 'LibraryView',
				params: { library: options.getSelectedLibrary(), view: 'songs' },
				query: queryWithoutOpenSong(),
			})
			return
		}

		if (window.history.state?.back) {
			options.router.back()
		} else {
			options.router.push({ query: queryWithoutOpenSong() })
		}
	}

	function openNewSong() {
		options.isCreatingSong.value = true
		options.router.push({
			name: 'LibraryView',
			params: { library: options.getSelectedLibrary(), view: 'new-song' },
			query: queryWithoutOpenSong(),
		})
	}

	function startNewSong() {
		options.clearImportState()
		openNewSong()
	}

	function duplicateSong(song: Song) {
		options.isCreatingSong.value = true
		options.clearImportState()
		options.router.push({
			name: 'LibraryView',
			params: { library: options.getSelectedLibrary(), view: 'new-song' },
			query: { ...queryWithoutOpenSong(), duplicate: String(song.id) },
		})
	}

	function handleSaved(data: LibraryData, songId?: number) {
		const wasCreatingSong = options.isCreatingSong.value
		options.isCreatingSong.value = false
		options.handleLibraryDataUpdate(data)

		if (songId === undefined) {
			if (wasCreatingSong) {
				options.router.push({
					name: 'LibraryView',
					params: { library: options.getSelectedLibrary(), view: 'songs' },
					query: queryWithoutOpenSong(),
				})
			}
			return
		}
		const saved = options.songs.value.find((song) => song.id === songId)
		if (!saved) {
			if (wasCreatingSong) {
				options.router.push({
					name: 'LibraryView',
					params: { library: options.getSelectedLibrary(), view: 'songs' },
					query: queryWithoutOpenSong(),
				})
			}
			return
		}
		if (songIdInUrl.value === saved.id) {
			options.router.replace({ query: { ...queryWithoutOpenSong(), song: String(saved.id) } })
		} else {
			openSongView(saved)
		}
	}

	async function handleDeleted(data: LibraryData | undefined, songId: number) {
		const deletedSong = options.songs.value.find((s) => s.id === songId)
		const songTitle = deletedSong?.title ?? openSong.value?.title
		if (data) {
			options.handleLibraryDataUpdate(data)
		} else {
			await options.loadLibraryData(options.getSelectedLibrary())
		}
		if (songTitle) {
			showSuccess(t('sheetmusic', 'Song "{title}" deleted successfully.', { title: songTitle }, { escape: false }))
		} else {
			showSuccess(t('sheetmusic', 'Song deleted successfully.'))
		}
		if (songIdInUrl.value === songId) goBackToSongs()
	}

	return {
		hasSongParamInUrl,
		songIdInUrl,
		openSong,
		isSongNotFound,
		duplicateSourceSong,
		isEditInUrl,
		isModifyPdfInUrl,
		isViewingSong,
		headerTitle,
		queryWithoutOpenSong,
		openSongView,
		openSongEdit,
		openModifyPdf,
		closeModifyPdf,
		handlePdfModifierSaved,
		goBackToSongs,
		openNewSong,
		startNewSong,
		duplicateSong,
		handleSaved,
		handleDeleted,
	}
}
