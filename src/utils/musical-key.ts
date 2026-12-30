/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { ref, type Ref } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import type { Key, MusicalKeyMode } from '../types/song'
import { SettingsStore } from './settings-store'

export type MusicalKeyNotation = 'english' | 'english_full' | 'german'

export interface StructuredMusicalKey {
	accidentals: number | null
	mode: MusicalKeyMode
	customLabel: string
	canonicalName: string
}

export interface KeySignatureModeEntry {
	accidentals: number
	mode: Exclude<MusicalKeyMode, ''>
	canonicalName: string
	label: string
	modeLabel: string
}

export const DIATONIC_MODES: ReadonlyArray<Exclude<MusicalKeyMode, ''>> = [
	'major',
	'minor',
	'dorian',
	'phrygian',
	'lydian',
	'mixolydian',
	'locrian',
]

export const PRIMARY_MODES: ReadonlyArray<Exclude<MusicalKeyMode, ''>> = ['major', 'minor']

export const CHURCH_MODES: ReadonlyArray<Exclude<MusicalKeyMode, ''>> = [
	'dorian',
	'phrygian',
	'lydian',
	'mixolydian',
	'locrian',
]

export const SIGNATURE_STEPS: readonly number[] = [
	-7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7,
]

const MODE_FIFTHS_OFFSET: Record<Exclude<MusicalKeyMode, ''>, number> = {
	lydian: -1,
	major: 0,
	mixolydian: 1,
	dorian: 2,
	minor: 3,
	phrygian: 4,
	locrian: 5,
}

interface FifthsNote {
	canonical: string
	pretty: string
	germanUpper: string
	germanLower: string
	pitchClass: number
	pitchPipeName: string
}

/** Line of fifths from Fb (-8) through C (0) to B# (+12). */
const FIFTHS_NOTES: Record<number, FifthsNote> = {
	[-8]: { canonical: 'Fb', pretty: 'F♭', germanUpper: 'Fes', germanLower: 'fes', pitchClass: 4, pitchPipeName: 'E' },
	[-7]: { canonical: 'Cb', pretty: 'C♭', germanUpper: 'Ces', germanLower: 'ces', pitchClass: 11, pitchPipeName: 'B' },
	[-6]: { canonical: 'Gb', pretty: 'G♭', germanUpper: 'Ges', germanLower: 'ges', pitchClass: 6, pitchPipeName: 'F#' },
	[-5]: { canonical: 'Db', pretty: 'D♭', germanUpper: 'Des', germanLower: 'des', pitchClass: 1, pitchPipeName: 'C#' },
	[-4]: { canonical: 'Ab', pretty: 'A♭', germanUpper: 'As', germanLower: 'as', pitchClass: 8, pitchPipeName: 'G#' },
	[-3]: { canonical: 'Eb', pretty: 'E♭', germanUpper: 'Es', germanLower: 'es', pitchClass: 3, pitchPipeName: 'D#' },
	[-2]: { canonical: 'Bb', pretty: 'B♭', germanUpper: 'B', germanLower: 'b', pitchClass: 10, pitchPipeName: 'A#' },
	[-1]: { canonical: 'F', pretty: 'F', germanUpper: 'F', germanLower: 'f', pitchClass: 5, pitchPipeName: 'F' },
	0: { canonical: 'C', pretty: 'C', germanUpper: 'C', germanLower: 'c', pitchClass: 0, pitchPipeName: 'C' },
	1: { canonical: 'G', pretty: 'G', germanUpper: 'G', germanLower: 'g', pitchClass: 7, pitchPipeName: 'G' },
	2: { canonical: 'D', pretty: 'D', germanUpper: 'D', germanLower: 'd', pitchClass: 2, pitchPipeName: 'D' },
	3: { canonical: 'A', pretty: 'A', germanUpper: 'A', germanLower: 'a', pitchClass: 9, pitchPipeName: 'A' },
	4: { canonical: 'E', pretty: 'E', germanUpper: 'E', germanLower: 'e', pitchClass: 4, pitchPipeName: 'E' },
	5: { canonical: 'B', pretty: 'B', germanUpper: 'H', germanLower: 'h', pitchClass: 11, pitchPipeName: 'B' },
	6: { canonical: 'F#', pretty: 'F♯', germanUpper: 'Fis', germanLower: 'fis', pitchClass: 6, pitchPipeName: 'F#' },
	7: { canonical: 'C#', pretty: 'C♯', germanUpper: 'Cis', germanLower: 'cis', pitchClass: 1, pitchPipeName: 'C#' },
	8: { canonical: 'G#', pretty: 'G♯', germanUpper: 'Gis', germanLower: 'gis', pitchClass: 8, pitchPipeName: 'G#' },
	9: { canonical: 'D#', pretty: 'D♯', germanUpper: 'Dis', germanLower: 'dis', pitchClass: 3, pitchPipeName: 'D#' },
	10: { canonical: 'A#', pretty: 'A♯', germanUpper: 'Ais', germanLower: 'ais', pitchClass: 10, pitchPipeName: 'A#' },
	11: { canonical: 'E#', pretty: 'E♯', germanUpper: 'Eis', germanLower: 'eis', pitchClass: 5, pitchPipeName: 'F' },
	12: { canonical: 'B#', pretty: 'B♯', germanUpper: 'His', germanLower: 'his', pitchClass: 0, pitchPipeName: 'C' },
}

const TONIC_TO_FIFTHS: Record<string, number> = Object.fromEntries(
	Object.entries(FIFTHS_NOTES).map(([idx, note]) => [note.canonical, Number(idx)]),
)

const GERMAN_TONICS: Record<string, string> = {
	ces: 'Cb',
	ges: 'Gb',
	des: 'Db',
	as: 'Ab',
	aes: 'Ab',
	es: 'Eb',
	ees: 'Eb',
	b: 'Bb',
	f: 'F',
	c: 'C',
	g: 'G',
	d: 'D',
	a: 'A',
	e: 'E',
	h: 'B',
	fis: 'F#',
	cis: 'C#',
	gis: 'G#',
	dis: 'D#',
	ais: 'A#',
	eis: 'E#',
	his: 'B#',
	fes: 'Fb',
}

const ENGLISH_MODE_NAMES: Record<Exclude<MusicalKeyMode, ''>, string> = {
	major: 'Major',
	minor: 'Minor',
	dorian: 'Dorian',
	phrygian: 'Phrygian',
	lydian: 'Lydian',
	mixolydian: 'Mixolydian',
	locrian: 'Locrian',
}

const GERMAN_MODE_NAMES: Record<Exclude<MusicalKeyMode, ''>, string> = {
	major: 'Dur',
	minor: 'Moll',
	dorian: 'Dorisch',
	phrygian: 'Phrygisch',
	lydian: 'Lydisch',
	mixolydian: 'Mixolydisch',
	locrian: 'Lokrisch',
}

const keyNotationStore = new SettingsStore<{ notation: MusicalKeyNotation }>({
	storageKey: 'sheetmusic_key_notation',
	defaultSettings: { notation: 'english' },
	validator: (raw: unknown) => {
		const candidate = (raw as { notation?: unknown })?.notation
		if (candidate === 'english' || candidate === 'english_full' || candidate === 'german') {
			return { notation: candidate }
		}
		return { notation: 'english' }
	},
})

const keyNotationRef = ref<MusicalKeyNotation>(keyNotationStore.get().notation)

export function getKeyNotation(): MusicalKeyNotation {
	return keyNotationRef.value
}

export function setKeyNotation(notation: MusicalKeyNotation): void {
	keyNotationRef.value = notation
	keyNotationStore.save({ notation })
}

export function useKeyNotation(): {
	notation: Ref<MusicalKeyNotation>
	setNotation: (next: MusicalKeyNotation) => void
} {
	return {
		notation: keyNotationRef,
		setNotation: setKeyNotation,
	}
}

export function sanitizeMusicalKeyMode(mode?: string | null): MusicalKeyMode {
	const lower = (mode ?? '').trim().toLowerCase()
	if ((DIATONIC_MODES as readonly string[]).includes(lower)) {
		return lower as MusicalKeyMode
	}
	return ''
}

export function getModeLabel(mode: Exclude<MusicalKeyMode, ''>, notation: MusicalKeyNotation = keyNotationRef.value): string {
	if (notation === 'german') {
		return GERMAN_MODE_NAMES[mode]
	}
	switch (mode) {
		case 'major': return t('sheetmusic', 'Major')
		case 'minor': return t('sheetmusic', 'Minor')
		case 'dorian': return t('sheetmusic', 'Dorian')
		case 'phrygian': return t('sheetmusic', 'Phrygian')
		case 'lydian': return t('sheetmusic', 'Lydian')
		case 'mixolydian': return t('sheetmusic', 'Mixolydian')
		case 'locrian': return t('sheetmusic', 'Locrian')
	}
}

function getFifthsNote(accidentals: number, mode: Exclude<MusicalKeyMode, ''>): FifthsNote {
	const clamped = Math.max(-7, Math.min(7, Math.trunc(accidentals)))
	const idx = clamped + MODE_FIFTHS_OFFSET[mode]
	return FIFTHS_NOTES[idx] ?? FIFTHS_NOTES[0]
}

export function formatCanonicalMusicalKey(
	accidentals: number | null | undefined,
	mode?: string | null,
	customLabel?: string | null,
): string {
	if (accidentals === null || accidentals === undefined) {
		return (customLabel ?? '').trim()
	}
	const normMode = sanitizeMusicalKeyMode(mode) || 'major'
	const note = getFifthsNote(accidentals, normMode)
	if (normMode === 'major') return note.canonical
	if (normMode === 'minor') return `${note.canonical}m`
	return `${note.canonical} ${ENGLISH_MODE_NAMES[normMode]}`
}

function parseModeToken(raw: string): MusicalKeyMode {
	switch (raw.trim().replace(/\.$/, '').toLowerCase()) {
		case 'major':
		case 'maj':
		case 'dur':
			return 'major'
		case 'minor':
		case 'min':
		case 'moll':
		case 'm':
			return 'minor'
		case 'dorian':
		case 'dorisch':
			return 'dorian'
		case 'phrygian':
		case 'phrygisch':
			return 'phrygian'
		case 'lydian':
		case 'lydisch':
			return 'lydian'
		case 'mixolydian':
		case 'mixolydisch':
			return 'mixolydian'
		case 'locrian':
		case 'lokrisch':
			return 'locrian'
		default:
			return ''
	}
}

function normalizeAccidentalSymbol(raw: string): string {
	switch (raw.trim().toLowerCase()) {
		case '#':
		case '♯':
		case 'sharp':
			return '#'
		case 'b':
		case '♭':
		case 'flat':
			return 'b'
		default:
			return ''
	}
}

function buildFromAccidentalsAndMode(accidentals: number, mode: Exclude<MusicalKeyMode, ''>): StructuredMusicalKey {
	const clamped = Math.max(-7, Math.min(7, Math.trunc(accidentals)))
	return {
		accidentals: clamped,
		mode,
		customLabel: '',
		canonicalName: formatCanonicalMusicalKey(clamped, mode),
	}
}

function buildFromTonicAndMode(tonic: string, mode: Exclude<MusicalKeyMode, ''>, fallback: string): StructuredMusicalKey {
	const fifths = TONIC_TO_FIFTHS[tonic]
	if (fifths === undefined) {
		return { accidentals: null, mode: '', customLabel: fallback, canonicalName: fallback }
	}
	let acc = fifths - MODE_FIFTHS_OFFSET[mode]
	if (acc < -7) acc += 12
	else if (acc > 7) acc -= 12
	return buildFromAccidentalsAndMode(acc, mode)
}

export function parseMusicalKey(input?: string | Partial<Key> | StructuredMusicalKey | null): StructuredMusicalKey | null {
	if (!input) return null

	if (typeof input === 'object') {
		if (typeof input.accidentals === 'number' && Number.isFinite(input.accidentals)) {
			const mode = sanitizeMusicalKeyMode(input.mode) || 'major'
			return buildFromAccidentalsAndMode(input.accidentals, mode)
		}
		const custom = (input.customLabel ?? '').trim()
		if (custom) {
			return parseMusicalKey(custom)
		}
		const name = ('canonicalName' in input ? input.canonicalName : input.name) ?? ''
		return parseMusicalKey(name)
	}

	const clean = input.trim()
	if (!clean) return null

	// Accidental shorthand: "3b", "2#", "3♭ minor", "0 dorian", "1b lydian"
	const accMatch = clean.match(/^([0-7])\s*([#b♯♭♮]?)(?:\s+(major|maj\.?|dur|minor|min\.?|moll|m|dorian|dorisch|phrygian|phrygisch|lydian|lydisch|mixolydian|mixolydisch|locrian|lokrisch))?$/i)
	if (accMatch) {
		const count = Number(accMatch[1])
		const sym = accMatch[2]
		if (count === 0 || sym !== '') {
			const acc = sym === 'b' || sym === '♭' ? -count : (sym === '#' || sym === '♯' ? count : 0)
			const mode = accMatch[3] ? parseModeToken(accMatch[3]) : 'major'
			if (mode) {
				return buildFromAccidentalsAndMode(acc, mode)
			}
		}
	}

	// Compact English: "C", "Cm", "C#m", "Eb", "F#m", "Bb"
	const compactMatch = clean.match(/^([A-G])([#b♯♭]?)(m?)$/)
	if (compactMatch) {
		const tonic = compactMatch[1] + normalizeAccidentalSymbol(compactMatch[2])
		const mode: Exclude<MusicalKeyMode, ''> = compactMatch[3] === 'm' ? 'minor' : 'major'
		return buildFromTonicAndMode(tonic, mode, clean)
	}

	// German notation with explicit Dur / Moll / church mode: "B-Dur", "H-Dur", "fis-Moll", "d-Dorisch"
	const germanMatch = clean.match(/^(ces|ges|des|aes|ees|fis|cis|gis|dis|ais|eis|his|fes|as|es|[a-h])\s*(?:-|–|\s)?\s*(dur|moll|dorisch|phrygisch|lydisch|mixolydisch|lokrisch)$/i)
	if (germanMatch) {
		const tonic = GERMAN_TONICS[germanMatch[1].toLowerCase()]
		const mode = parseModeToken(germanMatch[2])
		if (tonic && mode) {
			return buildFromTonicAndMode(tonic, mode, clean)
		}
	}

	// Verbose English / mixed: "F minor", "C-sharp minor", "E-flat major", "D Dorian", "Bb Lydian"
	const verboseMatch = clean.match(/^([a-gA-G])\s*(?:(?:-|–)?\s*(sharp|flat|#|b|♯|♭))?\s*(?:-|–|\s)\s*(minor|min\.?|moll|major|maj\.?|dur|dorian|dorisch|phrygian|phrygisch|lydian|lydisch|mixolydian|mixolydisch|locrian|lokrisch|m)$/i)
	if (verboseMatch) {
		const tonic = verboseMatch[1].toUpperCase() + normalizeAccidentalSymbol(verboseMatch[2] ?? '')
		const mode = parseModeToken(verboseMatch[3])
		if (mode) {
			return buildFromTonicAndMode(tonic, mode, clean)
		}
	}

	return {
		accidentals: null,
		mode: '',
		customLabel: clean,
		canonicalName: clean,
	}
}

export function formatMusicalKey(
	input?: string | Partial<Key> | StructuredMusicalKey | null,
	notation: MusicalKeyNotation = keyNotationRef.value,
): string {
	const parsed = parseMusicalKey(input)
	if (!parsed) return ''
	if (parsed.accidentals === null || !parsed.mode) {
		return parsed.customLabel || parsed.canonicalName
	}
	const note = getFifthsNote(parsed.accidentals, parsed.mode)

	if (notation === 'german') {
		const isMajorFamily = parsed.mode === 'major' || parsed.mode === 'lydian' || parsed.mode === 'mixolydian'
		const root = isMajorFamily ? note.germanUpper : note.germanLower
		return `${root}-${GERMAN_MODE_NAMES[parsed.mode]}`
	}

	if (notation === 'english_full') {
		if (parsed.mode === 'major') return `${note.pretty} major`
		if (parsed.mode === 'minor') return `${note.pretty} minor`
		return `${note.pretty} ${ENGLISH_MODE_NAMES[parsed.mode]}`
	}

	// Default compact English with crisp ♯/♭ glyphs
	if (parsed.mode === 'major') return note.pretty
	if (parsed.mode === 'minor') return `${note.pretty}m`
	return `${note.pretty} ${ENGLISH_MODE_NAMES[parsed.mode]}`
}

export function formatKeyAccidentals(accidentals?: number | null): string {
	if (accidentals === null || accidentals === undefined) return ''
	const clamped = Math.max(-7, Math.min(7, Math.trunc(accidentals)))
	if (clamped === 0) return '0♮'
	return clamped > 0 ? `${clamped}♯` : `${Math.abs(clamped)}♭`
}

export function formatKeyWithAccidentals(
	input?: string | Partial<Key> | StructuredMusicalKey | null,
	notation: MusicalKeyNotation = keyNotationRef.value,
): string {
	const parsed = parseMusicalKey(input)
	if (!parsed) return ''
	const formatted = formatMusicalKey(parsed, notation)
	if (parsed.accidentals === null) return formatted
	return `${formatted} (${formatKeyAccidentals(parsed.accidentals)})`
}

export function getKeysForSignature(
	accidentals: number,
	notation: MusicalKeyNotation = keyNotationRef.value,
): KeySignatureModeEntry[] {
	const clamped = Math.max(-7, Math.min(7, Math.trunc(accidentals)))
	return DIATONIC_MODES.map((mode) => ({
		accidentals: clamped,
		mode,
		canonicalName: formatCanonicalMusicalKey(clamped, mode),
		label: formatMusicalKey({ accidentals: clamped, mode }, notation),
		modeLabel: getModeLabel(mode, notation),
	}))
}

export function getKeyTonicPitchClass(input?: string | Partial<Key> | StructuredMusicalKey | null): number | null {
	const parsed = parseMusicalKey(input)
	if (!parsed || parsed.accidentals === null || !parsed.mode) return null
	return getFifthsNote(parsed.accidentals, parsed.mode).pitchClass
}

export function getKeyTonicNoteForPitchPipe(input?: string | Partial<Key> | StructuredMusicalKey | null): string | null {
	const parsed = parseMusicalKey(input)
	if (!parsed || parsed.accidentals === null || !parsed.mode) return null
	return getFifthsNote(parsed.accidentals, parsed.mode).pitchPipeName
}

/**
 * Transposes a diatonic key by `semitones`, choosing the cleanest enharmonic spelling within [-6, +6].
 */
export function transposeMusicalKey(
	input: string | Partial<Key> | StructuredMusicalKey | null | undefined,
	semitones: number,
): StructuredMusicalKey | null {
	const parsed = parseMusicalKey(input)
	if (!parsed || parsed.accidentals === null || !parsed.mode) return null
	const shift = Math.trunc(semitones)
	if (shift === 0) return parsed

	// Moving by +1 semitone shifts the circle of fifths by +7 (mod 12)
	const raw = parsed.accidentals + shift * 7
	let mod = ((raw % 12) + 12) % 12
	if (mod > 6) {
		mod -= 12
	}
	return buildFromAccidentalsAndMode(mod, parsed.mode)
}

function signatureSortRank(acc: number | null): number {
	if (acc === null) return 100
	if (acc === 0) return 0
	return acc > 0 ? acc : 10 + Math.abs(acc)
}

export function compareMusicalKeys(
	a: string | Partial<Key> | StructuredMusicalKey | null | undefined,
	b: string | Partial<Key> | StructuredMusicalKey | null | undefined,
): number {
	const pa = parseMusicalKey(a)
	const pb = parseMusicalKey(b)
	if (!pa && !pb) return 0
	if (!pa) return 1
	if (!pb) return -1

	const rankA = signatureSortRank(pa.accidentals)
	const rankB = signatureSortRank(pb.accidentals)
	if (rankA !== rankB) return rankA - rankB

	const modeIdxA = pa.mode ? DIATONIC_MODES.indexOf(pa.mode) : 99
	const modeIdxB = pb.mode ? DIATONIC_MODES.indexOf(pb.mode) : 99
	if (modeIdxA !== modeIdxB) return modeIdxA - modeIdxB

	return pa.canonicalName.localeCompare(pb.canonicalName, undefined, { numeric: true, sensitivity: 'base' })
}

/**
 * Staff step positions (treble clef) for rendering mini SVG key signatures.
 * Step 0 = top line (F5), each half-step = +1 downward (step 8 = bottom line E4).
 */
export interface StaffAccidentalPosition {
	symbol: '♯' | '♭'
	/** Horizontal index 0..6 */
	index: number
	/** Vertical diatonic step from top staff line F5 (0 = F5, 1 = E5, ..., 8 = E4) */
	step: number
}

const TREBLE_SHARP_STEPS = [0, 3, -1, 2, 5, 1, 4] as const // F5 C5 G5 D5 A4 E5 B4
const TREBLE_FLAT_STEPS = [4, 1, 5, 2, 6, 3, 7] as const // B4 E5 A4 D5 G4 C5 F4

export function getKeyStaffPositions(accidentals: number | null | undefined): StaffAccidentalPosition[] {
	if (!accidentals) return []
	const clamped = Math.max(-7, Math.min(7, Math.trunc(accidentals)))
	if (clamped > 0) {
		return TREBLE_SHARP_STEPS.slice(0, clamped).map((step, index) => ({
			symbol: '♯',
			index,
			step,
		}))
	}
	return TREBLE_FLAT_STEPS.slice(0, Math.abs(clamped)).map((step, index) => ({
		symbol: '♭',
		index,
		step,
	}))
}

/**
 * Returns all searchable tokens (canonical, English, German, mode, accidental count)
 * for smart multi-field song search.
 */
export function getKeySearchTokens(input?: string | Partial<Key> | StructuredMusicalKey | null): string[] {
	const parsed = parseMusicalKey(input)
	if (!parsed) return []
	if (parsed.accidentals === null || !parsed.mode) {
		return parsed.canonicalName ? [parsed.canonicalName] : []
	}
	const count = Math.abs(parsed.accidentals)
	const tokens = [
		parsed.canonicalName,
		formatMusicalKey(parsed, 'english'),
		formatMusicalKey(parsed, 'english_full'),
		formatMusicalKey(parsed, 'german'),
		parsed.mode,
		GERMAN_MODE_NAMES[parsed.mode],
		formatKeyAccidentals(parsed.accidentals),
	]
	if (parsed.accidentals === 0) {
		tokens.push('0b', '0#', '0 accidentals')
	} else if (parsed.accidentals > 0) {
		tokens.push(`${count}#`, `${count} sharp`, `${count} sharps`, `${count} kreuz`)
	} else {
		tokens.push(`${count}b`, `${count} flat`, `${count} flats`)
	}
	return tokens
}

export function keyIdentityString(input?: string | Partial<Key> | StructuredMusicalKey | null): string {
	const parsed = parseMusicalKey(input)
	if (!parsed) return ''
	return parsed.accidentals !== null
		? `sig:${parsed.accidentals}:${parsed.mode}`
		: `custom:${parsed.customLabel.toLowerCase()}`
}
