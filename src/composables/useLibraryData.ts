import type { Arranger, Artist, Book, Composer, Genre, Key, LibraryData, Signature, Song, Tag, VersionLabel, Voice, Work, Year } from '../types/song'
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
	const works = shallowRef<Work[]>([])
	const artists = shallowRef<Artist[]>([])
	const genres = shallowRef<Genre[]>([])
	const keys = shallowRef<Key[]>([])
	const tags = shallowRef<Tag[]>([])
	const years = shallowRef<Year[]>([])
	const signatures = shallowRef<Signature[]>([])
	const versionLabels = shallowRef<VersionLabel[]>([])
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
		works.value = data.works ?? []
		artists.value = data.artists ?? []
		genres.value = data.genres ?? []
		keys.value = data.keys ?? []
		tags.value = data.tags ?? []
		years.value = data.years ?? []
		signatures.value = data.signatures ?? []
		versionLabels.value = data.versionLabels ?? []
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
		works,
		artists,
		genres,
		keys,
		tags,
		years,
		signatures,
		versionLabels,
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
