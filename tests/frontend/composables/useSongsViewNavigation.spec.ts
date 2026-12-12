import { reactive, ref, shallowRef } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useSongsViewNavigation } from '../../../src/composables/useSongsViewNavigation'
import type { LibraryData, Song } from '../../../src/types/song'

const mockShowSuccess = vi.fn()
vi.mock('@nextcloud/dialogs', () => ({
	showSuccess: (...args: unknown[]) => mockShowSuccess(...args),
}))

describe('useSongsViewNavigation', () => {
	const songsList: Song[] = [
		{ id: 10, title: 'Ave Maria' } as unknown as Song,
		{ id: 20, title: 'Moonlight Sonata' } as unknown as Song,
	]

	beforeEach(() => {
		vi.clearAllMocks()
	})

	function setup(query: Record<string, string> = {}, standaloneCreate = false) {
		const route = reactive({ query }) as any
		const router = {
			push: vi.fn(),
			replace: vi.fn(),
			back: vi.fn(),
		} as any
		const songs = shallowRef<Song[]>(songsList)
		const isLoading = ref(false)
		const hasLoaded = ref(true)
		const fileError = ref('')
		const isCreatingSong = ref(standaloneCreate)
		const clearImportState = vi.fn()
		const handleLibraryDataUpdate = vi.fn()
		const loadLibraryData = vi.fn().mockResolvedValue(undefined)

		const nav = useSongsViewNavigation({
			route,
			router,
			getSelectedLibrary: () => 2,
			getStandaloneCreate: () => standaloneCreate,
			songs,
			isLoading,
			hasLoaded,
			fileError,
			isCreatingSong,
			clearImportState,
			handleLibraryDataUpdate,
			loadLibraryData,
		})

		return { nav, route, router, songs, isCreatingSong, clearImportState, handleLibraryDataUpdate, loadLibraryData }
	}

	it('derives header titles, openSong, and not-found state from route query', () => {
		const { nav, route } = setup({ song: '10' })
		expect(nav.openSong.value?.title).toBe('Ave Maria')
		expect(nav.isViewingSong.value).toBe(true)
		expect(nav.isSongNotFound.value).toBe(false)
		expect(nav.headerTitle.value).toBe('Ave Maria')

		route.query = { song: '10', edit: '1' }
		expect(nav.isEditInUrl.value).toBe(true)
		expect(nav.headerTitle.value).toBe('Edit: Ave Maria')

		route.query = { song: '999' }
		expect(nav.isSongNotFound.value).toBe(true)
		expect(nav.headerTitle.value).toBe('Song not found')
	})

	it('navigates between list, view, edit, duplicate, and handles save/delete', async () => {
		const { nav, router, clearImportState, handleLibraryDataUpdate } = setup({ search: 'bach' })

		nav.openSongView(songsList[0])
		expect(router.push).toHaveBeenCalledWith({
			name: 'LibraryView',
			params: { library: 2, view: 'songs' },
			query: { search: 'bach', song: '10' },
		})

		nav.duplicateSong(songsList[1])
		expect(clearImportState).toHaveBeenCalled()
		expect(router.push).toHaveBeenLastCalledWith({
			name: 'LibraryView',
			params: { library: 2, view: 'new-song' },
			query: { search: 'bach', duplicate: '20' },
		})

		const data = { songs: songsList } as unknown as LibraryData
		nav.handleSaved(data, 10)
		expect(handleLibraryDataUpdate).toHaveBeenCalledWith(data)

		await nav.handleDeleted(data, 10)
		expect(mockShowSuccess).toHaveBeenCalled()
	})
})
