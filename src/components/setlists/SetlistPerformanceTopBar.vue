<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcActionButton from '@nextcloud/vue/components/NcActionButton'
import NcActions from '@nextcloud/vue/components/NcActions'
import NcButton from '@nextcloud/vue/components/NcButton'
import MicrophoneOutlineIcon from 'vue-material-design-icons/MicrophoneOutline.vue'
import MusicNoteIcon from 'vue-material-design-icons/MusicNote.vue'
import ArrowLeftIcon from 'vue-material-design-icons/ArrowLeft.vue'
import BookmarkOutlineIcon from 'vue-material-design-icons/BookmarkOutline.vue'
import CogOutlineIcon from 'vue-material-design-icons/CogOutline.vue'
import DrawPenIcon from 'vue-material-design-icons/DrawPen.vue'
import EyeOffOutlineIcon from 'vue-material-design-icons/EyeOffOutline.vue'
import EyeOutlineIcon from 'vue-material-design-icons/EyeOutline.vue'
import FullscreenIcon from 'vue-material-design-icons/Fullscreen.vue'
import FullscreenExitIcon from 'vue-material-design-icons/FullscreenExit.vue'
import InformationOutlineIcon from 'vue-material-design-icons/InformationOutline.vue'
import LayersOutlineIcon from 'vue-material-design-icons/LayersOutline.vue'
import LockOutlineIcon from 'vue-material-design-icons/LockOutline.vue'
import MidiPortIcon from 'vue-material-design-icons/MidiPort.vue'
import MusicClefTrebleIcon from 'vue-material-design-icons/MusicClefTreble.vue'
import PinIcon from 'vue-material-design-icons/Pin.vue'
import PinOutlineIcon from 'vue-material-design-icons/PinOutline.vue'
import ViewportPopover from '../ViewportPopover.vue'
import { formatFileVoicesLabel } from '../../composables/useActiveVoicePreference'
import { formatBookmarkPageBadge, type ResolvedBookmarkPage } from '../../utils/bookmarks'
import type { AnnotationLayer } from '../../types/annotation'
import type { Bookmark, MidiCommand, SongFile, Voice } from '../../types/song'
import { getFileName } from '../../utils/file'

export type ResolvedPerformanceBookmark = Bookmark & {
	resolved?: ResolvedBookmarkPage
}

const props = withDefaults(defineProps<{
	visible: boolean
	setlistName?: string
	songTitle: string
	bookmarkName?: string | null
	itemIndex: number
	itemCount: number
	showItemCounter?: boolean
	songKeyLabel?: string | null
	songTempo?: number | null
	scoreFiles?: SongFile[]
	selectedFileId?: number | string | null
	voices?: Voice[]
	activeVoiceId?: number | null
	bookmarks?: ResolvedPerformanceBookmark[]
	unmappedBookmark?: { id: number; name: string } | null
	currentPage?: number
	canWrite?: boolean
	manualMidiCommands?: MidiCommand[]
	canInspect?: boolean
	canAnnotate?: boolean
	isEditingAnnotations?: boolean
	showAnnotations: boolean
	annotationLayers?: AnnotationLayer[]
	isHudPinned?: boolean
	isFullscreen: boolean
	showSettingsButton: boolean
	isSettingsOpen: boolean
	isSetlistOverride: boolean
}>(), {
	setlistName: '',
	showItemCounter: true,
	songKeyLabel: null,
	songTempo: null,
	scoreFiles: () => [],
	selectedFileId: null,
	voices: () => [],
	activeVoiceId: null,
	bookmarks: () => [],
	unmappedBookmark: null,
	currentPage: 1,
	canWrite: true,
	manualMidiCommands: () => [],
	canInspect: false,
	canAnnotate: false,
	isEditingAnnotations: false,
	annotationLayers: () => [],
	isHudPinned: false,
})

const emit = defineEmits<{
	exit: []
	stop: []
	openInspector: []
	openPitchPipe: []
	openTuner: []
	openMetronome: []
	selectScoreFile: [fileId: number]
	jumpToBookmark: [pageNum: number]
	pinBookmark: [bookmarkId: number]
	sendMidiCommand: [cmd: MidiCommand]
	toggleEditAnnotations: []
	toggleAnnotations: []
	toggleLayerVisibility: [layerId: number]
	togglePinHud: []
	toggleSettings: []
	enterConcertMode: []
	toggleFullscreen: []
	pauseAutoHide: []
	resumeAutoHide: []
}>()

const isLayersOpen = ref(false)
const isVoiceMenuOpen = ref(false)
const isBookmarksOpen = ref(false)
const isMidiMenuOpen = ref(false)

const visibleLayerCount = computed(() => props.annotationLayers.filter((l) => l.visible).length)

const currentScoreFile = computed(() =>
	props.scoreFiles.find((f) => String(f.id) === String(props.selectedFileId)) ?? props.scoreFiles[0] ?? null,
)

const currentScoreBadge = computed(() => {
	const file = currentScoreFile.value
	if (!file) return ''
	if ((file.voiceIds?.length ?? 0) > 0) {
		return formatFileVoicesLabel(file, props.voices)
	}
	return props.scoreFiles.length > 1 ? getFileName(file.path) : ''
})

watch([isLayersOpen, isVoiceMenuOpen, isBookmarksOpen, isMidiMenuOpen], (states) => {
	if (states.some(Boolean)) {
		emit('pauseAutoHide')
	} else {
		emit('resumeAutoHide')
	}
})

watch(() => props.visible, (visible) => {
	if (!visible) {
		isLayersOpen.value = false
		isVoiceMenuOpen.value = false
		isBookmarksOpen.value = false
		isMidiMenuOpen.value = false
	}
})

function handleBackClick() {
	emit('stop')
	emit('exit')
}
</script>

<template>
	<header
		v-show="visible"
		:class="$style.topBar"
		@mouseenter="emit('pauseAutoHide')"
		@mouseleave="emit('resumeAutoHide')"
		@focusin="emit('pauseAutoHide')"
		@focusout="emit('resumeAutoHide')">
		<div :class="$style.topLeft">
			<NcButton
				variant="tertiary"
				:title="t('sheetmusic', 'Exit performance mode')"
				:aria-label="t('sheetmusic', 'Exit performance mode')"
				data-test="stop-performance-button"
				@click="handleBackClick">
				<template #icon><ArrowLeftIcon :size="20" /></template>
				<span :class="$style.backLabel">{{ t('sheetmusic', 'Back') }}</span>
			</NcButton>

			<div :class="$style.titleBlock">
				<div :class="$style.songTitleRow">
					<span v-if="showItemCounter" :class="$style.itemCounter">{{ itemIndex + 1 }} / {{ itemCount }}</span>
					<button
						v-if="canInspect"
						type="button"
						:class="$style.tappableTitle"
						:title="t('sheetmusic', 'Open song inspector & metadata')"
						data-test="player-title-inspector-trigger"
						@click="emit('openInspector')">
						<strong :class="$style.songTitle">{{ songTitle }}</strong>
						<InformationOutlineIcon :size="15" :class="$style.titleInfoIcon" />
					</button>
					<strong v-else :class="$style.songTitle">{{ songTitle }}</strong>

					<button
						v-if="unmappedBookmark && canWrite"
						type="button"
						:class="$style.unmappedBookmarkBtn"
						:title="t('sheetmusic', 'Pin {name} to page {page} for this part', { name: unmappedBookmark.name, page: currentPage })"
						data-test="pin-unmapped-bookmark-button"
						@click="emit('pinBookmark', unmappedBookmark.id)">
						{{ t('sheetmusic', '{name} · Set p. {page}', { name: unmappedBookmark.name, page: currentPage }) }}
					</button>
					<span v-else-if="unmappedBookmark" :class="$style.bookmarkBadge" data-test="unmapped-bookmark-badge">
						{{ t('sheetmusic', '{name} (unmapped)', { name: unmappedBookmark.name }) }}
					</span>
					<span v-else-if="bookmarkName" :class="$style.bookmarkBadge">
						{{ bookmarkName }}
					</span>

					<button
						v-if="songKeyLabel"
						type="button"
						:class="$style.microPill"
						:title="t('sheetmusic', 'Open Pitch Pipe ({key})', { key: songKeyLabel })"
						data-test="player-key-pill"
						@click="emit('openPitchPipe')">
						{{ songKeyLabel }}
					</button>

					<button
						v-if="songTempo"
						type="button"
						:class="$style.microPill"
						:title="t('sheetmusic', 'Open Metronome ({bpm} BPM)', { bpm: songTempo })"
						data-test="player-bpm-pill"
						@click="emit('openMetronome')">
						♩={{ songTempo }}
					</button>
				</div>
				<span v-if="setlistName" :class="$style.setlistSubtitle">{{ setlistName }}</span>
			</div>
		</div>

		<div :class="$style.topRight">
			<!-- Voice / Score Part Switcher -->
			<ViewportPopover
				v-if="scoreFiles.length > 1"
				v-model:open="isVoiceMenuOpen"
				pane-test-id="player-voice-switcher-popover"
				:pane-class="$style.menuPopover"
				:gap="6">
				<template #trigger="{ toggle }">
					<NcButton
						:variant="isVoiceMenuOpen ? 'primary' : 'secondary'"
						:title="t('sheetmusic', 'Switch score voice or part')"
						:aria-label="t('sheetmusic', 'Switch score voice or part')"
						data-test="player-voice-switcher-button"
						@click="toggle">
						<template #icon><MusicClefTrebleIcon :size="18" /></template>
						<span :class="$style.pillBtnText">{{ currentScoreBadge || t('sheetmusic', 'Parts') }}</span>
					</NcButton>
				</template>
				<div :class="$style.menuTitle">{{ t('sheetmusic', 'Score Parts & Voices') }}</div>
				<div :class="$style.menuList">
					<button
						v-for="sf in scoreFiles"
						:key="sf.id"
						type="button"
						:class="[$style.menuItem, String(sf.id) === String(currentScoreFile?.id) && $style.menuItemActive]"
						:data-test="`player-score-option-${sf.id}`"
						@click="emit('selectScoreFile', sf.id); isVoiceMenuOpen = false">
						<span :class="$style.menuItemPrimary">{{ getFileName(sf.path) }}</span>
						<span :class="$style.menuItemBadge">{{ formatFileVoicesLabel(sf, voices) }}</span>
					</button>
				</div>
			</ViewportPopover>
			<span
				v-else-if="currentScoreBadge"
				:class="$style.singleVoiceBadge"
				data-test="player-single-voice-badge">
				{{ currentScoreBadge }}
			</span>

			<!-- Bookmarks Quick Jump -->
			<ViewportPopover
				v-if="bookmarks.length > 0"
				v-model:open="isBookmarksOpen"
				pane-test-id="player-bookmarks-popover"
				:pane-class="$style.menuPopover"
				:gap="6">
				<template #trigger="{ toggle }">
					<NcButton
						:variant="isBookmarksOpen ? 'primary' : 'tertiary'"
						:title="t('sheetmusic', 'Jump to bookmark')"
						:aria-label="t('sheetmusic', 'Jump to bookmark')"
						data-test="player-bookmarks-button"
						@click="toggle">
						<template #icon><BookmarkOutlineIcon :size="20" /></template>
					</NcButton>
				</template>
				<div :class="$style.menuTitle">{{ t('sheetmusic', 'Bookmarks') }}</div>
				<div :class="$style.menuList">
					<div
						v-for="(bm, bIdx) in bookmarks"
						:key="bm.id ?? bIdx"
						:class="$style.bookmarkRow">
						<button
							type="button"
							:class="$style.menuItem"
							@click="emit('jumpToBookmark', bm.resolved?.pageNum ?? bm.pageNum); isBookmarksOpen = false">
							<span :class="$style.menuItemPrimary">{{ bm.name }}</span>
							<span :class="$style.menuItemBadge">
								{{ bm.resolved ? formatBookmarkPageBadge(bm.resolved) : `p. ${bm.pageNum}` }}
							</span>
						</button>
						<button
							v-if="canWrite && bm.id"
							type="button"
							:class="$style.pinBookmarkMiniBtn"
							:title="t('sheetmusic', 'Set to current page (p. {page})', { page: currentPage })"
							:data-test="`pin-bookmark-btn-${bm.id}`"
							@click.stop="emit('pinBookmark', bm.id); isBookmarksOpen = false">
							p. {{ currentPage }}
						</button>
					</div>
				</div>
			</ViewportPopover>

			<!-- Manual Hardware MIDI Presets -->
			<ViewportPopover
				v-if="manualMidiCommands.length > 0"
				v-model:open="isMidiMenuOpen"
				pane-test-id="player-midi-popover"
				:pane-class="$style.menuPopover"
				:gap="6">
				<template #trigger="{ toggle }">
					<NcButton
						:variant="isMidiMenuOpen ? 'primary' : 'tertiary'"
						:title="t('sheetmusic', 'Send MIDI preset')"
						:aria-label="t('sheetmusic', 'Send MIDI preset')"
						data-test="player-midi-commands-button"
						@click="toggle">
						<template #icon><MidiPortIcon :size="20" /></template>
					</NcButton>
				</template>
				<div :class="$style.menuTitle">{{ t('sheetmusic', 'MIDI Commands') }}</div>
				<div :class="$style.menuList">
					<button
						v-for="cmd in manualMidiCommands"
						:key="cmd.id"
						type="button"
						:class="$style.menuItem"
						:data-test="`player-midi-command-${cmd.id}`"
						@click="emit('sendMidiCommand', cmd); isMidiMenuOpen = false">
						<span :class="$style.menuItemPrimary">{{ cmd.label || cmd.type.toUpperCase() }}</span>
						<span :class="$style.menuItemBadge">Ch{{ cmd.channel }}</span>
					</button>
				</div>
			</ViewportPopover>

			<slot name="tools" />

			<NcButton
				v-if="canAnnotate"
				:variant="isEditingAnnotations ? 'primary' : 'tertiary'"
				:title="t('sheetmusic', 'Annotation Studio')"
				:aria-label="t('sheetmusic', 'Annotation Studio')"
				data-test="player-annotate-studio-button"
				@click="emit('toggleEditAnnotations')">
				<template #icon><DrawPenIcon :size="20" /></template>
			</NcButton>

			<NcButton
				:variant="showAnnotations ? 'primary' : 'tertiary'"
				:title="t('sheetmusic', 'Toggle annotations')"
				:aria-label="t('sheetmusic', 'Toggle annotations')"
				@click="emit('toggleAnnotations')">
				<template #icon>
					<EyeOutlineIcon v-if="showAnnotations" :size="20" />
					<EyeOffOutlineIcon v-else :size="20" />
				</template>
			</NcButton>

			<ViewportPopover
				v-if="annotationLayers.length > 1"
				v-model:open="isLayersOpen"
				pane-test-id="performance-layers-popover"
				:pane-class="$style.menuPopover"
				:gap="6">
				<template #trigger="{ toggle }">
					<NcButton
						:variant="isLayersOpen ? 'primary' : 'tertiary'"
						:title="t('sheetmusic', 'Toggle annotation layers')"
						:aria-label="t('sheetmusic', 'Toggle annotation layers')"
						data-test="performance-layers-button"
						@click="toggle">
						<template #icon><LayersOutlineIcon :size="20" /></template>
						{{ visibleLayerCount }}/{{ annotationLayers.length }}
					</NcButton>
				</template>

				<div :class="$style.menuTitle">
					{{ t('sheetmusic', 'Annotation layers') }}
				</div>
				<div :class="$style.menuList">
					<button
						v-for="layer in annotationLayers"
						:key="layer.id"
						type="button"
						:class="[$style.layerItem, !layer.visible && $style.layerItemHidden]"
						:aria-pressed="layer.visible"
						:data-test="`performance-layer-toggle-${layer.id}`"
						@click="emit('toggleLayerVisibility', layer.id)">
						<EyeOutlineIcon v-if="layer.visible" :size="18" />
						<EyeOffOutlineIcon v-else :size="18" />
						<span :class="$style.layerName">{{ layer.name }}</span>
					</button>
				</div>
			</ViewportPopover>

			<NcButton
				:variant="isHudPinned ? 'primary' : 'tertiary'"
				:aria-pressed="isHudPinned"
				:title="isHudPinned ? t('sheetmusic', 'Unpin rehearsal toolbars') : t('sheetmusic', 'Pin toolbars open (Rehearsal Mode)')"
				:aria-label="t('sheetmusic', 'Pin toolbars open')"
				data-test="performance-pin-hud-button"
				@click="emit('togglePinHud')">
				<template #icon>
					<PinIcon v-if="isHudPinned" :size="20" />
					<PinOutlineIcon v-else :size="20" />
				</template>
			</NcButton>

			<NcActions
				:aria-label="t('sheetmusic', 'More player tools')"
				data-test="performance-more-tools-menu">
				<NcActionButton
					:close-after-click="true"
					data-test="performance-menu-pitch-pipe"
					@click="emit('openPitchPipe')">
					<template #icon><MusicNoteIcon :size="20" /></template>
					{{ t('sheetmusic', 'Pitch Pipe') }}
				</NcActionButton>
				<NcActionButton
					:close-after-click="true"
					data-test="performance-menu-tuner"
					@click="emit('openTuner')">
					<template #icon><MicrophoneOutlineIcon :size="20" /></template>
					{{ t('sheetmusic', 'Tuner') }}
				</NcActionButton>
				<NcActionButton
					v-if="showSettingsButton"
					:close-after-click="true"
					data-test="performance-menu-settings"
					@click="emit('toggleSettings')">
					<template #icon><CogOutlineIcon :size="20" /></template>
					{{ t('sheetmusic', 'Viewer settings & defaults') }}
				</NcActionButton>
			</NcActions>

			<NcButton
				variant="tertiary"
				:title="t('sheetmusic', 'Concert Mode (lock toolbars & zoom)')"
				:aria-label="t('sheetmusic', 'Enter Concert Mode')"
				data-test="performance-concert-mode-button"
				@click="emit('enterConcertMode')">
				<template #icon><LockOutlineIcon :size="20" /></template>
			</NcButton>

			<NcButton
				variant="tertiary"
				:title="isFullscreen ? t('sheetmusic', 'Exit fullscreen') : t('sheetmusic', 'Fullscreen')"
				:aria-label="isFullscreen ? t('sheetmusic', 'Exit fullscreen') : t('sheetmusic', 'Fullscreen')"
				@click="emit('toggleFullscreen')">
				<template #icon>
					<FullscreenExitIcon v-if="isFullscreen" :size="20" />
					<FullscreenIcon v-else :size="20" />
				</template>
			</NcButton>
		</div>
	</header>
</template>

<style module>
.topBar {
	position: absolute;
	top: 0;
	left: 0;
	right: 0;
	z-index: 30;
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
	padding: 8px 14px;
	border-bottom: 1px solid var(--color-border);
	background-color: var(--color-main-background);
	box-shadow: 0 2px 12px rgba(0, 0, 0, 0.12);
}

.topLeft {
	display: flex;
	align-items: center;
	gap: 10px;
	min-width: 0;
	flex: 1;
}

.titleBlock {
	display: flex;
	flex-direction: column;
	min-width: 0;
}

.songTitleRow {
	display: flex;
	align-items: center;
	gap: 6px;
	min-width: 0;
}

.itemCounter {
	font-size: 0.85rem;
	font-weight: 600;
	color: var(--color-text-maxcontrast);
	white-space: nowrap;
}

button[type='button'].tappableTitle {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	min-width: 0;
	margin: 0;
	padding: 2px 6px;
	min-height: 28px;
	border: 1px solid transparent;
	border-radius: 6px;
	background: transparent;
	color: var(--color-main-text);
	cursor: pointer;
}

button[type='button'].tappableTitle:hover {
	background: var(--color-background-hover);
	border-color: var(--color-border);
}

.titleInfoIcon {
	flex-shrink: 0;
	opacity: 0.65;
}

.songTitle {
	font-size: 1rem;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.bookmarkBadge,
.singleVoiceBadge {
	font-size: 0.76rem;
	font-weight: 600;
	padding: 2px 8px;
	border-radius: 999px;
	background-color: var(--color-background-dark);
	color: var(--color-main-text);
	white-space: nowrap;
}

button[type='button'].microPill {
	margin: 0;
	padding: 1px 7px;
	min-height: 22px;
	border: 1px solid var(--color-border);
	border-radius: 999px;
	background: var(--color-background-hover);
	color: var(--color-main-text);
	font-size: 0.74rem;
	font-weight: 600;
	white-space: nowrap;
	cursor: pointer;
	flex-shrink: 0;
}

button[type='button'].microPill:hover {
	border-color: var(--color-primary-element);
}

.setlistSubtitle {
	font-size: 0.78rem;
	color: var(--color-text-maxcontrast);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.topRight {
	display: flex;
	align-items: center;
	gap: 4px;
	flex-shrink: 0;
}

.pillBtnText {
	max-width: 120px;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.menuPopover {
	min-width: 220px;
	max-width: min(300px, calc(100vw - 24px));
	padding: 8px;
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.menuTitle {
	font-size: 0.76rem;
	font-weight: 600;
	text-transform: uppercase;
	letter-spacing: 0.04em;
	color: var(--color-text-maxcontrast);
	padding: 0 4px;
}

.menuList {
	display: flex;
	flex-direction: column;
	gap: 3px;
}

button[type='button'].menuItem,
button[type='button'].layerItem {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	width: 100%;
	min-height: 34px;
	margin: 0;
	padding: 4px 8px;
	border: 1px solid transparent;
	border-radius: var(--border-radius, 6px);
	background: transparent;
	color: var(--color-main-text);
	font-size: 0.85rem;
	text-align: left;
	cursor: pointer;
}

button[type='button'].layerItem {
	justify-content: flex-start;
}

button[type='button'].menuItem:hover,
button[type='button'].layerItem:hover {
	background: var(--color-background-hover);
}

button[type='button'].menuItemActive {
	background: var(--color-primary-light);
	border-color: var(--color-primary-element);
	font-weight: 600;
}

.menuItemPrimary,
.layerName {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.menuItemBadge {
	font-size: 0.73rem;
	padding: 1px 6px;
	border-radius: 999px;
	background: var(--color-background-dark);
	color: var(--color-text-maxcontrast);
	white-space: nowrap;
	flex-shrink: 0;
}

.layerItemHidden {
	opacity: 0.55;
}

.bookmarkRow {
	display: flex;
	align-items: center;
	gap: 4px;
}

.bookmarkRow > .menuItem {
	flex: 1;
	min-width: 0;
}

button[type='button'].pinBookmarkMiniBtn {
	flex-shrink: 0;
	margin: 0;
	padding: 4px 7px;
	min-height: 26px;
	border: 1px solid var(--color-border);
	border-radius: 6px;
	background: var(--color-background-hover);
	color: var(--color-primary-element, #0082c9);
	font-size: 0.72rem;
	font-weight: 600;
	cursor: pointer;
	white-space: nowrap;
}

button[type='button'].pinBookmarkMiniBtn:hover {
	border-color: var(--color-primary-element, #0082c9);
}

button[type='button'].unmappedBookmarkBtn {
	margin: 0;
	padding: 2px 8px;
	min-height: 22px;
	border: 1px dashed var(--color-primary-element, #0082c9);
	border-radius: 999px;
	background: var(--color-primary-light, rgba(0, 130, 201, 0.12));
	color: var(--color-primary-element, #0082c9);
	font-size: 0.74rem;
	font-weight: 600;
	cursor: pointer;
	white-space: nowrap;
}

@media (max-width: 768px) {
	.topBar {
		flex-wrap: wrap;
		padding: 6px 8px;
		gap: 6px;
	}

	.backLabel,
	.setlistSubtitle,
	.microPill {
		display: none;
	}

	.topRight {
		flex-wrap: wrap;
		max-width: 100%;
		overflow: visible;
		margin-left: auto;
	}
}
</style>
