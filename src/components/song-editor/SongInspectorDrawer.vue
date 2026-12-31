<script setup lang="ts">
import { computed, ref, watch } from 'vue'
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
	Work,
	Composer,
	Tag,
	Genre,
	Key,
	LibraryData,
	Signature,
	Song,
	VersionLabel,
	Voice,
	Year,
} from '../../types/song'
import { describeRequestFailure } from '../../utils/api'
import SongVoiceFilesMatrix from '../song-viewer/SongVoiceFilesMatrix.vue'
import SongMetadataFields from './SongMetadataFields.vue'
import SongMidiCommandsEditor from './SongMidiCommandsEditor.vue'
import SongNotesBookmarksEditor from './SongNotesBookmarksEditor.vue'
import { useSongFormState } from './useSongFormState'
import { getBookNumberKey, getWorkNumberKey } from './entity-utils'
import BookDetailsSidebar from '../entities/BookDetailsSidebar.vue'
import ConvertEntityDialog from '../entities/ConvertEntityDialog.vue'
import WorkDetailsSidebar from '../entities/WorkDetailsSidebar.vue'
import { useSongEditorEntityDialogs } from '../../composables/useEntityMetaMutations'
import { useRouter } from 'vue-router'

type InspectorTab = 'info' | 'files' | 'notes' | 'midi'

const props = withDefaults(defineProps<{
	open: boolean
	song: Song | null
	allSongs?: Song[]
	libraryId: number
	composers?: Composer[]
	books?: Book[]
	works?: Work[]
	artists?: Artist[]
	genres?: Genre[]
	keys?: Key[]
	tags?: Tag[]
	years?: Year[]
	signatures?: Signature[]
	versionLabels?: VersionLabel[]
	voices?: Voice[]
	arrangers?: Arranger[]
	canWrite?: boolean
	initialTab?: InspectorTab
}>(), {
	allSongs: () => [],
	composers: () => [],
	books: () => [],
	works: () => [],
	artists: () => [],
	genres: () => [],
	keys: () => [],
	tags: () => [],
	years: () => [],
	signatures: () => [],
	versionLabels: () => [],
	voices: () => [],
	arrangers: () => [],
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
const filesCount = computed(() => props.song?.files?.length ?? 0)
const notesCount = computed(() => notes.value.length + bookmarks.value.length)
const midiCount = computed(() => midiCommands.value.length)

const {
	title,
	selectedComposers,
	selectedBooks,
	selectedWorks,
	selectedArtists,
	selectedGenres,
	selectedKeys,
	selectedTags,
	selectedYears,
	selectedSignatures,
	selectedVersionLabels,
	selectedArrangers,
	opus,
	catalogNumber,
	bookNumbers,
	workNumbers,
	stars,
	difficulty,
	duration,
	keywords,
	publisher,
	proId,
	medleyContents,
	custom,
	custom2,
	tempo,
	notes,
	bookmarks,
	midiCommands,
	createComposerTag,
	createBookTag,
	createWorkTag,
	createArtistTag,
	createGenreTag,
	createTagOption,
	createYearTag,
	createVersionLabelTag,
	createArrangerTag,
	hydrateFromSong,
	resolveEntityIds,
	assembleSavePayload,
} = useSongFormState({
	getLibraryId: () => props.libraryId,
	getCatalogs: () => ({
		composers: props.composers,
		books: props.books,
		works: props.works,
		artists: props.artists,
		genres: props.genres,
		keys: props.keys,
		tags: props.tags,
		years: props.years,
		signatures: props.signatures,
		versionLabels: props.versionLabels,
		voices: props.voices,
		arrangers: props.arrangers,
	}),
})

watch([() => props.open, () => props.song], ([open, song], prev) => {
	if (!open) return
	const prevOpen = prev?.[0] ?? false
	const prevSong = prev?.[1] ?? null
	const justOpened = !prevOpen
	const switchedSong = song?.id !== prevSong?.id
	if (justOpened) {
		activeTab.value = props.initialTab ?? 'info'
	}
	if (song && (justOpened || switchedSong)) {
		hydrateFromSong(song)
		errorMessage.value = ''
	}
}, { immediate: true })

const {
	editingWork,
	isSavingWork,
	editingBook,
	isSavingBook,
	convertingTarget,
	convertingSongCount,
	convertingBookConflicts,
	convertingSuggestedComposers,
	isConvertingEntity,
	convertEntityError,
	openWorkEditor,
	openBookEditor,
	handleSaveWork,
	handleSaveBook,
	openConvertCurrentWork,
	openConvertCurrentBook,
	closeConvertDialog,
	handleConvertEntity,
} = useSongEditorEntityDialogs({
	getLibraryId: () => props.libraryId,
	getComposers: () => props.composers,
	getAllSongs: () => props.allSongs,
	getCurrentSongId: () => props.song?.id ?? null,
	selectedComposers,
	selectedWorks,
	selectedBooks,
	workNumbers,
	bookNumbers,
	opus,
	catalogNumber,
	publisher,
	onLibraryUpdated: (data) => emit('updated', data),
})

const activeWorkKey = computed(() => (editingWork.value ? getWorkNumberKey(editingWork.value) : ''))
const activeBookKey = computed(() => (editingBook.value ? getBookNumberKey(editingBook.value) : ''))

const router = useRouter()

function openConflictingSongFromInspector(songId: number) {
	closeConvertDialog()
	editingBook.value = null
	emit('close')
	router?.push({
		name: 'LibraryView',
		params: { library: props.libraryId, view: 'songs' },
		query: { song: String(songId) },
	})
}

async function saveInspector() {
	if (!props.song || isSaving.value || !props.canWrite) return
	if (!title.value.trim()) {
		errorMessage.value = t('sheetmusic', 'Song title cannot be empty.')
		return
	}
	errorMessage.value = ''
	isSaving.value = true
	try {
		const entityIds = await resolveEntityIds()
		const { payload } = assembleSavePayload(entityIds)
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
							variant="primary"
							:disabled="isSaving"
							data-test="inspector-save-btn"
							@click="saveInspector">
							<template #icon><ContentSaveOutlineIcon :size="20" /></template>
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
						<span>{{ t('sheetmusic', 'Files & Voices') }}</span>
						<span v-if="filesCount > 0" :class="$style.tabCountBadge">{{ filesCount }}</span>
					</button>
					<button
						type="button"
						role="tab"
						:aria-selected="activeTab === 'notes'"
						:class="[$style.tabBtn, activeTab === 'notes' && $style.tabBtnActive]"
						data-test="inspector-tab-notes"
						@click="activeTab = 'notes'">
						<span>{{ t('sheetmusic', 'Bookmarks & Notes') }}</span>
						<span v-if="notesCount > 0" :class="$style.tabCountBadge">{{ notesCount }}</span>
					</button>
					<button
						type="button"
						role="tab"
						:aria-selected="activeTab === 'midi'"
						:class="[$style.tabBtn, activeTab === 'midi' && $style.tabBtnActive]"
						data-test="inspector-tab-midi"
						@click="activeTab = 'midi'">
						<span>{{ t('sheetmusic', 'MIDI') }}</span>
						<span v-if="midiCount > 0" :class="$style.tabCountBadge">{{ midiCount }}</span>
					</button>
				</nav>

				<div :class="$style.body">
					<p v-if="errorMessage" :class="$style.error" role="alert">{{ errorMessage }}</p>

					<div v-if="activeTab === 'info'" :class="$style.infoTab">
						<SongMetadataFields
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
							v-model:selected-arrangers="selectedArrangers"
							v-model:opus="opus"
							v-model:catalog-number="catalogNumber"
							v-model:book-numbers="bookNumbers"
							v-model:work-numbers="workNumbers"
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
							:works="works"
							:artists="artists"
							:genres="genres"
							:keys="keys"
							:tags="tags"
							:years="years"
							:signatures="signatures"
							:version-labels="versionLabels"
							:arrangers="arrangers"
							:create-composer-tag="createComposerTag"
							:create-book-tag="createBookTag"
							:create-work-tag="createWorkTag"
							:create-artist-tag="createArtistTag"
							:create-genre-tag="createGenreTag"
							:create-tag-option="createTagOption"
							:create-year-tag="createYearTag"
							:create-version-label-tag="createVersionLabelTag"
							:create-arranger-tag="createArrangerTag"
							:can-edit-entities="canWrite"
							:active-work-key="activeWorkKey"
							:active-book-key="activeBookKey"
							@edit-work="openWorkEditor"
							@edit-book="openBookEditor">
							<template #title>
								<NcTextField
									v-model="title"
									:label="t('sheetmusic', 'Song Title')"
									:disabled="!canWrite"
									required />
							</template>
						</SongMetadataFields>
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

		<WorkDetailsSidebar
			:open="Boolean(editingWork)"
			:work="editingWork"
			:composers="composers"
			:suggested-composers="selectedComposers"
			:suggested-opus="opus"
			:suggested-catalog-number="catalogNumber"
			:all-songs="allSongs"
			:current-song-id="song?.id ?? null"
			:is-saving="isSavingWork"
			:can-convert="canWrite"
			@close="editingWork = null"
			@save="handleSaveWork"
			@convert="openConvertCurrentWork" />

		<BookDetailsSidebar
			:open="Boolean(editingBook)"
			:book="editingBook"
			:suggested-publisher="publisher"
			:all-songs="allSongs"
			:current-song-id="song?.id ?? null"
			:is-saving="isSavingBook"
			:can-convert="canWrite"
			:current-song-has-work="selectedWorks.length > 0"
			@close="editingBook = null"
			@save="handleSaveBook"
			@convert="openConvertCurrentBook" />

		<ConvertEntityDialog
			v-if="convertingTarget"
			:open="Boolean(convertingTarget)"
			:entity="convertingTarget.entity"
			:source-type="convertingTarget.sourceType"
			:song-count="convertingSongCount"
			:composers="composers"
			:suggested-composers="convertingSuggestedComposers"
			:conflicting-songs="convertingBookConflicts"
			:is-converting="isConvertingEntity"
			:error="convertEntityError"
			@close="closeConvertDialog"
			@confirm="handleConvertEntity"
			@open-song="openConflictingSongFromInspector" />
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
	display: inline-flex;
	align-items: center;
	gap: 6px;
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
	background: var(--color-primary-element);
	border-color: var(--color-primary-element);
	color: var(--color-primary-element-text);
	font-weight: 600;
}

.tabCountBadge {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	min-width: 18px;
	height: 18px;
	padding: 0 5px;
	border-radius: var(--border-radius-pill, 999px);
	background-color: var(--color-background-dark);
	color: var(--color-text-maxcontrast);
	font-size: 0.72rem;
	font-weight: 600;
}

button[type='button'].tabBtnActive .tabCountBadge {
	background-color: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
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
