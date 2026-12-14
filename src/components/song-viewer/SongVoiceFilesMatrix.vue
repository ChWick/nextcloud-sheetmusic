<script setup lang="ts">
import { computed, ref } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import MusicClefTrebleIcon from 'vue-material-design-icons/MusicClefTreble.vue'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import ConfirmDeleteDialog from '../ConfirmDeleteDialog.vue'
import ViewportPopover from '../ViewportPopover.vue'
import SongAssignVoicesDialog from './SongAssignVoicesDialog.vue'
import SongFileAddActions from './SongFileAddActions.vue'
import SongMoveFileDialog from './SongMoveFileDialog.vue'
import SongVoiceFileRow from './SongVoiceFileRow.vue'
import { useSongFileMutations } from '../../composables/useSongFileMutations'
import type { LibraryData, Song, SongFile, Voice } from '../../types/song'
import { getFileName, isScorePlayableFile } from '../../utils/file'
import { naturalCompare } from '../../utils/string'
import { formatVoiceVariantBadge } from '../../utils/voice-variant'

const props = withDefaults(defineProps<{
	song: Song
	allSongs?: Song[]
	libraryId: number
	voices?: Voice[]
	activeVoiceId?: number | null
	selectedFileId?: string | number | null
	playingFileId?: string | number | null
	isPlaybackPlaying?: boolean
	canWrite?: boolean
}>(), {
	allSongs: () => [],
	voices: () => [],
	activeVoiceId: null,
	selectedFileId: null,
	playingFileId: null,
	isPlaybackPlaying: false,
	canWrite: true,
})

const emit = defineEmits<{
	'play-score': [file: SongFile, pageNum?: number]
	'practice-score': [file: SongFile]
	'play-audio': [file: SongFile]
	'preview-file': [file: SongFile]
	'select-file': [fileId: string]
	'modify-pdf': [fileId: number]
	'edit-bookmarks': [fileId: number]
	'merge-pdfs': []
	'open-versions': [fileId: number]
	'updated': [data: LibraryData]
	'voice-created': [voice: Voice]
}>()

const voiceDialogFileId = ref<number | null>(null)
const moveDialogFileId = ref<number | null>(null)
const localCreatedVoices = ref<Voice[]>([])
const openBookmarksMenuKey = ref<string | null>(null)
const emptyVoiceIds = ref<number[]>([])
const isAddVoiceMenuOpen = ref(false)
const addVoiceName = ref('')

const files = computed(() => props.song.files ?? [])
const scoreFilesCount = computed(() => files.value.filter((f) => isScorePlayableFile(f)).length)

const {
	isSaving,
	renamingFileId,
	renameDraft,
	renameExt,
	pendingDeleteFile,
	deleteError,
	createAndAddVoice,
	handleUploadFiles,
	handleAttachNextcloud,
	toggleVoiceOnFile,
	clearVoicesOnFile,
	handleCreateAndAssignVoice,
	handleDeleteFile,
	confirmDeleteFile,
	handleConvertImageToPdf,
	startRename,
	cancelRename,
	commitRename,
} = useSongFileMutations({
	getLibraryId: () => props.libraryId,
	getSong: () => props.song,
	files,
	emptyVoiceIds,
	localCreatedVoices,
	onUpdated: (data) => emit('updated', data),
	onVoiceCreated: (voice) => emit('voice-created', voice),
})

function openBookmarksPopover(key: string) {
	setTimeout(() => {
		openBookmarksMenuKey.value = key
	}, 0)
}

function openVoiceDialog(fileId: number) {
	voiceDialogFileId.value = Number(fileId)
}

function openMoveDialog(fileId: number) {
	moveDialogFileId.value = Number(fileId)
}

const catalogVoices = computed<Voice[]>(() => {
	const map = new Map<number, Voice>()
	for (const v of props.voices) {
		map.set(v.id, v)
	}
	for (const v of props.song.voices ?? []) {
		map.set(v.id, v)
	}
	for (const v of localCreatedVoices.value) {
		map.set(v.id, v)
	}
	return Array.from(map.values()).sort((a, b) => naturalCompare(a.name, b.name))
})

const voiceDialogFile = computed<SongFile | null>(() => {
	if (voiceDialogFileId.value === null) return null
	return files.value.find((f) => Number(f.id) === Number(voiceDialogFileId.value)) ?? null
})

const moveDialogFile = computed<SongFile | null>(() => {
	if (moveDialogFileId.value === null) return null
	return files.value.find((f) => Number(f.id) === Number(moveDialogFileId.value)) ?? null
})

interface VoiceGroup {
	key: string
	voiceId: number | null
	name: string
	isGlobal: boolean
	files: SongFile[]
}

const globalFiles = computed(() => files.value.filter((f) => !f.voiceIds || f.voiceIds.length === 0))

const voiceGroups = computed<VoiceGroup[]>(() => {
	const byVoice = new Map<number, SongFile[]>()
	for (const vid of emptyVoiceIds.value) {
		byVoice.set(vid, [])
	}
	for (const f of files.value) {
		for (const vid of f.voiceIds ?? []) {
			const bucket = byVoice.get(vid) ?? []
			bucket.push(f)
			byVoice.set(vid, bucket)
		}
	}

	const groups: VoiceGroup[] = []
	for (const [vid, vFiles] of byVoice.entries()) {
		const voice = catalogVoices.value.find((v) => v.id === vid) ?? { id: vid, name: `Voice #${vid}` }
		const variantBadge = formatVoiceVariantBadge(voice)
		groups.push({
			key: String(vid),
			voiceId: vid,
			name: variantBadge ? `${voice.name} (${variantBadge})` : voice.name,
			isGlobal: false,
			files: vFiles,
		})
	}

	groups.sort((a, b) => naturalCompare(a.name, b.name))

	if (globalFiles.value.length > 0 || props.canWrite) {
		groups.unshift({
			key: 'global',
			voiceId: null,
			name: t('sheetmusic', 'All Voices (Global)'),
			isGlobal: true,
			files: globalFiles.value,
		})
	}

	return groups
})

const availableVoicesToAdd = computed(() => {
	const existing = new Set(voiceGroups.value.map((vg) => vg.voiceId).filter((id): id is number => id !== null))
	return catalogVoices.value.filter((v) => !existing.has(v.id))
})

function addExistingVoiceToSong(voiceId: number) {
	if (!emptyVoiceIds.value.includes(voiceId)) {
		emptyVoiceIds.value = [...emptyVoiceIds.value, voiceId]
	}
	isAddVoiceMenuOpen.value = false
}

async function createAndAddVoiceToSong() {
	if (await createAndAddVoice(addVoiceName.value)) {
		addVoiceName.value = ''
		isAddVoiceMenuOpen.value = false
	}
}
</script>

<template>
	<div :class="$style.matrixRoot" data-test="song-voice-files-matrix">
		<div v-if="files.length === 0 && emptyVoiceIds.length === 0" :class="$style.emptyCard" data-test="song-no-files-notice">
			{{ t('sheetmusic', 'No files attached to this song.') }}
		</div>

		<!-- Voices & Parts Matrix -->
		<section v-if="voiceGroups.length > 0" :class="$style.cardSection" data-test="voices-parts-section">
			<div :class="$style.sectionTitleRow">
				<MusicClefTrebleIcon :size="18" />
				<span :class="$style.sectionTitle">{{ t('sheetmusic', 'Voices & Instrument Parts') }}</span>
				<div v-if="canWrite" :class="$style.matrixHeaderActions">
					<ViewportPopover
						v-model:open="isAddVoiceMenuOpen"
						:pane-class="$style.popoverPane"
						pane-test-id="add-voice-popover">
						<template #trigger="{ toggle }">
							<NcButton
								size="small"
								variant="secondary"
								:disabled="isSaving"
								data-test="hub-add-voice-button"
								@click="toggle">
								<template #icon><PlusIcon :size="18" /></template>
								{{ t('sheetmusic', 'Add Voice') }}
							</NcButton>
						</template>
						<div :class="$style.popoverSectionTitle">{{ t('sheetmusic', 'Add Voice to Song') }}</div>
						<button
							v-for="v in availableVoicesToAdd"
							:key="v.id"
							type="button"
							:class="$style.popoverOption"
							@click="addExistingVoiceToSong(v.id)">
							<span>{{ v.name }}</span>
						</button>
						<div :class="$style.newVoiceRow">
							<input
								v-model="addVoiceName"
								type="text"
								:placeholder="t('sheetmusic', 'New voice (e.g. Alto)…')"
								:class="$style.smallInput"
								@keydown.enter.prevent="createAndAddVoiceToSong">
							<button type="button" :class="$style.smallActionBtn" @click="createAndAddVoiceToSong">+</button>
						</div>
					</ViewportPopover>
				</div>
			</div>

			<div :class="$style.voiceGroupList">
				<div
					v-for="vg in voiceGroups"
					:key="vg.key"
					:class="$style.voiceGroupCard"
					:data-test="vg.isGlobal ? 'global-files-section' : `voice-group-${vg.key}`">
					<div :class="$style.voiceGroupHeader">
						<strong :class="$style.voiceGroupName">{{ vg.name }}</strong>
						<SongFileAddActions
							v-if="canWrite && vg.files.length > 0"
							compact
							multi-select
							:disabled="isSaving"
							:target-name="vg.name"
							@upload="handleUploadFiles($event, vg.voiceId)"
							@attach-nextcloud="handleAttachNextcloud($event, vg.voiceId)" />
					</div>

					<div v-if="vg.files.length === 0" :class="$style.emptyVoiceRow">
						<span :class="$style.emptyHint">{{ t('sheetmusic', 'No files yet.') }}</span>
						<SongFileAddActions
							v-if="canWrite"
							multi-select
							:disabled="isSaving"
							:target-name="vg.name"
							@upload="handleUploadFiles($event, vg.voiceId)"
							@attach-nextcloud="handleAttachNextcloud($event, vg.voiceId)" />
					</div>

					<div v-else :class="$style.fileList">
						<SongVoiceFileRow
							v-for="file in vg.files"
							:key="`${vg.key}-${file.id}`"
							:file="file"
							:group-key="vg.key"
							:library-id="libraryId"
							:bookmarks="song.bookmarks ?? []"
							:score-files-count="scoreFilesCount"
							:catalog-voices="catalogVoices"
							:selected="String(file.id) === String(selectedFileId)"
							:is-renaming="renamingFileId === file.id"
							:rename-draft="renameDraft"
							:rename-ext="renameExt"
							:is-playing-this-file="isPlaybackPlaying && String(playingFileId) === String(file.id)"
							:can-write="canWrite"
							:is-saving="isSaving"
							:is-bookmarks-open="openBookmarksMenuKey === `${vg.key}-${file.id}`"
							@select="emit('select-file', String(file.id))"
							@update:rename-draft="renameDraft = $event"
							@commit-rename="commitRename(file)"
							@cancel-rename="cancelRename"
							@play-score="emit('play-score', file, $event)"
							@practice-score="emit('practice-score', file)"
							@play-audio="emit('play-audio', file)"
							@preview-file="emit('preview-file', file)"
							@open-bookmarks="openBookmarksPopover(`${vg.key}-${file.id}`)"
							@update:bookmarks-open="openBookmarksMenuKey = $event ? `${vg.key}-${file.id}` : null"
							@modify-pdf="emit('modify-pdf', file.id)"
							@convert-image-to-pdf="handleConvertImageToPdf(file)"
							@assign-voices="openVoiceDialog(file.id)"
							@start-rename="startRename(file)"
							@move-file="openMoveDialog(file.id)"
							@delete-file="handleDeleteFile(file)"
							@edit-bookmarks="emit('edit-bookmarks', Number(file.id))" />
					</div>
				</div>
			</div>
		</section>

		<SongAssignVoicesDialog
			:file="voiceDialogFile"
			:voices="catalogVoices"
			:is-saving="isSaving"
			@close="voiceDialogFileId = null"
			@clear-voices="clearVoicesOnFile"
			@toggle-voice="toggleVoiceOnFile"
			@create-and-assign-voice="handleCreateAndAssignVoice" />

		<SongMoveFileDialog
			:file="moveDialogFile"
			:current-song="song"
			:all-songs="allSongs"
			:library-id="libraryId"
			@close="moveDialogFileId = null"
			@moved="emit('updated', $event)" />

		<ConfirmDeleteDialog
			:open="pendingDeleteFile !== null"
			:title="t('sheetmusic', 'Delete file')"
			:confirm-label="t('sheetmusic', 'Delete file')"
			:is-deleting="isSaving"
			:error="deleteError"
			@close="pendingDeleteFile = null; deleteError = ''"
			@confirm="confirmDeleteFile">
			<p v-if="pendingDeleteFile">
				{{ t('sheetmusic', 'Delete "{name}" from Nextcloud and this song?', { name: getFileName(pendingDeleteFile.path) }) }}
			</p>
		</ConfirmDeleteDialog>
	</div>
</template>

<style module>
.matrixRoot {
	display: flex;
	flex-direction: column;
	gap: 14px;
}

.matrixHeaderActions {
	margin-left: auto;
	display: flex;
	align-items: center;
	gap: 8px;
}

.emptyCard {
	padding: 18px;
	border: 1px dashed var(--color-border);
	border-radius: 10px;
	color: var(--color-text-maxcontrast);
	text-align: center;
}

.cardSection {
	display: flex;
	flex-direction: column;
	gap: 10px;
	padding: 14px;
	border: 1px solid var(--color-border);
	border-radius: 10px;
	background: var(--color-main-background);
}

.sectionTitleRow {
	display: flex;
	align-items: center;
	gap: 6px;
}

.sectionTitle {
	font-size: 0.85rem;
	font-weight: 700;
	text-transform: uppercase;
	letter-spacing: 0.04em;
	color: var(--color-text-maxcontrast);
}

.voiceGroupList {
	display: flex;
	flex-direction: column;
	gap: 10px;
}

.voiceGroupCard {
	padding: 10px 12px;
	border: 1px solid var(--color-border);
	border-radius: 8px;
	background: var(--color-background-hover);
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.voiceGroupHeader {
	display: flex;
	align-items: center;
	gap: 8px;
}

.voiceGroupName {
	font-size: 0.95rem;
}

.emptyVoiceRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	flex-wrap: wrap;
}

.emptyHint {
	font-size: 0.82rem;
	color: var(--color-text-maxcontrast);
}

.fileList {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.popoverPane {
	width: 240px;
	padding: 10px;
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.popoverSectionTitle {
	font-size: 0.74rem;
	font-weight: 700;
	text-transform: uppercase;
	color: var(--color-text-maxcontrast);
}

button[type='button'].popoverOption {
	width: 100%;
	min-height: 28px;
	margin: 0;
	padding: 4px 6px;
	display: flex;
	align-items: center;
	justify-content: space-between;
	border: none;
	border-radius: 4px;
	background: transparent;
	color: var(--color-main-text);
	font-size: 0.84rem;
	cursor: pointer;
}

button[type='button'].popoverOption:hover {
	background: var(--color-background-hover);
}

.newVoiceRow {
	display: flex;
	align-items: center;
	gap: 4px;
	margin-top: 2px;
}

.smallInput {
	flex: 1;
	min-width: 0;
	height: 28px;
	padding: 0 6px;
	border: 1px solid var(--color-border);
	border-radius: 5px;
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.8rem;
}

button[type='button'].smallActionBtn {
	min-height: 28px;
	margin: 0;
	padding: 0 8px;
	border: 1px solid var(--color-primary-element, #0082c9);
	border-radius: 5px;
	background: var(--color-primary-element, #0082c9);
	color: var(--color-primary-element-text, #ffffff);
	font-size: 0.78rem;
	font-weight: 600;
	cursor: pointer;
}
</style>
