import type { Arranger, Artist, Book, Collection, Composer, CustomGroup, EntityType, FilterEntity, Genre, Key, Signature, Song, SourceType, Voice, Year } from '../types/song'
import type { Sublibrary } from '../types/library'
import { translate as t } from '@nextcloud/l10n'
import { computed, ref } from 'vue'
import { useRoute, useRouter, type LocationQueryRaw } from 'vue-router'
import { getEffectiveBooks } from '../utils/song-formatter'
import { ENTITY_COLUMNS } from '../components/songs/song-view-columns'
import { normalizeSearchString } from '../utils/string'
import { firstQueryValue } from '../utils/route'
import type { SmartCollection } from '../utils/smart-collections'
import { matchesSublibraryFilters } from '../utils/sublibrary'

/** The entries the filters can select; they resolve the ids stored in the URL. */
export interface FilterOptions {
	composers: Composer[]
	books: Book[]
	collections: Collection[]
	artists: Artist[]
	genres: Genre[]
	keys: Key[]
	customGroups?: CustomGroup[]
	customgroups?: CustomGroup[]
	years?: Year[]
	signatures?: Signature[]
	sourceTypes?: SourceType[]
	sourcetypes?: SourceType[]
	voices?: Voice[]
	instruments?: Voice[]
	arrangers?: Arranger[]
	sublibraries?: Sublibrary[]
}

const FILTER_TYPES: EntityType[] = ENTITY_COLUMNS.map((col) => col.entityType)

export const UNASSIGNED_ID = -1

/** The special filter entry for songs without an assigned entity in that category. */
export function noneEntryOf(entityType: EntityType): FilterEntity {
	switch (entityType) {
		case 'composers':
			return { id: UNASSIGNED_ID, name: t('sheetmusic', '(No composer)') }
		case 'books':
			return { id: UNASSIGNED_ID, title: t('sheetmusic', '(No book)') }
		case 'collections':
			return { id: UNASSIGNED_ID, name: t('sheetmusic', '(No collection)') }
		case 'artists':
			return { id: UNASSIGNED_ID, name: t('sheetmusic', '(No artist)') }
		case 'genres':
			return { id: UNASSIGNED_ID, name: t('sheetmusic', '(No genre)') }
		case 'keys':
			return { id: UNASSIGNED_ID, name: t('sheetmusic', '(No key)') }
		case 'customgroups':
			return { id: UNASSIGNED_ID, name: t('sheetmusic', '(No custom group)') }
		case 'years':
			return { id: UNASSIGNED_ID, name: t('sheetmusic', '(No year)'), year: 0 }
		case 'signatures':
			return { id: UNASSIGNED_ID, name: t('sheetmusic', '(No time signature)') }
		case 'sourcetypes':
			return { id: UNASSIGNED_ID, name: t('sheetmusic', '(No source type)'), type: t('sheetmusic', '(No source type)') }
		case 'voices':
		case 'instruments':
			return { id: UNASSIGNED_ID, name: t('sheetmusic', '(No voice)') }
		case 'arrangers':
			return { id: UNASSIGNED_ID, name: t('sheetmusic', '(No arranger)') }
	}
}

/** Whether the current viewport width is considered mobile (<= 768px). */
export function isMobileViewport(): boolean {
	if (typeof window === 'undefined') return false
	return window.innerWidth <= 768
}

let userExplicitlyToggled = false

/** Whether the filter bar is shown; defaults to closed on mobile (<= 768px) and open on desktop. */
export const filterBarVisible = ref(!isMobileViewport())

if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
	const mediaQuery = window.matchMedia('(max-width: 768px)')
	const handleMediaChange = (e: MediaQueryListEvent | MediaQueryList) => {
		if (!userExplicitlyToggled) {
			filterBarVisible.value = !e.matches
		}
	}
	if (mediaQuery.addEventListener) {
		mediaQuery.addEventListener('change', handleMediaChange)
	} else if ('addListener' in mediaQuery) {
		(mediaQuery as any).addListener(handleMediaChange)
	}
}

export function toggleFilterBar(): void {
	userExplicitlyToggled = true
	filterBarVisible.value = !filterBarVisible.value
}

export function resetFilterBarState(options?: { isMobile?: boolean }): void {
	userExplicitlyToggled = false
	if (options?.isMobile !== undefined) {
		filterBarVisible.value = !options.isMobile
	} else {
		filterBarVisible.value = !isMobileViewport()
	}
}

interface IndexedSongSearch {
	titleNorm: string
	catalogNorm: string
	effectiveBooks: Book[]
	bookSearchNorms: string[]
}

const songSearchIndexCache = new WeakMap<Song[], Map<number, IndexedSongSearch>>()

function getSongSearchIndex(songs: Song[]): Map<number, IndexedSongSearch> {
	const cached = songSearchIndexCache.get(songs)
	if (cached) return cached

	const songsById = new Map(songs.map(s => [s.id, s]))
	const index = new Map<number, IndexedSongSearch>()
	for (const song of songs) {
		const effectiveBooks = getEffectiveBooks(song, songsById)
		const bookSearchNorms: string[] = []
		for (const b of effectiveBooks) {
			const num = b.songNumber?.trim() ?? ''
			if (num) {
				bookSearchNorms.push(normalizeSearchString(num))
				bookSearchNorms.push(normalizeSearchString(`${b.title} ${num}`))
			}
		}
		index.set(song.id, {
			titleNorm: normalizeSearchString(song.title),
			catalogNorm: song.catalogNumber ? normalizeSearchString(song.catalogNumber) : '',
			effectiveBooks,
			bookSearchNorms,
		})
	}
	songSearchIndexCache.set(songs, index)
	return index
}

/**
 * The state of the song filter bar, read from and written to the URL query
 * ("…?composers=3&books=7"), so the browser history restores it: going back undoes
 * a filter change or a view change, going forward redoes it, and a URL without a
 * query shows the unfiltered view. The query stores only ids; the given options
 * resolve them to the entries for display and matching. A URL always names the
 * library it belongs to, so its ids can never be read against another library.
 */
export function useSongFilters(options: () => FilterOptions) {
	const route = useRoute()
	const router = useRouter()

	function titleFilterOf(): string {
		return firstQueryValue(route.query.title ?? route.query.search) ?? ''
	}

	function withoutFilesFilterOf(): boolean {
		const value = firstQueryValue(route.query.withoutFiles ?? route.query.without_files ?? route.query.noFiles ?? route.query.no_files)
		return value === 'true' || value === '1' || value === 'yes'
	}

	const searchTitle = computed({
		get: () => titleFilterOf(),
		set: (val: string) => {
			const query: LocationQueryRaw = { ...route.query }
			const trimmed = val ? val.trim() : ''
			if (!trimmed) {
				delete query.title
				delete query.search
			} else {
				query.title = val
			}
			router.replace({ query })
		},
	})

	const withoutFiles = computed({
		get: () => withoutFilesFilterOf(),
		set: (val: boolean) => {
			const query: LocationQueryRaw = { ...route.query }
			if (!val) {
				delete query.withoutFiles
				delete query.without_files
				delete query.noFiles
				delete query.no_files
			} else {
				query.withoutFiles = '1'
			}
			router.push({ query })
		},
	})

	/** The ids one filter parameter selects, e.g. "composers=3,7" or "composers=-1". */
	function idsOf(entityType: EntityType): number[] {
		const raw = route.query[entityType]
		const values = (Array.isArray(raw) ? raw : [raw]).filter(value => value !== null && value !== undefined)
		const ids = values
			.flatMap(value => String(value).split(','))
			.map(Number)
			.filter(id => Number.isInteger(id) && id !== 0)
		return [...new Set(ids)]
	}

	/** Pre-parsed Set of active filter IDs per entity type for O(1) chip/row lookups. */
	const activeIdsByEntity = computed<Map<EntityType, Set<number>>>(() => {
		const map = new Map<EntityType, Set<number>>()
		for (const entityType of FILTER_TYPES) {
			const ids = idsOf(entityType)
			if (ids.length > 0) {
				map.set(entityType, new Set(ids))
			}
		}
		return map
	})

	function isFiltered(entityType: EntityType, id: number): boolean {
		return activeIdsByEntity.value.get(entityType)?.has(id) ?? false
	}

	function toggleFilter(entityType: EntityType, entity: FilterEntity): void {
		const currentIds = idsOf(entityType)
		if (currentIds.includes(entity.id)) {
			selectIds(entityType, currentIds.filter(i => i !== entity.id))
		} else {
			selectIds(entityType, [...currentIds, entity.id])
		}
	}

	/** The entries behind the ids of one filter parameter, in the order of the URL. */
	function selectedOf(entityType: EntityType): FilterEntity[] {
		const opts = options()
		const col = ENTITY_COLUMNS.find((c) => c.entityType === entityType)
		const entries = ((opts[entityType] ?? (col ? opts[col.songProp] : [])) ?? []) as FilterEntity[]
		const noneEntry = noneEntryOf(entityType)
		return idsOf(entityType).map(id => {
			if (id === UNASSIGNED_ID) {
				return noneEntry
			}
			return entries.find(entry => entry.id === id) ?? ({ id } as FilterEntity)
		})
	}

	/** Replace one filter parameter; dropping every id removes it from the URL. */
	function selectIds(entityType: EntityType, ids: number[]): void {
		const query: LocationQueryRaw = { ...route.query }
		if (ids.length === 0) {
			delete query[entityType]
		} else {
			query[entityType] = ids.join(',')
		}
		router.push({ query })
	}

	function sublibraryValuesOf(): string[] {
		const raw = route.query.sublibraries ?? route.query.sublibrary
		const values = (Array.isArray(raw) ? raw : [raw]).filter(value => value !== null && value !== undefined)
		return [...new Set(values.flatMap(value => String(value).split(',')).map(s => s.trim().toLowerCase()).filter(Boolean))]
	}

	let cachedSubKey = ''
	let cachedSubAvailable: Sublibrary[] | undefined
	let cachedSubResult: Sublibrary[] = []

	const selectedSublibraries = computed<Sublibrary[]>({
		get: () => {
			const vals = sublibraryValuesOf()
			const available = options().sublibraries ?? []
			const key = vals.join(',')
			if (key === cachedSubKey && available === cachedSubAvailable) {
				return cachedSubResult
			}
			const next = vals.length === 0
				? []
				: available.filter(sub =>
					vals.includes(String(sub.id)) || (sub.slug && vals.includes(sub.slug.toLowerCase())),
				)
			cachedSubKey = key
			cachedSubAvailable = available
			cachedSubResult = next
			return next
		},
		set: (value: Sublibrary[]) => {
			const query: LocationQueryRaw = { ...route.query }
			delete query.sublibrary
			if (value.length === 0) {
				delete query.sublibraries
			} else {
				query.sublibraries = value.map(sub => sub.slug || String(sub.id)).join(',')
			}
			router.push({ query })
		},
	})

	const activeSmartCollectionId = computed<string | null>(() =>
		firstQueryValue(route.query.smart) ?? null,
	)

	const hasActiveFilters = computed(() =>
		Boolean(titleFilterOf().trim())
		|| withoutFilesFilterOf()
		|| sublibraryValuesOf().length > 0
		|| Boolean(activeSmartCollectionId.value)
		|| activeIdsByEntity.value.size > 0
	)

	function matchesCategory<T extends { id: number }>(songItems: T[] | undefined, selectedIds: Set<number>): boolean {
		if (selectedIds.size === 0) return true
		const hasUnassignedSelected = selectedIds.has(UNASSIGNED_ID)
		const isUnassigned = !songItems || songItems.length === 0
		if (hasUnassignedSelected && isUnassigned) return true
		if (songItems && songItems.some(item => selectedIds.has(item.id))) return true
		return false
	}

	/**
	 * Filter songs matching active criteria:
	 * - Multiple selections within the same entity type match with OR (e.g. Composer = Bach OR Mozart).
	 * - Different entity types, title search query, and "without files" match with AND.
	 */
	function filterSongs(songs: Song[]): Song[] {
		const titleQuery = normalizeSearchString(titleFilterOf())
		const requireNoFiles = withoutFilesFilterOf()
		const activeSubs = selectedSublibraries.value
		const activeMap = activeIdsByEntity.value
		const activeFilters = ENTITY_COLUMNS
			.map((col) => ({
				entityType: col.entityType,
				getItems: col.getItems,
				ids: activeMap.get(col.entityType),
			}))
			.filter((f): f is { entityType: EntityType; getItems: (song: Song) => any[]; ids: Set<number> } => Boolean(f.ids && f.ids.size > 0))

		const needsSearchIndex = Boolean(titleQuery) || activeFilters.some(f => f.entityType === 'books')
		const searchIndex = needsSearchIndex ? getSongSearchIndex(songs) : null

		return songs.filter(song => {
			if (titleQuery) {
				const indexed = searchIndex!.get(song.id)
				const matchesTitle = indexed ? indexed.titleNorm.includes(titleQuery) : normalizeSearchString(song.title).includes(titleQuery)
				const matchesBookRef = indexed
					? indexed.bookSearchNorms.some(norm => norm.includes(titleQuery))
					: false
				const matchesCatalog = indexed
					? Boolean(indexed.catalogNorm && indexed.catalogNorm.includes(titleQuery))
					: false
				if (!matchesTitle && !matchesBookRef && !matchesCatalog) {
					return false
				}
			}
			if (requireNoFiles && song.files && song.files.length > 0) {
				return false
			}
			if (activeSubs.length > 0) {
				const matchesAnySub = activeSubs.some(sub => matchesSublibraryFilters(sub.filters, song))
				if (!matchesAnySub) {
					return false
				}
			}
			for (const { entityType, getItems, ids } of activeFilters) {
				const items = entityType === 'books'
					? (searchIndex!.get(song.id)?.effectiveBooks ?? song.books)
					: getItems(song)
				if (!matchesCategory(items, ids)) {
					return false
				}
			}
			return true
		})
	}

	function stripFilterQueryKeys(query: LocationQueryRaw): LocationQueryRaw {
		const next: LocationQueryRaw = { ...query }
		delete next.title
		delete next.search
		delete next.withoutFiles
		delete next.without_files
		delete next.noFiles
		delete next.no_files
		delete next.sublibraries
		delete next.sublibrary
		delete next.smart
		for (const entityType of FILTER_TYPES) {
			delete next[entityType]
		}
		return next
	}

	/** Drop every selection in one history entry, leaving the unfiltered view. */
	function clearFilters(): void {
		router.push({ query: stripFilterQueryKeys(route.query) })
	}

	/**
	 * Apply a smart collection or saved filter preset (or clear when null) in one history entry.
	 *
	 * @param collection Smart collection or preset to activate
	 */
	function applySmartCollection(collection: SmartCollection | null): void {
		const next = stripFilterQueryKeys(route.query)
		if (collection) {
			next.smart = collection.id
			if (collection.filterQuery) {
				for (const [key, val] of Object.entries(collection.filterQuery)) {
					next[key] = val
				}
			}
		}
		router.push({ query: next })
	}

	function createSelectedComputed<T extends FilterEntity>(entityType: EntityType) {
		const col = ENTITY_COLUMNS.find((c) => c.entityType === entityType)
		let lastIdsKey = ''
		let lastEntriesRef: FilterEntity[] | undefined
		let lastResult: T[] = []

		return computed({
			get: () => {
				const ids = idsOf(entityType)
				const idsKey = ids.join(',')
				const opts = options()
				const entries = ((opts[entityType] ?? (col ? opts[col.songProp] : [])) ?? []) as FilterEntity[]
				if (idsKey === lastIdsKey && entries === lastEntriesRef) {
					return lastResult
				}
				const next = selectedOf(entityType) as T[]
				lastIdsKey = idsKey
				lastEntriesRef = entries
				lastResult = next
				return next
			},
			set: (value: T[]) => selectIds(entityType, value.map(entry => entry.id)),
		})
	}

	const selectedComposers = createSelectedComputed<Composer>('composers')
	const selectedBooks = createSelectedComputed<Book>('books')
	const selectedCollections = createSelectedComputed<Collection>('collections')
	const selectedArtists = createSelectedComputed<Artist>('artists')
	const selectedGenres = createSelectedComputed<Genre>('genres')
	const selectedKeys = createSelectedComputed<Key>('keys')
	const selectedCustomGroups = createSelectedComputed<CustomGroup>('customgroups')
	const selectedYears = createSelectedComputed<Year>('years')
	const selectedSignatures = createSelectedComputed<Signature>('signatures')
	const selectedSourceTypes = createSelectedComputed<SourceType>('sourcetypes')
	const selectedVoices = createSelectedComputed<Voice>('voices')
	const selectedArrangers = createSelectedComputed<Arranger>('arrangers')

	return {
		searchTitle,
		withoutFiles,
		selectedComposers,
		selectedBooks,
		selectedCollections,
		selectedArtists,
		selectedGenres,
		selectedKeys,
		selectedCustomGroups,
		selectedYears,
		selectedSignatures,
		selectedSourceTypes,
		selectedVoices,
		selectedArrangers,
		selectedSublibraries,
		activeSmartCollectionId,
		hasActiveFilters,
		isFiltered,
		toggleFilter,
		filterSongs,
		clearFilters,
		applySmartCollection,
		filterBarVisible,
		toggleFilterBar,
	}
}