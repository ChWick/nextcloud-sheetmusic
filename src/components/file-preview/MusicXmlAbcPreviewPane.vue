<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcActionCheckbox from '@nextcloud/vue/components/NcActionCheckbox'
import NcActions from '@nextcloud/vue/components/NcActions'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import Minus from 'vue-material-design-icons/Minus.vue'
import MusicClefTrebleIcon from 'vue-material-design-icons/MusicClefTreble.vue'
import OpenInNewIcon from 'vue-material-design-icons/OpenInNew.vue'
import Plus from 'vue-material-design-icons/Plus.vue'
import TuneVariantIcon from 'vue-material-design-icons/TuneVariant.vue'
import { getSourceFormatLabel, isAbcFile, isWebMscoreFile } from '../../utils/file'
import {
	convertToMusicXmlWithWebMscore,
	extractMxlXmlText,
} from '../../utils/webmscore-converter'

const props = withDefaults(defineProps<{
	binaryData: Uint8Array | null
	fileName?: string
	filePath?: string
	nightMode?: boolean
	stageStyle?: Record<string, string>
}>(), {
	fileName: '',
	filePath: '',
	nightMode: false,
	stageStyle: () => ({}),
})

const emit = defineEmits<{
	'open-external': []
}>()

interface StaffNoteEvent {
	isRest: boolean
	step: string
	octave: number
	alter: number
	durationType: 'whole' | 'half' | 'quarter' | 'eighth'
	lyric?: string
}

interface StaffMeasure {
	number: number
	notes: StaffNoteEvent[]
}

interface StaffPart {
	id: string
	name: string
	clef: 'G' | 'F'
	fifths: number
	beats: number
	beatType: number
	measures: StaffMeasure[]
}

interface ParsedAbcScore {
	title: string
	composer: string
	parts: StaffPart[]
	rawPreview: string
}

interface OsmdInstrumentItem {
	index: number
	name: string
	visible: boolean
}

const A4_LOGICAL_WIDTH_PX = 794 // Standard A4 portrait width at 96 DPI (210mm)

const STEP_DIATONIC_OFFSET: Record<string, number> = {
	C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6,
}

const osmdContainer = ref<HTMLElement | null>(null)
const transposeSemitones = ref(0)
const horizontalMode = ref(false)
const showLyrics = ref(true)
const showChordSymbols = ref(true)
const instruments = ref<OsmdInstrumentItem[]>([])

const isBusy = ref(false)
const statusText = ref('')
const parseError = ref('')
const decodedAbcText = ref('')

let osmdInstance: any = null
let osmdModule: { OpenSheetMusicDisplay: any; TransposeCalculator: any } | null = null
let activeLoadSeq = 0
let loadedMusicXml = ''

const fileTarget = computed(() => (props.fileName || props.filePath || '').split('?')[0])
const isAbc = computed(() => isAbcFile(fileTarget.value))
const isWebMscore = computed(() => isWebMscoreFile(fileTarget.value))

const formatBadgeLabel = computed(() => {
	if (isAbc.value) return 'ABC'
	if (isWebMscore.value) return getSourceFormatLabel(fileTarget.value)
	return 'MusicXML'
})

const transposeLabel = computed(() => {
	if (transposeSemitones.value === 0) return '0'
	return transposeSemitones.value > 0
		? `+${transposeSemitones.value}`
		: `${transposeSemitones.value}`
})

const visiblePartsCount = computed(() => instruments.value.filter((i) => i.visible).length)

function parseAbcNotation(abcText: string): ParsedAbcScore {
	const lines = abcText.replace(/\r\n/g, '\n').split('\n')
	let title = ''
	let composer = ''
	let meterBeats = 4
	let meterBeatType = 4
	const bodyTokens: string[] = []

	for (const line of lines) {
		const trimmed = line.trim()
		if (!trimmed || trimmed.startsWith('%')) continue
		const header = trimmed.match(/^([A-Za-z]):\s*(.*)$/)
		if (header) {
			const h = header[1].toUpperCase()
			const v = header[2].trim()
			if (h === 'T' && !title) title = v
			else if (h === 'C' && !composer) composer = v
			else if (h === 'M') {
				if (v === 'C') {
					meterBeats = 4
					meterBeatType = 4
				} else {
					const m = v.match(/^(\d+)\s*\/\s*(\d+)/)
					if (m) {
						meterBeats = Number(m[1]) || 4
						meterBeatType = Number(m[2]) || 4
					}
				}
			}
			continue
		}
		bodyTokens.push(trimmed)
	}

	const rawMeasures = bodyTokens
		.join(' ')
		.replace(/\|:|:\||\[\||\|\]/g, '|')
		.split('|')
		.map((s) => s.trim())
		.filter(Boolean)

	const measures: StaffMeasure[] = rawMeasures.map((mStr, idx) => {
		const notes: StaffNoteEvent[] = []
		const noteRegex = /(\^{1,2}|_{1,2}|=)?([A-Ga-gz])([,']*)(\d+|\/\d+)?/g
		let match: RegExpExecArray | null = noteRegex.exec(mStr)
		while (match !== null) {
			const acc = match[1] ?? ''
			const letter = match[2]
			const octMod = match[3] ?? ''
			const lenStr = match[4] ?? ''
			const isRest = letter === 'z'
			const isLower = letter >= 'a' && letter <= 'g'
			let octave = isLower ? 5 : 4
			for (const ch of octMod) {
				if (ch === '\'') octave++
				else if (ch === ',') octave--
			}
			const alter = acc.startsWith('^') ? 1 : acc.startsWith('_') ? -1 : 0
			const lenNum = lenStr.startsWith('/') ? 0.5 : (lenStr ? Number(lenStr) : 1)
			const durationType: StaffNoteEvent['durationType'] = lenNum >= 4
				? 'whole'
				: lenNum >= 2
					? 'half'
					: lenNum < 1
						? 'eighth'
						: 'quarter'

			notes.push({
				isRest,
				step: isRest ? 'B' : letter.toUpperCase(),
				octave,
				alter,
				durationType,
			})
			match = noteRegex.exec(mStr)
		}
		return { number: idx + 1, notes }
	})

	return {
		title,
		composer,
		parts: measures.length > 0
			? [{
				id: 'abc-1',
				name: title || 'Melody',
				clef: 'G',
				fifths: 0,
				beats: meterBeats,
				beatType: meterBeatType,
				measures,
			}]
			: [],
		rawPreview: abcText,
	}
}

const parsedAbcScore = computed<ParsedAbcScore | null>(() => {
	if (!isAbc.value || !decodedAbcText.value) return null
	try {
		return parseAbcNotation(decodedAbcText.value)
	} catch {
		return null
	}
})

function noteY(note: StaffNoteEvent, clef: 'G' | 'F'): number {
	const diatonic = note.octave * 7 + (STEP_DIATONIC_OFFSET[note.step] ?? 0)
	const refDiatonic = clef === 'F' ? (2 * 7 + 4) : (4 * 7 + 2)
	return 62 - (diatonic - refDiatonic) * 4
}

function chunkMeasures(measures: StaffMeasure[], perRow = 4): StaffMeasure[][] {
	const rows: StaffMeasure[][] = []
	for (let i = 0; i < measures.length; i += perRow) {
		rows.push(measures.slice(i, i + perRow))
	}
	return rows
}

function clearOsmd() {
	if (osmdInstance) {
		try {
			osmdInstance.clear()
		} catch {
			// Ignore OSMD cleanup errors
		}
		osmdInstance = null
	}
	if (osmdContainer.value) {
		osmdContainer.value.innerHTML = ''
	}
}

function applyOsmdDisplayOptions(osmd: any) {
	if (!osmd) return
	const isPagedA4 = !horizontalMode.value
	osmd.setOptions({
		autoResize: false,
		backend: 'svg',
		pageFormat: isPagedA4 ? 'A4_P' : 'Endless',
		darkMode: props.nightMode,
		drawLyrics: showLyrics.value,
		renderSingleHorizontalStaffline: horizontalMode.value,
	})
	if (osmd.EngravingRules) {
		osmd.EngravingRules.RenderChordSymbols = showChordSymbols.value
		osmd.EngravingRules.PageBackgroundColor = props.nightMode ? '#111827' : '#ffffff'
		osmd.EngravingRules.DefaultColorMusic = props.nightMode ? '#f1f5f9' : '#000000'
	}
	// Always engrave at Zoom = 1 on a fixed 794px A4 width so sidebar,
	// viewer, and fullscreen play mode produce identical line & page breaks.
	osmd.Zoom = 1
}

function normalizeOsmdSvgPages(container: HTMLElement) {
	if (horizontalMode.value) return
	const pageDivs = container.querySelectorAll<HTMLElement>('[id^="osmdCanvasPage"]')
	for (const div of pageDivs) {
		div.style.width = '100%'
		div.style.height = 'auto'
	}
	const svgs = container.querySelectorAll<SVGSVGElement>('svg')
	for (const svg of svgs) {
		const attrW = Number.parseFloat(svg.getAttribute('width') || '')
		const attrH = Number.parseFloat(svg.getAttribute('height') || '')
		if (!svg.getAttribute('viewBox') && Number.isFinite(attrW) && Number.isFinite(attrH) && attrW > 0 && attrH > 0) {
			svg.setAttribute('viewBox', `0 0 ${attrW} ${attrH}`)
		}
		svg.setAttribute('preserveAspectRatio', 'xMidYMin meet')
		svg.style.width = '100%'
		svg.style.height = 'auto'
		svg.style.display = 'block'
	}
}

function renderOsmdWithFixedA4Width(osmd: any) {
	const container = osmdContainer.value
	if (!container) return
	if (!horizontalMode.value) {
		container.style.width = `${A4_LOGICAL_WIDTH_PX}px`
		// Force layout so OSMD reads the fixed 794px width even on first paint
		void container.offsetWidth
		osmd.render()
		container.style.width = ''
		normalizeOsmdSvgPages(container)
	} else {
		container.style.width = ''
		osmd.render()
	}
}

function syncInstrumentsFromOsmd(osmd: any) {
	const sheetInstruments: any[] = osmd?.Sheet?.Instruments ?? []
	instruments.value = sheetInstruments.map((inst, index) => ({
		index,
		name: inst?.Name || inst?.NameLabel?.text || t('sheetmusic', 'Part {n}', { n: index + 1 }),
		visible: inst?.Visible !== false,
	}))
}

async function renderLoadedMusicXml(seq: number) {
	if (!loadedMusicXml || !osmdContainer.value) return
	statusText.value = t('sheetmusic', 'Rendering notation…')
	isBusy.value = true

	try {
		if (!osmdModule) {
			const mod = await import('opensheetmusicdisplay')
			osmdModule = {
				OpenSheetMusicDisplay: mod.OpenSheetMusicDisplay,
				TransposeCalculator: mod.TransposeCalculator,
			}
		}
		if (seq !== activeLoadSeq || !osmdContainer.value) return

		clearOsmd()

		const osmd = new osmdModule.OpenSheetMusicDisplay(osmdContainer.value, {
			autoResize: false,
			backend: 'svg',
			drawingParameters: 'default',
			pageFormat: horizontalMode.value ? 'Endless' : 'A4_P',
			darkMode: props.nightMode,
			drawLyrics: showLyrics.value,
			renderSingleHorizontalStaffline: horizontalMode.value,
		})
		osmd.TransposeCalculator = new osmdModule.TransposeCalculator()
		applyOsmdDisplayOptions(osmd)

		await osmd.load(loadedMusicXml)
		if (seq !== activeLoadSeq) {
			try {
				osmd.clear()
			} catch {
				// Ignore
			}
			return
		}

		if (osmd.Sheet) {
			osmd.Sheet.Transpose = transposeSemitones.value
			if (transposeSemitones.value !== 0) {
				osmd.updateGraphic()
			}
		}

		applyOsmdDisplayOptions(osmd)
		renderOsmdWithFixedA4Width(osmd)
		osmdInstance = osmd
		syncInstrumentsFromOsmd(osmd)
	} catch (err: unknown) {
		if (seq !== activeLoadSeq) return
		parseError.value = err instanceof Error ? err.message : t('sheetmusic', 'Could not render notation file.')
	} finally {
		if (seq === activeLoadSeq) {
			isBusy.value = false
			statusText.value = ''
		}
	}
}

async function loadNotationData() {
	const seq = ++activeLoadSeq
	parseError.value = ''
	decodedAbcText.value = ''
	loadedMusicXml = ''
	instruments.value = []
	clearOsmd()

	const bytes = props.binaryData
	if (!bytes || bytes.length === 0) {
		isBusy.value = false
		statusText.value = ''
		return
	}

	const target = fileTarget.value
	const lower = target.toLowerCase()

	if (isAbc.value) {
		try {
			decodedAbcText.value = new TextDecoder('utf-8').decode(bytes)
		} catch (err: unknown) {
			parseError.value = err instanceof Error ? err.message : t('sheetmusic', 'Could not decode ABC file.')
		}
		return
	}

	isBusy.value = true
	try {
		if (isWebMscore.value) {
			statusText.value = t('sheetmusic', 'Converting {format} score…', {
				format: getSourceFormatLabel(target),
			})
			loadedMusicXml = await convertToMusicXmlWithWebMscore(bytes, target)
		} else if (lower.endsWith('.mxl')) {
			statusText.value = t('sheetmusic', 'Extracting MusicXML archive…')
			loadedMusicXml = await extractMxlXmlText(bytes)
		} else {
			loadedMusicXml = new TextDecoder('utf-8').decode(bytes)
		}

		if (seq !== activeLoadSeq) return
		await nextTick()
		if (seq !== activeLoadSeq) return
		await renderLoadedMusicXml(seq)
	} catch (err: unknown) {
		if (seq !== activeLoadSeq) return
		parseError.value = err instanceof Error ? err.message : t('sheetmusic', 'Could not decode notation file.')
		isBusy.value = false
		statusText.value = ''
	}
}

function rerenderOsmd(needsGraphicUpdate = false) {
	if (!osmdInstance || isAbc.value) return
	try {
		applyOsmdDisplayOptions(osmdInstance)
		if (osmdInstance.Sheet) {
			osmdInstance.Sheet.Transpose = transposeSemitones.value
		}
		if (needsGraphicUpdate) {
			osmdInstance.updateGraphic()
		}
		renderOsmdWithFixedA4Width(osmdInstance)
	} catch (err: unknown) {
		parseError.value = err instanceof Error ? err.message : t('sheetmusic', 'Could not update notation view.')
	}
}

function adjustTranspose(delta: number) {
	transposeSemitones.value = Math.max(-12, Math.min(12, transposeSemitones.value + delta))
	rerenderOsmd(true)
}

function resetTranspose() {
	transposeSemitones.value = 0
	rerenderOsmd(true)
}

function toggleInstrumentVisibility(index: number, checked: boolean) {
	if (!osmdInstance?.Sheet?.Instruments?.[index]) return
	// Prevent hiding the last visible part
	if (!checked && visiblePartsCount.value <= 1) return
	osmdInstance.Sheet.Instruments[index].Visible = checked
	syncInstrumentsFromOsmd(osmdInstance)
	rerenderOsmd(true)
}

function setHorizontalMode(enabled: boolean) {
	horizontalMode.value = enabled
	rerenderOsmd(true)
}

function setShowLyrics(enabled: boolean) {
	showLyrics.value = enabled
	rerenderOsmd(true)
}

function setShowChordSymbols(enabled: boolean) {
	showChordSymbols.value = enabled
	rerenderOsmd(true)
}

watch(
	() => [props.binaryData, props.fileName, props.filePath] as const,
	() => {
		transposeSemitones.value = 0
		void loadNotationData()
	},
	{ immediate: true },
)

watch(
	() => props.nightMode,
	() => {
		if (!isAbc.value && osmdInstance) {
			rerenderOsmd(false)
		}
	},
)

onUnmounted(() => {
	activeLoadSeq++
	clearOsmd()
})
</script>

<template>
	<div
		:class="[$style.pane, nightMode && $style.nightPane]"
		:style="stageStyle"
		data-test="musicxml-abc-preview-pane">
		<div :class="$style.toolbar">
			<div :class="$style.leftControls">
				<span :class="$style.formatBadge" data-test="notation-format-badge">{{ formatBadgeLabel }}</span>

				<!-- Instrument / Part visibility menu (OSMD) -->
				<NcActions
					v-if="!isAbc && instruments.length > 1"
					:force-name="true"
					:inline="0"
					:menu-name="t('sheetmusic', 'Parts ({visible}/{total})', { visible: visiblePartsCount, total: instruments.length })"
					data-test="notation-parts-menu">
					<template #icon>
						<MusicClefTrebleIcon :size="16" />
					</template>
					<NcActionCheckbox
						v-for="inst in instruments"
						:key="inst.index"
						:model-value="inst.visible"
						:disabled="inst.visible && visiblePartsCount <= 1"
						@update:model-value="toggleInstrumentVisibility(inst.index, Boolean($event))">
						{{ inst.name }}
					</NcActionCheckbox>
				</NcActions>

				<!-- Transposition controls (OSMD) -->
				<div
					v-if="!isAbc && !parseError"
					:class="$style.transposeGroup"
					data-test="notation-transpose-controls">
					<button
						type="button"
						:class="$style.ctrlBtn"
						:title="t('sheetmusic', 'Transpose down')"
						:aria-label="t('sheetmusic', 'Transpose down')"
						data-test="notation-transpose-down"
						@click="adjustTranspose(-1)">
						<Minus :size="14" />
					</button>
					<span :class="$style.transposeLabel" data-test="notation-transpose-value">
						{{ t('sheetmusic', 'Key {offset}', { offset: transposeLabel }) }}
					</span>
					<button
						type="button"
						:class="$style.ctrlBtn"
						:title="t('sheetmusic', 'Transpose up')"
						:aria-label="t('sheetmusic', 'Transpose up')"
						data-test="notation-transpose-up"
						@click="adjustTranspose(1)">
						<Plus :size="14" />
					</button>
					<button
						v-if="transposeSemitones !== 0"
						type="button"
						:class="$style.ctrlBtn"
						:title="t('sheetmusic', 'Reset transposition')"
						data-test="notation-transpose-reset"
						@click="resetTranspose">
						0
					</button>
				</div>
			</div>

			<div :class="$style.rightControls">
				<!-- View options menu (OSMD) -->
				<NcActions
					v-if="!isAbc"
					:menu-name="t('sheetmusic', 'Display options')"
					data-test="notation-display-options">
					<template #icon>
						<TuneVariantIcon :size="16" />
					</template>
					<NcActionCheckbox
						:model-value="horizontalMode"
						@update:model-value="setHorizontalMode(Boolean($event))">
						{{ t('sheetmusic', 'Single horizontal line') }}
					</NcActionCheckbox>
					<NcActionCheckbox
						:model-value="showLyrics"
						@update:model-value="setShowLyrics(Boolean($event))">
						{{ t('sheetmusic', 'Show lyrics') }}
					</NcActionCheckbox>
					<NcActionCheckbox
						:model-value="showChordSymbols"
						@update:model-value="setShowChordSymbols(Boolean($event))">
						{{ t('sheetmusic', 'Show chord symbols') }}
					</NcActionCheckbox>
				</NcActions>

				<button
					v-if="filePath"
					type="button"
					:class="$style.ctrlBtn"
					:title="t('sheetmusic', 'Download / Open file')"
					@click="emit('open-external')">
					<OpenInNewIcon :size="15" />
				</button>
			</div>
		</div>

		<div :class="$style.scrollArea">
			<!-- Busy / conversion state -->
			<div v-if="isBusy" :class="$style.statusCard" data-test="notation-loading">
				<NcLoadingIcon :size="28" />
				<p :class="$style.statusText">{{ statusText || t('sheetmusic', 'Loading score…') }}</p>
			</div>

			<!-- Error state -->
			<div v-if="!isBusy && parseError" :class="$style.fallbackCard" data-test="notation-error">
				<p :class="$style.errorText">{{ parseError }}</p>
			</div>

			<!-- OSMD engraving container (keep mounted & laid out during render so offsetWidth is non-zero) -->
			<div
				v-if="!isAbc"
				v-show="!parseError"
				:class="[
					$style.osmdSheet,
					horizontalMode && $style.osmdSheetHorizontal,
					isBusy && $style.osmdSheetLoading,
				]"
				data-test="notation-osmd-sheet">
				<div ref="osmdContainer" :class="$style.osmdHost" data-test="notation-osmd-container" />
			</div>

			<!-- Lightweight ABC SVG renderer (no OSMD / webmscore loaded) -->
			<div
				v-else-if="parsedAbcScore && parsedAbcScore.parts.length > 0"
				:class="$style.scoreSheet"
				data-test="notation-abc-sheet">
				<header v-if="parsedAbcScore.title || parsedAbcScore.composer" :class="$style.scoreHeader">
					<h2 v-if="parsedAbcScore.title" :class="$style.scoreTitle">{{ parsedAbcScore.title }}</h2>
					<p v-if="parsedAbcScore.composer" :class="$style.scoreComposer">{{ parsedAbcScore.composer }}</p>
				</header>

				<section v-for="part in parsedAbcScore.parts" :key="part.id" :class="$style.partBlock">
					<svg
						v-for="(row, rIdx) in chunkMeasures(part.measures, 4)"
						:key="rIdx"
						viewBox="0 0 820 105"
						:class="$style.staffRowSvg"
						role="img"
						:aria-label="`${part.name} system ${rIdx + 1}`">
						<line
							v-for="lineIdx in 5"
							:key="lineIdx"
							x1="16"
							x2="804"
							:y1="22 + lineIdx * 8"
							:y2="22 + lineIdx * 8"
							stroke="currentColor"
							stroke-opacity="0.55"
							stroke-width="1" />

						<text x="22" y="56" font-size="28" fill="currentColor">{{ part.clef === 'F' ? '𝄢' : '𝄞' }}</text>
						<g v-if="rIdx === 0" fill="currentColor" font-size="13" font-weight="700" text-anchor="middle">
							<text x="52" y="43">{{ part.beats }}</text>
							<text x="52" y="59">{{ part.beatType }}</text>
						</g>

						<g v-for="(measure, mIdx) in row" :key="measure.number">
							<text
								v-if="mIdx === 0"
								x="16"
								y="22"
								font-size="9"
								fill="currentColor"
								opacity="0.6">
								{{ measure.number }}
							</text>

							<line
								:x1="(mIdx === 0 ? 66 : 16) + ((mIdx + 1) * ((804 - 66) / row.length))"
								:x2="(mIdx === 0 ? 66 : 16) + ((mIdx + 1) * ((804 - 66) / row.length))"
								y1="30"
								y2="62"
								stroke="currentColor"
								stroke-width="1.2" />

							<g
								v-for="(note, nIdx) in measure.notes"
								:key="nIdx"
								:transform="`translate(${66 + mIdx * ((804 - 66) / row.length) + ((nIdx + 0.5) * (((804 - 66) / row.length) / Math.max(1, measure.notes.length)))}, 0)`">
								<text
									v-if="note.isRest"
									x="0"
									y="50"
									font-size="15"
									text-anchor="middle"
									fill="currentColor">
									𝄽
								</text>
								<template v-else>
									<line
										v-if="noteY(note, part.clef) >= 70"
										x1="-8"
										x2="8"
										y1="70"
										y2="70"
										stroke="currentColor"
										stroke-width="1" />
									<text
										v-if="note.alter !== 0"
										x="-10"
										:y="noteY(note, part.clef) + 4"
										font-size="11"
										fill="currentColor">
										{{ note.alter > 0 ? '♯' : '♭' }}
									</text>
									<ellipse
										cx="0"
										:cy="noteY(note, part.clef)"
										rx="4.6"
										ry="3.4"
										transform="rotate(-18)"
										:fill="note.durationType === 'whole' || note.durationType === 'half' ? 'none' : 'currentColor'"
										stroke="currentColor"
										stroke-width="1.4" />
									<line
										v-if="note.durationType !== 'whole'"
										:x1="noteY(note, part.clef) > 46 ? 4.2 : -4.2"
										:x2="noteY(note, part.clef) > 46 ? 4.2 : -4.2"
										:y1="noteY(note, part.clef)"
										:y2="noteY(note, part.clef) > 46 ? noteY(note, part.clef) - 24 : noteY(note, part.clef) + 24"
										stroke="currentColor"
										stroke-width="1.3" />
								</template>
							</g>
						</g>
					</svg>
				</section>
			</div>

			<div v-else-if="isAbc && decodedAbcText" :class="$style.fallbackCard">
				<pre :class="$style.rawPre">{{ decodedAbcText.slice(0, 4000) }}</pre>
			</div>
		</div>
	</div>
</template>

<style module>
.pane {
	display: flex;
	flex-direction: column;
	flex: 1;
	min-height: 0;
	background: var(--color-background-dark);
	color: var(--color-main-text);
}

.nightPane {
	background: #0f172a;
	color: #f1f5f9;
}

.toolbar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	flex-wrap: wrap;
	gap: 8px 10px;
	padding: 6px 14px;
	border-bottom: 1px solid var(--color-border);
	background: var(--color-main-background);
}

.leftControls,
.rightControls {
	display: inline-flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 6px;
}

.formatBadge {
	padding: 2px 8px;
	border-radius: 999px;
	border: 1px solid var(--color-primary-element);
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
	font-size: 0.75rem;
	font-weight: 700;
}

.transposeGroup {
	display: inline-flex;
	align-items: center;
	gap: 4px;
}

.transposeLabel {
	min-width: 50px;
	text-align: center;
	font-size: 0.78rem;
	font-variant-numeric: tabular-nums;
	color: var(--color-main-text);
}

button[type='button'].ctrlBtn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	min-width: 28px;
	min-height: 28px;
	width: auto;
	margin: 0;
	padding: 2px 6px;
	border: 1px solid var(--color-border-dark, var(--color-border));
	border-radius: 6px;
	background: var(--color-main-background);
	color: var(--color-main-text);
	cursor: pointer;
}

button[type='button'].ctrlBtn:hover {
	border-color: var(--color-primary-element);
}

.scrollArea {
	flex: 1;
	min-height: 0;
	overflow: auto;
	padding: 16px;
}

.statusCard {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 10px;
	min-height: 200px;
	color: var(--color-text-maxcontrast);
}

.statusText {
	margin: 0;
	font-size: 0.9rem;
}

.osmdSheet {
	width: 100%;
	max-width: 794px;
	margin: 0 auto;
}

.osmdSheetLoading {
	visibility: hidden;
	pointer-events: none;
	height: 0;
	overflow: hidden;
}

.osmdSheetHorizontal {
	max-width: none;
	width: max-content;
	min-width: 100%;
	padding: 16px 20px;
	border-radius: 10px;
	background: #ffffff;
	color: #000000;
	box-shadow: 0 2px 12px var(--color-box-shadow);
}

.nightPane .osmdSheetHorizontal {
	background: #111827;
	color: #f1f5f9;
}

.osmdHost {
	width: 100%;
	display: flex;
	flex-direction: column;
	gap: 16px;
}

.osmdHost :global([id^='osmdCanvasPage']) {
	background: #ffffff;
	color: #000000;
	border-radius: 6px;
	overflow: hidden;
	box-shadow: 0 2px 12px var(--color-box-shadow);
}

.nightPane .osmdHost :global([id^='osmdCanvasPage']) {
	background: #111827;
	color: #f1f5f9;
}

.scoreSheet {
	max-width: 920px;
	margin: 0 auto;
	padding: 24px 28px;
	border-radius: 10px;
	background: #ffffff;
	color: #000000;
	box-shadow: 0 2px 12px var(--color-box-shadow);
}

.nightPane .scoreSheet {
	background: #111827;
	color: #f1f5f9;
}

.scoreHeader {
	text-align: center;
	margin-bottom: 18px;
}

.scoreTitle {
	margin: 0;
	font-size: 1.35rem;
	font-weight: 700;
}

.scoreComposer {
	margin: 4px 0 0;
	font-size: 0.9rem;
	color: var(--color-text-maxcontrast);
}

.partBlock {
	margin-bottom: 18px;
}

.staffRowSvg {
	width: 100%;
	height: auto;
	display: block;
}

.fallbackCard {
	max-width: 860px;
	margin: 0 auto;
	padding: 20px;
	border-radius: 8px;
	background: var(--color-main-background);
	border: 1px solid var(--color-border);
}

.errorText {
	margin: 0;
	color: var(--color-error-text, var(--color-element-error));
}

.rawPre {
	margin: 0;
	white-space: pre-wrap;
	font-size: 0.82rem;
}
</style>
