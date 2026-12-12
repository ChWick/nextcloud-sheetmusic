import type { Arranger, Artist, Book, Collection, Composer, CustomGroup, Genre, Key, LibraryData, Signature, Song, SourceType, Voice, Year } from '../types/song'
import type { Sublibrary } from '../types/library'
import { apiGet } from '../api/client'
import { OCS_JSON_HEADERS, ocsGet } from '../api/ocs'
import { showError } from '@nextcloud/dialogs'
import { translate as t } from '@nextcloud/l10n'
import { describeRequestFailure } from '../utils/api'
import { ref, shallowRef } from 'vue'

export function useLibraryData() {
	const songs = shallowRef<Song[]>([])
	const composers = shallowRef<Composer[]>([])
	const books = shallowRef<Book[]>([])
	const collections = shallowRef<Collection[]>([])
	const artists = shallowRef<Artist[]>([])
	const genres = shallowRef<Genre[]>([])
	const keys = shallowRef<Key[]>([])
	const customGroups = shallowRef<CustomGroup[]>([])
	const years = shallowRef<Year[]>([])
	const signatures = shallowRef<Signature[]>([])
	const sourceTypes = shallowRef<SourceType[]>([])
	const voices = shallowRef<Voice[]>([])
	const arrangers = shallowRef<Arranger[]>([])
	const sublibraries = shallowRef<Sublibrary[]>([])
	const fileError = ref('')
	const isLoading = ref(false)
	const hasLoaded = ref(false)

	function handleLibraryDataUpdate(raw: LibraryData) {
		const data: LibraryData = (raw as any)?.data?.ocs?.data ?? (raw as any)?.ocs?.data ?? raw
		songs.value = data.songs ?? []
		composers.value = data.composers ?? []
		books.value = data.books ?? []
		collections.value = data.collections ?? []
		artists.value = data.artists ?? []
		genres.value = data.genres ?? []
		keys.value = data.keys ?? []
		customGroups.value = data.customGroups ?? []
		years.value = data.years ?? []
		signatures.value = data.signatures ?? []
		sourceTypes.value = data.sourceTypes ?? []
		voices.value = data.voices ?? []
		arrangers.value = data.arrangers ?? []
	}

	async function loadSublibraries(id: number) {
		try {
			const data = await ocsGet<{ sublibraries?: Sublibrary[] }>(
				`/api/libraries/${id}/sublibraries`,
				{ headers: OCS_JSON_HEADERS },
			)
			sublibraries.value = data?.sublibraries ?? []
		} catch {
			sublibraries.value = []
		}
	}

	async function loadLibraryData(id: number) {
		isLoading.value = true
		hasLoaded.value = false
		fileError.value = ''
		try {
			const [response] = await Promise.all([
				apiGet('/api/songs', { queryParams: { id } }),
				loadSublibraries(id),
			])
			handleLibraryDataUpdate(response.data.ocs.data)
		} catch (error) {
			fileError.value = describeRequestFailure(error, t('sheetmusic', 'Could not load this library.'))
			showError(fileError.value)
		} finally {
			isLoading.value = false
			hasLoaded.value = true
		}
	}

	return {
		songs,
		composers,
		books,
		collections,
		artists,
		genres,
		keys,
		customGroups,
		years,
		signatures,
		sourceTypes,
		voices,
		arrangers,
		sublibraries,
		fileError,
		isLoading,
		hasLoaded,
		handleLibraryDataUpdate,
		loadLibraryData,
		loadSublibraries,
	}
}
