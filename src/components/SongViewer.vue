<script setup lang="ts">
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
	SetlistItem,
	Signature,
	Song,
	SongFile,
	SourceType,
	Voice,
	Year,
} from '../types/song'

import { translate as t } from '@nextcloud/l10n'
import NcActionButton from '@nextcloud/vue/components/NcActionButton'
import NcActions from '@nextcloud/vue/components/NcActions'
import NcAppSidebarTab from '@nextcloud/vue/components/NcAppSidebarTab'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import ArrowLeftIcon from 'vue-material-design-icons/ArrowLeft.vue'
import BookmarkOutlineIcon from 'vue-material-design-icons/BookmarkOutline.vue'
import DeleteIcon from 'vue-material-design-icons/Delete.vue'
import InformationOutlineIcon from 'vue-material-design-icons/InformationOutline.vue'
import MidiPortIcon from 'vue-material-design-icons/MidiPort.vue'
import LinkVariantIcon from 'vue-material-design-icons/LinkVariant.vue'
import PencilIcon from 'vue-material-design-icons/Pencil.vue'
import PlayIcon from 'vue-material-design-icons/Play.vue'
import PlaylistPlusIcon from 'vue-material-design-icons/PlaylistPlus.vue'
import SchoolOutlineIcon from 'vue-material-design-icons/SchoolOutline.vue'
import { computed, defineAsyncComponent, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { fetchSongAnnotations } from '../api/annotations'
import { updateSongFileMeta } from '../api/songFiles'
import { formatFileVoicesLabel, resolveSongScoreFile, useActiveVoicePreference } from '../composables/useActiveVoicePreference'
import { usePracticeSessionTracker } from '../composables/usePracticeSessionTracker'
import { useSongPlayback } from '../composables/useSongPlayback'
import { useSongPreviewSidebar } from '../composables/useSongPreviewSidebar'
import { useWebMidi } from '../composables/useWebMidi'
import type { SheetAnnotation } from '../types/annotation'
import { getFileName, getPdfFiles, isPlaybackFile, isScorePlayableFile, openFileExternally } from '../utils/file'
import { resolveBookmarkForFile } from '../utils/bookmarks'
import { getFileVersionToken, getVersionedFileUrl } from '../utils/file-version'
import { ensurePdfJsWorker } from '../utils/pdfjs'
import DeleteSongDialog from './DeleteSongDialog.vue'
import SongFilePreviewSidebar from './song-viewer/SongFilePreviewSidebar.vue'
import PlayerPlaybackBar from './player/PlayerPlaybackBar.vue'
import SongEditor from './SongEditor.vue'
import { useFileVersions } from './song-pdf/useFileVersions'
import RelatedSongClusterPanel from './song-viewer/RelatedSongClusterPanel.vue'
import SongCommentsCard from './song-viewer/SongCommentsCard.vue'
import SongReferenceLinksCard from './song-viewer/SongReferenceLinksCard.vue'
import SongRelatedSongsCard from './song-viewer/SongRelatedSongsCard.vue'
import SongViewerMetadata from './song-viewer/SongViewerMetadata.vue'
import SongVoiceFilesMatrix from './song-viewer/SongVoiceFilesMatrix.vue'

const PdfExportDialog = defineAsyncComponent(() => import('./PdfExportDialog.vue'))
const AddToSetlistDialog = defineAsyncComponent(() => import('./setlists/AddToSetlistDialog.vue'))
const SetlistPerformanceViewer = defineAsyncComponent(() => import('./setlists/SetlistPerformanceViewer.vue'))
const SongInspectorDrawer = defineAsyncComponent(() => import('./song-editor/SongInspectorDrawer.vue'))
const SongPdfMergeModal = defineAsyncComponent(() => import('./song-pdf/SongPdfMergeModal.vue'))
const SongPdfVersionsModal = defineAsyncComponent(() => import('./song-pdf/SongPdfVersionsModal.vue'))
const SongBookmarksDialog = defineAsyncComponent(() => import('./song-viewer/SongBookmarksDialog.vue'))
import { extractEntityLists } from './songs/song-view-columns'

const props = withDefaults(
	defineProps<{
		song?: Song | null
		allSongs?: Song[]
		libraryId?: number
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
		hideHeader?: boolean
		canWrite?: boolean
		initialFullscreen?: boolean
	}>(),
	{
		song: null,
		allSongs: () => [],
		libraryId: -1,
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
		hideHeader: false,
		canWrite: true,
		initialFullscreen: false,
	},
)

const emit = defineEmits<{
	back: []
	'open-inspector': [song: Song]
	'modify-pdf': [song: Song, fileId?: string | number, mode?: string, fullscreen?: boolean]
	saved: [data: LibraryData, songId?: number]
	updated: [data: LibraryData]
	deleted: [data: LibraryData | undefined, songId: number]
	'select-song': [song: Song]
}>()

ensurePdfJsWorker()

const route = useRoute()
const isEditing = ref(false)
const isInspectorOpen = ref(false)
const inspectorInitialTab = ref<'info' | 'files' | 'notes' | 'midi'>('info')
const isDeleteDialogOpen = ref(false)
const isMergePdfsModalOpen = ref(false)
const isPerformanceMode = ref(route?.query?.play === '1')
const performanceStartPage = ref(1)
const autoStartPractice = ref(false)
const selectedFileId = ref('')
const versionsTargetFileId = ref<number | string | null>(null)
const previewDialogFile = ref<SongFile | null>(null)
const isAudioPlayerOpen = ref(false)

function handlePlayAudioFile(file: SongFile) {
	isAudioPlayerOpen.value = true
	playback.playFile(file)
}

function closeAudioPlayer() {
	playback.stop()
	isAudioPlayerOpen.value = false
}

const { activeVoiceId } = useActiveVoicePreference(() => props.libraryId)
const relatedPreview = useSongPreviewSidebar({ activeVoiceId: () => activeVoiceId.value })

const activeRelatedSong = computed<Song | null>(() => {
	const target = relatedPreview.previewSong.value
	if (!target) return null
	return props.allSongs.find((s) => s.id === target.id) ?? target
})

const clusterLibraryData = computed<Partial<LibraryData>>(() => ({
	...entityListsProps.value,
	songs: props.allSongs,
}))

function openRelatedSongPreview(related: Song) {
	previewDialogFile.value = null
	relatedPreview.openPreview(related)
}

function openCurrentFilePreview(file: SongFile) {
	relatedPreview.closePreview()
	previewDialogFile.value = file
}

function closeSidebarPreview() {
	relatedPreview.closePreview()
	previewDialogFile.value = null
}

function openSongFromRelatedPreview() {
	const target = activeRelatedSong.value
	if (!target) return
	relatedPreview.closePreview()
	emit('select-song', target)
}

watch(() => props.song?.id, () => {
	closeSidebarPreview()
})

const catalogVoices = computed<Voice[]>(() => props.voices ?? [])

const activeVoiceName = computed(() =>
	catalogVoices.value.find((v) => v.id === activeVoiceId.value)?.name ?? null,
)

usePracticeSessionTracker({
	libraryId: computed(() => props.libraryId),
	songId: computed(() => (!isPerformanceMode.value && !isEditing.value ? (props.song?.id ?? null) : null)),
	songTitle: computed(() => props.song?.title ?? ''),
})

const entityListsProps = computed(() => extractEntityLists(props))
const songBookmarks = computed(() => props.song?.bookmarks ?? [])
const songFiles = computed(() => props.song?.files ?? [])
const songScoreFiles = computed(() => songFiles.value.filter((f) => isScorePlayableFile(f)))
const songPdfFiles = computed(() => getPdfFiles(songFiles.value))

const selectedFile = computed<SongFile | null>(() => {
	const files = songFiles.value
	if (files.length === 0) return null
	if (selectedFileId.value) {
		const explicit = files.find((f) => String(f.id) === selectedFileId.value)
		if (explicit) return explicit
	}
	return resolveSongScoreFile(props.song, activeVoiceId.value) ?? files[0] ?? null
})

const resolvedSongBookmarks = computed(() =>
	songBookmarks.value.map((bm) => ({
		bookmark: bm,
		resolved: resolveBookmarkForFile(bm, selectedFile.value?.id, songScoreFiles.value.length),
	})),
)

const selectedScorePartLabel = computed(() => {
	if (!selectedFile.value || songScoreFiles.value.length <= 1) return ''
	return formatFileVoicesLabel(selectedFile.value, catalogVoices.value)
})
const initialPage = typeof pageParam === 'string' ? parseInt(pageParam, 10) : undefined
const activeBookmarkPage = ref<number | undefined>(initialPage)

const performanceItems = computed<SetlistItem[]>(() => {
	if (!props.song) return []
	return [{
		id: props.song.id,
		setlistId: 0,
		songId: props.song.id,
		position: 0,
		songTitle: props.song.title,
		pageNum: performanceStartPage.value,
	}]
})

const playback = useSongPlayback({
	song: () => props.song,
	activeVoiceId: () => activeVoiceId.value,
	voicesCatalog: () => catalogVoices.value,
})

const webMidi = useWebMidi()

function startPerformanceMode(explicitFile?: SongFile | null, pageNum?: number, startPractice = false) {
	if (!props.song) return
	if (explicitFile) {
		selectedFileId.value = String(explicitFile.id)
	}
	playback.pause()
	performanceStartPage.value = pageNum ?? activeBookmarkPage.value ?? 1
	autoStartPractice.value = startPractice
	isPerformanceMode.value = true
}

function jumpToBookmarkInPlayer(pageNum: number) {
	activeBookmarkPage.value = pageNum
	startPerformanceMode(selectedFile.value, pageNum)
}

function selectFile(fileId: string) {
	selectedFileId.value = fileId
}

const localVersionBump = ref(0)

function handleSaved(data: LibraryData, songId?: number) {
	localVersionBump.value++
	isEditing.value = false
	emit('saved', data, songId)
}

function handleUpdated(data: LibraryData) {
	localVersionBump.value++
	emit('updated', data)
}

function handleSongDeleted(data: LibraryData | undefined, songId: number) {
	emit('deleted', data, songId)
}

async function handleAssignPlaybackFileVoice(fileId: number, voiceId: number | null) {
	if (!props.song || props.libraryId <= 0) return
	try {
		const data = await updateSongFileMeta(props.libraryId, props.song.id, fileId, {
			voiceIds: voiceId ? [voiceId] : [],
		})
		handleUpdated(data)
	} catch {
		// Ignore
	}
}

const fileVersionToken = computed(() => {
	if (!selectedFile.value) return ''
	const baseToken = getFileVersionToken(selectedFile.value, props.song)
	return localVersionBump.value > 0 ? `${baseToken}-b${localVersionBump.value}` : baseToken
})

const previewFilePath = computed(() => {
	if (!selectedFile.value?.path) return ''
	return getVersionedFileUrl(selectedFile.value.path, fileVersionToken.value)
})

function openInExternalViewer() {
	const filePath = previewFilePath.value || selectedFile.value?.path
	if (filePath) {
		openFileExternally(filePath)
	}
}

watch(
	() => props.song?.id,
	(newSongId, previousSongId) => {
		if (newSongId !== previousSongId) {
			isEditing.value = false
			isBookmarksDialogOpen.value = false
			isPerformanceMode.value = route?.query?.play === '1'
			selectedFileId.value = ''
			const p = route?.query?.page
			activeBookmarkPage.value = typeof p === 'string' ? parseInt(p, 10) : undefined
		}
	},
)

if (route) {
	watch(() => route.query?.page, (newPage) => {
		if (newPage) {
			activeBookmarkPage.value = parseInt(newPage as string, 10)
		}
	})
}

const {
	isVersionsModalOpen,
	fileVersions,
	isLoadingVersions,
	isRevertingVersion,
	openVersionsModal,
	revertToVersion,
} = useFileVersions({
	libraryId: () => props.libraryId,
	songId: () => props.song?.id,
	fileId: () => versionsTargetFileId.value ?? selectedFile.value?.id,
	onReverted: (data) => {
		handleUpdated(data)
	},
})

function openVersionsForFile(fileId?: number) {
	versionsTargetFileId.value = fileId ?? selectedFile.value?.id ?? null
	openVersionsModal()
}

const annotations = ref<SheetAnnotation[]>([])

function openPdfModifier(mode?: string, explicitFileId?: number) {
	if (!props.song) return
	emit('modify-pdf', props.song, explicitFileId ?? selectedFile.value?.id, mode)
}

const isBookmarksDialogOpen = ref(false)
const bookmarksDialogFileId = ref<number | string | null>(null)

function openBookmarksEditor(fileId?: number | string | null) {
	if (!props.song) return
	bookmarksDialogFileId.value = fileId ?? selectedFile.value?.id ?? null
	isBookmarksDialogOpen.value = true
}

async function loadAnnotations() {
	if (!props.song?.id) {
		annotations.value = []
		return
	}
	try {
		const targetFileId = selectedFile.value?.fileId ?? selectedFile.value?.id
		annotations.value = await fetchSongAnnotations(props.song.id, targetFileId)
	} catch (error) {
		console.error('Failed to load annotations:', error)
		annotations.value = []
	}
}

watch(
	[() => props.song?.id, () => selectedFile.value?.id, () => selectedFile.value?.fileId],
	() => {
		void loadAnnotations()
	},
	{ immediate: true },
)

const sidebarBookmarks = computed(() => {
	const file = previewDialogFile.value
	if (!file) return []
	return songBookmarks.value.map((bm) => ({
		bookmark: bm,
		resolved: resolveBookmarkForFile(bm, file.id, playableScoreFiles.value.length),
	}))
})

const playableScoreFiles = computed(() => songFiles.value.filter((f) => isScorePlayableFile(f)))

function getBookmarkVoiceTargets(bm: { name: string; pageNum: number; filePages?: Record<string, number> }) {
	return playableScoreFiles.value.map((file) => {
		const voiceLabel = formatFileVoicesLabel(file, catalogVoices.value)
		const resolved = resolveBookmarkForFile(bm as any, file.id, playableScoreFiles.value.length)
		return {
			file,
			label: voiceLabel ? `${voiceLabel} · ${getFileName(file.path)}` : getFileName(file.path),
			pageNum: resolved.pageNum,
		}
	})
}

const playbackBarProps = computed(() => ({
	visible: true,
	hasPlayback: playback.hasPlayback.value,
	isLoading: playback.isLoading.value,
	isPlaying: playback.isPlaying.value,
	currentTime: playback.currentTime.value,
	duration: playback.duration.value,
	playbackRate: playback.playbackRate.value,
	bpm: playback.bpm.value,
	stereoBalance: playback.stereoBalance.value,
	loopA: playback.loopA.value,
	loopB: playback.loopB.value,
	loopEnabled: playback.loopEnabled.value,
	playAlongMuteMyVoice: playback.playAlongMuteMyVoice.value,
	activeVoiceId: activeVoiceId.value,
	activeVoiceName: activeVoiceName.value,
	sources: playback.availableSources.value,
	selectedSourceKey: playback.selectedSourceKey.value,
	engineKind: playback.activeEngineKind.value,
	channels: playback.channels.value,
	voices: catalogVoices.value,
	canWrite: props.canWrite,
	dockedInStage: false,
}))

const isSidebarPreviewAudio = computed(() => (
	previewDialogFile.value !== null && isPlaybackFile(previewDialogFile.value)
))

function handleSelectFile(fileId: string) {
	selectFile(fileId)
	const found = songFiles.value.find((f) => String(f.id) === String(fileId)) ?? null
	if (found) {
		relatedPreview.closePreview()
		previewDialogFile.value = found
		if (isPlaybackFile(found)) {
			void playback.selectSource(String(found.id), false)
		}
	}
}

const previewDialogFileUrl = computed(() => {
	if (!previewDialogFile.value?.path) return ''
	return getVersionedFileUrl(
		previewDialogFile.value.path,
		getFileVersionToken(previewDialogFile.value, props.song),
	)
})

const isAddToSetlistOpen = ref(false)
const addToSetlistBookmark = ref<import('../types/song').Bookmark | null>(null)
const isExportPdfOpen = ref(false)

function openAddToSetlist(bookmark: import('../types/song').Bookmark | null = null) {
	addToSetlistBookmark.value = bookmark
	isAddToSetlistOpen.value = true
}

function openExportPdf() {
	isExportPdfOpen.value = true
}

defineExpose({
	openInExternalViewer,
	openVersionsModal,
	openAddToSetlist,
	openExportPdf,
	promptDelete: () => { isDeleteDialogOpen.value = true },
	startEditing: () => { isEditing.value = true },
	startPerformanceMode,
	selectedFile,
	annotations,
	loadAnnotations,
	selectFile,
})
</script>

<template>
	<div :class="$style.container">
		<header v-if="song && !hideHeader" :class="$style.header">
			<div :class="$style.headerTop">
				<NcButton
					:title="t('sheetmusic', 'Back to songs')"
					:aria-label="t('sheetmusic', 'Back to songs')"
					@click="emit('back')">
					<template #icon>
						<ArrowLeftIcon :size="20" />
					</template>
				</NcButton>
				<h3 :class="$style.title">{{ song.title }}</h3>
				<div v-if="!isEditing && canWrite" :class="$style.headerActions">
					<NcButton
						variant="error"
						:title="t('sheetmusic', 'Delete song')"
						:aria-label="t('sheetmusic', 'Delete song')"
						@click="isDeleteDialogOpen = true">
						<template #icon>
							<DeleteIcon :size="20" />
						</template>
					</NcButton>
				</div>
			</div>
		</header>

		<!-- Loading State while song is not yet resolved -->
		<div v-if="!song" :class="$style.loadingState" data-test="song-viewer-loading">
			<NcLoadingIcon :size="36" />
			<span>{{ t('sheetmusic', 'Loading song…') }}</span>
		</div>

		<!-- Clean Vertical SongView Hub + Docked Right Preview Sidebar -->
		<div v-else :class="$style.hubWithSidebar">
			<div :class="$style.hubBody" data-test="song-hub-dashboard">
			<div :class="$style.sideCard" data-test="hub-metadata-card">
				<div :class="$style.sideCardHeader">
					<span :class="$style.sideCardTitle">
						<InformationOutlineIcon :size="18" />
						{{ t('sheetmusic', 'Metadata') }}
					</span>
					<div v-if="canWrite && !isEditing" :class="$style.cardHeaderActions">
						<button
							type="button"
							:class="$style.textLinkBtn"
							data-test="song-hub-edit-button"
							@click="isEditing = true">
							<PencilIcon :size="14" />
							{{ t('sheetmusic', 'Edit') }}
						</button>
					</div>
				</div>
				<SongEditor
					v-if="isEditing"
					:song="song"
					:all-songs="allSongs"
					:library-id="libraryId"
					:metadata-only="true"
					v-bind="entityListsProps"
					@saved="handleSaved"
					@updated="handleUpdated"
					@cancel="isEditing = false" />
				<div v-else :class="$style.heroMetaBlock">
					<SongViewerMetadata :song="song" :all-songs="allSongs" />
				</div>
			</div>

			<!-- Related Songs Card -->
			<SongRelatedSongsCard
				:song="song"
				:all-songs="allSongs"
				:library-id="libraryId"
				:active-song-id="activeRelatedSong?.id ?? null"
				:can-write="canWrite"
				@select-song="openRelatedSongPreview"
				@updated="handleUpdated" />

			<NcDialog
				v-if="isAudioPlayerOpen && playback.hasPlayback.value"
				:name="t('sheetmusic', 'Audio & MIDI Player')"
				size="normal"
				@close="closeAudioPlayer"
				@closing="closeAudioPlayer">
				<div :class="$style.audioDialogBody">
					<PlayerPlaybackBar
						v-bind="playbackBarProps"
						@toggle-play="playback.togglePlay()"
						@stop="playback.stop()"
						@seek="playback.seek($event)"
						@update:playback-rate="playback.setPlaybackRate($event)"
						@update:stereo-balance="playback.setStereoBalance($event)"
						@mark-loop-a="playback.markLoopA()"
						@mark-loop-b="playback.markLoopB()"
						@clear-loop="playback.clearLoop()"
						@toggle-loop="playback.toggleLoop()"
						@select-source="playback.selectSource($event, playback.isPlaying.value)"
						@update:channel-volume="(id, vol) => playback.setChannelVolume(id, vol)"
						@toggle-channel-mute="playback.toggleChannelMute($event)"
						@toggle-channel-solo="playback.toggleChannelSolo($event)"
						@toggle-play-along-mute-my-voice="playback.togglePlayAlongMuteMyVoice()"
						@assign-file-voice="handleAssignPlaybackFileVoice" />
				</div>
			</NcDialog>

			<!-- Bookmarks Card -->
			<div v-if="songBookmarks.length > 0 || canWrite" :class="$style.sideCard" data-test="hub-bookmarks-card">
				<div :class="$style.sideCardHeader">
					<span :class="$style.sideCardTitle">
						<BookmarkOutlineIcon :size="18" />
						{{ t('sheetmusic', 'Bookmarks') }}
					</span>
					<div :class="$style.cardHeaderActions">
						<button
							v-if="canWrite"
							type="button"
							:class="$style.textLinkBtn"
							data-test="hub-bookmarks-edit-button"
							@click="openBookmarksEditor()">
							<PencilIcon :size="14" />
							{{ t('sheetmusic', 'Edit') }}
						</button>
					</div>
				</div>
				<div v-if="songBookmarks.length > 0" :class="$style.bookmarkList">
					<div
						v-for="(bm, idx) in songBookmarks"
						:key="bm.id ?? idx"
						:class="$style.bookmarkRow"
						:data-test="`hub-bookmark-row-${bm.id ?? idx}`">
						<span :class="$style.bookmarkName">{{ bm.name }}</span>
						<div :class="$style.bookmarkRowActions">
							<NcActions
								:force-menu="true"
								:aria-label="t('sheetmusic', 'Play bookmark')"
								:data-test="`hub-bookmark-play-${bm.id ?? idx}`">
								<template #icon>
									<PlayIcon :size="18" />
								</template>
								<NcActionButton
									v-for="target in getBookmarkVoiceTargets(bm)"
									:key="`play-${target.file.id}`"
									:close-after-click="true"
									@click="startPerformanceMode(target.file, target.pageNum, false)">
									{{ target.label }}
								</NcActionButton>
							</NcActions>
							<NcActions
								v-if="libraryId && libraryId > 0"
								:force-menu="true"
								:aria-label="t('sheetmusic', 'Practice bookmark')"
								:data-test="`hub-bookmark-practice-${bm.id ?? idx}`">
								<template #icon>
									<SchoolOutlineIcon :size="18" />
								</template>
								<NcActionButton
									v-for="target in getBookmarkVoiceTargets(bm)"
									:key="`practice-${target.file.id}`"
									:close-after-click="true"
									@click="startPerformanceMode(target.file, target.pageNum, true)">
									{{ target.label }}
								</NcActionButton>
							</NcActions>
							<NcButton
								v-if="canWrite && libraryId && libraryId > 0"
								size="small"
								variant="tertiary"
								:title="t('sheetmusic', 'Add bookmark to setlist')"
								:aria-label="t('sheetmusic', 'Add bookmark to setlist')"
								:data-test="`hub-bookmark-add-setlist-${bm.id ?? idx}`"
								@click="openAddToSetlist(bm)">
								<template #icon><PlaylistPlusIcon :size="18" /></template>
							</NcButton>
						</div>
					</div>
				</div>
				<p v-else :class="$style.mutedHint">
					{{ t('sheetmusic', 'No bookmarks defined yet.') }}
				</p>
			</div>

			<!-- Voices & Instrument Parts -->
			<SongVoiceFilesMatrix
				:song="song"
				:all-songs="allSongs"
				:library-id="libraryId"
				:voices="catalogVoices"
				:active-voice-id="activeVoiceId"
				:selected-file-id="previewDialogFile?.id ?? null"
				:playing-file-id="playback.selectedSourceKey.value"
				:is-playback-playing="playback.isPlaying.value"
				:can-write="canWrite"
				@select-file="handleSelectFile"
				@play-score="(file, pageNum) => startPerformanceMode(file, pageNum)"
				@practice-score="(file) => startPerformanceMode(file, 1, true)"
				@play-audio="handlePlayAudioFile"
				@preview-file="openCurrentFilePreview"
				@modify-pdf="openPdfModifier(undefined, $event)"
				@edit-bookmarks="openBookmarksEditor($event)"
				@merge-pdfs="isMergePdfsModalOpen = true"
				@open-versions="openVersionsForFile"
				@updated="handleUpdated" />

			<!-- External Reference Recordings / Other Resources -->
			<SongReferenceLinksCard
				v-if="libraryId && libraryId > 0"
				:song="song"
				:library-id="libraryId"
				:can-write="canWrite"
				@updated="handleUpdated" />

			<!-- Per-Song Discussion Comments -->
			<SongCommentsCard
				v-if="libraryId && libraryId > 0"
				:song-id="song.id" />

			<!-- Hardware MIDI Presets Card -->
			<div v-if="(song.midiCommands?.length ?? 0) > 0" :class="$style.sideCard" data-test="hub-midi-card">
				<div :class="$style.sideCardHeader">
					<span :class="$style.sideCardTitle">
						<MidiPortIcon :size="18" />
						{{ t('sheetmusic', 'Hardware MIDI Commands') }}
					</span>
				</div>
				<div :class="$style.midiList">
					<div v-for="cmd in song.midiCommands" :key="cmd.id" :class="$style.midiRow">
						<div>
							<strong>{{ cmd.label || cmd.type.toUpperCase() }}</strong>
							<span :class="$style.midiMeta"> · Ch{{ cmd.channel }} ({{ cmd.trigger === 'on_load' ? t('sheetmusic', 'On Load') : t('sheetmusic', 'Manual') }})</span>
						</div>
						<NcButton size="small" variant="tertiary" @click="webMidi.connect().then(() => webMidi.sendCommand(cmd))">
							{{ t('sheetmusic', 'Send') }}
						</NcButton>
					</div>
				</div>
			</div>
			</div>

			<SongFilePreviewSidebar
				:open="Boolean(activeRelatedSong)"
				:file="activeRelatedSong ? relatedPreview.previewFile.value : previewDialogFile"
				:file-url="activeRelatedSong ? relatedPreview.previewFileUrl.value : previewDialogFileUrl"
				:song="activeRelatedSong ?? song"
				:files="activeRelatedSong ? relatedPreview.previewFiles.value : []"
				:library-id="libraryId"
				:bookmarks="activeRelatedSong ? relatedPreview.previewBookmarks.value : sidebarBookmarks"
				:target-page="activeRelatedSong ? relatedPreview.previewTargetPage.value : undefined"
				:subname="activeRelatedSong ? relatedPreview.previewSubname.value : undefined"
				:show-open-song="Boolean(activeRelatedSong)"
				:show-tabs="Boolean(activeRelatedSong)"
				:can-write="canWrite"
				:is-audio="!activeRelatedSong && isSidebarPreviewAudio && playback.hasPlayback.value"
				@select-file="relatedPreview.selectPreviewFile"
				@open-song="openSongFromRelatedPreview"
				@close="closeSidebarPreview">
				<template v-if="activeRelatedSong && song" #tabs>
					<NcAppSidebarTab
						id="cluster"
						:name="t('sheetmusic', 'Group')"
						:order="2">
						<template #icon>
							<LinkVariantIcon :size="20" />
						</template>
						<RelatedSongClusterPanel
							:current-song="song"
							:related-song="activeRelatedSong"
							:all-songs="allSongs"
							:library-id="libraryId ?? -1"
							:library-data="clusterLibraryData"
							:source-types="sourceTypes"
							:can-write="canWrite"
							@updated="handleUpdated"
							@unlinked="closeSidebarPreview"
							@open-song="openSongFromRelatedPreview" />
					</NcAppSidebarTab>
				</template>
				<template #audioPlayer>
					<div :class="$style.audioDialogBody">
						<PlayerPlaybackBar
							v-bind="playbackBarProps"
							@toggle-play="playback.togglePlay()"
							@stop="playback.stop()"
							@seek="playback.seek($event)"
							@update:playback-rate="playback.setPlaybackRate($event)"
							@update:stereo-balance="playback.setStereoBalance($event)"
							@mark-loop-a="playback.markLoopA()"
							@mark-loop-b="playback.markLoopB()"
							@clear-loop="playback.clearLoop()"
							@toggle-loop="playback.toggleLoop()"
							@select-source="playback.selectSource($event, playback.isPlaying.value)"
							@update:channel-volume="(id, vol) => playback.setChannelVolume(id, vol)"
							@toggle-channel-mute="playback.toggleChannelMute($event)"
							@toggle-channel-solo="playback.toggleChannelSolo($event)"
							@toggle-play-along-mute-my-voice="playback.togglePlayAlongMuteMyVoice()"
							@assign-file-voice="handleAssignPlaybackFileVoice" />
					</div>
				</template>
			</SongFilePreviewSidebar>
		</div>

		<DeleteSongDialog
			v-model:open="isDeleteDialogOpen"
			:song="song"
			:library-id="libraryId ?? -1"
			:file-count="songFiles.length"
			@deleted="handleSongDeleted" />

		<AddToSetlistDialog
			v-if="isAddToSetlistOpen"
			:open="isAddToSetlistOpen"
			:library-id="libraryId ?? -1"
			:song="song"
			:bookmark="addToSetlistBookmark"
			@close="isAddToSetlistOpen = false" />

		<SongPdfVersionsModal
			v-model:open="isVersionsModalOpen"
			:versions="fileVersions"
			:is-loading="isLoadingVersions"
			:is-reverting="isRevertingVersion"
			@revert="revertToVersion" />

		<SongPdfMergeModal
			v-if="song && isMergePdfsModalOpen"
			v-model:open="isMergePdfsModalOpen"
			:song="song"
			:library-id="libraryId ?? -1"
			:pdf-files="songPdfFiles"
			@merged="handleUpdated" />

		<SetlistPerformanceViewer
			v-if="isPerformanceMode && song"
			:items="performanceItems"
			:songs="[song]"
			:voices="catalogVoices"
			:library-id="libraryId"
			:preferred-file-id="selectedFile?.id"
			:initial-annotations="annotations"
			:can-write="canWrite"
			:can-inspect="canWrite"
			:auto-start-practice="autoStartPractice"
			@open-inspector="inspectorInitialTab = 'info'; isInspectorOpen = true; emit('open-inspector', $event)"
			@updated-library="handleUpdated"
			@update:annotations="annotations = $event"
			@close="isPerformanceMode = false; autoStartPractice = false" />

		<SongInspectorDrawer
			:open="isInspectorOpen"
			:initial-tab="inspectorInitialTab"
			:song="song ?? null"
			:all-songs="allSongs"
			:library-id="libraryId"
			v-bind="entityListsProps"
			:voices="catalogVoices"
			:can-write="canWrite"
			@updated="handleUpdated"
			@close="isInspectorOpen = false" />

		<SongBookmarksDialog
			:open="isBookmarksDialogOpen"
			:song="song ?? null"
			:library-id="libraryId ?? -1"
			:voices="catalogVoices"
			:initial-file-id="bookmarksDialogFileId"
			:can-write="canWrite"
			@updated="handleUpdated"
			@close="isBookmarksDialogOpen = false" />

		<PdfExportDialog
			v-if="isExportPdfOpen"
			:open="isExportPdfOpen"
			mode="song"
			:song="song ?? null"
			:initial-file-id="selectedFile?.id ?? null"
			:active-voice-id="activeVoiceId"
			@close="isExportPdfOpen = false" />
	</div>
</template>

<style module>
.container {
	display: flex;
	flex-direction: column;
	width: 100%;
	height: 100%;
	min-width: 0;
	min-height: 0;
	overflow: hidden;
}

.header {
	margin-bottom: 12px;
}

.headerTop {
	display: flex;
	justify-content: space-between;
	align-items: center;
	gap: 16px;
	margin-bottom: 8px;
	min-width: 0;
}

.headerActions {
	display: flex;
	flex-shrink: 0;
	gap: 8px;
}

.title {
	margin: 0;
	font-size: 1.2rem;
	font-weight: 600;
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.loadingState {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 12px;
	flex: 1;
	min-height: 240px;
	color: var(--color-text-maxcontrast);
}

.hubWithSidebar {
	display: flex;
	flex: 1 1 0;
	align-items: stretch;
	gap: 16px;
	min-width: 0;
	min-height: 0;
	width: 100%;
	overflow: hidden;
}

.hubBody {
	flex: 1 1 0;
	min-width: 0;
	min-height: 0;
	overflow-y: auto;
	display: flex;
	flex-direction: column;
	gap: 16px;
	padding-bottom: 24px;
}

.heroCard {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16px;
	flex-wrap: wrap;
	padding: 14px 16px;
	border: 1px solid var(--color-border);
	border-radius: 12px;
	background: var(--color-background-hover);
}

.heroMetaBlock {
	flex: 1;
	min-width: 220px;
}

.heroCtaGroup {
	display: flex;
	align-items: center;
	gap: 8px;
	flex-wrap: wrap;
}

.audioDialogBody {
	padding: 8px 4px 12px;
	display: flex;
	flex-direction: column;
	gap: 12px;
}

.hubGrid {
	display: grid;
	grid-template-columns: minmax(0, 1.7fr) minmax(260px, 1fr);
	gap: 16px;
	align-items: start;
}

.mainCol,
.sideCol {
	display: flex;
	flex-direction: column;
	gap: 14px;
	min-width: 0;
}

.sideCard {
	padding: 14px;
	border: 1px solid var(--color-border);
	border-radius: 10px;
	background: var(--color-main-background);
	display: flex;
	flex-direction: column;
	gap: 10px;
}

.sideCardHeader {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.sideCardTitle {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	font-size: 0.85rem;
	font-weight: 700;
	text-transform: uppercase;
	letter-spacing: 0.04em;
	color: var(--color-text-maxcontrast);
}

button[type='button'].textLinkBtn {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	margin: 0;
	padding: 2px 6px;
	min-height: 24px;
	border: none;
	border-radius: 4px;
	background: transparent;
	color: var(--color-primary-element, #0082c9);
	font-size: 0.8rem;
	font-weight: 600;
	cursor: pointer;
}

.cardHeaderActions {
	display: inline-flex;
	align-items: center;
	gap: 8px;
}

.bookmarkList {
	display: flex;
	flex-direction: column;
	gap: 4px;
}

.notesText {
	margin: 0;
	white-space: pre-wrap;
	font-size: 0.9rem;
	line-height: 1.5;
}

.mutedHint {
	margin: 0;
	font-size: 0.84rem;
	color: var(--color-text-maxcontrast);
}

.midiList {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.midiRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	font-size: 0.85rem;
}

.midiMeta {
	color: var(--color-text-maxcontrast);
	font-size: 0.78rem;
}

.bookmarkRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	padding: 4px 8px;
	border: 1px solid var(--color-border);
	border-radius: 6px;
	background: var(--color-background-hover);
}

.bookmarkName {
	font-size: 0.88rem;
	font-weight: 500;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.bookmarkRowActions {
	display: inline-flex;
	align-items: center;
	gap: 2px;
	flex-shrink: 0;
}
</style>
