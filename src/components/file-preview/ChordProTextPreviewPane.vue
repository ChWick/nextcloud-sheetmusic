<script setup lang="ts">
import { computed, ref } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import Minus from 'vue-material-design-icons/Minus.vue'
import Plus from 'vue-material-design-icons/Plus.vue'
import Refresh from 'vue-material-design-icons/Refresh.vue'
import ViewColumnOutline from 'vue-material-design-icons/ViewColumnOutline.vue'

const props = withDefaults(defineProps<{
	text: string
	fileName?: string
	nightMode?: boolean
	stageStyle?: Record<string, string>
}>(), {
	fileName: '',
	nightMode: false,
	stageStyle: () => ({}),
})

const transposeSemitones = ref(0)
const preferFlats = ref(false)
const fontSizePx = ref(17)
const twoColumns = ref(false)

const SHARP_NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const FLAT_NOTES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
const NOTE_INDEX: Record<string, number> = {
	C: 0, 'B#': 0,
	'C#': 1, Db: 1,
	D: 2,
	'D#': 3, Eb: 3,
	E: 4, Fb: 4,
	F: 5, 'E#': 5,
	'F#': 6, Gb: 6,
	G: 7,
	'G#': 8, Ab: 8,
	A: 9,
	'A#': 10, Bb: 10,
	B: 11, Cb: 11,
	H: 11,
}

function transposePitchToken(token: string, semitones: number, flats: boolean): string {
	const m = token.match(/^([A-GH])([#b♯♭]?)(.*)$/)
	if (!m) return token
	const rawLetter = m[1] === 'H' ? 'B' : m[1]
	const rawAcc = m[2] === '♯' ? '#' : m[2] === '♭' ? 'b' : m[2]
	const suffix = m[3] ?? ''
	const baseIdx = NOTE_INDEX[rawLetter + rawAcc]
	if (baseIdx === undefined) return token
	const nextIdx = ((baseIdx + semitones) % 12 + 12) % 12
	const table = flats ? FLAT_NOTES : SHARP_NOTES
	return `${table[nextIdx]}${suffix}`
}

function transposeChordSymbol(chord: string, semitones: number, flats: boolean): string {
	if (!semitones) return chord
	return chord
		.split('/')
		.map((part) => transposePitchToken(part.trim(), semitones, flats))
		.join('/')
}

interface ChordLyricSegment {
	chord: string
	lyric: string
}

type ParsedLine =
	| { kind: 'empty' }
	| { kind: 'heading'; level: number; text: string }
	| { kind: 'comment'; text: string }
	| { kind: 'chorus-start'; label: string }
	| { kind: 'chorus-end' }
	| { kind: 'chord-lyric'; segments: ChordLyricSegment[]; inChorus: boolean }
	| { kind: 'plain'; text: string; inChorus: boolean }

interface ParsedChordProDoc {
	title: string
	subtitle: string
	key: string
	capo: string
	tempo: string
	lines: ParsedLine[]
}

const parsedDoc = computed<ParsedChordProDoc>(() => {
	const rawLines = (props.text ?? '').replace(/\r\n/g, '\n').split('\n')
	let title = ''
	let subtitle = ''
	let key = ''
	let capo = ''
	let tempo = ''
	let inChorus = false
	const lines: ParsedLine[] = []

	for (const rawLine of rawLines) {
		const trimmed = rawLine.trim()
		if (trimmed === '') {
			lines.push({ kind: 'empty' })
			continue
		}

		// ChordPro directives: {title: ...}, {soc}, {eoc}, {c: ...}, etc.
		const dirMatch = trimmed.match(/^\{\s*([a-z_]+)(?:\s*:\s*(.*?))?\s*\}$/i)
		if (dirMatch) {
			const cmd = dirMatch[1].toLowerCase()
			const val = (dirMatch[2] ?? '').trim()
			if (cmd === 'title' || cmd === 't') {
				title = val
			} else if (cmd === 'subtitle' || cmd === 'st' || cmd === 'artist' || cmd === 'composer') {
				subtitle = subtitle ? `${subtitle} · ${val}` : val
			} else if (cmd === 'key') {
				key = val
			} else if (cmd === 'capo') {
				capo = val
			} else if (cmd === 'tempo') {
				tempo = val
			} else if (cmd === 'soc' || cmd === 'start_of_chorus') {
				inChorus = true
				lines.push({ kind: 'chorus-start', label: val || t('sheetmusic', 'Chorus') })
			} else if (cmd === 'eoc' || cmd === 'end_of_chorus') {
				inChorus = false
				lines.push({ kind: 'chorus-end' })
			} else if (cmd === 'c' || cmd === 'comment' || cmd === 'ci' || cmd === 'cb') {
				if (val) lines.push({ kind: 'comment', text: val })
			}
			continue
		}

		// Markdown headings (# Section)
		const mdHeading = trimmed.match(/^(#{1,3})\s+(.+)$/)
		if (mdHeading) {
			lines.push({ kind: 'heading', level: mdHeading[1].length, text: mdHeading[2] })
			continue
		}

		// Inline ChordPro brackets: [Am7]Hello [G]world
		if (/\[[A-GH][^\]]*\]/.test(rawLine)) {
			const segments: ChordLyricSegment[] = []
			const regex = /\[([^\]]+)\]([^[]*)/g
			const firstBracket = rawLine.indexOf('[')
			if (firstBracket > 0) {
				segments.push({ chord: '', lyric: rawLine.slice(0, firstBracket) })
			}
			let match: RegExpExecArray | null = regex.exec(rawLine)
			while (match !== null) {
				segments.push({
					chord: transposeChordSymbol(match[1].trim(), transposeSemitones.value, preferFlats.value),
					lyric: match[2] ?? '',
				})
				match = regex.exec(rawLine)
			}
			lines.push({ kind: 'chord-lyric', segments, inChorus })
			continue
		}

		lines.push({ kind: 'plain', text: rawLine, inChorus })
	}

	const displayedKey = key
		? transposeChordSymbol(key, transposeSemitones.value, preferFlats.value)
		: ''

	return {
		title,
		subtitle,
		key: displayedKey,
		capo,
		tempo,
		lines,
	}
})

const transposeLabel = computed(() => {
	if (transposeSemitones.value === 0) return '0'
	return transposeSemitones.value > 0 ? `+${transposeSemitones.value}` : `${transposeSemitones.value}`
})

function adjustTranspose(delta: number) {
	const next = transposeSemitones.value + delta
	transposeSemitones.value = Math.max(-11, Math.min(11, next))
}
</script>

<template>
	<div
		:class="[$style.pane, nightMode && $style.nightPane]"
		:style="stageStyle"
		:aria-label="fileName || undefined"
		data-test="chordpro-preview-pane">
		<div :class="$style.controlsBar">
			<div :class="$style.controlGroup">
				<span :class="$style.controlLabel">{{ t('sheetmusic', 'Transpose') }}</span>
				<button
					type="button"
					:class="$style.ctrlBtn"
					:aria-label="t('sheetmusic', 'Transpose down')"
					data-test="chordpro-transpose-down"
					@click="adjustTranspose(-1)">
					<Minus :size="15" />
				</button>
				<span :class="$style.transposeValue" data-test="chordpro-transpose-value">{{ transposeLabel }}</span>
				<button
					type="button"
					:class="$style.ctrlBtn"
					:aria-label="t('sheetmusic', 'Transpose up')"
					data-test="chordpro-transpose-up"
					@click="adjustTranspose(1)">
					<Plus :size="15" />
				</button>
				<button
					v-if="transposeSemitones !== 0"
					type="button"
					:class="$style.ctrlBtn"
					:title="t('sheetmusic', 'Reset transpose')"
					@click="transposeSemitones = 0">
					<Refresh :size="14" />
				</button>
				<button
					type="button"
					:class="[$style.ctrlBtn, preferFlats && $style.ctrlActive]"
					:title="t('sheetmusic', 'Prefer flats (♭) vs sharps (♯)')"
					data-test="chordpro-prefer-flats"
					@click="preferFlats = !preferFlats">
					{{ preferFlats ? '♭' : '♯' }}
				</button>
			</div>

			<div :class="$style.controlGroup">
				<span :class="$style.controlLabel">{{ t('sheetmusic', 'Text') }}</span>
				<button
					type="button"
					:class="$style.ctrlBtn"
					:aria-label="t('sheetmusic', 'Smaller text')"
					@click="fontSizePx = Math.max(12, fontSizePx - 2)">
					A-
				</button>
				<button
					type="button"
					:class="$style.ctrlBtn"
					:aria-label="t('sheetmusic', 'Larger text')"
					@click="fontSizePx = Math.min(34, fontSizePx + 2)">
					A+
				</button>
				<button
					type="button"
					:class="[$style.ctrlBtn, twoColumns && $style.ctrlActive]"
					:title="t('sheetmusic', 'Toggle two-column lead sheet layout')"
					data-test="chordpro-columns-toggle"
					@click="twoColumns = !twoColumns">
					<ViewColumnOutline :size="16" />
				</button>
			</div>
		</div>

		<div :class="$style.sheetScroll">
			<article
				:class="[$style.sheetCard, twoColumns && $style.twoColumns]"
				:style="{ fontSize: `${fontSizePx}px` }">
				<header v-if="parsedDoc.title || parsedDoc.subtitle || parsedDoc.key || parsedDoc.tempo || parsedDoc.capo" :class="$style.sheetHeader">
					<div v-if="parsedDoc.title || parsedDoc.subtitle">
						<h2 v-if="parsedDoc.title" :class="$style.docTitle">{{ parsedDoc.title }}</h2>
						<p v-if="parsedDoc.subtitle" :class="$style.docSubtitle">{{ parsedDoc.subtitle }}</p>
					</div>
					<div v-if="parsedDoc.key || parsedDoc.capo || parsedDoc.tempo" :class="$style.metaPills">
						<span v-if="parsedDoc.key" :class="$style.metaPill">{{ t('sheetmusic', 'Key: {k}', { k: parsedDoc.key }) }}</span>
						<span v-if="parsedDoc.capo" :class="$style.metaPill">{{ t('sheetmusic', 'Capo {c}', { c: parsedDoc.capo }) }}</span>
						<span v-if="parsedDoc.tempo" :class="$style.metaPill">{{ parsedDoc.tempo }} BPM</span>
					</div>
				</header>

				<div :class="$style.linesBody">
					<template v-for="(line, idx) in parsedDoc.lines" :key="idx">
						<div v-if="line.kind === 'empty'" :class="$style.spacer" />
						<h3 v-else-if="line.kind === 'heading'" :class="$style.sectionHeading">{{ line.text }}</h3>
						<div v-else-if="line.kind === 'comment'" :class="$style.commentBadge">{{ line.text }}</div>
						<div v-else-if="line.kind === 'chorus-start'" :class="$style.chorusLabel">{{ line.label }}</div>
						<div
							v-else-if="line.kind === 'chord-lyric'"
							:class="[$style.chordLyricRow, line.inChorus && $style.inChorus]">
							<span
								v-for="(seg, sIdx) in line.segments"
								:key="sIdx"
								:class="$style.segment">
								<span :class="$style.chordToken">{{ seg.chord || '\u00A0' }}</span>
								<span :class="$style.lyricToken">{{ seg.lyric || '\u00A0' }}</span>
							</span>
						</div>
						<div
							v-else-if="line.kind === 'plain'"
							:class="[$style.plainRow, line.inChorus && $style.inChorus]">
							{{ line.text }}
						</div>
					</template>
				</div>
			</article>
		</div>
	</div>
</template>

<style module>
.pane {
	display: flex;
	flex-direction: column;
	flex: 1;
	min-height: 0;
	background: var(--color-background-dark, #f4f5f7);
	color: var(--color-main-text, #111827);
}

.nightPane {
	background: #0f172a;
	color: #f1f5f9;
}

.controlsBar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	flex-wrap: wrap;
	padding: 6px 14px;
	border-bottom: 1px solid var(--color-border);
	background: var(--color-main-background);
}

.controlGroup {
	display: inline-flex;
	align-items: center;
	gap: 5px;
}

.controlLabel {
	font-size: 0.78rem;
	font-weight: 600;
	color: var(--color-text-maxcontrast);
	margin-right: 2px;
}

button[type='button'].ctrlBtn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	min-width: 28px;
	min-height: 28px;
	width: auto;
	margin: 0;
	padding: 2px 8px;
	border: 1px solid var(--color-border-dark, var(--color-border));
	border-radius: 6px;
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.78rem;
	font-weight: 600;
	cursor: pointer;
}

button[type='button'].ctrlBtn.ctrlActive {
	background: var(--color-primary-element, #0082c9);
	border-color: var(--color-primary-element, #0082c9);
	color: var(--color-primary-element-text, #ffffff);
}

.transposeValue {
	min-width: 26px;
	text-align: center;
	font-size: 0.85rem;
	font-weight: 700;
	font-variant-numeric: tabular-nums;
}

.sheetScroll {
	flex: 1;
	min-height: 0;
	overflow: auto;
	padding: 20px;
}

.sheetCard {
	max-width: 880px;
	margin: 0 auto;
	padding: 28px 32px;
	border-radius: 10px;
	background: var(--color-main-background, #ffffff);
	box-shadow: 0 2px 12px rgba(0, 0, 0, 0.08);
	line-height: 1.5;
}

.nightPane .sheetCard {
	background: #111827;
	color: #f1f5f9;
	box-shadow: 0 2px 16px rgba(0, 0, 0, 0.45);
}

.twoColumns .linesBody {
	column-count: 2;
	column-gap: 36px;
}

@media (max-width: 768px) {
	.sheetScroll {
		padding: 10px;
	}

	.sheetCard {
		padding: 16px;
	}

	.twoColumns .linesBody {
		column-count: 1;
	}
}

.sheetHeader {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 12px;
	flex-wrap: wrap;
	margin-bottom: 18px;
	padding-bottom: 12px;
	border-bottom: 1px solid var(--color-border);
}

.docTitle {
	margin: 0;
	font-size: 1.4em;
	font-weight: 700;
}

.docSubtitle {
	margin: 4px 0 0;
	font-size: 0.9em;
	color: var(--color-text-maxcontrast);
}

.metaPills {
	display: flex;
	gap: 6px;
	flex-wrap: wrap;
}

.metaPill {
	padding: 2px 10px;
	border-radius: 999px;
	background: var(--color-primary-element-light));
	color: var(--color-primary-element, #0082c9);
	font-size: 0.78em;
	font-weight: 700;
}

.spacer {
	height: 0.9em;
}

.sectionHeading,
.chorusLabel {
	margin: 12px 0 4px;
	font-size: 0.85em;
	font-weight: 800;
	text-transform: uppercase;
	letter-spacing: 0.05em;
	color: var(--color-primary-element, #0082c9);
}

.commentBadge {
	display: inline-block;
	margin: 6px 0;
	padding: 2px 10px;
	border-radius: 6px;
	background: var(--color-background-hover);
	font-size: 0.85em;
	font-style: italic;
}

.chordLyricRow {
	display: flex;
	flex-wrap: wrap;
	align-items: flex-end;
	margin-bottom: 4px;
	break-inside: avoid;
}

.inChorus {
	padding-left: 12px;
	border-left: 3px solid var(--color-primary-element, #0082c9);
}

.segment {
	display: inline-flex;
	flex-direction: column;
	white-space: pre;
}

.chordToken {
	font-weight: 700;
	font-size: 0.88em;
	line-height: 1.15;
	color: var(--color-primary-element, #0284c7);
	padding-right: 6px;
}

.nightPane .chordToken {
	color: #38bdf8;
}

.lyricToken {
	line-height: 1.35;
}

.plainRow {
	white-space: pre-wrap;
	font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
	font-size: 0.94em;
	line-height: 1.45;
}
</style>
