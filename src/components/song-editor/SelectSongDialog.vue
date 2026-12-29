<script setup lang="ts">
import type { Arranger, Artist, Book, Work, Composer, Tag, FilterEntity, Genre, Key, LibraryData, Signature, Song, VersionLabel, Voice, Year } from '../../types/song'
import { computed, ref, watch, type Ref } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import SongFilterBar from '../SongFilterBar.vue'
import { ENTITY_COLUMNS, type SongEntityProp } from '../songs/song-view-columns'
import { getSongSearchIndex, matchesSmartSongSearch, songMatchesComposerFilter, tokenizeSmartSearch } from '../../utils/song-search'
import MusicIcon from 'vue-material-design-icons/Music.vue'
import PaperclipIcon from 'vue-material-design-icons/Paperclip.vue'
import ChevronDownIcon from 'vue-material-design-icons/ChevronDown.vue'
import ChevronUpIcon from 'vue-material-design-icons/ChevronUp.vue'

const props = defineProps<{
	open: boolean
	filename: string
	libraryData: LibraryData | null
	isAttaching?: boolean
}>()

const emit = defineEmits<{
	'update:open': [value: boolean]
	selectSong: [songId: number]
}>()

const searchTitle = ref('')
const filtersExpanded = ref(false)
const withoutFiles = ref(false)

function toggleFilters() {
	filtersExpanded.value = !filtersExpanded.value
}

const selectedComposers = ref<Composer[]>([])
const selectedBooks = ref<Book[]>([])
const selectedWorks = ref<Work[]>([])
const selectedArtists = ref<Artist[]>([])
const selectedGenres = ref<Genre[]>([])
const selectedKeys = ref<Key[]>([])
const selectedTags = ref<Tag[]>([])
const selectedYears = ref<Year[]>([])
const selectedSignatures = ref<Signature[]>([])
const selectedVersionLabels = ref<VersionLabel[]>([])
const selectedVoices = ref<Voice[]>([])
const selectedArrangers = ref<Arranger[]>([])

const allSongs = computed<Song[]>(() => props.libraryData?.songs ?? [])
const composers = computed<Composer[]>(() => props.libraryData?.composers ?? [])
const books = computed<Book[]>(() => props.libraryData?.books ?? [])
const works = computed<Work[]>(() => props.libraryData?.works ?? [])
const artists = computed<Artist[]>(() => props.libraryData?.artists ?? [])
const genres = computed<Genre[]>(() => props.libraryData?.genres ?? [])
const keys = computed<Key[]>(() => props.libraryData?.keys ?? [])
const tags = computed<Tag[]>(() => props.libraryData?.tags ?? [])
const years = computed<Year[]>(() => props.libraryData?.years ?? [])
const signatures = computed<Signature[]>(() => props.libraryData?.signatures ?? [])
const versionLabels = computed<VersionLabel[]>(() => props.libraryData?.versionLabels ?? [])
const voices = computed<Voice[]>(() => props.libraryData?.voices ?? [])
const arrangers = computed<Arranger[]>(() => props.libraryData?.arrangers ?? [])

const selectedFiltersByProp: Record<SongEntityProp, Ref<FilterEntity[]>> = {
	composers: selectedComposers,
	books: selectedBooks,
	works: selectedWorks,
	artists: selectedArtists,
	genres: selectedGenres,
	keys: selectedKeys,
	tags: selectedTags,
	years: selectedYears,
	signatures: selectedSignatures,
	versionLabels: selectedVersionLabels,
	voices: selectedVoices,
	arrangers: selectedArrangers,
}

function clearFilters() {
	searchTitle.value = ''
	withoutFiles.value = false
	for (const col of ENTITY_COLUMNS) {
		selectedFiltersByProp[col.songProp].value = []
	}
}

const INITIAL_VISIBLE_SONGS = 50
const VISIBLE_SONGS_STEP = 50
const visibleLimit = ref(INITIAL_VISIBLE_SONGS)

function matchesCategory<T extends { id: number }>(songItems: T[] | undefined, selectedIds: ReadonlySet<number>): boolean {
	if (selectedIds.size === 0) return true
	const hasUnassignedSelected = selectedIds.has(-1)
	const isUnassigned = !songItems || songItems.length === 0
	if (hasUnassignedSelected && isUnassigned) return true
	if (songItems && songItems.some((item) => selectedIds.has(item.id))) return true
	return false
}

const filteredSongs = computed<Song[]>(() => {
	const searchTokens = tokenizeSmartSearch(searchTitle.value)
	const activeFilters = ENTITY_COLUMNS
		.map((col) => {
			const selected = selectedFiltersByProp[col.songProp].value
			return selected.length > 0
				? { entityType: col.entityType, getItems: col.getItems, ids: new Set(selected.map((item) => item.id)) }
				: null
		})
		.filter((entry): entry is { entityType: (typeof ENTITY_COLUMNS)[number]['entityType']; getItems: (song: Song) => FilterEntity[]; ids: Set<number> } => entry !== null)

	const searchIndex = searchTokens.length > 0
		? getSongSearchIndex(allSongs.value, {
			composers: composers.value,
			works: works.value,
			books: books.value,
		})
		: null
	const worksById = activeFilters.some((f) => f.entityType === 'composers') && works.value.length > 0
		? new Map(works.value.map((w) => [w.id, w]))
		: undefined

	return allSongs.value.filter((song) => {
		if (searchTokens.length > 0 && !matchesSmartSongSearch(song, searchTokens, searchIndex)) {
			return false
		}

		if (withoutFiles.value && (song.files?.length ?? 0) > 0) {
			return false
		}

		for (const filter of activeFilters) {
			if (filter.entityType === 'composers') {
				if (!songMatchesComposerFilter(song, filter.ids, -1, worksById)) {
					return false
				}
				continue
			}
			if (!matchesCategory(filter.getItems(song), filter.ids)) {
				return false
			}
		}

		return true
	})
})

watch(filteredSongs, () => {
	visibleLimit.value = INITIAL_VISIBLE_SONGS
})

watch(() => props.open, (isOpen) => {
	if (isOpen) {
		visibleLimit.value = INITIAL_VISIBLE_SONGS
	}
})

const visibleSongs = computed<Song[]>(() => filteredSongs.value.slice(0, visibleLimit.value))
const remainingSongCount = computed(() => Math.max(0, filteredSongs.value.length - visibleSongs.value.length))

function showMoreSongs() {
	visibleLimit.value += VISIBLE_SONGS_STEP
}

function getSongSubtext(song: Song): string {
	const parts: string[] = []
	if (song.composers?.length) {
		parts.push(song.composers.map((c) => c.name).join(', '))
	}
	if (song.keys?.length) {
		parts.push(t('sheetmusic', 'Key: {key}', { key: song.keys.map((k) => k.name).join(', ') }, { escape: false }))
	}
	if (song.books?.length) {
		parts.push(song.books.map((b) => b.title).join(', '))
	}
	return parts.join(' • ')
}
</script>

<template>
	<NcDialog
		v-if="open"
		:name="t('sheetmusic', 'Find Existing Song')"
		size="large"
		@closing="emit('update:open', false)"
		@close="emit('update:open', false)">
		<div :class="$style.dialogContent">
			<p :class="$style.introText">
				{{ t('sheetmusic', 'Search and select an existing song to link with "{filename}".', { filename }, { escape: false }) }}
			</p>

			<NcButton
				:class="$style.filterToggle"
				variant="secondary"
				:aria-expanded="filtersExpanded"
				aria-controls="select-song-filter-panel"
				@click="toggleFilters">
				<template #icon>
					<ChevronUpIcon v-if="filtersExpanded" :size="18" />
					<ChevronDownIcon v-else :size="18" />
				</template>
				{{ filtersExpanded ? t('sheetmusic', 'Hide filters') : t('sheetmusic', 'Show filters') }}
			</NcButton>

			<div
				id="select-song-filter-panel"
				:class="[$style.filterSection, !filtersExpanded && $style.filtersCollapsed]">
				<SongFilterBar
					:disable-shortcut="true"
					v-model:search-title="searchTitle"
					v-model:without-files="withoutFiles"
					v-model:selected-composers="selectedComposers"
					v-model:selected-books="selectedBooks"
					v-model:selected-works="selectedWorks"
					v-model:selected-artists="selectedArtists"
					v-model:selected-genres="selectedGenres"
					v-model:selected-keys="selectedKeys"
					v-model:selected-tags="selectedTags"
					v-model:selected-years="selectedYears"
					v-model:selected-signatures="selectedSignatures"
					v-model:selected-version-labels="selectedVersionLabels"
					v-model:selected-voices="selectedVoices"
					v-model:selected-arrangers="selectedArrangers"
					:composers="composers"
					:books="books"
					:works="works"
					:artists="artists"
					:genres="genres"
					:keys="keys"
					:tags="tags"
					:years="years"
					:signatures="signatures"
					:version-labels="versionLabels"
					:voices="voices"
					:arrangers="arrangers"
					@clear="clearFilters" />
			</div>

			<div :class="$style.resultsCount">
				{{ t('sheetmusic', '{count} song(s) found', { count: filteredSongs.length }, { escape: false }) }}
			</div>

			<div :class="$style.songListContainer">
				<div v-if="filteredSongs.length === 0" :class="$style.emptyState">
					<MusicIcon :size="40" />
					<p>{{ t('sheetmusic', 'No songs match the current search filters.') }}</p>
				</div>

				<ul v-else :class="$style.songList">
					<li v-for="song in visibleSongs" :key="song.id" :class="$style.songItem">
						<div :class="$style.songInfo">
							<span :class="$style.songTitle">{{ song.title }}</span>
							<span v-if="getSongSubtext(song)" :class="$style.songSubtext">{{ getSongSubtext(song) }}</span>
							<span :class="$style.fileBadge">
								<PaperclipIcon :size="14" />
								{{ t('sheetmusic', '{count} file(s)', { count: song.files?.length ?? 0 }, { escape: false }) }}
							</span>
						</div>

						<NcButton
							variant="primary"
							size="small"
							:disabled="isAttaching"
							@click="emit('selectSong', song.id)">
							{{ isAttaching ? t('sheetmusic', 'Linking…') : t('sheetmusic', 'Select & Attach') }}
						</NcButton>
					</li>
					<li v-if="remainingSongCount > 0" :class="$style.showMoreItem">
						<NcButton
							variant="secondary"
							size="small"
							data-test="select-song-show-more"
							@click="showMoreSongs">
							{{ t('sheetmusic', 'Show more ({count} remaining)', { count: remainingSongCount }, { escape: false }) }}
						</NcButton>
					</li>
				</ul>
			</div>
		</div>

		<template #actions>
			<NcButton @click="emit('update:open', false)">
				{{ t('sheetmusic', 'Cancel') }}
			</NcButton>
		</template>
	</NcDialog>
</template>

<style module>
.dialogContent {
	display: flex;
	flex-direction: column;
	gap: 16px;
	min-width: 500px;
	max-height: 70vh;
}

.introText {
	margin: 0;
	color: var(--color-text-maxcontrast);
	font-size: 0.95rem;
}

.filterSection {
	padding: 12px;
	background: var(--color-background-hover);
	border-radius: var(--border-radius-large, 8px);
}

.resultsCount {
	font-size: 0.85rem;
	color: var(--color-text-maxcontrast);
	font-weight: 500;
}

.songListContainer {
	max-height: 360px;
	overflow-y: auto;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 8px);
}

.emptyState {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	padding: 40px;
	gap: 12px;
	color: var(--color-text-maxcontrast);
}

.songList {
	margin: 0;
	padding: 0;
	list-style: none;
}

.songItem {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 12px 16px;
	border-bottom: 1px solid var(--color-border);
	gap: 16px;
}

.songItem:last-child {
	border-bottom: none;
}

.songItem:hover {
	background-color: var(--color-background-hover);
}

.songInfo {
	display: flex;
	flex-direction: column;
	gap: 4px;
	min-width: 0;
}

.songTitle {
	font-weight: 600;
	font-size: 1rem;
	color: var(--color-main-text);
}

.songSubtext {
	font-size: 0.85rem;
	color: var(--color-text-maxcontrast);
}

.fileBadge {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	font-size: 0.78rem;
	color: var(--color-text-maxcontrast);
}

.showMoreItem {
	display: flex;
	justify-content: center;
	padding: 12px 16px;
}

@media (max-width: 768px) {
	.dialogContent {
		width: 100%;
		min-width: 0;
		max-width: 100%;
		max-height: calc(100dvh - 140px);
		overflow-y: auto;
		gap: 12px;
		box-sizing: border-box;
	}

	.filterSection {
		min-width: 0;
		max-height: none;
		overflow: visible;
	}

	.filterToggle {
		display: inline-flex;
		align-self: flex-start;
	}

	.filtersCollapsed {
		display: none;
	}

	.resultsCount {
		flex: 0 0 auto;
	}

	.songListContainer {
		flex: 1 1 auto;
		min-width: 0;
		min-height: 120px;
		max-height: 30dvh;
		overflow: auto;
	}

	.songItem {
		align-items: flex-start;
		flex-wrap: wrap;
		gap: 8px;
		padding: 12px;
	}

	.songInfo {
		width: 100%;
		overflow-wrap: anywhere;
	}

	.songItem > :global(button) {
		width: 100%;
		justify-content: center;
	}
}

@media (min-width: 769px) {
	.filterToggle {
		display: none;
	}
}
</style>
