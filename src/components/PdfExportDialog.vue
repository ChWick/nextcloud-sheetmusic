<!--
  SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
  SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import { showSuccess } from '@nextcloud/dialogs'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import DownloadIcon from 'vue-material-design-icons/Download.vue'
import PrinterIcon from 'vue-material-design-icons/Printer.vue'
import { fetchSongAnnotations } from '../api/annotations'
import { formatFileVoicesLabel, resolveSongScoreFile } from '../composables/useActiveVoicePreference'
import type { AnnotationLayer, SheetAnnotation } from '../types/annotation'
import type { SetlistItem, Song, SongFile, Voice } from '../types/song'
import {
	buildAnnotatedSongPdfBytes,
	buildSetlistBookletPdfBytes,
	sanitizePdfFilename,
	triggerPdfDownload,
	triggerPdfPrint,
	type BookletSongEntry,
} from '../utils/annotated-pdf-export'
import {
	createDefaultAnnotationLayers,
	DEFAULT_LAYER_ID,
	getAnnotationLayerIds,
	loadFileAnnotationLayers,
} from '../utils/annotationLayers'
import { resolveBookmarkForFile } from '../utils/bookmarks'
import { getFileName, getPdfFiles, isPdfFile } from '../utils/file'
import { getFileVersionToken, getVersionedFileUrl } from '../utils/file-version'
import type { SetlistBreak, SetlistConcertPlan } from '../utils/setlist-timing'

interface LayerOption {
	id: number
	name: string
	count: number
	defaultVisible: boolean
}

interface FileSelectOption {
	id: number
	label: string
	file: SongFile
}

interface VoiceSelectOption {
	id: number | null
	label: string
}

const props = withDefaults(defineProps<{
	open: boolean
	mode: 'song' | 'setlist'
	/** Single song for mode === 'song' */
	song?: Song | null
	/** Preferred file ID to pre-select in song mode */
	initialFileId?: number | null
	/** Setlist title for mode === 'setlist' */
	setlistTitle?: string
	/** Setlist items for mode === 'setlist' */
	setlistItems?: SetlistItem[]
	/** All songs in the library (used to look up songs for setlist items) */
	songsById?: Map<number, Song>
	/** Optional breaks for setlist mode */
	breaks?: SetlistBreak[]
	/** Optional concert plan for setlist mode */
	plan?: SetlistConcertPlan
	/** Available voices for optional part filtering in setlist mode */
	voices?: Voice[]
	/** Currently active voice preference */
	activeVoiceId?: number | null
}>(), {
	song: null,
	initialFileId: null,
	setlistTitle: '',
	setlistItems: () => [],
	songsById: () => new Map(),
	breaks: () => [],
	plan: () => ({ targetMinutes: null, moderationSeconds: 0 }),
	voices: () => [],
	activeVoiceId: null,
})

const emit = defineEmits<{
	close: []
}>()

const isLoadingMeta = ref(false)
const isExporting = ref(false)
const exportAction = ref<'download' | 'print' | null>(null)
const progressLabel = ref('')
const progressCurrent = ref(0)
const progressTotal = ref(0)
const errorMessage = ref('')

// Song mode file selection
const selectedFileId = ref<number | null>(null)

// Setlist mode voice selection
const selectedVoiceId = ref<number | null>(null)

// Export options
const includeAnnotations = ref(true)
const includeCoverPage = ref(false)
const includeTableOfContents = ref(true)
const includePageNumbers = ref(false)
const includeLinks = ref(false)
const coverSubtitle = ref('')

// Loaded annotations & layer choices
const availableLayers = ref<LayerOption[]>([])
const selectedLayerIds = ref<number[]>([DEFAULT_LAYER_ID])
const cachedAnnotationsByKey = ref<Map<string, SheetAnnotation[]>>(new Map())
const cachedLayersByFileId = ref<Map<number, AnnotationLayer[]>>(new Map())

const songPdfFiles = computed<SongFile[]>(() => (props.song ? getPdfFiles(props.song.files) : []))

const fileOptions = computed<FileSelectOption[]>(() =>
	songPdfFiles.value.map((f) => {
		const voiceLabel = formatFileVoicesLabel(f)
		const baseName = getFileName(f.path)
		return {
			id: f.id,
			label: voiceLabel ? `${baseName} (${voiceLabel})` : baseName,
			file: f,
		}
	}),
)

const selectedFileOption = computed<FileSelectOption | null>(() =>
	fileOptions.value.find((o) => o.id === selectedFileId.value) ?? fileOptions.value[0] ?? null,
)

const voiceOptions = computed<VoiceSelectOption[]>(() => [
	{ id: null, label: t('sheetmusic', 'Default / Auto') },
	...props.voices.map((v) => ({ id: v.id, label: v.name })),
])

const selectedVoiceOption = computed<VoiceSelectOption>(() =>
	voiceOptions.value.find((v) => v.id === selectedVoiceId.value) ?? voiceOptions.value[0],
)

const dialogTitle = computed(() =>
	props.mode === 'setlist'
		? t('sheetmusic', 'Export / Print Setlist Booklet')
		: t('sheetmusic', 'Export / Print Annotated PDF'),
)

const totalAnnotationCount = computed(() =>
	availableLayers.value.reduce((sum, l) => sum + l.count, 0),
)

const canExport = computed(() => {
	if (isExporting.value || isLoadingMeta.value) return false
	if (props.mode === 'song') {
		return Boolean(selectedFileOption.value)
	}
	return props.setlistItems.length > 0
})

function resolvePdfFileForSetlistItem(item: SetlistItem, song?: Song | null): SongFile | null {
	if (!song) return null
	const voiceId = selectedVoiceId.value ?? props.activeVoiceId ?? null
	const resolved = resolveSongScoreFile(song, voiceId, item.fileId ?? null)
	if (resolved && isPdfFile(resolved.path)) {
		return resolved
	}
	const pdfs = getPdfFiles(song.files)
	return pdfs[0] ?? null
}

function buildLayerOptions(
	fileLayersList: AnnotationLayer[][],
	allAnnotations: SheetAnnotation[],
): LayerOption[] {
	const countByLayerId = new Map<number, number>()
	for (const ann of allAnnotations) {
		if (ann.deletedAt) continue
		for (const id of getAnnotationLayerIds(ann)) {
			countByLayerId.set(id, (countByLayerId.get(id) ?? 0) + 1)
		}
	}

	const byId = new Map<number, LayerOption>()
	for (const layers of fileLayersList) {
		for (const layer of layers) {
			const existing = byId.get(layer.id)
			if (!existing) {
				byId.set(layer.id, {
					id: layer.id,
					name: layer.name,
					count: countByLayerId.get(layer.id) ?? 0,
					defaultVisible: layer.visible,
				})
			} else if (layer.visible) {
				existing.defaultVisible = true
			}
		}
	}

	// Ensure any layer IDs referenced by annotations are included
	for (const [id, count] of countByLayerId.entries()) {
		if (!byId.has(id)) {
			byId.set(id, {
				id,
				name: id === DEFAULT_LAYER_ID ? t('sheetmusic', 'Default') : t('sheetmusic', 'Layer {id}', { id }),
				count,
				defaultVisible: true,
			})
		}
	}

	if (!byId.has(DEFAULT_LAYER_ID)) {
		const def = createDefaultAnnotationLayers()[0]
		byId.set(DEFAULT_LAYER_ID, {
			id: def.id,
			name: def.name,
			count: countByLayerId.get(DEFAULT_LAYER_ID) ?? 0,
			defaultVisible: true,
		})
	}

	return Array.from(byId.values()).sort((a, b) => a.id - b.id)
}

async function loadMetadataForCurrentMode() {
	isLoadingMeta.value = true
	errorMessage.value = ''
	const nextAnnCache = new Map<string, SheetAnnotation[]>()
	const nextLayerCache = new Map<number, AnnotationLayer[]>()

	try {
		if (props.mode === 'song' && props.song) {
			const targetFile = selectedFileOption.value?.file ?? null
			if (!targetFile) {
				availableLayers.value = []
				selectedLayerIds.value = []
				return
			}
			const [anns, layers] = await Promise.all([
				fetchSongAnnotations(props.song.id, targetFile.id).catch(() => [] as SheetAnnotation[]),
				loadFileAnnotationLayers(targetFile.id).catch(() => createDefaultAnnotationLayers()),
			])
			nextAnnCache.set(`${props.song.id}:${targetFile.id}`, anns)
			nextLayerCache.set(targetFile.id, layers)

			const opts = buildLayerOptions([layers], anns)
			availableLayers.value = opts
			selectedLayerIds.value = opts.filter((o) => o.defaultVisible).map((o) => o.id)
		} else if (props.mode === 'setlist') {
			const seenKeys = new Set<string>()
			const tasks: Array<{ songId: number; fileId: number }> = []
			for (const item of props.setlistItems) {
				const song = props.songsById.get(item.songId)
				const file = resolvePdfFileForSetlistItem(item, song)
				if (song && file) {
					const key = `${song.id}:${file.id}`
					if (!seenKeys.has(key)) {
						seenKeys.add(key)
						tasks.push({ songId: song.id, fileId: file.id })
					}
				}
			}

			const allAnns: SheetAnnotation[] = []
			const allLayers: AnnotationLayer[][] = []

			await Promise.all(tasks.map(async ({ songId, fileId }) => {
				const [anns, layers] = await Promise.all([
					fetchSongAnnotations(songId, fileId).catch(() => [] as SheetAnnotation[]),
					loadFileAnnotationLayers(fileId).catch(() => createDefaultAnnotationLayers()),
				])
				nextAnnCache.set(`${songId}:${fileId}`, anns)
				nextLayerCache.set(fileId, layers)
				allAnns.push(...anns)
				allLayers.push(layers)
			}))

			const opts = buildLayerOptions(allLayers, allAnns)
			availableLayers.value = opts
			selectedLayerIds.value = opts.filter((o) => o.defaultVisible).map((o) => o.id)
		}

		cachedAnnotationsByKey.value = nextAnnCache
		cachedLayersByFileId.value = nextLayerCache
	} finally {
		isLoadingMeta.value = false
	}
}

watch(() => props.open, (isOpen) => {
	if (!isOpen) return
	errorMessage.value = ''
	progressLabel.value = ''
	progressCurrent.value = 0
	progressTotal.value = 0
	coverSubtitle.value = ''
	includeAnnotations.value = true
	includeLinks.value = false

	if (props.mode === 'song') {
		includeCoverPage.value = false
		includeTableOfContents.value = false
		includePageNumbers.value = false
		const initial = songPdfFiles.value.find((f) => f.id === props.initialFileId)
			?? (props.song ? resolveSongScoreFile(props.song, props.activeVoiceId ?? null, null) : null)
			?? songPdfFiles.value[0]
			?? null
		selectedFileId.value = initial && isPdfFile(initial.path) ? initial.id : (songPdfFiles.value[0]?.id ?? null)
	} else {
		includeCoverPage.value = true
		includeTableOfContents.value = true
		includePageNumbers.value = true
		selectedVoiceId.value = props.activeVoiceId ?? null
	}

	void loadMetadataForCurrentMode()
}, { immediate: true })

function onSelectFile(option: FileSelectOption | null) {
	if (!option) return
	selectedFileId.value = option.id
	void loadMetadataForCurrentMode()
}

function onSelectVoice(option: VoiceSelectOption | null) {
	selectedVoiceId.value = option?.id ?? null
	void loadMetadataForCurrentMode()
}

function isLayerSelected(layerId: number): boolean {
	return selectedLayerIds.value.includes(layerId)
}

function toggleLayer(layerId: number, checked: boolean) {
	if (checked) {
		if (!selectedLayerIds.value.includes(layerId)) {
			selectedLayerIds.value = [...selectedLayerIds.value, layerId]
		}
	} else {
		selectedLayerIds.value = selectedLayerIds.value.filter((id) => id !== layerId)
	}
}

async function fetchPdfBytes(file: SongFile, song?: Song | null): Promise<Uint8Array> {
	const url = getVersionedFileUrl(file.path, getFileVersionToken(file, song ?? undefined))
	const response = await fetch(url, { credentials: 'same-origin' })
	if (!response.ok) {
		throw new Error(`Failed to fetch PDF "${getFileName(file.path)}" (HTTP ${response.status})`)
	}
	return new Uint8Array(await response.arrayBuffer())
}

async function runExport(action: 'download' | 'print') {
	if (!canExport.value) return
	isExporting.value = true
	exportAction.value = action
	errorMessage.value = ''
	progressLabel.value = ''
	progressCurrent.value = 0
	progressTotal.value = 0

	try {
		const layerSet = includeAnnotations.value ? new Set(selectedLayerIds.value) : new Set<number>()

		let pdfBytes: Uint8Array
		let filename: string

		if (props.mode === 'song' && props.song && selectedFileOption.value) {
			const file = selectedFileOption.value.file
			progressLabel.value = getFileName(file.path)
			progressCurrent.value = 1
			progressTotal.value = 1

			const srcBytes = await fetchPdfBytes(file, props.song)
			const key = `${props.song.id}:${file.id}`
			const annotations = cachedAnnotationsByKey.value.get(key) ?? []
			const layers = cachedLayersByFileId.value.get(file.id) ?? createDefaultAnnotationLayers()

			pdfBytes = await buildAnnotatedSongPdfBytes({
				title: props.song.title,
				subtitle: coverSubtitle.value.trim() || undefined,
				pdfBytes: srcBytes,
				song: props.song,
				annotations,
				layers,
				selectedLayerIds: layerSet,
				includeAnnotations: includeAnnotations.value,
				includeCoverPage: includeCoverPage.value,
				includePageNumbers: includePageNumbers.value,
				includeLinks: includeLinks.value,
			})
			filename = sanitizePdfFilename(props.song.title, 'song')
		} else {
			// Setlist booklet mode
			const entries: BookletSongEntry[] = []
			const fetchedBytesByUrl = new Map<string, Uint8Array | null>()
			progressTotal.value = props.setlistItems.length

			for (let i = 0; i < props.setlistItems.length; i++) {
				const item = props.setlistItems[i]
				const song = props.songsById.get(item.songId) ?? null
				const file = resolvePdfFileForSetlistItem(item, song)
				const label = item.title || song?.title || `Song #${item.songId}`
				progressCurrent.value = i + 1
				progressLabel.value = label

				let bytes: Uint8Array | null = null
				if (file) {
					const url = getVersionedFileUrl(file.path, getFileVersionToken(file, song ?? undefined))
					if (fetchedBytesByUrl.has(url)) {
						bytes = fetchedBytesByUrl.get(url) ?? null
					} else {
						try {
							bytes = await fetchPdfBytes(file, song)
						} catch {
							bytes = null
						}
						fetchedBytesByUrl.set(url, bytes)
					}
				}

				const bookmark = song && file && item.bookmarkId
					? resolveBookmarkForFile(song.bookmarks ?? [], item.bookmarkId, file.id)
					: null

				const key = song && file ? `${song.id}:${file.id}` : ''
				entries.push({
					item,
					song,
					pdfBytes: bytes,
					annotations: key ? (cachedAnnotationsByKey.value.get(key) ?? []) : [],
					layers: file ? (cachedLayersByFileId.value.get(file.id) ?? createDefaultAnnotationLayers()) : undefined,
					startPage: bookmark?.startPage ?? null,
					endPage: bookmark?.endPage ?? null,
				})
			}

			const result = await buildSetlistBookletPdfBytes({
				title: props.setlistTitle || 'Setlist Booklet',
				subtitle: coverSubtitle.value.trim() || undefined,
				entries,
				breaks: props.breaks,
				plan: props.plan,
				includeCoverPage: includeCoverPage.value,
				includeTableOfContents: includeTableOfContents.value,
				includeAnnotations: includeAnnotations.value,
				selectedLayerIds: layerSet,
				includePageNumbers: includePageNumbers.value,
				includeLinks: includeLinks.value,
				onProgress: (p) => {
					progressCurrent.value = p.current
					progressTotal.value = p.total
					progressLabel.value = p.label
				},
			})

			pdfBytes = result.bytes
			filename = sanitizePdfFilename(`${props.setlistTitle || 'setlist'}-booklet`, 'setlist-booklet')
		}

		if (action === 'print') {
			triggerPdfPrint(pdfBytes)
		} else {
			triggerPdfDownload(pdfBytes, filename)
			showSuccess(t('sheetmusic', 'PDF exported'))
		}
		emit('close')
	} catch (err) {
		errorMessage.value = err instanceof Error
			? err.message
			: t('sheetmusic', 'Failed to generate PDF.')
	} finally {
		isExporting.value = false
		exportAction.value = null
	}
}

function handleClose() {
	if (isExporting.value) return
	emit('close')
}
</script>

<template>
	<NcDialog
		v-if="open"
		:name="dialogTitle"
		size="normal"
		@closing="handleClose"
		@close="handleClose">
		<div :class="$style.body" data-test="pdf-export-dialog">
			<!-- Source file (song mode) or Voice/part (setlist mode) -->
			<div v-if="mode === 'song' && fileOptions.length > 1" :class="$style.field">
				<span :class="$style.fieldLabel">{{ t('sheetmusic', 'PDF file') }}</span>
				<NcSelect
					:options="fileOptions"
					label="label"
					:model-value="selectedFileOption"
					:clearable="false"
					:disabled="isExporting"
					data-test="pdf-export-file-select"
					@update:model-value="onSelectFile" />
			</div>

			<div v-if="mode === 'setlist' && voices.length > 0" :class="$style.field">
				<span :class="$style.fieldLabel">{{ t('sheetmusic', 'Voice / Part') }}</span>
				<NcSelect
					:options="voiceOptions"
					label="label"
					:model-value="selectedVoiceOption"
					:clearable="false"
					:disabled="isExporting"
					data-test="pdf-export-voice-select"
					@update:model-value="onSelectVoice" />
			</div>

			<!-- Annotations & Layer selection -->
			<div :class="$style.section">
				<NcCheckboxRadioSwitch
					:model-value="includeAnnotations"
					:disabled="isExporting"
					data-test="pdf-export-include-annotations"
					@update:model-value="includeAnnotations = Boolean($event)">
					{{ t('sheetmusic', 'Include annotations ({count})', { count: totalAnnotationCount }) }}
				</NcCheckboxRadioSwitch>

				<div v-if="includeAnnotations" :class="$style.layerBox" data-test="pdf-export-layer-list">
					<div v-if="isLoadingMeta" :class="$style.loadingRow">
						<NcLoadingIcon :size="16" />
						<span>{{ t('sheetmusic', 'Loading annotation layers…') }}</span>
					</div>
					<template v-else-if="availableLayers.length > 0">
						<span :class="$style.layerHeading">{{ t('sheetmusic', 'Annotation layers to flatten') }}</span>
						<div
							v-for="layer in availableLayers"
							:key="layer.id"
							:class="$style.layerRow"
							:data-test="`pdf-export-layer-${layer.id}`">
							<NcCheckboxRadioSwitch
								:model-value="isLayerSelected(layer.id)"
								:disabled="isExporting"
								@update:model-value="toggleLayer(layer.id, Boolean($event))">
								<span>{{ layer.name }}</span>
								<span :class="$style.layerCount">({{ layer.count }})</span>
							</NcCheckboxRadioSwitch>
						</div>
					</template>
				</div>
			</div>

			<!-- Layout & Booklet options -->
			<div :class="$style.section">
				<span :class="$style.sectionHeading">{{ t('sheetmusic', 'Layout options') }}</span>
				<div data-test="pdf-export-include-cover">
					<NcCheckboxRadioSwitch
						:model-value="includeCoverPage"
						:disabled="isExporting"
						@update:model-value="includeCoverPage = Boolean($event)">
						{{ t('sheetmusic', 'Include cover page') }}
					</NcCheckboxRadioSwitch>
				</div>
				<NcTextField
					v-if="includeCoverPage"
					:model-value="coverSubtitle"
					:disabled="isExporting"
					:label="t('sheetmusic', 'Cover subtitle (optional)')"
					:placeholder="t('sheetmusic', 'e.g. Spring Concert 2026 — Violin I')"
					data-test="pdf-export-cover-subtitle"
					@update:model-value="coverSubtitle = String($event)" />
				<div v-if="mode === 'setlist'" data-test="pdf-export-include-toc">
					<NcCheckboxRadioSwitch
						:model-value="includeTableOfContents"
						:disabled="isExporting"
						@update:model-value="includeTableOfContents = Boolean($event)">
						{{ t('sheetmusic', 'Include table of contents with page numbers') }}
					</NcCheckboxRadioSwitch>
				</div>
				<div data-test="pdf-export-include-page-numbers">
					<NcCheckboxRadioSwitch
						:model-value="includePageNumbers"
						:disabled="isExporting"
						@update:model-value="includePageNumbers = Boolean($event)">
						{{ t('sheetmusic', 'Add page numbers in footer') }}
					</NcCheckboxRadioSwitch>
				</div>
			</div>

			<!-- Progress bar -->
			<div v-if="isExporting" :class="$style.progressRow" data-test="pdf-export-progress">
				<NcLoadingIcon :size="18" />
				<span>
					{{ progressTotal > 1
						? t('sheetmusic', 'Building PDF ({current}/{total}): {label}', { current: progressCurrent, total: progressTotal, label: progressLabel })
						: t('sheetmusic', 'Building PDF…') }}
				</span>
			</div>

			<p v-if="errorMessage" :class="$style.error" role="alert" data-test="pdf-export-error">
				{{ errorMessage }}
			</p>
		</div>

		<template #actions>
			<NcButton
				type="button"
				:disabled="isExporting"
				@click="handleClose">
				{{ t('sheetmusic', 'Cancel') }}
			</NcButton>
			<NcButton
				type="button"
				variant="secondary"
				:disabled="!canExport"
				data-test="pdf-export-print-btn"
				@click="runExport('print')">
				<template #icon>
					<NcLoadingIcon v-if="isExporting && exportAction === 'print'" :size="16" />
					<PrinterIcon v-else :size="18" />
				</template>
				{{ t('sheetmusic', 'Print') }}
			</NcButton>
			<NcButton
				type="button"
				variant="primary"
				:disabled="!canExport"
				data-test="pdf-export-download-btn"
				@click="runExport('download')">
				<template #icon>
					<NcLoadingIcon v-if="isExporting && exportAction === 'download'" :size="16" />
					<DownloadIcon v-else :size="18" />
				</template>
				{{ t('sheetmusic', 'Download PDF') }}
			</NcButton>
		</template>
	</NcDialog>
</template>

<style module>
.body {
	display: flex;
	flex-direction: column;
	gap: 14px;
	padding: 4px 0 8px;
}

.field {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.fieldLabel,
.sectionHeading {
	font-size: 0.85rem;
	font-weight: 600;
	color: var(--color-text-maxcontrast);
}

.section {
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.layerBox {
	display: flex;
	flex-direction: column;
	gap: 4px;
	padding: 10px 12px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large);
	background: var(--color-background-hover);
}

.layerHeading {
	font-size: 0.8rem;
	font-weight: 600;
	color: var(--color-text-maxcontrast);
	margin-bottom: 2px;
}

.layerRow {
	display: flex;
	align-items: center;
}

.layerCount {
	margin-left: 6px;
	font-size: 0.82rem;
	color: var(--color-text-maxcontrast);
}

.loadingRow,
.progressRow {
	display: flex;
	align-items: center;
	gap: 8px;
	font-size: 0.88rem;
	color: var(--color-text-maxcontrast);
}

.error {
	color: var(--color-error-text);
	background: var(--color-error);
	padding: 8px 12px;
	border-radius: var(--border-radius);
	margin: 0;
	font-size: 0.88rem;
}
</style>
