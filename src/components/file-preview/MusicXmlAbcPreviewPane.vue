<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import OpenInNewIcon from 'vue-material-design-icons/OpenInNew.vue'
import Minus from 'vue-material-design-icons/Minus.vue'
import Plus from 'vue-material-design-icons/Plus.vue'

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
	step: string // C..B
	octave: number
	alter: number // -1, 0, +1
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

interface ParsedNotationScore {
	title: string
	composer: string
	parts: StaffPart[]
	rawAbcOrXmlPreview: string
}

const scalePercent = ref(100)
const selectedPartId = ref<string>('all')
const decodedXmlOrAbc = ref<string>('')
const parseError = ref<string>('')

const STEP_DIATONIC_OFFSET: Record<string, number> = {
	C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6,
}

/**
 * Extract the primary .musicxml/.xml entry from a compressed .mxl ZIP archive
 * using standard Web Streams `DecompressionStream('deflate-raw')`.
 */
async function extractMxlXmlText(bytes: Uint8Array): Promise<string> {
	// Check PK\x03\x04 ZIP magic
	if (bytes.length < 30 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
		return new TextDecoder('utf-8').decode(bytes)
	}

	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
	const entries: Array<{ name: string; method: number; data: Uint8Array }> = []
	let offset = 0

	while (offset + 30 <= bytes.length) {
		const sig = view.getUint32(offset, true)
		if (sig !== 0x04034b50) break
		const method = view.getUint16(offset + 8, true)
		const compSize = view.getUint32(offset + 18, true)
		const nameLen = view.getUint16(offset + 26, true)
		const extraLen = view.getUint16(offset + 28, true)
		const nameStart = offset + 30
		const dataStart = nameStart + nameLen + extraLen
		if (dataStart + compSize > bytes.length) break
		const name = new TextDecoder('utf-8').decode(bytes.subarray(nameStart, nameStart + nameLen))
		entries.push({
			name,
			method,
			data: bytes.subarray(dataStart, dataStart + compSize),
		})
		offset = dataStart + compSize
	}

	const scoreEntry = entries.find((e) =>
		!e.name.startsWith('META-INF/')
		&& (e.name.toLowerCase().endsWith('.musicxml') || e.name.toLowerCase().endsWith('.xml')),
	)
	if (!scoreEntry) {
		throw new Error('No MusicXML score found inside MXL archive')
	}

	if (scoreEntry.method === 0) {
		return new TextDecoder('utf-8').decode(scoreEntry.data)
	}
	if (scoreEntry.method === 8 && typeof DecompressionStream !== 'undefined') {
		const ds = new DecompressionStream('deflate-raw')
		const writer = ds.writable.getWriter()
		void writer.write(scoreEntry.data)
		void writer.close()
		const decompressed = await new Response(ds.readable).arrayBuffer()
		return new TextDecoder('utf-8').decode(decompressed)
	}
	throw new Error('Unsupported MXL compression method')
}

function parseMusicXml(xmlText: string): ParsedNotationScore {
	const parser = new DOMParser()
	const doc = parser.parseFromString(xmlText, 'application/xml')
	const title = doc.querySelector('work > work-title, movement-title')?.textContent?.trim() ?? ''
	const composer = doc.querySelector('identification > creator[type="composer"], identification > creator')?.textContent?.trim() ?? ''

	const partNames = new Map<string, string>()
	doc.querySelectorAll('part-list > score-part').forEach((sp) => {
		const id = sp.getAttribute('id') ?? ''
		const name = sp.querySelector('part-name')?.textContent?.trim() || id
		if (id) partNames.set(id, name)
	})

	const parts: StaffPart[] = []
	doc.querySelectorAll('score-partwise > part').forEach((partEl, idx) => {
		const id = partEl.getAttribute('id') || `P${idx + 1}`
		let clef: 'G' | 'F' = 'G'
		let fifths = 0
		let beats = 4
		let beatType = 4
		const measures: StaffMeasure[] = []

		partEl.querySelectorAll(':scope > measure').forEach((mEl, mIdx) => {
			const clefSign = mEl.querySelector('attributes > clef > sign')?.textContent?.trim()
			if (clefSign === 'F' || clefSign === 'G') clef = clefSign
			const fifthsTxt = mEl.querySelector('attributes > key > fifths')?.textContent
			if (fifthsTxt !== null && fifthsTxt !== undefined && fifthsTxt !== '') fifths = Number(fifthsTxt) || 0
			const beatsTxt = mEl.querySelector('attributes > time > beats')?.textContent
			const beatTypeTxt = mEl.querySelector('attributes > time > beat-type')?.textContent
			if (beatsTxt) beats = Number(beatsTxt) || 4
			if (beatTypeTxt) beatType = Number(beatTypeTxt) || 4

			const notes: StaffNoteEvent[] = []
			mEl.querySelectorAll(':scope > note').forEach((nEl) => {
				if (nEl.querySelector('chord')) return // keep primary note of chord for clean lead-sheet SVG
				const isRest = Boolean(nEl.querySelector('rest'))
				const step = nEl.querySelector('pitch > step')?.textContent?.trim() || 'B'
				const octave = Number(nEl.querySelector('pitch > octave')?.textContent ?? 4)
				const alter = Number(nEl.querySelector('pitch > alter')?.textContent ?? 0)
				const rawType = nEl.querySelector('type')?.textContent?.trim() ?? 'quarter'
				const durationType: StaffNoteEvent['durationType'] = rawType === 'whole'
					? 'whole'
					: rawType === 'half'
						? 'half'
						: (rawType === 'eighth' || rawType === '16th')
							? 'eighth'
							: 'quarter'
				const lyric = nEl.querySelector('lyric > text')?.textContent?.trim() || undefined
				notes.push({ isRest, step, octave, alter, durationType, lyric })
			})

			measures.push({
				number: Number(mEl.getAttribute('number')) || (mIdx + 1),
				notes,
			})
		})

		parts.push({
			id,
			name: partNames.get(id) || `Part ${idx + 1}`,
			clef,
			fifths,
			beats,
			beatType,
			measures,
		})
	})

	return {
		title,
		composer,
		parts,
		rawAbcOrXmlPreview: xmlText.slice(0, 1200),
	}
}

function parseAbcNotation(abcText: string): ParsedNotationScore {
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
		.replace(/\|\:|:\||\[\||\|\]/g, '|')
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
		rawAbcOrXmlPreview: abcText,
	}
}

watch(
	() => [props.binaryData, props.fileName, props.filePath] as const,
	async ([bytes, name, path]) => {
		parseError.value = ''
		decodedXmlOrXmlReset()
		if (!bytes || bytes.length === 0) return
		const target = (name || path || '').split('?')[0].toLowerCase()
		try {
			if (target.endsWith('.mxl')) {
				decodedXmlOrAbc.value = await extractMxlXmlText(bytes)
			} else {
				decodedXmlOrAbc.value = new TextDecoder('utf-8').decode(bytes)
			}
		} catch (e: any) {
			parseError.value = e?.message || 'Could not decode notation file'
		}
	},
	{ immediate: true },
)

function decodedXmlOrXmlReset() {
	decodedXmlOrAbc.value = ''
	selectedPartId.value = 'all'
}

const isAbc = computed(() => {
	const target = (props.fileName || props.filePath || '').split('?')[0].toLowerCase()
	return target.endsWith('.abc')
})

const parsedScore = computed<ParsedNotationScore | null>(() => {
	if (!decodedXmlOrAbc.value) return null
	try {
		return isAbc.value ? parseAbcNotation(decodedXmlOrAbc.value) : parseMusicXml(decodedXmlOrAbc.value)
	} catch {
		return null
	}
})

const displayedParts = computed(() => {
	const parts = parsedScore.value?.parts ?? []
	if (selectedPartId.value === 'all') return parts
	return parts.filter((p) => p.id === selectedPartId.value)
})

function noteY(note: StaffNoteEvent, clef: 'G' | 'F'): number {
	// Staff top line = y 30, line spacing = 8px (half-space = 4px)
	// Treble bottom line E4 = y 62; Bass bottom line G2 = y 62
	const diatonic = note.octave * 7 + (STEP_DIATONIC_OFFSET[note.step] ?? 0)
	const refDiatonic = clef === 'F' ? (2 * 7 + 4) : (4 * 7 + 2) // G2 vs E4
	return 62 - (diatonic - refDiatonic) * 4
}

function chunkMeasures(measures: StaffMeasure[], perRow = 4): StaffMeasure[][] {
	const rows: StaffMeasure[][] = []
	for (let i = 0; i < measures.length; i += perRow) {
		rows.push(measures.slice(i, i + perRow))
	}
	return rows
}
</script>

<template>
	<div
		:class="[$style.pane, nightMode && $style.nightPane]"
		:style="stageStyle"
		data-test="musicxml-abc-preview-pane">
		<div :class="$style.toolbar">
			<div :class="$style.leftControls">
				<span :class="$style.formatBadge">{{ isAbc ? 'ABC' : 'MusicXML' }}</span>
				<select
					v-if="(parsedScore?.parts.length ?? 0) > 1"
					v-model="selectedPartId"
					:class="$style.partSelect"
					:aria-label="t('sheetmusic', 'Select part')"
					data-test="notation-part-select">
					<option value="all">{{ t('sheetmusic', 'All Parts ({n})', { n: parsedScore?.parts.length ?? 0 }) }}</option>
					<option v-for="part in parsedScore?.parts" :key="part.id" :value="part.id">
						{{ part.name }}
					</option>
				</select>
			</div>

			<div :class="$style.rightControls">
				<button
					type="button"
					:class="$style.ctrlBtn"
					:aria-label="t('sheetmusic', 'Zoom out')"
					@click="scalePercent = Math.max(60, scalePercent - 15)">
					<Minus :size="15" />
				</button>
				<span :class="$style.zoomLabel">{{ scalePercent }}%</span>
				<button
					type="button"
					:class="$style.ctrlBtn"
					:aria-label="t('sheetmusic', 'Zoom in')"
					@click="scalePercent = Math.min(180, scalePercent + 15)">
					<Plus :size="15" />
				</button>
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
			<div
				v-if="parsedScore && displayedParts.length > 0"
				:class="$style.scoreSheet"
				:style="{ zoom: `${scalePercent}%` }">
				<header v-if="parsedScore.title || parsedScore.composer" :class="$style.scoreHeader">
					<h2 v-if="parsedScore.title" :class="$style.scoreTitle">{{ parsedScore.title }}</h2>
					<p v-if="parsedScore.composer" :class="$style.scoreComposer">{{ parsedScore.composer }}</p>
				</header>

				<section v-for="part in displayedParts" :key="part.id" :class="$style.partBlock">
					<h3 v-if="displayedParts.length > 1" :class="$style.partTitle">{{ part.name }}</h3>

					<svg
						v-for="(row, rIdx) in chunkMeasures(part.measures, 4)"
						:key="rIdx"
						:viewBox="`0 0 820 105`"
						:class="$style.staffRowSvg"
						role="img"
						:aria-label="`${part.name} system ${rIdx + 1}`">
						<!-- 5 staff lines -->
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

						<!-- Clef & Time signature on first measure of row -->
						<text x="22" y="56" font-size="28" fill="currentColor">{{ part.clef === 'F' ? '𝄢' : '𝄞' }}</text>
						<g v-if="rIdx === 0" fill="currentColor" font-size="13" font-weight="700" text-anchor="middle">
							<text x="52" y="43">{{ part.beats }}</text>
							<text x="52" y="59">{{ part.beatType }}</text>
						</g>

						<!-- Measures -->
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

							<!-- Barline at end of measure -->
							<line
								:x1="(mIdx === 0 ? 66 : 16) + ((mIdx + 1) * ((804 - 66) / row.length))"
								:x2="(mIdx === 0 ? 66 : 16) + ((mIdx + 1) * ((804 - 66) / row.length))"
								y1="30"
								y2="62"
								stroke="currentColor"
								stroke-width="1.2" />

							<!-- Notes in measure -->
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
									<!-- Ledger line for middle C -->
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
									<text
										v-if="note.lyric"
										x="0"
										y="88"
										font-size="10"
										text-anchor="middle"
										fill="currentColor">
										{{ note.lyric }}
									</text>
								</template>
							</g>
						</g>
					</svg>
				</section>
			</div>

			<div v-else :class="$style.fallbackCard">
				<p v-if="parseError">{{ parseError }}</p>
				<pre v-else-if="decodedXmlOrAbc" :class="$style.rawPre">{{ decodedXmlOrAbc.slice(0, 4000) }}</pre>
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
	background: var(--color-background-dark, #f4f5f7);
	color: var(--color-main-text, #111827);
}

.nightPane {
	background: #0f172a;
	color: #f1f5f9;
}

.toolbar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
	padding: 6px 14px;
	border-bottom: 1px solid var(--color-border);
	background: var(--color-main-background);
}

.leftControls,
.rightControls {
	display: inline-flex;
	align-items: center;
	gap: 6px;
}

.formatBadge {
	padding: 2px 8px;
	border-radius: 999px;
	background: var(--color-primary-light, rgba(0, 130, 201, 0.14));
	color: var(--color-primary-element, #0082c9);
	font-size: 0.75rem;
	font-weight: 700;
}

.partSelect {
	height: 30px;
	padding: 0 8px;
	border: 1px solid var(--color-border-dark, var(--color-border));
	border-radius: 6px;
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.82rem;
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

.zoomLabel {
	min-width: 40px;
	text-align: center;
	font-size: 0.8rem;
	font-variant-numeric: tabular-nums;
}

.scrollArea {
	flex: 1;
	min-height: 0;
	overflow: auto;
	padding: 20px;
}

.scoreSheet {
	max-width: 920px;
	margin: 0 auto;
	padding: 24px 28px;
	border-radius: 10px;
	background: var(--color-main-background, #ffffff);
	box-shadow: 0 2px 12px rgba(0, 0, 0, 0.08);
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

.partTitle {
	margin: 8px 0 4px;
	font-size: 0.9rem;
	font-weight: 700;
	color: var(--color-primary-element, #0082c9);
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
}

.rawPre {
	margin: 0;
	white-space: pre-wrap;
	font-size: 0.82rem;
}
</style>
