<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import MusicNoteOutlineIcon from 'vue-material-design-icons/MusicNoteOutline.vue'
import { showSuccess } from '@nextcloud/dialogs'
import ChevronLeftIcon from 'vue-material-design-icons/ChevronLeft.vue'
import AnnotatableFilePreview from '../file-preview/AnnotatableFilePreview.vue'
import DraggableFloatingDialog from '../DraggableFloatingDialog.vue'
import ScoreTacetPage from './ScoreTacetPage.vue'
import PlayerPlaybackBar from './PlayerPlaybackBar.vue'
import SetlistPerformanceBottomBar from '../setlists/SetlistPerformanceBottomBar.vue'
import SetlistPerformanceDrawer from '../setlists/SetlistPerformanceDrawer.vue'
import SetlistPerformancePageStrip, { type SetlistStripSong } from '../setlists/SetlistPerformancePageStrip.vue'
import SetlistPerformanceSettingsPanel from '../setlists/SetlistPerformanceSettingsPanel.vue'
import SetlistPerformanceSupplementalDrawer from '../setlists/SetlistPerformanceSupplementalDrawer.vue'
import SetlistPerformanceTopBar from '../setlists/SetlistPerformanceTopBar.vue'
import ConcertModeUnlockBadge from '../setlists/ConcertModeUnlockBadge.vue'
import PerformanceToolsButtons from '../setlists/PerformanceToolsButtons.vue'
import StageClockBadge from '../setlists/StageClockBadge.vue'
import SongPracticeButton from '../song-viewer/SongPracticeButton.vue'
import { setSongBookmarkFilePage, updateSongFileMeta } from '../../api/songFiles'
import { resolveBookmarkForFile } from '../../utils/bookmarks'
import { computeSetlistTiming, loadSetlistBreaks } from '../../utils/setlist-timing'
import {
	loadStageInputMapping,
	resolveMidiTriggerAction,
	saveStageInputMapping,
	type StageAction,
	type StageInputMapping,
} from '../../utils/stage-input-mapping'
import {
	resolveOrderedSongScoreFiles,
	isVoiceTacetForSong,
	resolveSongScoreFile,
	resolveSongSupplementalFiles,
	useActiveVoicePreference,
} from '../../composables/useActiveVoicePreference'
import { useAutoScroll } from '../../composables/useAutoScroll'
import { useHudAutoHide } from '../../composables/useHudAutoHide'
import { useMetronome } from '../../composables/useMetronome'
import { getSongPrimaryFileId, usePerformanceAnnotations } from '../../composables/usePerformanceAnnotations'
import { usePerformanceStageInput } from '../../composables/usePerformanceStageInput'
import { usePracticeSessionTracker } from '../../composables/usePracticeSessionTracker'
import { usePitchPipe } from '../../composables/usePitchPipe'
import { useScoreAppearance } from '../../composables/useScoreAppearance'
import { useSongPlayback } from '../../composables/useSongPlayback'
import { useWakeLock } from '../../composables/useWakeLock'
import { useWebMidi } from '../../composables/useWebMidi'
import {
	extractSongKeyPitchClass,
	extractSongTempo,
	extractSongTimeSignature,
} from '../../utils/music-tools'
import { filterApplicableMidiCommands } from '../../utils/web-midi'
import type { SheetAnnotation } from '../../types/annotation'
import type { LibraryData, SetlistFile, SetlistItem, Song, SongFile, Voice } from '../../types/song'
import { preloadCachedBinaryFile } from '../../utils/file-binary'
import { isPdfFile } from '../../utils/file'
import { getFileVersionToken, getVersionedFileUrl } from '../../utils/file-version'
import { resolveBookmarkPageBounds } from '../../utils/page-order'
import type { DoublePageTurnMode } from '../../utils/page-turn'
import {
	createLibraryPerformanceStore,
	createSetlistPerformanceStore,
	getEffectiveStageBackground,
	loadEffectivePerformanceSettings,
	type PerformanceLayoutChoice,
	type PerformanceViewerSettings,
	type PerformanceZoomChoice,
} from '../../utils/performance-settings'

const props = withDefaults(defineProps<{
	setlistId?: number
	setlistName?: string
	items: SetlistItem[]
	files?: SetlistFile[]
	songs: Song[]
	voices?: Voice[]
	libraryId: number
	initialIndex?: number
	preferredFileId?: string | number
	initialAnnotations?: SheetAnnotation[]
	canWrite?: boolean
	canInspect?: boolean
	autoStartPractice?: boolean
}>(), {
	setlistId: undefined,
	setlistName: '',
	files: () => [],
	voices: () => [],
	initialIndex: 0,
	preferredFileId: undefined,
	initialAnnotations: undefined,
	canWrite: true,
	canInspect: false,
	autoStartPractice: false,
})

const emit = defineEmits<{
	close: []
	'open-inspector': [song: Song]
	'updated-library': [data: LibraryData]
	'update:current-index': [index: number]
	'update:annotations': [annotations: SheetAnnotation[]]
}>()

const rootRef = ref<HTMLElement | null>(null)
const previewerRef = ref<InstanceType<typeof AnnotatableFilePreview> | null>(null)
const toolsButtonsRef = ref<InstanceType<typeof PerformanceToolsButtons> | null>(null)

const initialSettings = loadEffectivePerformanceSettings(props.libraryId, props.setlistId)

const currentIndex = ref(Math.min(Math.max(0, props.initialIndex), Math.max(0, props.items.length - 1)))
const startAtEnd = ref(false)
const skipFirstPageOnNextSong = ref(false)
const jumpTargetPage = ref<number | null>(null)
const isDrawerOpen = ref(false)
const isSettingsOpen = ref(false)
const isSupplementalDrawerOpen = ref(false)
const isPagePickerOpen = ref(false)
const isToolsPopoverOpen = ref(false)
const isPracticePopoverOpen = ref(false)
const isAppearancePopoverOpen = ref(false)
const isAutoScrollPopoverOpen = ref(false)
const isPlaybackPopoverOpen = ref(false)
const isAudioPlayerOpen = ref(false)
const isEditingAnnotations = ref(false)
const isConcertMode = ref(false)
const wasFullscreenOnMount = typeof document !== 'undefined' && Boolean(document.fullscreenElement)
const isFullscreen = ref(wasFullscreenOnMount)
let keepFullscreenOnUnmount = false

const isSetlistOverride = ref(initialSettings.overrideEnabled)
const showAnnotations = ref(initialSettings.settings.showAnnotations)
const interleaveSongs = ref(initialSettings.settings.interleaveSongs)
const backgroundColor = ref(initialSettings.settings.backgroundColor)
const tightCrop = ref(initialSettings.settings.tightCrop)

const { activeVoiceId } = useActiveVoicePreference(
	() => props.libraryId,
	() => props.setlistId,
)
const perSongFileOverride = reactive<Record<number, number>>({})

const {
	scoreColorMode,
	scoreBrightness,
	scoreSepia,
	isNightMode,
	apply: applyScoreAppearance,
	setMode: onUpdateScoreColorMode,
	toggleNight: onToggleNightMode,
	setBrightness: onUpdateScoreBrightness,
	setSepia: onUpdateScoreSepia,
} = useScoreAppearance({
	initial: initialSettings.settings,
	onChange: () => persistCurrentSettings(),
})
const effectiveOverlayBackground = computed(() =>
	getEffectiveStageBackground(backgroundColor.value, scoreColorMode.value, scoreSepia.value),
)

const layoutChoice = ref<PerformanceLayoutChoice>(initialSettings.settings.layoutChoice)
const doublePageTurnMode = ref<DoublePageTurnMode>(initialSettings.settings.doublePageTurnMode)
const zoomChoice = ref<PerformanceZoomChoice>(initialSettings.settings.zoomChoice)

const metronome = useMetronome()
const pitchPipe = usePitchPipe()
const setlistBreaks = computed(() =>
	props.setlistId && props.setlistId > 0 ? loadSetlistBreaks(props.libraryId, props.setlistId) : [],
)
const setlistTiming = computed(() =>
	computeSetlistTiming(props.items, setlistBreaks.value, currentIndex.value),
)
const autoScroll = useAutoScroll({
	getContainer: () => previewerRef.value?.getScrollContainer?.() ?? null,
	getSongDurationSeconds: () => currentSong.value?.duration ?? null,
	onBeforeStart: () => {
		if (effectiveLayout.value !== 'continuous') {
			onLayoutChange('continuous')
		}
	},
	initialSpeed: initialSettings.settings.autoScrollSpeed,
	initialDelay: initialSettings.settings.autoScrollDelay,
	onSettingsChange: () => persistCurrentSettings(),
})

const {
	isHudVisible,
	isHudUserPinned,
	clearHudTimer,
	scheduleHudAutoHide,
	toggleHud,
	togglePinHud,
	pauseHudAutoHide,
	resumeHudAutoHide,
} = useHudAutoHide(3000, () =>
	isDrawerOpen.value
	|| isSettingsOpen.value
	|| isSupplementalDrawerOpen.value
	|| isPagePickerOpen.value
	|| isToolsPopoverOpen.value
	|| isPracticePopoverOpen.value
	|| isAppearancePopoverOpen.value
	|| isAutoScrollPopoverOpen.value
	|| isPlaybackPopoverOpen.value
	|| isEditingAnnotations.value,
)

function onPracticePopoverOpenChange(open: boolean) {
	isPracticePopoverOpen.value = open
	if (open) {
		pauseHudAutoHide()
	} else {
		resumeHudAutoHide()
	}
}

useWakeLock()

function currentViewerSettings(): PerformanceViewerSettings {
	return {
		layoutChoice: layoutChoice.value,
		doublePageTurnMode: doublePageTurnMode.value,
		zoomChoice: zoomChoice.value,
		showAnnotations: showAnnotations.value,
		interleaveSongs: interleaveSongs.value,
		backgroundColor: backgroundColor.value,
		tightCrop: tightCrop.value,
		scoreColorMode: scoreColorMode.value,
		scoreBrightness: scoreBrightness.value,
		scoreSepia: scoreSepia.value,
		autoScrollSpeed: autoScroll.speedPxPerSec.value,
		autoScrollDelay: autoScroll.startDelaySeconds.value,
	}
}

function persistCurrentSettings() {
	if (props.libraryId <= 0) return
	const settings = currentViewerSettings()
	if (isSetlistOverride.value && props.setlistId && props.setlistId > 0) {
		createSetlistPerformanceStore(props.libraryId, props.setlistId).save({
			...settings,
			overrideEnabled: true,
		})
	} else {
		createLibraryPerformanceStore(props.libraryId).save(settings)
	}
}

function applySettingsToPreviewer(settings: PerformanceViewerSettings) {
	layoutChoice.value = settings.layoutChoice
	if (settings.layoutChoice === 'auto') {
		previewerRef.value?.setAutoLayout(true)
	} else {
		previewerRef.value?.setPageLayout(settings.layoutChoice)
	}
	doublePageTurnMode.value = settings.doublePageTurnMode
	previewerRef.value?.setDoublePageTurnMode(settings.doublePageTurnMode)
	zoomChoice.value = settings.zoomChoice
	previewerRef.value?.setZoomMode(settings.zoomChoice)
	if (showAnnotations.value !== settings.showAnnotations) {
		showAnnotations.value = settings.showAnnotations
		previewerRef.value?.toggleAnnotations()
	}
	interleaveSongs.value = settings.interleaveSongs
	backgroundColor.value = settings.backgroundColor
	tightCrop.value = settings.tightCrop
	applyScoreAppearance(settings)
	autoScroll.applySettings(settings)
}

function toggleSetlistOverride(enabled: boolean) {
	if (!props.setlistId || props.setlistId <= 0 || props.libraryId <= 0) return
	isSetlistOverride.value = enabled
	const setlistStore = createSetlistPerformanceStore(props.libraryId, props.setlistId)
	if (enabled) {
		setlistStore.save({
			...currentViewerSettings(),
			overrideEnabled: true,
		})
	} else {
		const libraryDefaults = createLibraryPerformanceStore(props.libraryId).get()
		setlistStore.save({
			...libraryDefaults,
			overrideEnabled: false,
		})
		applySettingsToPreviewer(libraryDefaults)
	}
}

function saveCurrentAsLibraryDefault() {
	if (props.libraryId <= 0) return
	createLibraryPerformanceStore(props.libraryId).save(currentViewerSettings())
}

function toggleSettingsPanel() {
	isSettingsOpen.value = !isSettingsOpen.value
	if (isSettingsOpen.value) {
		isDrawerOpen.value = false
	}
}

function toggleDrawer() {
	isDrawerOpen.value = !isDrawerOpen.value
	if (isDrawerOpen.value) {
		isSettingsOpen.value = false
	}
}

const songsById = computed(() => {
	const map = new Map<number, Song>()
	for (const song of props.songs) {
		map.set(song.id, song)
	}
	return map
})

const allVoices = computed<Voice[]>(() => {
	if (props.voices && props.voices.length > 0) return props.voices
	const map = new Map<number, Voice>()
	for (const s of props.songs) {
		for (const v of s.voices ?? []) {
			map.set(v.id, v)
		}
	}
	return Array.from(map.values())
})

const activeVoiceName = computed(() =>
	allVoices.value.find((v) => v.id === activeVoiceId.value)?.name ?? null,
)

const currentItem = computed<SetlistItem | null>(() => props.items[currentIndex.value] ?? null)

const currentSong = computed<Song | null>(() => {
	if (!currentItem.value) return null
	return songsById.value.get(currentItem.value.songId) ?? null
})

const tacetOverride = ref(false)
watch([() => currentSong.value?.id, activeVoiceId], () => {
	tacetOverride.value = false
})
const isCurrentSongTacet = computed(() =>
	!tacetOverride.value
	&& Boolean(activeVoiceName.value)
	&& isVoiceTacetForSong(currentSong.value, activeVoiceId.value),
)

const currentSongTitle = computed(() => {
	return currentSong.value?.title || currentItem.value?.songTitle || t('sheetmusic', 'Unknown Song')
})

const currentSongTempo = computed(() => extractSongTempo(currentSong.value))
const currentSongTimeSignature = computed(() => extractSongTimeSignature(currentSong.value))
const currentSongKeyPitchClass = computed(() => extractSongKeyPitchClass(currentSong.value))
const currentSongKeyLabel = computed(() => currentSong.value?.keys?.[0]?.name ?? null)
const metronomeBeatIndices = computed(() =>
	Array.from({ length: metronome.timeSignature.value.beats }, (_, i) => i),
)

watch(currentSong, (song) => {
	metronome.syncFromSong(song)
}, { immediate: true })

usePracticeSessionTracker({
	libraryId: computed(() => props.libraryId),
	songId: computed(() => currentSong.value?.id ?? null),
	songTitle: currentSongTitle,
	setlistId: computed(() => props.setlistId),
	setlistName: computed(() => props.setlistName),
})

const isSingleSongMode = computed(() => !props.setlistId && props.items.length === 1)

function pickBestScoreFileForItem(song: Song | null, item: SetlistItem | null, itemIdx: number): SongFile | null {
	if (!song) return null
	const manualOverride = perSongFileOverride[song.id]
	if (manualOverride) {
		const found = song.files?.find((f) => f.id === manualOverride)
		if (found) return found
	}
	const explicitPref = isSingleSongMode.value && itemIdx === 0
		? (props.preferredFileId ?? item?.preferredFileId)
		: item?.preferredFileId
	return resolveSongScoreFile(song, activeVoiceId.value, explicitPref)
}

function buildVersionedPath(file: SongFile | null, song?: Song | null): string {
	if (!file?.path) return ''
	return getVersionedFileUrl(file.path, getFileVersionToken(file, song))
}

function resolveItemBounds(item: SetlistItem | null, song: Song | null, file: SongFile | null) {
	const matchedBookmark = item?.bookmarkId
		? song?.bookmarks?.find((b) => b.id === item.bookmarkId) ?? null
		: null
	const scoreCount = song ? resolveOrderedSongScoreFiles(song, activeVoiceId.value).length : 0
	const resolvedBm = matchedBookmark
		? resolveBookmarkForFile(matchedBookmark, file?.id, scoreCount)
		: null
	const startPage = matchedBookmark
		? (resolvedBm?.mapped ? resolvedBm.pageNum : null)
		: (item?.pageNum ?? null)
	const endPage = matchedBookmark
		? (resolvedBm?.mapped ? resolvedBm.endPage : null)
		: (item?.endPage ?? null)
	return resolveBookmarkPageBounds({
		basePageOrder: file?.pageOrder ?? null,
		startPage,
		endPage,
	})
}

const currentScoreFiles = computed(() =>
	resolveOrderedSongScoreFiles(currentSong.value, activeVoiceId.value),
)
const currentFile = computed(() =>
	pickBestScoreFileForItem(currentSong.value, currentItem.value, currentIndex.value),
)
const currentFileId = computed(() => getSongPrimaryFileId(currentSong.value, currentFile.value))
const isCurrentFilePdf = computed(() => isPdfFile(currentFile.value?.path))
const canAnnotateCurrent = computed(() =>
	props.canWrite !== false && !isConcertMode.value && Boolean(currentSong.value) && currentFileId.value > 0 && props.libraryId > 0 && isCurrentFilePdf.value,
)
const canStylusQuickDraw = computed(() => canAnnotateCurrent.value && !isEditingAnnotations.value)
const currentFilePath = computed(() => buildVersionedPath(currentFile.value, currentSong.value))
const currentItemBounds = computed(() => resolveItemBounds(currentItem.value, currentSong.value, currentFile.value))
const currentPageOrder = computed(() => currentItemBounds.value.pageOrder)
const currentTargetPage = computed(() => {
	if (startAtEnd.value) return undefined
	if (jumpTargetPage.value !== null && jumpTargetPage.value >= 1) {
		return jumpTargetPage.value
	}
	const base = currentItemBounds.value.targetPage
	return skipFirstPageOnNextSong.value ? base + 1 : base
})

const currentSongSupplementalFiles = computed(() =>
	resolveSongSupplementalFiles(currentSong.value, activeVoiceId.value),
)
const hasAnySupplementalFiles = computed(() =>
	(props.files?.length ?? 0) > 0 || currentSongSupplementalFiles.value.length > 0,
)

function selectScoreFileForCurrentSong(fileId: number) {
	if (!currentSong.value) return
	perSongFileOverride[currentSong.value.id] = fileId
	jumpTargetPage.value = 1
}

const resolvedPerformanceBookmarks = computed(() =>
	(currentSong.value?.bookmarks ?? []).map((bm) => ({
		...bm,
		resolved: resolveBookmarkForFile(bm, currentFile.value?.id, currentScoreFiles.value.length),
	})),
)

const unmappedSetlistBookmark = computed(() => {
	const bmId = currentItem.value?.bookmarkId
	if (!bmId || !currentSong.value) return null
	const bm = currentSong.value.bookmarks?.find((b) => b.id === bmId)
	if (!bm) return null
	const res = resolveBookmarkForFile(bm, currentFile.value?.id, currentScoreFiles.value.length)
	return res.mapped ? null : { id: bm.id ?? bmId, name: bm.name }
})

function jumpToBookmarkPage(pageNum: number) {
	jumpTargetPage.value = pageNum
	previewerRef.value?.goToPage(pageNum)
	scheduleHudAutoHide()
}

async function handlePinBookmarkToCurrentPage(bookmarkId: number) {
	if (!currentSong.value || !currentFile.value?.id || props.libraryId <= 0 || props.canWrite === false) return
	const pageNum = Math.max(1, previewerRef.value?.currentPage ?? 1)
	try {
		const data = await setSongBookmarkFilePage(
			props.libraryId,
			currentSong.value.id,
			bookmarkId,
			Number(currentFile.value.id),
			pageNum,
		)
		emit('updated-library', data)
		showSuccess(t('sheetmusic', 'Bookmark pinned to page {page}.', { page: pageNum }))
	} catch {
		// Ignore transient save errors during stage performance
	}
}

// Playback (MIDI / Karaoke / Stems)
const playback = useSongPlayback({
	song: () => currentSong.value,
	activeVoiceId: () => activeVoiceId.value,
	voicesCatalog: () => allVoices.value,
})

watch(isAudioPlayerOpen, (open) => {
	if (open && playback.hasPlayback.value && playback.channels.value.length === 0) {
		const key = playback.selectedSourceKey.value ?? playback.availableSources.value[0]?.key
		if (key) {
			void playback.selectSource(key, false)
		}
	}
})

async function handleAssignPlaybackFileVoice(fileId: number, voiceId: number | null) {
	if (!currentSong.value || props.libraryId <= 0) return
	try {
		const data = await updateSongFileMeta(props.libraryId, currentSong.value.id, fileId, {
			voiceIds: voiceId ? [voiceId] : [],
		})
		emit('updated-library', data)
	} catch {
		// Ignore transient save errors during stage performance
	}
}

// Hardware Web MIDI (Incoming pedal triggers + Outgoing Song MIDI commands)
const stageInputMapping = ref<StageInputMapping>(loadStageInputMapping())

const webMidi = useWebMidi({
	onTrigger: (token) => {
		const action = resolveMidiTriggerAction(token, stageInputMapping.value)
		if (!action || action === 'none') return
		if (action === 'next-page' || action === 'autoscroll-or-next-page') {
			handleNextPage()
		} else if (action === 'prev-page') {
			handlePrevPage()
		} else if (action === 'toggle-hud') {
			if (!isConcertMode.value) toggleHud()
		} else {
			handleMappedStageAction(action)
		}
	},
})

const manualMidiCommands = computed(() =>
	filterApplicableMidiCommands(
		currentSong.value?.midiCommands,
		activeVoiceId.value,
		currentFile.value?.id ?? null,
		'manual',
	),
)

watch(
	[() => currentSong.value?.id, activeVoiceId, () => currentFile.value?.id],
	() => {
		if (currentSong.value?.midiCommands?.length) {
			webMidi.sendSongLoadCommands(
				currentSong.value.midiCommands,
				activeVoiceId.value,
				currentFile.value?.id ?? null,
			)
		}
	},
	{ immediate: true },
)

const setlistStripSongs = computed<SetlistStripSong[]>(() => {
	return props.items.map((item, idx) => {
		const song = songsById.value.get(item.songId) ?? null
		const file = pickBestScoreFileForItem(song, item, idx)
		const filePath = buildVersionedPath(file, song)
		const title = song?.title || item.songTitle || t('sheetmusic', 'Unknown Song')
		const bounds = resolveItemBounds(item, song, file)
		const pageCount = bounds.boundedPageCount ?? (file?.pageCount && file.pageCount > 0 ? file.pageCount : 1)
		return {
			itemIndex: idx,
			title,
			bookmarkName: item.bookmarkName,
			filePath,
			pageOrder: bounds.pageOrder,
			pageCount,
		}
	})
})

const nextItem = computed<SetlistItem | null>(() => props.items[currentIndex.value + 1] ?? null)
const nextSong = computed<Song | null>(() => {
	if (!nextItem.value) return null
	return songsById.value.get(nextItem.value.songId) ?? null
})
const nextFile = computed(() => pickBestScoreFileForItem(nextSong.value, nextItem.value, currentIndex.value + 1))
const nextFilePath = computed(() => buildVersionedPath(nextFile.value, nextSong.value))
const nextItemBounds = computed(() => resolveItemBounds(nextItem.value, nextSong.value, nextFile.value))
const nextPageOrder = computed(() => nextItemBounds.value.pageOrder)
const nextTargetPage = computed(() => nextItemBounds.value.targetPage)

const effectiveLayout = computed(() => {
	if (layoutChoice.value !== 'auto') return layoutChoice.value
	return previewerRef.value?.pageLayout ?? 'single'
})
const currentPageDisplay = computed(() => previewerRef.value?.currentPageDisplay ?? '1')
const totalPages = computed(() => previewerRef.value?.totalPages ?? 1)
const hasPrevSong = computed(() => currentIndex.value > 0)
const hasNextSong = computed(() => currentIndex.value < props.items.length - 1)

const {
	annotations: loadedAnnotations,
	annotationLayers: perfAnnotationLayers,
	preloadSongAnnotations,
	onToggleLayerVisibility,
} = usePerformanceAnnotations({
	libraryId: computed(() => props.libraryId),
	currentSong,
	currentFile,
	currentFileId,
	isSingleSongMode,
	initialAnnotations: computed(() => props.initialAnnotations),
	canStylusQuickDraw,
	showAnnotations,
	onEnsureAnnotationsVisible: () => {
		showAnnotations.value = true
		previewerRef.value?.toggleAnnotations()
	},
	onEmitAnnotations: (list) => emit('update:annotations', list),
})

const activeAnnotationLayers = computed(() =>
	previewerRef.value?.annotationLayers ?? perfAnnotationLayers.value,
)

function handleToggleLayer(layerId: number) {
	if (previewerRef.value?.toggleLayerVisibility) {
		previewerRef.value.toggleLayerVisibility(layerId)
		const layers = previewerRef.value.annotationLayers
		const toggled = layers?.find((l) => l.id === layerId)
		if (toggled?.visible && !showAnnotations.value) {
			showAnnotations.value = true
			previewerRef.value.toggleAnnotations()
		}
	} else {
		onToggleLayerVisibility(layerId)
	}
}

function handleAnnotationsUpdated(next: SheetAnnotation[]) {
	loadedAnnotations.value = next
	if (isSingleSongMode.value) {
		emit('update:annotations', next)
	}
}

function preloadAdjacentSongs() {
	const candidateIndices = [
		currentIndex.value + 1,
		currentIndex.value - 1,
		currentIndex.value + 2,
	]
	const seenPaths = new Set<string>()
	const seenAnnotationKeys = new Set<string>()
	for (const idx of candidateIndices) {
		const item = props.items[idx]
		if (!item) continue
		const song = songsById.value.get(item.songId) ?? null
		const file = pickBestScoreFileForItem(song, item, idx)
		const filePath = buildVersionedPath(file, song)
		if (filePath && isPdfFile(filePath) && !seenPaths.has(filePath)) {
			seenPaths.add(filePath)
			void preloadCachedBinaryFile(filePath, { requirePdfHeader: true })
		}
		preloadSongAnnotations(song, file, seenAnnotationKeys)
	}
}

watch(currentIndex, (index) => {
	previewerRef.value?.exitEditMode()
	emit('update:current-index', index)
	preloadAdjacentSongs()
}, { immediate: true })

function goToSong(index: number, openAtEnd = false, skipFirstPage = false, explicitTargetPage: number | null = null) {
	if (index < 0 || index >= props.items.length) return
	startAtEnd.value = openAtEnd
	skipFirstPageOnNextSong.value = skipFirstPage
	jumpTargetPage.value = explicitTargetPage
	currentIndex.value = index
	isDrawerOpen.value = false
	isPagePickerOpen.value = false
	scheduleHudAutoHide()
}

function onJumpToPage(payload: { itemIndex: number; page: number }) {
	if (payload.itemIndex === currentIndex.value) {
		previewerRef.value?.goToPage(payload.page)
		isPagePickerOpen.value = false
		scheduleHudAutoHide()
		return
	}
	goToSong(payload.itemIndex, false, false, payload.page)
}

function handleNextPage() {
	const interleaveSlot = previewerRef.value?.nextSongInterleaveSlot ?? null
	const turned = previewerRef.value?.nextPage()
	if (!turned && hasNextSong.value) {
		const shouldSkipFirst = interleaveSlot === 'right'
			&& (doublePageTurnMode.value === 'half' || doublePageTurnMode.value === 'spread')
		goToSong(currentIndex.value + 1, false, shouldSkipFirst)
	}
}

function handlePrevPage() {
	const turned = previewerRef.value?.prevPage()
	if (!turned && hasPrevSong.value) {
		goToSong(currentIndex.value - 1, true)
	}
}

function onLayoutChange(choice: PerformanceLayoutChoice) {
	layoutChoice.value = choice
	if (choice === 'auto') {
		previewerRef.value?.setAutoLayout(true)
	} else {
		previewerRef.value?.setPageLayout(choice)
	}
	persistCurrentSettings()
}

function onDoublePageTurnModeChange(mode: DoublePageTurnMode) {
	doublePageTurnMode.value = mode
	previewerRef.value?.setDoublePageTurnMode(mode)
	persistCurrentSettings()
}

function onToggleInterleave() {
	interleaveSongs.value = !interleaveSongs.value
	persistCurrentSettings()
}

function onUpdateBackgroundColor(color: string) {
	backgroundColor.value = color
	persistCurrentSettings()
}

function onUpdateTightCrop(enabled: boolean) {
	tightCrop.value = enabled
	persistCurrentSettings()
}

function onZoomToggle() {
	const next = zoomChoice.value === 'fit-page' ? 'fit-width' : 'fit-page'
	zoomChoice.value = next
	previewerRef.value?.setZoomMode(next)
	persistCurrentSettings()
}

function onZoomSelect(value: string) {
	if (value === 'fit-page' || value === 'fit-width') {
		zoomChoice.value = value
		previewerRef.value?.setZoomMode(value)
		persistCurrentSettings()
	} else {
		previewerRef.value?.setZoomValue(value)
	}
}

function onZoomIn() {
	previewerRef.value?.zoomIn()
}

function onZoomOut() {
	previewerRef.value?.zoomOut()
}

function onToggleAnnotations() {
	showAnnotations.value = !showAnnotations.value
	previewerRef.value?.toggleAnnotations()
	persistCurrentSettings()
}

async function toggleFullscreen() {
	try {
		const target = document.documentElement?.requestFullscreen ? document.documentElement : rootRef.value
		if (!document.fullscreenElement && target?.requestFullscreen) {
			await target.requestFullscreen()
		} else if (document.fullscreenElement && document.exitFullscreen) {
			await document.exitFullscreen()
		}
	} catch {
		// Fullscreen API may be blocked by browser policy
	}
}

function handleStop() {
	keepFullscreenOnUnmount = true
}

function enterConcertMode() {
	previewerRef.value?.exitEditMode()
	toolsButtonsRef.value?.closeOpenPopover()
	isSettingsOpen.value = false
	isDrawerOpen.value = false
	isSupplementalDrawerOpen.value = false
	isPagePickerOpen.value = false
	isAppearancePopoverOpen.value = false
	isAutoScrollPopoverOpen.value = false
	isConcertMode.value = true
	clearHudTimer()
	isHudVisible.value = false
}

function exitConcertMode() {
	isConcertMode.value = false
	isHudVisible.value = true
	scheduleHudAutoHide()
}

function handleFullscreenChange() {
	isFullscreen.value = Boolean(document.fullscreenElement)
}

function onUpdateStageInputMapping(next: StageInputMapping) {
	stageInputMapping.value = next
	saveStageInputMapping(next)
}

function handleMappedStageAction(action: StageAction) {
	if (action === 'next-song') {
		if (hasNextSong.value) goToSong(currentIndex.value + 1, false)
		return
	}
	if (action === 'prev-song') {
		if (hasPrevSong.value) goToSong(currentIndex.value - 1, false)
		return
	}
	if (action === 'toggle-playback') {
		void playback.togglePlay()
		return
	}
	if (isConcertMode.value) return
	if (action === 'toggle-metronome') {
		metronome.toggle()
	} else if (action === 'toggle-autoscroll') {
		autoScroll.toggle()
	} else if (action === 'toggle-night-mode') {
		onToggleNightMode()
	} else if (action === 'toggle-annotations') {
		onToggleAnnotations()
	}
}

const { onStageTouchStart, onStageTouchEnd, onStageClick } = usePerformanceStageInput({
	isScrollMode: () => effectiveLayout.value === 'continuous',
	isPanningOrPinching: () => Boolean(
		isEditingAnnotations.value
		|| previewerRef.value?.wasRecentlyPinching?.()
		|| previewerRef.value?.wasRecentlyDragging?.(),
	),
	canPanHorizontally: () => Boolean(previewerRef.value?.canPanHorizontally?.()),
	getInputMapping: () => stageInputMapping.value,
	onNextPage: handleNextPage,
	onPrevPage: handlePrevPage,
	onToggleHud: () => {
		if (isConcertMode.value || isEditingAnnotations.value) return
		toggleHud()
	},
	onAction: handleMappedStageAction,
	onSpace: () => {
		if (effectiveLayout.value === 'continuous' || autoScroll.isActive.value || autoScroll.isPaused.value) {
			autoScroll.toggle()
			return true
		}
		return false
	},
	onStageTap: () => {
		if (autoScroll.isActive.value) {
			autoScroll.pause()
			return true
		}
		return false
	},
	onEscape: () => {
		if (isConcertMode.value) {
			return
		}
		if (isEditingAnnotations.value) {
			previewerRef.value?.exitEditMode()
			return
		}
		if (toolsButtonsRef.value?.closeOpenPopover()) {
			return
		}
		if (isAutoScrollPopoverOpen.value) {
			isAutoScrollPopoverOpen.value = false
		} else if (isAppearancePopoverOpen.value) {
			isAppearancePopoverOpen.value = false
		} else if (isPagePickerOpen.value) {
			isPagePickerOpen.value = false
		} else if (isSupplementalDrawerOpen.value) {
			isSupplementalDrawerOpen.value = false
		} else if (isSettingsOpen.value) {
			isSettingsOpen.value = false
		} else if (isDrawerOpen.value) {
			isDrawerOpen.value = false
		} else {
			emit('close')
		}
	},
})

watch(currentIndex, () => {
	autoScroll.stop()
})

onMounted(() => {
	document.addEventListener('fullscreenchange', handleFullscreenChange)
	handleFullscreenChange()
	scheduleHudAutoHide()
	if (
		stageInputMapping.value.midiNextTrigger
		|| stageInputMapping.value.midiPrevTrigger
		|| stageInputMapping.value.midiPlaybackTrigger
		|| stageInputMapping.value.midiAuxTrigger
		|| (currentSong.value?.midiCommands?.length ?? 0) > 0
	) {
		void webMidi.connect()
	}
})

onUnmounted(() => {
	document.removeEventListener('fullscreenchange', handleFullscreenChange)
	if (!wasFullscreenOnMount && !keepFullscreenOnUnmount && document.fullscreenElement && document.exitFullscreen) {
		document.exitFullscreen().catch(() => {})
	}
})
</script>

<template>
	<Teleport to="body">
		<div
			ref="rootRef"
			:class="[$style.overlay, isNightMode && $style.nightChrome]"
			:style="effectiveOverlayBackground ? { backgroundColor: effectiveOverlayBackground } : undefined"
			:data-night-chrome="isNightMode ? 'true' : 'false'"
			:data-concert-mode="isConcertMode ? 'true' : 'false'"
			role="dialog"
			aria-modal="true"
			:aria-label="setlistName || currentSongTitle">
			<ConcertModeUnlockBadge
				v-if="isConcertMode"
				@unlock="exitConcertMode" />

			<StageClockBadge
				v-if="!isEditingAnnotations"
				:remaining-seconds="setlistTiming.remainingSeconds"
				:total-seconds="setlistTiming.totalSeconds"
				:hud-visible="isHudVisible"
				:concert-mode="isConcertMode"
				@pause-auto-hide="pauseHudAutoHide"
				@resume-auto-hide="resumeHudAutoHide" />

			<SetlistPerformanceTopBar
				:visible="isHudVisible && !isConcertMode"
				:setlist-name="setlistName"
				:song-title="currentSongTitle"
				:bookmark-name="currentItem?.bookmarkName"
				:item-index="currentIndex"
				:item-count="items.length"
				:show-item-counter="!isSingleSongMode"
				:song-key-label="currentSongKeyLabel"
				:song-tempo="currentSongTempo"
				:score-files="currentScoreFiles"
				:selected-file-id="currentFile?.id ?? null"
				:voices="allVoices"
				:active-voice-id="activeVoiceId"
				:bookmarks="resolvedPerformanceBookmarks"
				:unmapped-bookmark="unmappedSetlistBookmark"
				:current-page="previewerRef?.currentPage ?? 1"
				:can-write="canWrite"
				:manual-midi-commands="manualMidiCommands"
				:can-inspect="canInspect && Boolean(currentSong)"
				:can-annotate="canAnnotateCurrent"
				:is-editing-annotations="isEditingAnnotations"
				:show-annotations="showAnnotations"
				:annotation-layers="activeAnnotationLayers"
				:is-hud-pinned="isHudUserPinned"
				:is-fullscreen="isFullscreen"
				:show-settings-button="true"
				:is-settings-open="isSettingsOpen"
				:is-setlist-override="isSetlistOverride"
				@exit="emit('close')"
				@stop="handleStop"
				@open-inspector="currentSong && emit('open-inspector', currentSong)"
				@open-pitch-pipe="toolsButtonsRef?.openPitchPipe('pipe')"
				@open-tuner="toolsButtonsRef?.openTuner()"
				@open-metronome="toolsButtonsRef?.openMetronome()"
				@select-score-file="selectScoreFileForCurrentSong"
				@jump-to-bookmark="jumpToBookmarkPage"
				@pin-bookmark="handlePinBookmarkToCurrentPage"
				@send-midi-command="webMidi.sendCommand($event)"
				@toggle-edit-annotations="previewerRef?.toggleEditMode()"
				@toggle-annotations="onToggleAnnotations"
				@toggle-layer-visibility="handleToggleLayer"
				@toggle-pin-hud="togglePinHud"
				@toggle-settings="toggleSettingsPanel"
				@enter-concert-mode="enterConcertMode"
				@toggle-fullscreen="toggleFullscreen"
				@pause-auto-hide="pauseHudAutoHide"
				@resume-auto-hide="resumeHudAutoHide">
				<template #tools>
					<NcButton
						v-if="playback.hasPlayback.value"
						:variant="isAudioPlayerOpen || playback.isPlaying.value ? 'primary' : 'tertiary'"
						:aria-pressed="isAudioPlayerOpen"
						:title="t('sheetmusic', 'Audio & MIDI Player')"
						:aria-label="t('sheetmusic', 'Audio & MIDI Player')"
						data-test="performance-audio-toggle"
						@click="isAudioPlayerOpen = !isAudioPlayerOpen">
						<template #icon><MusicNoteOutlineIcon :size="20" /></template>
					</NcButton>
					<SongPracticeButton
						v-if="(currentSong?.id ?? currentItem?.songId ?? 0) > 0 && libraryId > 0"
						:library-id="libraryId"
						:song-id="currentSong?.id ?? currentItem?.songId ?? 0"
						:song-title="currentSongTitle"
						:target-bpm="currentSongTempo"
						:synced-bpm="metronome.bpm.value"
						:auto-start="autoStartPractice"
						button-variant="tertiary"
						@update:synced-bpm="metronome.setBpm($event)"
						@update:open="onPracticePopoverOpenChange" />
					<PerformanceToolsButtons
						ref="toolsButtonsRef"
						:bpm="metronome.bpm.value"
						:time-signature="metronome.timeSignature.value"
						:is-metronome-running="metronome.isRunning.value"
						:current-beat="metronome.currentBeat.value"
						:accent-first-beat="metronome.accentFirstBeat.value"
						:sound-enabled="metronome.soundEnabled.value"
						:visual-flash-enabled="metronome.visualFlashEnabled.value"
						:song-tempo="currentSongTempo"
						:song-time-signature="currentSongTimeSignature"
						:active-pitch-class="pitchPipe.activePitchClass.value"
						:active-note-label="pitchPipe.activeNoteLabel.value"
						:active-frequency="pitchPipe.activeFrequency.value"
						:octave="pitchPipe.octave.value"
						:a4-hz="pitchPipe.a4Hz.value"
						:waveform="pitchPipe.waveform.value"
						:song-key-pitch-class="currentSongKeyPitchClass"
						:song-key-label="currentSongKeyLabel"
						@toggle-metronome="metronome.toggle()"
						@update:bpm="metronome.setBpm($event)"
						@adjust-bpm="metronome.adjustBpm($event)"
						@update:time-signature="metronome.setTimeSignature($event)"
						@tap-tempo="metronome.tapTempo()"
						@update:accent-first-beat="metronome.accentFirstBeat.value = $event"
						@update:sound-enabled="metronome.soundEnabled.value = $event"
						@update:visual-flash-enabled="metronome.visualFlashEnabled.value = $event"
						@sync-song-tempo="metronome.syncFromSong(currentSong)"
						@toggle-note="pitchPipe.toggleNote($event)"
						@stop-pitch="pitchPipe.stop()"
						@update:octave="pitchPipe.setOctave($event)"
						@update:a4-hz="pitchPipe.setA4Hz($event)"
						@update:waveform="pitchPipe.setWaveform($event)"
						@update:any-open="isToolsPopoverOpen = $event"
						@pause-auto-hide="pauseHudAutoHide"
						@resume-auto-hide="resumeHudAutoHide" />
				</template>
			</SetlistPerformanceTopBar>

			<div
				v-if="metronome.isRunning.value && metronome.visualFlashEnabled.value"
				:class="[$style.metronomePulseOverlay, isHudVisible && $style.metronomePulseBelowHud]"
				aria-hidden="true"
				data-test="performance-metronome-pulse">
				<span
					v-for="idx in metronomeBeatIndices"
					:key="idx"
					:class="[
						$style.pulseDot,
						idx === 0 && metronome.accentFirstBeat.value && $style.pulseDotAccent,
						metronome.currentBeat.value === idx && $style.pulseDotActive,
					]" />
			</div>

			<div
				:class="[$style.stage, isHudVisible && !isConcertMode && isEditingAnnotations && $style.stageBelowTopBar]"
				@click="onStageClick"
				@touchstart.passive="onStageTouchStart"
				@touchend.passive="onStageTouchEnd">
				<ScoreTacetPage
					v-if="isCurrentSongTacet"
					:song-title="currentSongTitle"
					:voice-name="activeVoiceName || ''"
					:score-color-mode="scoreColorMode"
					:score-sepia="scoreSepia"
					:score-brightness="scoreBrightness"
					@show-fallback="tacetOverride = true" />
				<AnnotatableFilePreview
					v-else-if="currentFilePath"
					ref="previewerRef"
					:file-path="currentFilePath"
					:page-order="currentPageOrder"
					:target-page="currentTargetPage"
					:start-at-end="startAtEnd"
					:annotations="loadedAnnotations"
					:annotation-context="{
						libraryId,
						songId: currentSong?.id ?? 0,
						fileId: currentFileId,
					}"
					:can-annotate="canAnnotateCurrent"
					:stylus-quick-draw="canStylusQuickDraw"
					:show-annotations="showAnnotations"
					:bookmarks="currentSong?.bookmarks ?? []"
					:hide-toolbar="true"
					:show-external-button="false"
					:no-padding="true"
					:initial-page-layout="layoutChoice"
					:initial-double-page-turn-mode="doublePageTurnMode"
					:initial-zoom-mode="zoomChoice"
					:next-file-path="nextFilePath"
					:next-target-page="nextTargetPage"
					:next-page-order="nextPageOrder"
					:interleave-songs="interleaveSongs"
					:interleaved-start="skipFirstPageOnNextSong"
					:background-color="backgroundColor"
					:tight-crop="tightCrop"
					:score-color-mode="scoreColorMode"
					:score-brightness="scoreBrightness"
					:score-sepia="scoreSepia"
					:lock-zoom="isConcertMode"
					:file-id="currentFile?.fileId"
					:initial-crop-boxes="currentFile?.cropBoxes ?? null"
					:next-file-id="nextFile?.fileId"
					:next-initial-crop-boxes="nextFile?.cropBoxes ?? null"
					@update:annotations="handleAnnotationsUpdated"
					@update:is-editing="isEditingAnnotations = $event" />
				<div v-else :class="$style.stageCard" data-test="player-empty-score-card">
					<h2 :class="$style.stageCardTitle">{{ currentSongTitle }}</h2>
					<div :class="$style.stageCardPills">
						<span v-if="currentSongKeyLabel" :class="$style.stageCardPill">{{ t('sheetmusic', 'Key: {key}', { key: currentSongKeyLabel }) }}</span>
						<span v-if="currentSongTempo" :class="$style.stageCardPill">{{ currentSongTempo }} BPM</span>
						<span v-if="currentSong?.signatures?.[0]?.name" :class="$style.stageCardPill">{{ currentSong.signatures[0].name }}</span>
					</div>
					<p :class="$style.stageCardEmptyHint">
						{{ t('sheetmusic', 'No visual score file attached to this song.') }}
					</p>
				</div>

				<DraggableFloatingDialog
					:open="isAudioPlayerOpen && playback.hasPlayback.value && !isConcertMode"
					:title="t('sheetmusic', 'Audio & MIDI Player')"
					:initial-top="64"
					:initial-right="16"
					dialog-test-id="performance-audio-player-dialog"
					@close="isAudioPlayerOpen = false">
					<PlayerPlaybackBar
						:visible="true"
						:has-playback="playback.hasPlayback.value"
						:is-loading="playback.isLoading.value"
						:is-playing="playback.isPlaying.value"
						:current-time="playback.currentTime.value"
						:duration="playback.duration.value"
						:playback-rate="playback.playbackRate.value"
						:bpm="playback.bpm.value"
						:stereo-balance="playback.stereoBalance.value"
						:loop-a="playback.loopA.value"
						:loop-b="playback.loopB.value"
						:loop-enabled="playback.loopEnabled.value"
						:play-along-mute-my-voice="playback.playAlongMuteMyVoice.value"
						:active-voice-id="activeVoiceId"
						:active-voice-name="activeVoiceName"
						:sources="playback.availableSources.value"
						:selected-source-key="playback.selectedSourceKey.value"
						:engine-kind="playback.activeEngineKind.value"
						:channels="playback.channels.value"
						:voices="allVoices"
						:can-write="canWrite"
						:docked-in-stage="false"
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
						@assign-file-voice="handleAssignPlaybackFileVoice"
						@update:popover-open="isPlaybackPopoverOpen = $event"
						@pause-auto-hide="pauseHudAutoHide"
						@resume-auto-hide="resumeHudAutoHide" />
				</DraggableFloatingDialog>

				<button
					v-if="(autoScroll.isActive.value || autoScroll.isPaused.value) && !isHudVisible"
					type="button"
					:class="$style.autoScrollPill"
					data-test="performance-autoscroll-pill"
					@click.stop="autoScroll.toggle()">
					<template v-if="autoScroll.countdownRemaining.value > 0">
						{{ t('sheetmusic', 'Auto-scroll in {sec}s…', { sec: autoScroll.countdownRemaining.value }) }}
					</template>
					<template v-else-if="autoScroll.isRunning.value">
						{{ t('sheetmusic', 'Auto-scrolling · Tap to pause') }}
					</template>
					<template v-else>
						{{ t('sheetmusic', 'Auto-scroll paused · Tap to resume') }}
					</template>
				</button>

				<button
					v-if="hasAnySupplementalFiles && isHudVisible && !isConcertMode && !isSupplementalDrawerOpen"
					type="button"
					:class="$style.supplementalEdgeButton"
					:aria-label="t('sheetmusic', 'Open setlist notes')"
					:title="t('sheetmusic', 'Supplemental Notes')"
					@click.stop="isSupplementalDrawerOpen = true"
					@mouseenter="pauseHudAutoHide"
					@mouseleave="resumeHudAutoHide">
					<ChevronLeftIcon :size="24" />
				</button>
			</div>

			<SetlistPerformancePageStrip
				:open="isPagePickerOpen"
				:songs="setlistStripSongs"
				:current-item-index="currentIndex"
				:current-page="previewerRef?.currentPage ?? 1"
				@select="onJumpToPage"
				@close="isPagePickerOpen = false"
				@pause-auto-hide="pauseHudAutoHide"
				@resume-auto-hide="resumeHudAutoHide" />

			<SetlistPerformanceBottomBar
				:visible="isHudVisible && !isConcertMode"
				:has-prev-song="hasPrevSong"
				:has-next-song="hasNextSong"
				:can-go-prev-page="Boolean(previewerRef?.canGoPrev)"
				:can-go-next-page="Boolean(previewerRef?.canGoNext)"
				:current-page-display="currentPageDisplay"
				:total-pages="totalPages"
				:layout-choice="layoutChoice"
				:effective-layout="effectiveLayout"
				:double-page-turn-mode="doublePageTurnMode"
				:zoom-choice="zoomChoice"
				:zoom-mode="previewerRef?.zoomMode ?? zoomChoice"
				:zoom-scale="previewerRef?.effectiveScale ?? 1"
				:interleave-songs="interleaveSongs"
				:tight-crop="tightCrop"
				:score-color-mode="scoreColorMode"
				:score-brightness="scoreBrightness"
				:score-sepia="scoreSepia"
				:is-appearance-popover-open="isAppearancePopoverOpen"
				:auto-scroll-mode="autoScroll.mode.value"
				:auto-scroll-speed="autoScroll.speedPxPerSec.value"
				:auto-scroll-delay="autoScroll.startDelaySeconds.value"
				:auto-scroll-running="autoScroll.isRunning.value"
				:auto-scroll-paused="autoScroll.isPaused.value"
				:auto-scroll-countdown="autoScroll.countdownRemaining.value"
				:song-duration-seconds="currentSong?.duration ?? null"
				:is-auto-scroll-popover-open="isAutoScrollPopoverOpen"
				:is-page-picker-open="isPagePickerOpen"
				:is-drawer-open="isDrawerOpen"
				:show-setlist-controls="!isSingleSongMode"
				@prev-song="goToSong(currentIndex - 1, false)"
				@prev-page="handlePrevPage"
				@next-page="handleNextPage"
				@next-song="goToSong(currentIndex + 1, false)"
				@change-layout="onLayoutChange"
				@change-double-page-turn-mode="onDoublePageTurnModeChange"
				@toggle-zoom="onZoomToggle"
				@zoom-in="onZoomIn"
				@zoom-out="onZoomOut"
				@select-zoom="onZoomSelect"
				@toggle-interleave="onToggleInterleave"
				@toggle-tight-crop="onUpdateTightCrop(!tightCrop)"
				@toggle-night-mode="onToggleNightMode"
				@update:score-color-mode="onUpdateScoreColorMode"
				@update:score-brightness="onUpdateScoreBrightness"
				@update:score-sepia="onUpdateScoreSepia"
				@update:appearance-popover-open="isAppearancePopoverOpen = $event"
				@toggle-auto-scroll="autoScroll.toggle()"
				@reset-auto-scroll-top="autoScroll.resetToTop()"
				@update:auto-scroll-mode="autoScroll.setMode($event)"
				@update:auto-scroll-speed="autoScroll.setSpeed($event)"
				@adjust-auto-scroll-speed="autoScroll.adjustSpeed($event)"
				@update:auto-scroll-delay="autoScroll.setStartDelay($event)"
				@update:auto-scroll-popover-open="isAutoScrollPopoverOpen = $event"
				@toggle-page-picker="isPagePickerOpen = !isPagePickerOpen"
				@toggle-drawer="toggleDrawer"
				@pause-auto-hide="pauseHudAutoHide"
				@resume-auto-hide="resumeHudAutoHide" />

			<SetlistPerformanceDrawer
				v-if="!isSingleSongMode"
				:open="isDrawerOpen"
				:setlist-name="setlistName"
				:items="items"
				:breaks="setlistBreaks"
				:current-index="currentIndex"
				@close="toggleDrawer"
				@select="goToSong($event, false)" />

			<SetlistPerformanceSettingsPanel
				:open="isSettingsOpen"
				:setlist-name="setlistName"
				:show-setlist-scope="Boolean(setlistId && setlistId > 0)"
				:is-setlist-override="isSetlistOverride"
				:background-color="backgroundColor"
				:tight-crop="tightCrop"
				:score-color-mode="scoreColorMode"
				:score-brightness="scoreBrightness"
				:score-sepia="scoreSepia"
				:stage-input-mapping="stageInputMapping"
				:web-midi="webMidi"
				@close="toggleSettingsPanel"
				@update:stage-input-mapping="onUpdateStageInputMapping"
				@update:is-setlist-override="toggleSetlistOverride"
				@update:background-color="onUpdateBackgroundColor"
				@update:tight-crop="onUpdateTightCrop"
				@update:score-color-mode="onUpdateScoreColorMode"
				@update:score-brightness="onUpdateScoreBrightness"
				@update:score-sepia="onUpdateScoreSepia"
				@save-as-library-default="saveCurrentAsLibraryDefault" />

			<SetlistPerformanceSupplementalDrawer
				:open="isSupplementalDrawerOpen"
				:library-id="libraryId"
				:setlist-id="setlistId ?? 0"
				:files="files"
				:song-files="currentSongSupplementalFiles"
				:song="currentSong"
				@close="isSupplementalDrawerOpen = false" />
		</div>
	</Teleport>
</template>

<style module>
.overlay {
	position: fixed;
	inset: 0;
	width: 100vw;
	height: 100vh;
	z-index: 100000;
	display: flex;
	flex-direction: column;
	background-color: var(--color-main-background, #ffffff);
	color: var(--color-main-text);
}

.nightChrome {
	color-scheme: dark;
	--color-main-background: #141416;
	--color-background-hover: #222226;
	--color-background-dark: #26262b;
	--color-main-text: #e8e8ec;
	--color-text-maxcontrast: #a4a4b0;
	--color-border: #2e2e35;
	--color-border-dark: #44444e;
	--color-primary-light: rgba(0, 130, 201, 0.25);
}

.stage {
	position: relative;
	z-index: 1;
	isolation: isolate;
	flex: 1;
	min-height: 0;
	display: flex;
	flex-direction: column;
	overflow: hidden;
	user-select: none;
}

.stageBelowTopBar {
	padding-top: 56px;
}

.stageCard {
	margin: auto;
	max-width: min(640px, calc(100vw - 32px));
	padding: 28px 32px;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 14px;
	text-align: center;
	border: 1px solid var(--color-border);
	border-radius: 16px;
	background: var(--color-background-hover);
}

.stageCardTitle {
	margin: 0;
	font-size: 1.5rem;
	font-weight: 700;
}

.stageCardPills {
	display: flex;
	flex-wrap: wrap;
	justify-content: center;
	gap: 8px;
}

.stageCardPill {
	padding: 3px 10px;
	border-radius: 999px;
	background: var(--color-main-background);
	border: 1px solid var(--color-border);
	font-size: 0.85rem;
	font-weight: 600;
}

.stageCardNotes {
	margin: 0;
	white-space: pre-wrap;
	font-size: 0.95rem;
	line-height: 1.5;
	max-height: 45vh;
	overflow-y: auto;
}

.stageCardEmptyHint {
	margin: 0;
	color: var(--color-text-maxcontrast);
}

button[type='button'].autoScrollPill {
	position: absolute;
	bottom: 18px;
	left: 50%;
	transform: translateX(-50%);
	z-index: 26;
	margin: 0;
	padding: 6px 14px;
	border: 1px solid var(--color-primary-element, #0082c9);
	border-radius: 999px;
	background: var(--color-main-background, #ffffff);
	color: var(--color-main-text, #222222);
	font-size: 0.8rem;
	font-weight: 600;
	opacity: 0.88;
	box-shadow: 0 3px 12px rgba(0, 0, 0, 0.22);
	cursor: pointer;
}

.supplementalEdgeButton {
	position: absolute;
	right: 0;
	top: 50%;
	transform: translateY(-50%);
	z-index: 20;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 38px;
	height: 72px;
	border: 1px solid var(--color-border);
	border-right: none;
	border-radius: 12px 0 0 12px;
	background-color: var(--color-main-background, #ffffff);
	color: var(--color-main-text);
	box-shadow: -2px 2px 10px rgba(0, 0, 0, 0.2);
	cursor: pointer;
	opacity: 0.92;
	transition: opacity 0.15s ease, background-color 0.15s ease;
}

.supplementalEdgeButton:hover {
	opacity: 1;
	background-color: var(--color-background-hover);
}

.metronomePulseOverlay {
	position: fixed;
	top: 12px;
	left: 50%;
	transform: translateX(-50%);
	z-index: 25;
	display: inline-flex;
	align-items: center;
	gap: 8px;
	padding: 6px 12px;
	border-radius: 999px;
	background: rgba(0, 0, 0, 0.55);
	pointer-events: none;
	transition: top 0.15s ease;
}

.metronomePulseBelowHud {
	top: 64px;
}

.pulseDot {
	width: 10px;
	height: 10px;
	border-radius: 50%;
	background: rgba(255, 255, 255, 0.35);
	transition: transform 0.08s ease, background-color 0.08s ease;
}

.pulseDotAccent {
	width: 12px;
	height: 12px;
	border: 2px solid #ffffff;
	box-sizing: border-box;
}

.pulseDotActive {
	background: var(--color-primary-element, #0082c9);
	transform: scale(1.3);
}
</style>
