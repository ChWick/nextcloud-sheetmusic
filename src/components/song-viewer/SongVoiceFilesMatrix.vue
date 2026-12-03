<script setup lang="ts">
import { computed, ref, type Component } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import { showError, showSuccess } from '@nextcloud/dialogs'
import NcActionButton from '@nextcloud/vue/components/NcActionButton'
import NcActionCaption from '@nextcloud/vue/components/NcActionCaption'
import NcActions from '@nextcloud/vue/components/NcActions'
import NcActionSeparator from '@nextcloud/vue/components/NcActionSeparator'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import ArrowRightBoldBoxOutlineIcon from 'vue-material-design-icons/ArrowRightBoldBoxOutline.vue'
import BookmarkOutlineIcon from 'vue-material-design-icons/BookmarkOutline.vue'
import CheckIcon from 'vue-material-design-icons/Check.vue'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import DeleteOutlineIcon from 'vue-material-design-icons/DeleteOutline.vue'
import DownloadIcon from 'vue-material-design-icons/Download.vue'
import EyeOutlineIcon from 'vue-material-design-icons/EyeOutline.vue'
import FileDocumentEditOutlineIcon from 'vue-material-design-icons/FileDocumentEditOutline.vue'
import FileDocumentOutlineIcon from 'vue-material-design-icons/FileDocumentOutline.vue'
import FileExcelBoxIcon from 'vue-material-design-icons/FileExcelBox.vue'
import FileImageOutlineIcon from 'vue-material-design-icons/FileImageOutline.vue'
import FileMusicOutlineIcon from 'vue-material-design-icons/FileMusicOutline.vue'
import FileOutlineIcon from 'vue-material-design-icons/FileOutline.vue'
import FilePdfBoxIcon from 'vue-material-design-icons/FilePdfBox.vue'
import FileWordBoxIcon from 'vue-material-design-icons/FileWordBox.vue'
import HistoryIcon from 'vue-material-design-icons/History.vue'
import MusicClefTrebleIcon from 'vue-material-design-icons/MusicClefTreble.vue'
import PauseIcon from 'vue-material-design-icons/Pause.vue'
import PencilOutlineIcon from 'vue-material-design-icons/PencilOutline.vue'
import PianoIcon from 'vue-material-design-icons/Piano.vue'
import PlayIcon from 'vue-material-design-icons/Play.vue'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import SchoolOutlineIcon from 'vue-material-design-icons/SchoolOutline.vue'
import ConfirmDeleteDialog from '../ConfirmDeleteDialog.vue'
import ViewportPopover from '../ViewportPopover.vue'
import SongFileAddActions from './SongFileAddActions.vue'
import { apiPost } from '../../api/client'
import { reassignSongFile, updateSongFileMeta, uploadSongFile } from '../../api/songFiles'
import { formatFileVoicesLabel } from '../../composables/useActiveVoicePreference'
import type { AudioRole, FileCategory, LibraryData, Song, SongFile, Voice } from '../../types/song'
import { describeRequestFailure } from '../../utils/api'
import { formatBookmarkPageBadge, resolveBookmarkForFile } from '../../utils/bookmarks'
import { fetchCachedBinaryFile } from '../../utils/file-binary'
import { getFileVersionToken, getVersionedFileUrl } from '../../utils/file-version'
import { convertImageBytesToPdf } from '../../utils/image-to-pdf'
import {
	getFileName,
	getPdfFiles,
	getSourceFormatLabel,
	isImageFile,
	inferFileCategory,
	isMidiFile,
	isPdfFile,
	isPlaybackFile,
	isScorePlayableFile,
	openFileExternally,
} from '../../utils/file'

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

const isSaving = ref(false)
const renamingFileId = ref<number | null>(null)
const renameDraft = ref('')
const renameExt = ref('')

const voiceDialogFileId = ref<number | null>(null)
const localCreatedVoices = ref<Voice[]>([])
const openBookmarksMenuKey = ref<string | null>(null)
const newVoiceName = ref('')
const openMoveMenuFileId = ref<number | null>(null)
const moveTargetSongId = ref<string>('')
const splitNewSongTitle = ref('')
const emptyVoiceIds = ref<number[]>([])
const isAddVoiceMenuOpen = ref(false)
const addVoiceName = ref('')

function openBookmarksPopover(key: string) {
	setTimeout(() => {
		openBookmarksMenuKey.value = key
	}, 0)
}

function openVoiceDialog(fileId: number) {
	voiceDialogFileId.value = Number(fileId)
}

function openMovePopover(fileId: number) {
	setTimeout(() => {
		openMoveMenuFileId.value = Number(fileId)
	}, 0)
}

const files = computed(() => props.song.files ?? [])
const pdfFiles = computed(() => getPdfFiles(files.value))
const scoreFilesCount = computed(() => files.value.filter((f) => isScorePlayableFile(f)).length)

function getFileTypeIcon(path: string): Component {
	const lower = path.toLowerCase()
	if (isPdfFile(path)) return FilePdfBoxIcon
	if (isMidiFile(path)) return PianoIcon
	if (/\.(mp3|wav|flac|ogg|m4a|aac|opus)$/i.test(lower)) return FileMusicOutlineIcon
	if (/\.(png|jpe?g|webp|gif|svg|bmp|tiff?)$/i.test(lower)) return FileImageOutlineIcon
	if (/\.docx?$/i.test(lower)) return FileWordBoxIcon
	if (/\.xlsx?$/i.test(lower)) return FileExcelBoxIcon
	if (/\.(txt|md|cho|chopro|crd|pro|abc|xml|musicxml|mxl)$/i.test(lower)) return FileDocumentOutlineIcon
	return FileOutlineIcon
}

function getResolvedBookmarksForFile(file: SongFile) {
	return (props.song.bookmarks ?? []).map((bm) => ({
		bookmark: bm,
		resolved: resolveBookmarkForFile(bm, file.id, scoreFilesCount.value),
	}))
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
	return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name))
})

const voiceDialogFile = computed<SongFile | null>(() => {
	if (voiceDialogFileId.value === null) return null
	return files.value.find((f) => Number(f.id) === Number(voiceDialogFileId.value)) ?? null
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
		groups.push({
			key: String(vid),
			voiceId: vid,
			name: voice.name,
			isGlobal: false,
			files: vFiles,
		})
	}

	groups.sort((a, b) => a.name.localeCompare(b.name))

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
	const name = addVoiceName.value.trim()
	if (!name || props.libraryId <= 0) return
	isSaving.value = true
	try {
		const created = await (apiPost as any)('/api/voices', {
			libraryId: props.libraryId,
			name,
		}) as Voice
		addVoiceName.value = ''
		if (created?.id) {
			localCreatedVoices.value = [...localCreatedVoices.value, created]
		}
		emit('voice-created', created)
		if (created?.id && !emptyVoiceIds.value.includes(created.id)) {
			emptyVoiceIds.value = [...emptyVoiceIds.value, created.id]
		}
		isAddVoiceMenuOpen.value = false
	} catch (err) {
		showError(describeRequestFailure(err, t('sheetmusic', 'Failed to create voice.')))
	} finally {
		isSaving.value = false
	}
}

const otherSongs = computed(() => props.allSongs.filter((s) => s.id !== props.song.id))

async function handleUploadFiles(picked: File[], targetVoice: number | null = null) {
	if (picked.length === 0 || props.libraryId <= 0) return

	isSaving.value = true
	try {
		let latestData: LibraryData | null = null
		for (const f of picked) {
			const res = await uploadSongFile(
				props.libraryId,
				props.song.id,
				f,
				targetVoice ? { voiceIds: [targetVoice] } : undefined,
			)
			latestData = ((res as any)?.data?.ocs?.data ?? res) as LibraryData
		}
		if (targetVoice) {
			emptyVoiceIds.value = emptyVoiceIds.value.filter((id) => id !== targetVoice)
		}
		if (latestData) {
			emit('updated', latestData)
		}
	} catch (err) {
		showError(describeRequestFailure(err, t('sheetmusic', 'Failed to upload file.')))
	} finally {
		isSaving.value = false
	}
}

async function handleAttachNextcloud(
	payload: { path: string; name: string; action: 'copy' | 'move' },
	targetVoice: number | null = null,
) {
	if (props.libraryId <= 0) return
	const existingIds = new Set(files.value.map((f) => Number(f.id)))
	isSaving.value = true
	try {
		const res = await apiPost('/api/songs/{id}/file/attach', {
			libraryId: props.libraryId,
			sourcePath: payload.path,
			action: payload.action,
		}, {
			pathParams: { id: props.song.id },
		})
		let latestData = ((res as any)?.data?.ocs?.data ?? res) as LibraryData
		if (targetVoice && latestData?.songs) {
			const updatedSong = latestData.songs.find((s) => s.id === props.song.id)
			const addedFile = updatedSong?.files?.find((f) => !existingIds.has(Number(f.id)))
			if (addedFile) {
				latestData = await updateSongFileMeta(props.libraryId, props.song.id, addedFile.id, {
					voiceIds: [targetVoice],
				})
			}
			emptyVoiceIds.value = emptyVoiceIds.value.filter((id) => id !== targetVoice)
		}
		if (latestData) {
			emit('updated', latestData)
		}
	} catch (err) {
		showError(describeRequestFailure(err, t('sheetmusic', 'Failed to attach file from Nextcloud.')))
	} finally {
		isSaving.value = false
	}
}

async function toggleVoiceOnFile(file: SongFile, voiceId: number) {
	if (props.libraryId <= 0) return
	const current = new Set(file.voiceIds ?? [])
	if (current.has(voiceId)) {
		current.delete(voiceId)
	} else {
		current.add(voiceId)
	}
	isSaving.value = true
	try {
		const data = await updateSongFileMeta(props.libraryId, props.song.id, file.id, {
			voiceIds: Array.from(current),
		})
		emit('updated', data)
	} catch (err) {
		showError(describeRequestFailure(err, t('sheetmusic', 'Failed to update file voices.')))
	} finally {
		isSaving.value = false
	}
}

async function clearVoicesOnFile(file: SongFile) {
	if (props.libraryId <= 0 || !file.voiceIds?.length) return
	isSaving.value = true
	try {
		const data = await updateSongFileMeta(props.libraryId, props.song.id, file.id, {
			voiceIds: [],
		})
		emit('updated', data)
	} catch (err) {
		showError(describeRequestFailure(err, t('sheetmusic', 'Failed to clear file voices.')))
	} finally {
		isSaving.value = false
	}
}

async function handleCreateAndAssignVoice(file: SongFile) {
	const name = newVoiceName.value.trim()
	if (!name || props.libraryId <= 0) return
	isSaving.value = true
	try {
		const created = await (apiPost as any)('/api/voices', {
			libraryId: props.libraryId,
			name,
		}) as Voice
		newVoiceName.value = ''
		if (created?.id) {
			localCreatedVoices.value = [...localCreatedVoices.value, created]
		}
		emit('voice-created', created)
		if (created?.id) {
			const nextIds = Array.from(new Set([...(file.voiceIds ?? []), created.id]))
			const data = await updateSongFileMeta(props.libraryId, props.song.id, file.id, {
				voiceIds: nextIds,
			})
			emit('updated', data)
		}
	} catch (err) {
		showError(describeRequestFailure(err, t('sheetmusic', 'Failed to create voice.')))
	} finally {
		isSaving.value = false
	}
}

const pendingDeleteFile = ref<SongFile | null>(null)
const deleteError = ref('')

function handleDeleteFile(file: SongFile) {
	if (props.libraryId <= 0) return
	deleteError.value = ''
	pendingDeleteFile.value = file
}

async function confirmDeleteFile() {
	const file = pendingDeleteFile.value
	if (!file || props.libraryId <= 0) return
	isSaving.value = true
	deleteError.value = ''
	try {
		const res = await apiPost('/api/songs/{id}/file/{fileId}/delete', {
			libraryId: props.libraryId,
		}, {
			pathParams: { id: props.song.id, fileId: file.id },
		})
		const data = ((res as any)?.data?.ocs?.data ?? res) as LibraryData
		pendingDeleteFile.value = null
		if (data) {
			emit('updated', data)
		}
	} catch (err) {
		const msg = describeRequestFailure(err, t('sheetmusic', 'Failed to delete file.'))
		deleteError.value = msg
		showError(msg)
	} finally {
		isSaving.value = false
	}
}

async function handleConvertImageToPdf(file: SongFile) {
	if (props.libraryId <= 0 || isSaving.value) return
	isSaving.value = true
	try {
		const url = getVersionedFileUrl(file.path, getFileVersionToken(file, props.song))
		const bytes = await fetchCachedBinaryFile(url)
		const pdfFile = await convertImageBytesToPdf(bytes, getFileName(file.path))
		const res = await uploadSongFile(
			props.libraryId,
			props.song.id,
			pdfFile,
			file.voiceIds && file.voiceIds.length > 0 ? { voiceIds: file.voiceIds } : undefined,
		)
		const data = ((res as any)?.data?.ocs?.data ?? res) as LibraryData
		if (data) {
			emit('updated', data)
		}
		showSuccess(t('sheetmusic', 'Converted "{name}" to PDF.', { name: getFileName(file.path) }))
	} catch (err) {
		showError(describeRequestFailure(err, t('sheetmusic', 'Failed to convert image to PDF.')))
	} finally {
		isSaving.value = false
	}
}

async function handleCategoryChange(file: SongFile, category: FileCategory) {
	if (props.libraryId <= 0) return
	isSaving.value = true
	try {
		const data = await updateSongFileMeta(props.libraryId, props.song.id, file.id, { category })
		emit('updated', data)
	} catch (err) {
		showError(describeRequestFailure(err, t('sheetmusic', 'Failed to update file category.')))
	} finally {
		isSaving.value = false
	}
}

async function handleAudioRoleChange(file: SongFile, roleValue: string) {
	if (props.libraryId <= 0) return
	const audioRole = (roleValue || null) as AudioRole | null
	isSaving.value = true
	try {
		const data = await updateSongFileMeta(props.libraryId, props.song.id, file.id, { audioRole })
		emit('updated', data)
	} catch (err) {
		showError(describeRequestFailure(err, t('sheetmusic', 'Failed to update audio role.')))
	} finally {
		isSaving.value = false
	}
}

function splitFilename(filename: string): { base: string; ext: string } {
	const dotIdx = filename.lastIndexOf('.')
	if (dotIdx <= 0) {
		return { base: filename, ext: '' }
	}
	return {
		base: filename.slice(0, dotIdx),
		ext: filename.slice(dotIdx),
	}
}

function startRename(file: SongFile) {
	const { base, ext } = splitFilename(getFileName(file.path))
	renamingFileId.value = file.id
	renameDraft.value = base
	renameExt.value = ext
}

function cancelRename() {
	renamingFileId.value = null
	renameDraft.value = ''
	renameExt.value = ''
}

async function commitRename(file: SongFile) {
	let base = renameDraft.value.trim()
	const ext = renameExt.value
	if (ext && base.toLowerCase().endsWith(ext.toLowerCase())) {
		base = base.slice(0, -ext.length).trim()
	}
	const fullName = `${base}${ext}`
	if (!base || fullName === getFileName(file.path) || props.libraryId <= 0) {
		cancelRename()
		return
	}
	isSaving.value = true
	try {
		const data = await updateSongFileMeta(props.libraryId, props.song.id, file.id, {
			newFilename: fullName,
		})
		cancelRename()
		emit('updated', data)
	} catch (err) {
		showError(describeRequestFailure(err, t('sheetmusic', 'Failed to rename file.')))
	} finally {
		isSaving.value = false
	}
}

async function handleMoveToExistingSong(file: SongFile) {
	const targetId = Number.parseInt(moveTargetSongId.value, 10)
	if (!targetId || props.libraryId <= 0) return
	isSaving.value = true
	try {
		const data = await reassignSongFile(props.libraryId, props.song.id, file.id, {
			targetSongId: targetId,
		})
		openMoveMenuFileId.value = null
		moveTargetSongId.value = ''
		emit('updated', data)
	} catch (err) {
		showError(describeRequestFailure(err, t('sheetmusic', 'Failed to move file to song.')))
	} finally {
		isSaving.value = false
	}
}

async function handleSplitIntoNewSong(file: SongFile) {
	const title = splitNewSongTitle.value.trim() || getFileName(file.path).replace(/\.[^.]+$/, '')
	if (!title || props.libraryId <= 0) return
	isSaving.value = true
	try {
		const data = await reassignSongFile(props.libraryId, props.song.id, file.id, {
			newSongTitle: title,
		})
		openMoveMenuFileId.value = null
		splitNewSongTitle.value = ''
		emit('updated', data)
	} catch (err) {
		showError(describeRequestFailure(err, t('sheetmusic', 'Failed to split file into new song.')))
	} finally {
		isSaving.value = false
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
							:disabled="isSaving"
							:target-name="vg.name"
							@upload="handleUploadFiles($event, vg.voiceId)"
							@attach-nextcloud="handleAttachNextcloud($event, vg.voiceId)" />
					</div>

					<div v-if="vg.files.length === 0" :class="$style.emptyVoiceRow">
						<span :class="$style.emptyHint">{{ t('sheetmusic', 'No files yet.') }}</span>
						<SongFileAddActions
							v-if="canWrite"
							:disabled="isSaving"
							:target-name="vg.name"
							@upload="handleUploadFiles($event, vg.voiceId)"
							@attach-nextcloud="handleAttachNextcloud($event, vg.voiceId)" />
					</div>

					<div v-else :class="$style.fileList">
						<div
							v-for="file in vg.files"
							:key="`${vg.key}-${file.id}`"
							:class="[$style.fileRow, String(file.id) === String(selectedFileId) && $style.fileRowSelected]"
							@click="emit('select-file', String(file.id))">
							<div :class="$style.fileMain">
								<template v-if="renamingFileId === file.id">
									<input
										v-model="renameDraft"
										type="text"
										:class="$style.renameInput"
										@click.stop
										@keydown.enter.prevent="commitRename(file)"
										@keydown.esc.prevent="cancelRename">
									<span v-if="renameExt" :class="$style.metaHint">{{ renameExt }}</span>
									<button type="button" :class="$style.iconMiniBtn" @click.stop="commitRename(file)">
										<CheckIcon :size="16" />
									</button>
									<button type="button" :class="$style.iconMiniBtn" @click.stop="cancelRename">
										<CloseIcon :size="16" />
									</button>
								</template>
								<template v-else>
									<component :is="getFileTypeIcon(file.path)" :size="18" :class="$style.fileTypeIcon" aria-hidden="true" />
									<span :class="$style.fileName">{{ getFileName(file.path) }}</span>
									<span v-if="file.pageCount && file.pageCount > 0" :class="$style.metaHint">{{ file.pageCount }} p.</span>
									<span v-if="(file.voiceIds?.length ?? 0) > 1" :class="$style.multiVoiceHint">
										{{ formatFileVoicesLabel(file, catalogVoices) }}
									</span>
								</template>
							</div>

							<div :class="$style.fileActions" @click.stop>
								<button
									v-if="isScorePlayableFile(file)"
									type="button"
									:class="$style.iconMiniBtn"
									:title="t('sheetmusic', 'Open in ScorePlayer')"
									:aria-label="t('sheetmusic', 'Open in ScorePlayer')"
									:data-test="`play-score-file-${file.id}`"
									@click="emit('play-score', file)">
									<PlayIcon :size="16" />
								</button>
								<NcButton
									v-else-if="isPlaybackFile(file)"
									size="small"
									variant="secondary"
									:data-test="`play-audio-file-${file.id}`"
									@click="emit('play-audio', file)">
									<template #icon>
										<PauseIcon v-if="isPlaybackPlaying && String(playingFileId) === String(file.id)" :size="16" />
										<PlayIcon v-else :size="16" />
									</template>
									{{ isPlaybackPlaying && String(playingFileId) === String(file.id) ? t('sheetmusic', 'Pause') : t('sheetmusic', 'Preview') }}
								</NcButton>
								<NcButton
									v-else
									size="small"
									variant="tertiary"
									@click="emit('preview-file', file)">
									<template #icon><EyeOutlineIcon :size="16" /></template>
								</NcButton>

								<button
									v-if="isScorePlayableFile(file) && libraryId && libraryId > 0"
									type="button"
									:class="$style.iconMiniBtn"
									:title="t('sheetmusic', 'Practice this score')"
									:aria-label="t('sheetmusic', 'Practice this score')"
									:data-test="`practice-score-file-${file.id}`"
									@click="emit('practice-score', file)">
									<SchoolOutlineIcon :size="16" />
								</button>

								<NcActions
									v-if="canWrite || (isPdfFile(file.path) && (song.bookmarks?.length ?? 0) > 0)"
									:aria-label="t('sheetmusic', 'More file actions')"
									:data-test="`file-actions-menu-${file.id}`">
									<NcActionButton
										v-if="isPdfFile(file.path) && ((song.bookmarks?.length ?? 0) > 0 || canWrite)"
										:close-after-click="true"
										:data-test="`bookmarks-menu-file-${file.id}`"
										@click="openBookmarksPopover(`${vg.key}-${file.id}`)">
										<template #icon><BookmarkOutlineIcon :size="20" /></template>
										{{ t('sheetmusic', 'Bookmarks') }}
									</NcActionButton>

									<NcActionButton
										v-if="canWrite && isPdfFile(file.path)"
										:close-after-click="true"
										:data-test="`modify-pdf-file-${file.id}`"
										@click="emit('modify-pdf', file.id)">
										<template #icon><FileDocumentEditOutlineIcon :size="20" /></template>
										{{ t('sheetmusic', 'Modify / Enhance PDF') }}
									</NcActionButton>

									<NcActionButton
										v-if="canWrite && isImageFile(file.path)"
										:close-after-click="true"
										:disabled="isSaving"
										:data-test="`convert-image-to-pdf-${file.id}`"
										@click="handleConvertImageToPdf(file)">
										<template #icon><FilePdfBoxIcon :size="20" /></template>
										{{ t('sheetmusic', 'Convert to PDF') }}
									</NcActionButton>

									<NcActionButton
										v-if="canWrite"
										:close-after-click="true"
										:data-test="`assign-voice-btn-${file.id}`"
										@click="openVoiceDialog(file.id)">
										<template #icon><MusicClefTrebleIcon :size="20" /></template>
										{{ t('sheetmusic', 'Assign voices ({voices})', { voices: formatFileVoicesLabel(file, catalogVoices) }) }}
									</NcActionButton>

									<NcActionButton
										v-if="canWrite"
										:close-after-click="true"
										@click="startRename(file)">
										<template #icon><PencilOutlineIcon :size="20" /></template>
										{{ t('sheetmusic', 'Rename short filename') }}
									</NcActionButton>

									<NcActionSeparator v-if="canWrite" />

									<NcActionButton
										v-if="canWrite"
										:close-after-click="true"
										:data-test="`delete-file-btn-${file.id}`"
										@click="handleDeleteFile(file)">
										<template #icon><DeleteOutlineIcon :size="20" /></template>
										{{ t('sheetmusic', 'Delete file') }}
									</NcActionButton>
								</NcActions>

								<ViewportPopover
									v-if="isPdfFile(file.path) && ((song.bookmarks?.length ?? 0) > 0 || canWrite)"
									:open="openBookmarksMenuKey === `${vg.key}-${file.id}`"
									:pane-class="$style.popoverPane"
									:pane-test-id="`bookmarks-popover-file-${file.id}`"
									@update:open="openBookmarksMenuKey = $event ? `${vg.key}-${file.id}` : null">
									<div :class="$style.popoverSectionTitle">{{ t('sheetmusic', 'Bookmarks') }}</div>
									<template v-if="(song.bookmarks?.length ?? 0) > 0">
										<button
											v-for="({ bookmark: bm, resolved }, bIdx) in getResolvedBookmarksForFile(file)"
											:key="bm.id ?? bIdx"
											type="button"
											:class="$style.popoverOption"
											:data-test="`jump-bookmark-file-${file.id}-${bm.id ?? bIdx}`"
											@click="openBookmarksMenuKey = null; emit('play-score', file, resolved.pageNum)">
											<span>{{ bm.name }}</span>
											<span :class="$style.metaHint">{{ formatBookmarkPageBadge(resolved) }}</span>
										</button>
									</template>
									<div v-else :class="$style.emptyHint">{{ t('sheetmusic', 'No bookmarks yet.') }}</div>
									<button
										v-if="canWrite"
										type="button"
										:class="$style.popoverOption"
										:data-test="`edit-bookmarks-file-${file.id}`"
										@click="openBookmarksMenuKey = null; emit('edit-bookmarks', Number(file.id))">
										<span>{{ t('sheetmusic', 'Edit bookmarks…') }}</span>
										<PencilOutlineIcon :size="14" />
									</button>
								</ViewportPopover>
							</div>
						</div>
					</div>
				</div>
			</div>
		</section>

		<NcDialog
			v-if="voiceDialogFile"
			:name="t('sheetmusic', 'Assign voices')"
			size="normal"
			data-test="assign-voices-dialog"
			@close="voiceDialogFileId = null">
			<div :class="$style.voiceDialogBody">
				<p :class="$style.voiceDialogFileName">{{ getFileName(voiceDialogFile.path) }}</p>

				<NcCheckboxRadioSwitch
					type="checkbox"
					:model-value="!voiceDialogFile.voiceIds?.length"
					:disabled="isSaving"
					@update:model-value="clearVoicesOnFile(voiceDialogFile)">
					{{ t('sheetmusic', 'Global (All Voices)') }}
				</NcCheckboxRadioSwitch>

				<div :class="$style.voiceCheckboxList">
					<NcCheckboxRadioSwitch
						v-for="v in catalogVoices"
						:key="v.id"
						type="checkbox"
						:model-value="(voiceDialogFile.voiceIds ?? []).includes(v.id)"
						:disabled="isSaving"
						@update:model-value="toggleVoiceOnFile(voiceDialogFile, v.id)">
						{{ v.name }}
					</NcCheckboxRadioSwitch>
				</div>

				<div :class="$style.newVoiceRow">
					<input
						v-model="newVoiceName"
						type="text"
						:placeholder="t('sheetmusic', 'New voice (e.g. Alto)…')"
						:class="$style.smallInput"
						:disabled="isSaving"
						@keydown.enter.prevent="handleCreateAndAssignVoice(voiceDialogFile)">
					<NcButton
						size="small"
						variant="secondary"
						:disabled="!newVoiceName.trim() || isSaving"
						@click="handleCreateAndAssignVoice(voiceDialogFile)">
						<template #icon><PlusIcon :size="16" /></template>
						{{ t('sheetmusic', 'Add') }}
					</NcButton>
				</div>
			</div>
			<template #actions>
				<NcButton variant="primary" @click="voiceDialogFileId = null">
					{{ t('sheetmusic', 'Done') }}
				</NcButton>
			</template>
		</NcDialog>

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

.myVoiceCard {
	border-color: var(--color-primary-element, #0082c9);
	background: color-mix(in srgb, var(--color-primary-element, #0082c9) 8%, var(--color-main-background));
}

.voiceGroupHeader {
	display: flex;
	align-items: center;
	gap: 8px;
}

.voiceGroupName {
	font-size: 0.95rem;
}

.myVoiceTag {
	font-size: 0.72rem;
	font-weight: 700;
	padding: 2px 8px;
	border-radius: 999px;
	background: var(--color-primary-element, #0082c9);
	color: var(--color-primary-element-text, #ffffff);
}

.subGroup {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.subGroup + .subGroup {
	padding-top: 8px;
	border-top: 1px solid var(--color-border);
}

.subGroupTitle {
	font-size: 0.78rem;
	font-weight: 600;
	color: var(--color-text-maxcontrast);
}

.fileList {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.fileRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
	padding: 7px 10px;
	border: 1px solid var(--color-border);
	border-radius: 8px;
	background: var(--color-main-background);
}

.fileRowSelected {
	border-color: var(--color-primary-element, #0082c9);
}

.fileMain {
	display: flex;
	align-items: center;
	gap: 8px;
	min-width: 0;
	flex: 1;
}

.fileName {
	font-size: 0.9rem;
	font-weight: 500;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.fileTypeIcon {
	flex-shrink: 0;
	color: var(--color-text-maxcontrast);
	display: inline-flex;
	align-items: center;
}

.metaHint,
.multiVoiceHint {
	font-size: 0.75rem;
	color: var(--color-text-maxcontrast);
	white-space: nowrap;
}

.formatPill {
	font-size: 0.72rem;
	font-weight: 700;
	padding: 1px 7px;
	border-radius: 999px;
	background: var(--color-primary-light);
	color: var(--color-main-text);
	white-space: nowrap;
}

.fileActions {
	display: flex;
	align-items: center;
	gap: 6px;
	flex-shrink: 0;
	flex-wrap: wrap;
}

button[type='button'].voiceChipBtn {
	min-height: 26px;
	margin: 0;
	padding: 2px 9px;
	border: 1px solid var(--color-border);
	border-radius: 999px;
	background: var(--color-background-hover);
	color: var(--color-main-text);
	font-size: 0.75rem;
	font-weight: 600;
	cursor: pointer;
}

.roleSelect {
	height: 28px;
	padding: 0 6px;
	border: 1px solid var(--color-border);
	border-radius: 6px;
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.78rem;
}

button[type='button'].iconMiniBtn {
	width: 28px;
	height: 28px;
	min-height: 28px;
	margin: 0;
	padding: 0;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	border: 1px solid var(--color-border);
	border-radius: 6px;
	background: var(--color-main-background);
	color: var(--color-main-text);
	cursor: pointer;
}

button[type='button'].iconMiniBtn:hover {
	background: var(--color-background-hover);
}

.renameInput {
	flex: 1;
	height: 28px;
	padding: 0 8px;
	border: 1px solid var(--color-primary-element, #0082c9);
	border-radius: 6px;
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.86rem;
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

.popoverCheckRow {
	display: flex;
	align-items: center;
	gap: 6px;
	padding: 2px 4px;
	font-size: 0.84rem;
	cursor: pointer;
}

.newVoiceRow {
	display: flex;
	align-items: center;
	gap: 4px;
	margin-top: 2px;
}

.smallInput,
.smallSelect {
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

@media (max-width: 640px) {
	.fileRow {
		flex-direction: column;
		align-items: stretch;
	}

	.fileActions {
		justify-content: flex-end;
	}
}
.voiceDialogBody {
	display: flex;
	flex-direction: column;
	gap: 10px;
	padding: 4px 2px;
}

.voiceDialogFileName {
	margin: 0;
	font-size: 0.9rem;
	color: var(--color-text-maxcontrast);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.voiceCheckboxList {
	display: flex;
	flex-direction: column;
	gap: 4px;
	max-height: 280px;
	overflow-y: auto;
	padding: 4px 0;
	border-top: 1px solid var(--color-border);
	border-bottom: 1px solid var(--color-border);
}
</style>
