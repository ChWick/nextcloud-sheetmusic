<!--
  SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
  SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import ArrowDown from 'vue-material-design-icons/ArrowDown.vue'
import ArrowUp from 'vue-material-design-icons/ArrowUp.vue'
import Check from 'vue-material-design-icons/Check.vue'
import CodeTags from 'vue-material-design-icons/CodeTags.vue'
import DeleteOutline from 'vue-material-design-icons/DeleteOutline.vue'
import Download from 'vue-material-design-icons/Download.vue'
import Draw from 'vue-material-design-icons/Draw.vue'
import Eraser from 'vue-material-design-icons/Eraser.vue'
import FormatText from 'vue-material-design-icons/FormatText.vue'
import ImageOutline from 'vue-material-design-icons/ImageOutline.vue'
import PencilOutline from 'vue-material-design-icons/PencilOutline.vue'
import Plus from 'vue-material-design-icons/Plus.vue'
import Undo from 'vue-material-design-icons/Undo.vue'
import Upload from 'vue-material-design-icons/Upload.vue'
import {
	BADGE_PRESETS,
	DRAW_PAD_HEIGHT,
	DRAW_PAD_WIDTH,
	useCustomStampCreator,
} from '../../composables/useCustomStampCreator'
import type { CustomStamp } from '../../types/annotation'
import {
	buildCustomStampPreviewSrc,
	DEFAULT_CUSTOM_STAMP_CATEGORY,
} from '../../utils/customStamps'

const props = withDefaults(defineProps<{
	open: boolean
	activeColor?: string
	initialDraft?: { svg: string; aspectRatio: number; name?: string } | null
}>(), {
	activeColor: '#e53935',
	initialDraft: null,
})

const emit = defineEmits<{
	close: []
	select: [stamp: CustomStamp]
}>()

const {
	stamps,
	categories,
	reorderStamp,
	badgeFrames: BADGE_FRAMES,
	activeTab,
	creatorMode,
	editingStampId,
	stampName,
	stampCategory,
	tintable,
	errorMessage,
	statusMessage,
	isSaving,
	drawCanvasRef,
	strokes,
	drawStrokeWidth,
	badgeText,
	badgeFrame,
	badgeBold,
	badgeItalic,
	fileInputRef,
	uploadedKind,
	stripWhiteBackground,
	svgCode,
	filterCategory,
	packImportInputRef,
	liveDrawingPaths,
	previewSrc,
	filteredLibraryStamps,
	onPadPointerDown,
	onPadPointerMove,
	onPadPointerUp,
	undoDrawingStroke,
	clearDrawingPad,
	applyBadgePreset,
	applyStripWhiteBackground,
	onFileSelected,
	startCreateNew,
	startEditStamp,
	handleSave,
	handleDeleteStamp,
	handleExportPack,
	handleImportPack,
	useStamp,
	kindLabel,
} = useCustomStampCreator({
	getOpen: () => props.open,
	getActiveColor: () => props.activeColor,
	getInitialDraft: () => props.initialDraft,
	onSelect: (stamp) => emit('select', stamp),
	onClose: () => emit('close'),
})

const DRAW_WIDTH = DRAW_PAD_WIDTH
const DRAW_HEIGHT = DRAW_PAD_HEIGHT
</script>

<template>
	<NcDialog
		v-if="open"
		:name="t('sheetmusic', 'Custom Annotation Stamps')"
		size="normal"
		@closing="emit('close')">
		<div :class="$style.body" data-test="custom-stamp-dialog">
			<div :class="$style.topTabs" role="tablist">
				<button
					type="button"
					role="tab"
					:aria-selected="activeTab === 'library'"
					:class="[$style.topTab, activeTab === 'library' && $style.activeTab]"
					data-test="custom-stamp-tab-library"
					@click="activeTab = 'library'">
					{{ t('sheetmusic', 'Saved Stamps ({count})', { count: stamps.length }) }}
				</button>
				<button
					type="button"
					role="tab"
					:aria-selected="activeTab === 'create'"
					:class="[$style.topTab, activeTab === 'create' && $style.activeTab]"
					data-test="custom-stamp-tab-create"
					@click="activeTab = 'create'">
					{{ editingStampId ? t('sheetmusic', 'Edit Stamp') : t('sheetmusic', 'Create Stamp') }}
				</button>
			</div>

			<!-- Library / Organize Tab -->
			<div v-if="activeTab === 'library'" :class="$style.libraryPane" data-test="custom-stamp-library">
				<div :class="$style.libraryToolbar">
					<div v-if="categories.length > 0" :class="$style.categoryPills">
						<button
							type="button"
							:class="[$style.categoryPill, filterCategory === '__all__' && $style.activePill]"
							data-test="library-category-all"
							@click="filterCategory = '__all__'">
							{{ t('sheetmusic', 'All') }}
						</button>
						<button
							v-for="cat in categories"
							:key="cat"
							type="button"
							:class="[$style.categoryPill, filterCategory === cat && $style.activePill]"
							:data-test="`library-category-${cat}`"
							@click="filterCategory = cat">
							{{ cat }}
						</button>
					</div>
					<div :class="$style.libraryActions">
						<input
							ref="packImportInputRef"
							type="file"
							accept="application/json,.json"
							:class="$style.hiddenInput"
							data-test="custom-stamp-import-input"
							@change="handleImportPack">
						<NcButton
							type="secondary"
							:title="t('sheetmusic', 'Import stamp pack (.json)')"
							data-test="custom-stamp-import-btn"
							@click="packImportInputRef?.click()">
							<template #icon>
								<Upload :size="16" />
							</template>
							{{ t('sheetmusic', 'Import') }}
						</NcButton>
						<NcButton
							type="secondary"
							:disabled="filteredLibraryStamps.length === 0"
							:title="t('sheetmusic', 'Export stamp pack (.json)')"
							data-test="custom-stamp-export-btn"
							@click="handleExportPack">
							<template #icon>
								<Download :size="16" />
							</template>
							{{ t('sheetmusic', 'Export') }}
						</NcButton>
						<NcButton
							type="primary"
							data-test="custom-stamp-new-btn"
							@click="startCreateNew">
							<template #icon>
								<Plus :size="18" />
							</template>
							{{ t('sheetmusic', 'New Stamp') }}
						</NcButton>
					</div>
				</div>

				<p v-if="statusMessage" :class="$style.statusMsg" data-test="custom-stamp-status">
					{{ statusMessage }}
				</p>
				<p v-if="errorMessage" :class="$style.errorMsg" data-test="custom-stamp-error">
					{{ errorMessage }}
				</p>

				<div v-if="filteredLibraryStamps.length === 0" :class="$style.emptyState" data-test="custom-stamp-empty">
					<p>{{ t('sheetmusic', 'No custom stamps yet. Draw a marking, build a text badge, or upload an image/SVG to get started.') }}</p>
				</div>

				<div v-else :class="$style.stampList">
					<div
						v-for="(stamp, idx) in filteredLibraryStamps"
						:key="stamp.id"
						:class="$style.stampRow"
						:data-test="`custom-stamp-row-${stamp.id}`">
						<button
							type="button"
							:class="$style.stampThumbBtn"
							:title="t('sheetmusic', 'Use {name}', { name: stamp.name })"
							:data-test="`custom-stamp-use-${stamp.id}`"
							@click="useStamp(stamp)">
							<img
								:src="buildCustomStampPreviewSrc(stamp, props.activeColor)"
								:alt="stamp.name"
								:class="$style.stampThumb">
						</button>
						<div :class="$style.stampMeta">
							<span :class="$style.stampTitle">{{ stamp.name }}</span>
							<span :class="$style.stampBadges">
								<span :class="$style.badge">{{ stamp.category }}</span>
								<span :class="$style.badge">{{ kindLabel(stamp.kind) }}</span>
							</span>
						</div>
						<div :class="$style.stampRowActions">
							<NcButton
								type="tertiary-no-background"
								:disabled="filterCategory !== '__all__' || idx === 0"
								:aria-label="t('sheetmusic', 'Move up')"
								:data-test="`custom-stamp-up-${stamp.id}`"
								@click="reorderStamp(stamp.id, 'up')">
								<template #icon>
									<ArrowUp :size="18" />
								</template>
							</NcButton>
							<NcButton
								type="tertiary-no-background"
								:disabled="filterCategory !== '__all__' || idx === filteredLibraryStamps.length - 1"
								:aria-label="t('sheetmusic', 'Move down')"
								:data-test="`custom-stamp-down-${stamp.id}`"
								@click="reorderStamp(stamp.id, 'down')">
								<template #icon>
									<ArrowDown :size="18" />
								</template>
							</NcButton>
							<NcButton
								type="tertiary-no-background"
								:aria-label="t('sheetmusic', 'Edit stamp')"
								:data-test="`custom-stamp-edit-${stamp.id}`"
								@click="startEditStamp(stamp)">
								<template #icon>
									<PencilOutline :size="18" />
								</template>
							</NcButton>
							<NcButton
								type="tertiary-no-background"
								:aria-label="t('sheetmusic', 'Delete stamp')"
								:data-test="`custom-stamp-delete-${stamp.id}`"
								@click="handleDeleteStamp(stamp.id)">
								<template #icon>
									<DeleteOutline :size="18" />
								</template>
							</NcButton>
						</div>
					</div>
				</div>
			</div>

			<!-- Create / Edit Tab -->
			<div v-else :class="$style.createPane" data-test="custom-stamp-creator">
				<div :class="$style.metaGrid">
					<NcTextField
						v-model="stampName"
						:label="t('sheetmusic', 'Stamp name')"
						:placeholder="t('sheetmusic', 'e.g. Up-bow, Breath, Capo')"
						data-test="custom-stamp-name-input" />
					<NcTextField
						v-model="stampCategory"
						:label="t('sheetmusic', 'Category')"
						:placeholder="DEFAULT_CUSTOM_STAMP_CATEGORY"
						data-test="custom-stamp-category-input" />
				</div>

				<div v-if="categories.length > 0" :class="$style.categorySuggestions">
					<button
						v-for="cat in categories"
						:key="cat"
						type="button"
						:class="[$style.categoryPill, stampCategory === cat && $style.activePill]"
						@click="stampCategory = cat">
						{{ cat }}
					</button>
				</div>

				<div :class="$style.modeSwitcher" role="tablist">
					<button
						type="button"
						role="tab"
						:aria-selected="creatorMode === 'drawing'"
						:class="[$style.modeBtn, creatorMode === 'drawing' && $style.activeMode]"
						data-test="custom-stamp-mode-drawing"
						@click="creatorMode = 'drawing'">
						<Draw :size="16" />
						{{ t('sheetmusic', 'Draw') }}
					</button>
					<button
						type="button"
						role="tab"
						:aria-selected="creatorMode === 'badge'"
						:class="[$style.modeBtn, creatorMode === 'badge' && $style.activeMode]"
						data-test="custom-stamp-mode-badge"
						@click="creatorMode = 'badge'">
						<FormatText :size="16" />
						{{ t('sheetmusic', 'Text Badge') }}
					</button>
					<button
						type="button"
						role="tab"
						:aria-selected="creatorMode === 'upload'"
						:class="[$style.modeBtn, creatorMode === 'upload' && $style.activeMode]"
						data-test="custom-stamp-mode-upload"
						@click="creatorMode = 'upload'">
						<ImageOutline :size="16" />
						{{ t('sheetmusic', 'Image / SVG') }}
					</button>
					<button
						type="button"
						role="tab"
						:aria-selected="creatorMode === 'svg'"
						:class="[$style.modeBtn, creatorMode === 'svg' && $style.activeMode]"
						data-test="custom-stamp-mode-svg"
						@click="creatorMode = 'svg'">
						<CodeTags :size="16" />
						{{ t('sheetmusic', 'SVG Code') }}
					</button>
				</div>

				<!-- Draw Mode -->
				<div v-if="creatorMode === 'drawing'" :class="$style.drawSection">
					<div :class="$style.drawControls">
						<div :class="$style.strokeWidths">
							<button
								v-for="w in [3, 5, 8]"
								:key="w"
								type="button"
								:class="[$style.widthBtn, drawStrokeWidth === w && $style.activePill]"
								:aria-label="t('sheetmusic', 'Stroke width {w}', { w })"
								@click="drawStrokeWidth = w">
								<span :style="{ width: `${w + 3}px`, height: `${w + 3}px` }" :class="$style.widthDot" />
							</button>
						</div>
						<div :class="$style.padActions">
							<NcButton
								type="tertiary"
								:disabled="strokes.length === 0"
								data-test="custom-stamp-draw-undo"
								@click="undoDrawingStroke">
								<template #icon>
									<Undo :size="16" />
								</template>
								{{ t('sheetmusic', 'Undo') }}
							</NcButton>
							<NcButton
								type="tertiary"
								:disabled="strokes.length === 0"
								data-test="custom-stamp-draw-clear"
								@click="clearDrawingPad">
								<template #icon>
									<Eraser :size="16" />
								</template>
								{{ t('sheetmusic', 'Clear') }}
							</NcButton>
						</div>
					</div>
					<svg
						ref="drawCanvasRef"
						:viewBox="`0 0 ${DRAW_WIDTH} ${DRAW_HEIGHT}`"
						:class="$style.drawPad"
						data-test="custom-stamp-draw-pad"
						@pointerdown="onPadPointerDown"
						@pointermove="onPadPointerMove"
						@pointerup="onPadPointerUp"
						@pointercancel="onPadPointerUp">
						<path
							v-for="(d, idx) in liveDrawingPaths"
							:key="idx"
							:d="d"
							fill="none"
							:stroke="props.activeColor"
							:stroke-width="drawStrokeWidth"
							stroke-linecap="round"
							stroke-linejoin="round" />
					</svg>
				</div>

				<!-- Text Badge Mode -->
				<div v-else-if="creatorMode === 'badge'" :class="$style.badgeSection">
					<NcTextField
						v-model="badgeText"
						:label="t('sheetmusic', 'Badge text')"
						:placeholder="t('sheetmusic', 'e.g. SOLO, VAMP, A, Capo 2')"
						data-test="custom-stamp-badge-text-input" />
					<div :class="$style.categorySuggestions">
						<button
							v-for="preset in BADGE_PRESETS"
							:key="preset"
							type="button"
							:class="[$style.categoryPill, badgeText === preset && $style.activePill]"
							:data-test="`badge-preset-${preset}`"
							@click="applyBadgePreset(preset)">
							{{ preset }}
						</button>
					</div>
					<div :class="$style.badgeOptionsRow">
						<div :class="$style.categorySuggestions">
							<button
								v-for="fr in BADGE_FRAMES"
								:key="fr.id"
								type="button"
								:class="[$style.categoryPill, badgeFrame === fr.id && $style.activePill]"
								:data-test="`badge-frame-${fr.id}`"
								@click="badgeFrame = fr.id">
								{{ fr.label }}
							</button>
						</div>
						<div :class="$style.badgeChecks">
							<NcCheckboxRadioSwitch
								:model-value="badgeBold"
								data-test="badge-bold-toggle"
								@update:model-value="badgeBold = Boolean($event)">
								{{ t('sheetmusic', 'Bold') }}
							</NcCheckboxRadioSwitch>
							<NcCheckboxRadioSwitch
								:model-value="badgeItalic"
								data-test="badge-italic-toggle"
								@update:model-value="badgeItalic = Boolean($event)">
								{{ t('sheetmusic', 'Italic') }}
							</NcCheckboxRadioSwitch>
						</div>
					</div>
				</div>

				<!-- Upload Mode -->
				<div v-else-if="creatorMode === 'upload'" :class="$style.uploadSection">
					<input
						ref="fileInputRef"
						type="file"
						accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg,.png,.jpg,.jpeg,.webp"
						:class="$style.hiddenInput"
						data-test="custom-stamp-file-input"
						@change="onFileSelected">
					<NcButton
						type="secondary"
						data-test="custom-stamp-upload-btn"
						@click="fileInputRef?.click()">
						<template #icon>
							<Upload :size="18" />
						</template>
						{{ t('sheetmusic', 'Choose PNG, JPEG, WebP, or SVG') }}
					</NcButton>
					<NcCheckboxRadioSwitch
						v-if="uploadedKind === 'image'"
						:model-value="stripWhiteBackground"
						data-test="custom-stamp-strip-bg"
						@update:model-value="applyStripWhiteBackground(Boolean($event))">
						{{ t('sheetmusic', 'Strip light background (transparent PNG)') }}
					</NcCheckboxRadioSwitch>
				</div>

				<!-- SVG Code Mode -->
				<div v-else :class="$style.svgSection">
					<textarea
						v-model="svgCode"
						rows="4"
						:class="$style.svgTextarea"
						:placeholder="t('sheetmusic', '<svg viewBox=&quot;0 0 24 24&quot;>...</svg>')"
						data-test="custom-stamp-svg-input" />
				</div>

				<!-- Tintable toggle + Live Preview -->
				<div :class="$style.previewRow">
					<div :class="$style.previewBox">
						<img
							v-if="previewSrc"
							:src="previewSrc"
							:alt="stampName || t('sheetmusic', 'Stamp preview')"
							:class="$style.previewImg"
							data-test="custom-stamp-preview-img">
						<span v-else :class="$style.previewPlaceholder">
							{{ t('sheetmusic', 'Preview') }}
						</span>
					</div>
					<div :class="$style.previewOptions">
						<NcCheckboxRadioSwitch
							v-if="creatorMode !== 'upload' || uploadedKind !== 'image'"
							:model-value="tintable"
							data-test="custom-stamp-tintable"
							@update:model-value="tintable = Boolean($event)">
							{{ t('sheetmusic', 'Adopt active annotation color') }}
						</NcCheckboxRadioSwitch>
						<p v-if="errorMessage" :class="$style.errorMsg" data-test="custom-stamp-error">
							{{ errorMessage }}
						</p>
					</div>
				</div>

				<div :class="$style.createFooter">
					<NcButton
						type="secondary"
						:disabled="isSaving"
						data-test="custom-stamp-save-btn"
						@click="handleSave(false)">
						{{ editingStampId ? t('sheetmusic', 'Save Changes') : t('sheetmusic', 'Save to Library') }}
					</NcButton>
					<NcButton
						type="primary"
						:disabled="isSaving"
						data-test="custom-stamp-save-use-btn"
						@click="handleSave(true)">
						<template #icon>
							<Check :size="18" />
						</template>
						{{ t('sheetmusic', 'Save & Use') }}
					</NcButton>
				</div>
			</div>
		</div>
	</NcDialog>
</template>

<style module>
:global(.modal-mask:has([data-test='custom-stamp-dialog'])) {
	z-index: 100040 !important;
}

.body {
	display: flex;
	flex-direction: column;
	gap: 12px;
	padding: 8px 4px 4px;
	min-width: 0;
}

.topTabs {
	display: flex;
	gap: 4px;
	border-bottom: 1px solid var(--color-border);
	padding-bottom: 8px;
}

.topTab {
	flex: 1 1 0;
	min-height: 36px;
	padding: 6px 12px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 8px);
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-weight: 500;
	cursor: pointer;
}

.topTab:hover {
	background: var(--color-background-hover);
}

.activeTab {
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
	border-color: var(--color-primary-element);
	font-weight: 600;
}

.libraryPane,
.createPane {
	display: flex;
	flex-direction: column;
	gap: 12px;
	min-width: 0;
}

.libraryToolbar {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.libraryActions {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px;
}

.categoryPills,
.categorySuggestions {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
}

.categoryPill {
	padding: 4px 10px;
	border: 1px solid var(--color-border);
	border-radius: 999px;
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.85rem;
	cursor: pointer;
}

.categoryPill:hover {
	background: var(--color-background-hover);
}

.activePill {
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
	border-color: var(--color-primary-element);
	font-weight: 600;
}

.emptyState {
	padding: 24px 12px;
	text-align: center;
	color: var(--color-text-maxcontrast);
	border: 1px dashed var(--color-border);
	border-radius: var(--border-radius-large, 8px);
}

.stampList {
	display: flex;
	flex-direction: column;
	gap: 8px;
	max-height: 360px;
	overflow-y: auto;
}

.stampRow {
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 8px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 8px);
	background: var(--color-main-background);
}

.stampThumbBtn {
	flex: 0 0 48px;
	width: 48px;
	height: 48px;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 4px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 4px);
	background: #ffffff;
	cursor: pointer;
}

.stampThumbBtn:hover {
	border-color: var(--color-primary-element);
}

.stampThumb {
	max-width: 100%;
	max-height: 100%;
	object-fit: contain;
}

.stampMeta {
	flex: 1 1 auto;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 4px;
}

.stampTitle {
	font-weight: 600;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.stampBadges {
	display: flex;
	flex-wrap: wrap;
	gap: 4px;
}

.badge {
	padding: 1px 6px;
	font-size: 0.75rem;
	border-radius: 999px;
	background: var(--color-background-hover);
	color: var(--color-text-maxcontrast);
}

.stampRowActions {
	flex: 0 0 auto;
	display: flex;
	align-items: center;
	gap: 2px;
}

.metaGrid {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
	gap: 10px;
}

.modeSwitcher {
	display: flex;
	gap: 6px;
	flex-wrap: wrap;
}

.modeBtn {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	padding: 6px 12px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 4px);
	background: var(--color-main-background);
	color: var(--color-main-text);
	cursor: pointer;
}

.modeBtn:hover {
	background: var(--color-background-hover);
}

.activeMode {
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
	border-color: var(--color-primary-element);
	font-weight: 600;
}

.drawSection,
.badgeSection {
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.badgeOptionsRow {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.badgeChecks {
	display: flex;
	align-items: center;
	gap: 12px;
}

.drawControls {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	flex-wrap: wrap;
}

.strokeWidths,
.padActions {
	display: flex;
	align-items: center;
	gap: 6px;
}

.widthBtn {
	width: 32px;
	height: 32px;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 4px);
	background: var(--color-main-background);
	cursor: pointer;
}

.widthDot {
	display: block;
	border-radius: 50%;
	background: var(--color-main-text);
}

.drawPad {
	width: 100%;
	max-width: 100%;
	aspect-ratio: 16 / 9;
	height: auto;
	max-height: 220px;
	display: block;
	border: 1px solid var(--color-border-dark, var(--color-border));
	border-radius: var(--border-radius-large, 8px);
	background: #ffffff;
	touch-action: none;
	cursor: crosshair;
}

.uploadSection {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 8px;
}

.hiddenInput {
	display: none;
}

.svgSection {
	display: flex;
	flex-direction: column;
}

.svgTextarea {
	width: 100%;
	font-family: monospace;
	font-size: 0.85rem;
	padding: 8px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 4px);
	background: var(--color-main-background);
	color: var(--color-main-text);
	resize: vertical;
}

.previewRow {
	display: flex;
	align-items: center;
	gap: 12px;
	flex-wrap: wrap;
}

.previewBox {
	width: 64px;
	height: 64px;
	flex: 0 0 64px;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 4px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 4px);
	background: #ffffff;
}

.previewImg {
	max-width: 100%;
	max-height: 100%;
	object-fit: contain;
}

.previewPlaceholder {
	font-size: 0.75rem;
	color: var(--color-text-maxcontrast);
}

.previewOptions {
	flex: 1 1 200px;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.statusMsg {
	margin: 0;
	color: var(--color-element-success, var(--color-success-text));
	font-size: 0.85rem;
}

.errorMsg {
	margin: 0;
	color: var(--color-element-error, var(--color-error-text));
	font-size: 0.85rem;
}

.createFooter {
	display: flex;
	justify-content: flex-end;
	gap: 8px;
	flex-wrap: wrap;
	padding-top: 8px;
	border-top: 1px solid var(--color-border);
}
</style>
