<script setup lang="ts">
import { computed } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import ResponsiveNcButton from '../ResponsiveNcButton.vue'
import PdfInfoPopover from './PdfInfoPopover.vue'
import type { Song, SongFile } from '../../types/song'
import { getFileName } from '../../utils/file'
import { formatByteSize, type PdfPageResolutionSummary } from './pdf-enhance-engine'

// Icons
import CloseIcon from 'vue-material-design-icons/Close.vue'
import RotateRight from 'vue-material-design-icons/RotateRight.vue'
import CropIcon from 'vue-material-design-icons/Crop.vue'
import Tune from 'vue-material-design-icons/Tune.vue'
import CallSplit from 'vue-material-design-icons/CallSplit.vue'
import BookmarkMusicOutline from 'vue-material-design-icons/BookmarkMusicOutline.vue'
import ContentSaveOutlineIcon from 'vue-material-design-icons/ContentSaveOutline.vue'
import FormatListNumbered from 'vue-material-design-icons/FormatListNumbered.vue'
import MergeIcon from 'vue-material-design-icons/Merge.vue'
import TableMergeCells from 'vue-material-design-icons/TableMergeCells.vue'
import FitToPageOutline from 'vue-material-design-icons/FitToPageOutline.vue'
import History from 'vue-material-design-icons/History.vue'
import FullscreenIcon from 'vue-material-design-icons/Fullscreen.vue'
import FullscreenExitIcon from 'vue-material-design-icons/FullscreenExit.vue'

export type Mode = 'rotate' | 'crop' | 'enhance' | 'split' | 'bookmarks'

const props = defineProps<{
	song: Song
	targetFile?: SongFile
	totalPages: number
	remainingPagesCount: number
	hasAnyDeletion: boolean
	activeMode: Mode
	isSaving: boolean
	isLoading: boolean
	hasAnyChange: boolean
	hasAnyRotation?: boolean
	hasAnyCrop?: boolean
	hasAnyEnhance?: boolean
	hasAnyJoin?: boolean
	hasAnyPlace?: boolean
	splitSegmentsCount: number
	bookmarksCount?: number
	saveProgress?: number
	fileSizeBytes?: number | null
	pageResolutions?: PdfPageResolutionSummary[]
	isFullscreen?: boolean
	pdfFilesCount?: number
}>()

const formattedFileSize = computed(() => {
	const bytes = props.fileSizeBytes ?? props.targetFile?.fileSize ?? null
	return formatByteSize(bytes)
})

const primaryResolution = computed<PdfPageResolutionSummary | null>(() => {
	return props.pageResolutions?.[0] ?? null
})

const emit = defineEmits<{
	'cancel': []
	'update:activeMode': [mode: Mode]
	'save': []
	'open-page-order-modal': []
	'open-join-modal': []
	'open-place-on-page-modal': []
	'open-merge-pdfs-modal': []
	'open-versions-modal': []
	'toggle-fullscreen': []
}>()

const saveButtonDisabled = computed(() => {
	if (props.isSaving || props.isLoading) return true
	if (props.activeMode === 'split') {
		return props.splitSegmentsCount === 0
	}
	if (props.activeMode === 'bookmarks') {
		return (props.bookmarksCount ?? 0) === 0
	}
	return !props.hasAnyChange || props.remainingPagesCount === 0
})

const hasStackedOtherEdits = computed(() => {
	const hasDelOrJoin = Boolean(props.hasAnyDeletion || props.hasAnyJoin || props.hasAnyPlace)
	if (props.activeMode === 'rotate') {
		return hasDelOrJoin || Boolean(props.hasAnyCrop || props.hasAnyEnhance)
	}
	if (props.activeMode === 'crop') {
		return hasDelOrJoin || Boolean(props.hasAnyRotation || props.hasAnyEnhance)
	}
	return hasDelOrJoin || Boolean(props.hasAnyRotation || props.hasAnyCrop)
})

const saveButtonTitle = computed(() => {
	if (props.activeMode === 'bookmarks') return t('sheetmusic', 'Save bookmarks')
	if (props.activeMode === 'split') return t('sheetmusic', 'Split and create songs')
	if (hasStackedOtherEdits.value) return t('sheetmusic', 'Save changes')
	if (props.activeMode === 'rotate') return t('sheetmusic', 'Save rotated PDF')
	if (props.activeMode === 'crop') return t('sheetmusic', 'Save cropped PDF')
	return t('sheetmusic', 'Save enhanced PDF')
})

const saveButtonText = computed(() => {
	if (props.isSaving) {
		const baseText = props.activeMode === 'split' ? t('sheetmusic', 'Processing…') : t('sheetmusic', 'Saving…')
		if (typeof props.saveProgress === 'number' && props.saveProgress > 0) {
			return `${baseText} (${Math.round(props.saveProgress)}%)`
		}
		return baseText
	}
	if (props.activeMode === 'bookmarks') return t('sheetmusic', 'Save Bookmarks')
	if (props.activeMode === 'split') return t('sheetmusic', 'Split & Create Songs')
	if (hasStackedOtherEdits.value) return t('sheetmusic', 'Save Changes')
	if (props.activeMode === 'rotate') return t('sheetmusic', 'Save Rotations')
	if (props.activeMode === 'crop') return t('sheetmusic', 'Save Crops')
	return t('sheetmusic', 'Save Enhanced PDF')
})
const modeTabItems = computed(() => [
	{
		id: 'rotate' as Mode,
		label: t('sheetmusic', 'Rotate Pages'),
		icon: RotateRight,
		dirty: Boolean(props.hasAnyRotation || props.hasAnyDeletion),
		count: 0,
	},
	{
		id: 'crop' as Mode,
		label: t('sheetmusic', 'Crop Pages'),
		icon: CropIcon,
		dirty: Boolean(props.hasAnyCrop),
		count: 0,
	},
	{
		id: 'enhance' as Mode,
		label: t('sheetmusic', 'Enhance Scans'),
		icon: Tune,
		dirty: Boolean(props.hasAnyEnhance),
		count: 0,
	},
	{
		id: 'split' as Mode,
		label: t('sheetmusic', 'Split PDF'),
		icon: CallSplit,
		dirty: false,
		count: props.splitSegmentsCount,
	},
])
</script>

<template>
	<header :class="$style.header">
		<!-- Left: Cancel Button, Song Title, File Details & Resolution Info -->
		<div :class="$style.headerLeft">
			<ResponsiveNcButton
				variant="secondary"
				collapse-at="600"
				:label="t('sheetmusic', 'Cancel')"
				:title="t('sheetmusic', 'Back to song')"
				:aria-label="t('sheetmusic', 'Back to song')"
				@click="emit('cancel')">
				<template #icon>
					<CloseIcon :size="20" />
				</template>
			</ResponsiveNcButton>
			<div :class="$style.fileMeta">
				<span v-if="isFullscreen" :class="$style.songTitle" :title="song.title">{{ song.title }}</span>
				<span v-if="targetFile" :class="$style.fileName">
					{{ getFileName(targetFile.path) }} — {{ hasAnyDeletion ? `${remainingPagesCount} / ${totalPages}` : totalPages }} {{ totalPages === 1 ? t('sheetmusic', 'page') : t('sheetmusic', 'pages') }}
				</span>
				<PdfInfoPopover
					v-if="formattedFileSize !== '—' || primaryResolution"
					:formatted-file-size="formattedFileSize"
					:file-size-bytes="fileSizeBytes"
					:total-pages="totalPages"
					:page-label="hasAnyDeletion ? `${remainingPagesCount} / ${totalPages}` : String(totalPages)"
					:primary-resolution="primaryResolution"
					:page-resolutions="pageResolutions"
					show-trigger-text
					trigger-test-id="pdf-modifier-info-trigger"
					dropdown-test-id="pdf-modifier-info-dropdown" />
			</div>
		</div>

		<!-- Center: Unified Mode Switcher & PDF Tools -->
		<nav :class="$style.modeTabs" :aria-label="t('sheetmusic', 'PDF edit modes')">
			<div :class="$style.navGroup" role="group" :aria-label="t('sheetmusic', 'Edit modes')">
				<button
					v-for="tab in modeTabItems"
					:key="tab.id"
					type="button"
					:class="[$style.navItemBtn, activeMode === tab.id && $style.navItemBtnActive]"
					:title="tab.label"
					:aria-label="tab.label"
					:aria-pressed="activeMode === tab.id"
					@click="emit('update:activeMode', tab.id)">
					<component :is="tab.icon" :size="18" />
					<span :class="$style.tabLabel">{{ tab.label }}</span>
					<span v-if="tab.dirty" :class="$style.tabDirtyDot" :aria-label="t('sheetmusic', 'Has unsaved changes')" />
					<span v-if="tab.count > 0" :class="$style.tabCountBadge">{{ tab.count }}</span>
				</button>
			</div>
			<div :class="$style.navGroup" role="group" :aria-label="t('sheetmusic', 'PDF tools')">
				<button
					type="button"
					:class="$style.navItemBtn"
					:disabled="isSaving || isLoading"
					:title="t('sheetmusic', 'Edit page order')"
					:aria-label="t('sheetmusic', 'Page Order…')"
					@click="emit('open-page-order-modal')">
					<FormatListNumbered :size="18" />
					<span :class="$style.tabLabel">{{ t('sheetmusic', 'Page Order…') }}</span>
				</button>
				<button
					type="button"
					:class="$style.navItemBtn"
					:disabled="isSaving || isLoading || totalPages < 2"
					:title="t('sheetmusic', 'Join two pages into a single page')"
					:aria-label="t('sheetmusic', 'Join Pages…')"
					@click="emit('open-join-modal')">
					<TableMergeCells :size="18" />
					<span :class="$style.tabLabel">{{ t('sheetmusic', 'Join Pages…') }}</span>
				</button>
				<button
					type="button"
					:class="$style.navItemBtn"
					:disabled="isSaving || isLoading || totalPages < 1"
					:title="t('sheetmusic', 'Place pages onto a blank standard page (e.g. A4)')"
					:aria-label="t('sheetmusic', 'Fit to Page…')"
					data-test="header-place-on-page-btn"
					@click="emit('open-place-on-page-modal')">
					<FitToPageOutline :size="18" />
					<span :class="$style.tabLabel">{{ t('sheetmusic', 'Fit to Page…') }}</span>
				</button>
				<button
					v-if="(pdfFilesCount ?? 0) >= 2"
					type="button"
					:class="$style.navItemBtn"
					:disabled="isSaving || isLoading"
					:title="t('sheetmusic', 'Merge multiple PDFs of this song into one')"
					:aria-label="t('sheetmusic', 'Merge PDFs…')"
					data-test="header-merge-pdfs-btn"
					@click="emit('open-merge-pdfs-modal')">
					<MergeIcon :size="18" />
					<span :class="$style.tabLabel">{{ t('sheetmusic', 'Merge PDFs…') }}</span>
				</button>
			</div>
		</nav>

		<!-- Right: Save / Split & Fullscreen Buttons -->
		<div :class="$style.headerRight">
			<ResponsiveNcButton
				variant="primary"
				collapse-at="480"
				:disabled="saveButtonDisabled"
				:label="saveButtonText"
				:title="saveButtonTitle"
				@click="emit('save')">
				<template #icon>
					<CallSplit v-if="activeMode === 'split'" :size="20" />
					<ContentSaveOutlineIcon v-else :size="20" />
				</template>
			</ResponsiveNcButton>
			<NcButton
				variant="tertiary"
				:disabled="isSaving || isLoading"
				:title="t('sheetmusic', 'View file version history and revert changes')"
				:aria-label="t('sheetmusic', 'Version History…')"
				@click="emit('open-versions-modal')">
				<template #icon>
					<History :size="20" />
				</template>
			</NcButton>
			<NcButton
				variant="tertiary"
				:title="isFullscreen ? t('sheetmusic', 'Exit fullscreen') : t('sheetmusic', 'Fullscreen')"
				:aria-label="isFullscreen ? t('sheetmusic', 'Exit fullscreen') : t('sheetmusic', 'Fullscreen')"
				@click="emit('toggle-fullscreen')">
				<template #icon>
					<FullscreenExitIcon v-if="isFullscreen" :size="20" />
					<FullscreenIcon v-else :size="20" />
				</template>
			</NcButton>
		</div>
	</header>
</template>

<style module>
.header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 8px 16px;
	border-bottom: 1px solid var(--color-border);
	background-color: var(--color-background-hover);
	gap: 12px;
	flex-shrink: 0;
	min-width: 0;
}

.headerLeft {
	display: flex;
	align-items: center;
	gap: 12px;
	min-width: 0;
	flex: 1 1 0;
	overflow: hidden;
}

.fileMeta {
	display: flex;
	align-items: center;
	gap: 8px;
	min-width: 0;
	flex-shrink: 1;
	overflow: hidden;
}

.songTitle {
	font-weight: bold;
	font-size: 16px;
	color: var(--color-main-text);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	max-width: 240px;
	flex-shrink: 1;
}

.fileName {
	color: var(--color-text-maxcontrast);
	font-size: 13px;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	max-width: 280px;
	flex-shrink: 2;
}

.modeTabs {
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 0;
	gap: 8px;
	flex-shrink: 0;
	margin: 0 auto;
}

.navGroup {
	display: inline-flex;
	align-items: center;
	gap: 2px;
	padding: 2px;
	background-color: var(--color-main-background);
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 8px);
}

button.navItemBtn {
	position: relative;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 6px;
	height: 32px;
	padding: 0 10px;
	box-sizing: border-box;
	border: 1px solid transparent;
	background-color: transparent;
	border-radius: var(--border-radius, 6px);
	/* stylelint-disable-next-line declaration-no-important -- override Nextcloud global button margin */
	margin: 0 !important;
	cursor: pointer;
	font-size: 13px;
	font-weight: 500;
	color: var(--color-text-maxcontrast);
	transition: color 0.15s ease-in-out, background-color 0.15s ease-in-out, border-color 0.15s ease-in-out;
	white-space: nowrap;
}

button.navItemBtn:hover:not(:disabled) {
	color: var(--color-main-text);
	background-color: var(--color-background-hover);
}

button.navItemBtnActive,
button.navItemBtnActive:hover:not(:disabled) {
	background-color: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
	border-color: var(--color-primary-element);
	box-shadow: inset 0 0 0 1px var(--color-primary-element);
	font-weight: 600;
}

button.navItemBtn:disabled {
	opacity: 0.45;
	cursor: not-allowed;
}

.tabLabel {
	display: inline;
}

.tabDirtyDot {
	width: 7px;
	height: 7px;
	border-radius: 50%;
	background-color: var(--color-primary-element);
	flex-shrink: 0;
}

.tabCountBadge {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	min-width: 17px;
	height: 17px;
	padding: 0 5px;
	border-radius: 9px;
	background-color: var(--color-primary-element-light, rgba(0, 130, 201, 0.15));
	color: var(--color-primary-element);
	font-size: 11px;
	font-weight: 600;
	line-height: 1;
	flex-shrink: 0;
}

.headerRight {
	display: flex;
	align-items: center;
	justify-content: flex-end;
	gap: 8px;
	flex: 1 1 0;
	flex-shrink: 0;
	margin-left: auto;
}

/* Tablet & Mobile responsive layout: 2-tier CSS Grid */
@media (max-width: 1400px) {
	.header {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		grid-template-areas:
			"left right"
			"tabs tabs";
		align-items: center;
		gap: 8px 12px;
		padding: 8px 12px;
	}

	.headerLeft {
		grid-area: left;
		min-width: 0;
		overflow: hidden;
	}

	.headerRight {
		grid-area: right;
		justify-self: end;
		margin-left: 0;
		flex: none;
	}

	.modeTabs {
		grid-area: tabs;
		width: 100%;
		max-width: 100%;
		display: flex;
		flex-wrap: wrap;
		box-sizing: border-box;
		margin: 0;
		justify-content: flex-start;
		gap: 6px;
	}

	button.navItemBtn {
		height: 30px;
		padding: 0 8px;
		font-size: 12px;
	}

	.songTitle {
		max-width: 180px;
	}

	.fileName {
		max-width: 180px;
	}
}

@media (max-width: 900px) {
	.tabLabel {
		display: none;
	}

	.navGroup {
		flex: 1 1 auto;
		justify-content: space-around;
	}

	button.navItemBtn {
		flex: 1 1 0;
		min-width: 0;
		padding: 0 6px;
		gap: 4px;
	}

	.modeTabs {
		flex-wrap: nowrap;
		justify-content: space-between;
	}
}

@media (max-width: 600px) {
	.header {
		padding: 6px 10px;
		gap: 6px 8px;
	}

	.headerLeft {
		gap: 8px;
	}

	.headerRight {
		gap: 4px;
	}

	.fileName {
		display: none;
	}

	.songTitle {
		max-width: 150px;
		font-size: 14px;
	}
}

@media (max-width: 480px) {
	.songTitle {
		max-width: 140px;
	}

	button.navItemBtn {
		padding: 0 4px;
		gap: 3px;
	}
}
</style>
