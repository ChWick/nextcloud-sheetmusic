<script setup lang="ts">
import { computed, ref, watch, type Ref } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import { showError, showSuccess } from '@nextcloud/dialogs'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import ContentSaveOutlineIcon from 'vue-material-design-icons/ContentSaveOutline.vue'
import { apiPost } from '../../api/client'
import type {
	Arranger,
	Artist,
	Book,
	Collection,
	Composer,
	CustomGroup,
	Genre,
	Key,
	LibraryData,
	MidiCommand,
	Signature,
	Song,
	SourceType,
	Voice,
	Year,
} from '../../types/song'
import { describeRequestFailure } from '../../utils/api'
import { ENTITY_COLUMNS, type SongEntityProp } from '../songs/song-view-columns'
import SongVoiceFilesMatrix from '../song-viewer/SongVoiceFilesMatrix.vue'
import { buildResolvedBookNumbers, createEntityTag, createNamedTag, hydrateBookNumbers, matchSelected, resolveSongEntityIds } from './entity-utils'
import SongMetadataFields from './SongMetadataFields.vue'
import SongMidiCommandsEditor from './SongMidiCommandsEditor.vue'
import SongNotesBookmarksEditor, { type EditableBookmark, type EditableNote } from './SongNotesBookmarksEditor.vue'

type InspectorTab = 'info' | 'files' | 'notes' | 'midi'

const props = withDefaults(defineProps<{
	open: boolean
	song: Song | null
	allSongs?: Song[]
	libraryId: number
	composers?: Composer[]
	books?: Book[]
	collections?: Collection[]
	artists?: Artist[]
	genres?: Genre[]
	keys?: Key[]
	customGroups?: CustomGroup[]
	years?: Year[]
	signatures?: Signature[]
	sourceTypes?: SourceType[]
	voices?: Voice[]
	arrangers?: Arranger[]
	allSongs?: Song[]
	canWrite?: boolean
	initialTab?: InspectorTab
}>(), {
	allSongs: () => [],
	composers: () => [],
	books: () => [],
	collections: () => [],
	artists: () => [],
	genres: () => [],
	keys: () => [],
	customGroups: () => [],
	years: () => [],
	signatures: () => [],
	sourceTypes: () => [],
	voices: () => [],
	arrangers: () => [],
	allSongs: () => [],
	canWrite: true,
	initialTab: 'info',
})

const emit = defineEmits<{
	close: []
	updated: [data: LibraryData]
	saved: [data: LibraryData, songId?: number]
}>()

const activeTab = ref<InspectorTab>('info')
const isSaving = ref(false)
const errorMessage = ref('')

const title = ref('')
const selectedComposers = ref<any[]>([])
const selectedBooks = ref<any[]>([])
const selectedCollections = ref<any[]>([])
const selectedArtists = ref<any[]>([])
const selectedGenres = ref<any[]>([])
const selectedKeys = ref<any[]>([])
const selectedCustomGroups = ref<any[]>([])
const selectedYears = ref<any[]>([])
const selectedSignatures = ref<any[]>([])
const selectedSourceTypes = ref<any[]>([])
const selectedVoices = ref<any[]>([])
const selectedArrangers = ref<any[]>([])
const opus = ref('')
const catalogNumber = ref('')
const songNumber = ref('')
const bookNumbers = ref<Record<string, string>>({})
const stars = ref<number | null>(null)
const difficulty = ref<number | null>(null)
const duration = ref<number | null>(null)
const keywords = ref('')
const publisher = ref('')
const proId = ref('')
const medleyContents = ref('')
const custom = ref('')
const custom2 = ref('')
const tempo = ref(0)
const notes = ref<EditableNote[]>([])
const bookmarks = ref<EditableBookmark[]>([])
const midiCommands = ref<MidiCommand[]>([])

const selectedEntitiesByProp: Record<SongEntityProp, Ref<any[]>> = {
	composers: selectedComposers,
	books: selectedBooks,
	collections: selectedCollections,
	artists: selectedArtists,
	genres: selectedGenres,
	keys: selectedKeys,
	customGroups: selectedCustomGroups,
	years: selectedYears,
	signatures: selectedSignatures,
	sourceTypes: selectedSourceTypes,
	voices: selectedVoices,
	arrangers: selectedArrangers,
}

function hydrateFromSong(song: Song | null) {
	if (!song) return
	title.value = song.title ?? ''
	for (const col of ENTITY_COLUMNS) {
		selectedEntitiesByProp[col.songProp].value = matchSelected(
			(props[col.songProp] ?? []) as Array<{ id: number }>,
			song[col.songProp] as Array<{ id: number }> | undefined,
		)
	}
	opus.value = song.opus ?? ''
	catalogNumber.value = song.catalogNumber ?? ''
	songNumber.value = song.songNumber ?? ''
	bookNumbers.value = hydrateBookNumbers(song.books)
	stars.value = song.stars || null
	difficulty.value = song.difficulty || null
	duration.value = song.duration || null
	keywords.value = song.keywords ?? ''
	publisher.value = song.publisher ?? ''
	proId.value = song.proId ?? ''
	medleyContents.value = song.medleyContents ?? ''
	custom.value = song.custom ?? ''
	custom2.value = song.custom2 ?? ''
	tempo.value = song.tempos?.[0]?.tempo ?? 0
	notes.value = (song.notes ?? []).map((n) => ({ id: n.id, note: n.note, title: n.title ?? '' }))
	bookmarks.value = (song.bookmarks ?? []).map((b) => ({
		id: b.id,
		name: b.name,
		pageNum: b.pageNum,
		endPage: b.endPage ?? null,
		filePages: b.filePages ? { ...b.filePages } : undefined,
	}))
	midiCommands.value = (song.midiCommands ?? []).map((c) => ({ ...c }))
	errorMessage.value = ''
}

watch([() => props.open, () => props.song], ([open, song]) => {
	if (open) {
		activeTab.value = props.initialTab ?? 'info'
		if (song) {
			hydrateFromSong(song)
		}
	}
}, { immediate: true })

const createComposerTag = computed(() => createNamedTag(props.composers))
const createBookTag = computed(() => createEntityTag(props.books, (b) => b.title, (t) => ({ title: t })))
const createCollectionTag = computed(() => createNamedTag(props.collections))
const createArtistTag = computed(() => createNamedTag(props.artists))
const createGenreTag = computed(() => createNamedTag(props.genres))
const createKeyTag = computed(() => createNamedTag(props.keys))
const createCustomGroupTag = computed(() => createNamedTag(props.customGroups))
const createYearTag = computed(() => createNamedTag(props.years))
const createSignatureTag = computed(() => createNamedTag(props.signatures))
const createSourceTypeTag = computed(() => createNamedTag(props.sourceTypes))
const createVoiceTag = computed(() => createNamedTag(props.voices))
const createArrangerTag = computed(() => createNamedTag(props.arrangers))

async function saveInspector() {
	if (!props.song || isSaving.value || !props.canWrite) return
	if (!title.value.trim()) {
		errorMessage.value = t('sheetmusic', 'Song title cannot be empty.')
		return
	}
	errorMessage.value = ''
	isSaving.value = true
	try {
		const entityIds = await resolveSongEntityIds(
			ENTITY_COLUMNS.map((col) => ({
				idField: col.idField,
				endpoint: col.endpoint as any,
				labelField: col.nameKey,
				selected: selectedEntitiesByProp[col.songProp].value,
				options: (props[col.songProp] ?? []) as Array<{ id: number, name?: string, title?: string }>,
			})),
			async (endpoint, labelField, label) => {
				const response = await apiPost(endpoint, {
					libraryId: props.libraryId,
					[labelField]: label,
				})
				return response.data.ocs.data.id
			},
		)

		const resolvedBookNumbers = buildResolvedBookNumbers(
			selectedBooks.value,
			entityIds.bookIds,
			bookNumbers.value,
		)

		const payload = {
			libraryId: props.libraryId,
			title: title.value.trim(),
			...entityIds,
			bookNumbers: resolvedBookNumbers,
			opus: opus.value.trim(),
			catalogNumber: catalogNumber.value.trim(),
			songNumber: Object.values(resolvedBookNumbers)[0] ?? '',
			stars: Number(stars.value) > 0 ? Number(stars.value) : null,
			difficulty: Number(difficulty.value) > 0 ? Number(difficulty.value) : null,
			duration: Number(duration.value) > 0 ? Number(duration.value) : null,
			keywords: keywords.value.trim(),
			publisher: publisher.value.trim(),
			proId: proId.value.trim(),
			medleyContents: medleyContents.value.trim(),
			custom: custom.value.trim(),
			custom2: custom2.value.trim(),
			notes: notes.value.filter((n) => n.note.trim() !== '' || (n.title && n.title.trim() !== '')),
			tempos: Number(tempo.value) > 0 ? [Number(tempo.value)] : [],
			bookmarks: bookmarks.value.filter((b) => b.name.trim() !== ''),
			midiCommands: midiCommands.value,
		}
		const response = await apiPost('/api/songs/{id}', payload, { pathParams: { id: props.song.id } })
		const data = response.data.ocs.data as LibraryData
		showSuccess(t('sheetmusic', 'Song updated successfully.'))
		emit('updated', data)
		emit('saved', data, props.song.id)
		emit('close')
	} catch (err) {
		errorMessage.value = describeRequestFailure(err, t('sheetmusic', 'Failed to save song changes.'))
		showError(errorMessage.value)
	} finally {
		isSaving.value = false
	}
}
</script>

<template>
	<Teleport to="body">
		<div
			v-if="open && song"
			:class="$style.backdrop"
			data-test="song-inspector-drawer"
			@click.self="emit('close')">
			<aside
				:class="$style.drawer"
				role="dialog"
				aria-modal="true"
				:aria-label="song.title">
				<header :class="$style.header">
					<div :class="$style.titleWrap">
						<strong :class="$style.drawerTitle">{{ song.title }}</strong>
						<span :class="$style.drawerSub">{{ t('sheetmusic', 'Song Inspector') }}</span>
					</div>
					<div :class="$style.headerActions">
						<NcButton
							v-if="canWrite"
							size="small"
							variant="primary"
							:disabled="isSaving"
							data-test="inspector-save-btn"
							@click="saveInspector">
							<template #icon><ContentSaveOutlineIcon :size="16" /></template>
							{{ t('sheetmusic', 'Save') }}
						</NcButton>
						<button
							type="button"
							:class="$style.closeBtn"
							:aria-label="t('sheetmusic', 'Close')"
							@click="emit('close')">
							<CloseIcon :size="20" />
						</button>
					</div>
				</header>

				<nav :class="$style.tabs" role="tablist">
					<button
						type="button"
						role="tab"
						:aria-selected="activeTab === 'info'"
						:class="[$style.tabBtn, activeTab === 'info' && $style.tabBtnActive]"
						data-test="inspector-tab-info"
						@click="activeTab = 'info'">
						{{ t('sheetmusic', 'Info') }}
					</button>
					<button
						type="button"
						role="tab"
						:aria-selected="activeTab === 'files'"
						:class="[$style.tabBtn, activeTab === 'files' && $style.tabBtnActive]"
						data-test="inspector-tab-files"
						@click="activeTab = 'files'">
						{{ t('sheetmusic', 'Files & Voices') }}
					</button>
					<button
						type="button"
						role="tab"
						:aria-selected="activeTab === 'notes'"
						:class="[$style.tabBtn, activeTab === 'notes' && $style.tabBtnActive]"
						data-test="inspector-tab-notes"
						@click="activeTab = 'notes'">
						{{ t('sheetmusic', 'Bookmarks & Notes') }}
					</button>
					<button
						type="button"
						role="tab"
						:aria-selected="activeTab === 'midi'"
						:class="[$style.tabBtn, activeTab === 'midi' && $style.tabBtnActive]"
						data-test="inspector-tab-midi"
						@click="activeTab = 'midi'">
						{{ t('sheetmusic', 'MIDI') }}
					</button>
				</nav>

				<div :class="$style.body">
					<p v-if="errorMessage" :class="$style.error" role="alert">{{ errorMessage }}</p>

					<div v-if="activeTab === 'info'" :class="$style.infoTab">
						<NcTextField
							v-model="title"
							:label="t('sheetmusic', 'Song Title')"
							:disabled="!canWrite"
							required />
						<SongMetadataFields
							v-model:selected-composers="selectedComposers"
							v-model:selected-books="selectedBooks"
							v-model:selected-collections="selectedCollections"
							v-model:selected-artists="selectedArtists"
							v-model:selected-genres="selectedGenres"
							v-model:selected-keys="selectedKeys"
							v-model:selected-custom-groups="selectedCustomGroups"
							v-model:selected-years="selectedYears"
							v-model:selected-signatures="selectedSignatures"
							v-model:selected-source-types="selectedSourceTypes"
							v-model:selected-voices="selectedVoices"
							v-model:selected-arrangers="selectedArrangers"
							v-model:opus="opus"
							v-model:catalog-number="catalogNumber"
							v-model:song-number="songNumber"
							v-model:book-numbers="bookNumbers"
							v-model:stars="stars"
							v-model:difficulty="difficulty"
							v-model:duration="duration"
							v-model:keywords="keywords"
							v-model:publisher="publisher"
							v-model:pro-id="proId"
							v-model:medley-contents="medleyContents"
							v-model:custom="custom"
							v-model:custom2="custom2"
							v-model:tempo="tempo"
							:composers="composers"
							:books="books"
							:collections="collections"
							:artists="artists"
							:genres="genres"
							:keys="keys"
							:custom-groups="customGroups"
							:years="years"
							:signatures="signatures"
							:source-types="sourceTypes"
							:voices="voices"
							:arrangers="arrangers"
							:create-composer-tag="createComposerTag"
							:create-book-tag="createBookTag"
							:create-collection-tag="createCollectionTag"
							:create-artist-tag="createArtistTag"
							:create-genre-tag="createGenreTag"
							:create-key-tag="createKeyTag"
							:create-custom-group-tag="createCustomGroupTag"
							:create-year-tag="createYearTag"
							:create-signature-tag="createSignatureTag"
							:create-source-type-tag="createSourceTypeTag"
							:create-voice-tag="createVoiceTag"
							:create-arranger-tag="createArrangerTag" />
					</div>

					<SongVoiceFilesMatrix
						v-else-if="activeTab === 'files'"
						:song="song"
						:all-songs="allSongs"
						:library-id="libraryId"
						:voices="voices"
						:can-write="canWrite"
						@updated="emit('updated', $event)" />

					<SongNotesBookmarksEditor
						v-else-if="activeTab === 'notes'"
						:notes="notes"
						:bookmarks="bookmarks"
						:score-files="song.files ?? []"
						:voices="voices"
						@update:notes="notes = $event"
						@update:bookmarks="bookmarks = $event" />

					<SongMidiCommandsEditor
						v-else
						:model-value="midiCommands"
						:voices="voices"
						:files="song.files ?? []"
						@update:model-value="midiCommands = $event" />
				</div>
			</aside>
		</div>
	</Teleport>
</template>

<style module>
.backdrop {
	position: fixed;
	inset: 0;
	z-index: 100025;
	background: rgba(0, 0, 0, 0.45);
	display: flex;
	justify-content: flex-end;
}

.drawer {
	width: min(560px, 92vw);
	max-width: 100vw;
	height: 100%;
	background: var(--color-main-background);
	color: var(--color-main-text);
	display: flex;
	flex-direction: column;
	box-shadow: -6px 0 28px rgba(0, 0, 0, 0.28);
}

.header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	padding: 12px 16px;
	border-bottom: 1px solid var(--color-border);
	flex-shrink: 0;
}

.titleWrap {
	display: flex;
	flex-direction: column;
	min-width: 0;
}

.drawerTitle {
	font-size: 1.02rem;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.drawerSub {
	font-size: 0.76rem;
	color: var(--color-text-maxcontrast);
}

.headerActions {
	display: flex;
	align-items: center;
	gap: 8px;
	flex-shrink: 0;
}

button[type='button'].closeBtn {
	width: 34px;
	height: 34px;
	margin: 0;
	padding: 0;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	border: none;
	border-radius: 999px;
	background: transparent;
	color: var(--color-main-text);
	cursor: pointer;
}

button[type='button'].closeBtn:hover {
	background: var(--color-background-hover);
}

.tabs {
	display: flex;
	gap: 4px;
	padding: 8px 14px;
	border-bottom: 1px solid var(--color-border);
	background: var(--color-background-hover);
	overflow-x: auto;
	flex-shrink: 0;
}

button[type='button'].tabBtn {
	min-height: 30px;
	margin: 0;
	padding: 4px 11px;
	border: 1px solid var(--color-border);
	border-radius: 999px;
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.82rem;
	font-weight: 500;
	white-space: nowrap;
	cursor: pointer;
}

button[type='button'].tabBtnActive {
	background: var(--color-primary-element, #0082c9);
	border-color: var(--color-primary-element, #0082c9);
	color: var(--color-primary-element-text, #ffffff);
	font-weight: 600;
}

.body {
	flex: 1;
	min-height: 0;
	overflow-y: auto;
	padding: 16px;
}

.infoTab {
	display: flex;
	flex-direction: column;
	gap: 14px;
}

.error {
	color: var(--color-error-text);
	margin: 0 0 10px;
}

@media (max-width: 640px) {
	.drawer {
		width: 100vw;
	}
}
</style>
