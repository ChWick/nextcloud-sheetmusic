/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { translate as t } from '@nextcloud/l10n'
import type { Signature, TimeSignatureSymbol } from '../types/song'

export interface StructuredTimeSignature {
	numerator: number | null
	denominator: number | null
	symbol: TimeSignatureSymbol
	customLabel: string
	canonicalName: string
}

export interface TimeSignaturePreset {
	label: string
	badge?: string
	structured: StructuredTimeSignature
}

export const VALID_TIME_SIG_DENOMINATORS = [1, 2, 4, 8, 16, 32] as const

export const TIME_SIG_COMMON_PRESETS: ReadonlyArray<TimeSignaturePreset> = [
	{ label: '4/4', structured: { numerator: 4, denominator: 4, symbol: '', customLabel: '', canonicalName: '4/4' } },
	{ label: '3/4', structured: { numerator: 3, denominator: 4, symbol: '', customLabel: '', canonicalName: '3/4' } },
	{ label: '2/4', structured: { numerator: 2, denominator: 4, symbol: '', customLabel: '', canonicalName: '2/4' } },
	{ label: '6/8', structured: { numerator: 6, denominator: 8, symbol: '', customLabel: '', canonicalName: '6/8' } },
	{ label: 'C', badge: '4/4', structured: { numerator: 4, denominator: 4, symbol: 'common', customLabel: '', canonicalName: 'C' } },
	{ label: '¢', badge: '2/2', structured: { numerator: 2, denominator: 2, symbol: 'cut', customLabel: '', canonicalName: '¢' } },
	{ label: '2/2', structured: { numerator: 2, denominator: 2, symbol: '', customLabel: '', canonicalName: '2/2' } },
	{ label: '3/2', structured: { numerator: 3, denominator: 2, symbol: '', customLabel: '', canonicalName: '3/2' } },
]

export const TIME_SIG_EXTENDED_PRESETS: ReadonlyArray<TimeSignaturePreset> = [
	{ label: '3/8', structured: { numerator: 3, denominator: 8, symbol: '', customLabel: '', canonicalName: '3/8' } },
	{ label: '9/8', structured: { numerator: 9, denominator: 8, symbol: '', customLabel: '', canonicalName: '9/8' } },
	{ label: '12/8', structured: { numerator: 12, denominator: 8, symbol: '', customLabel: '', canonicalName: '12/8' } },
	{ label: '6/4', structured: { numerator: 6, denominator: 4, symbol: '', customLabel: '', canonicalName: '6/4' } },
	{ label: '5/4', structured: { numerator: 5, denominator: 4, symbol: '', customLabel: '', canonicalName: '5/4' } },
	{ label: '5/8', structured: { numerator: 5, denominator: 8, symbol: '', customLabel: '', canonicalName: '5/8' } },
	{ label: '7/8', structured: { numerator: 7, denominator: 8, symbol: '', customLabel: '', canonicalName: '7/8' } },
	{ label: 'Free', structured: { numerator: null, denominator: null, symbol: 'free', customLabel: '', canonicalName: 'Free' } },
]

export function sanitizeTimeSignatureSymbol(symbol?: string | null): TimeSignatureSymbol {
	const lower = (symbol ?? '').trim().toLowerCase()
	if (lower === 'common' || lower === 'cut' || lower === 'free') return lower
	return ''
}

function sanitizeDenominator(den?: number | null): number | null {
	if (den === null || den === undefined || !Number.isFinite(den)) return null
	const n = Math.trunc(den)
	return (VALID_TIME_SIG_DENOMINATORS as readonly number[]).includes(n) ? n : null
}

export function buildStructuredTimeSignature(
	numerator: number | null,
	denominator: number | null,
	symbol: TimeSignatureSymbol = '',
	customLabel = '',
): StructuredTimeSignature | null {
	const sym = sanitizeTimeSignatureSymbol(symbol)
	if (sym === 'common') {
		return { numerator: 4, denominator: 4, symbol: 'common', customLabel: '', canonicalName: 'C' }
	}
	if (sym === 'cut') {
		return { numerator: 2, denominator: 2, symbol: 'cut', customLabel: '', canonicalName: '¢' }
	}
	const cleanCustom = customLabel.trim()
	const validDen = sanitizeDenominator(denominator)
	if (numerator !== null && Number.isFinite(numerator) && validDen !== null) {
		const num = Math.max(1, Math.min(32, Math.trunc(numerator)))
		const frac = `${num}/${validDen}`
		const finalCustom = cleanCustom && cleanCustom !== frac ? cleanCustom : ''
		return {
			numerator: num,
			denominator: validDen,
			symbol: '',
			customLabel: finalCustom,
			canonicalName: finalCustom || frac,
		}
	}
	if (sym === 'free') {
		const label = cleanCustom && cleanCustom !== 'Free' ? cleanCustom : ''
		return {
			numerator: null,
			denominator: null,
			symbol: 'free',
			customLabel: label,
			canonicalName: label || 'Free',
		}
	}
	if (cleanCustom) {
		return {
			numerator: null,
			denominator: null,
			symbol: '',
			customLabel: cleanCustom,
			canonicalName: cleanCustom,
		}
	}
	return null
}

export function parseTimeSignatureStructured(
	input?: string | Partial<Signature> | StructuredTimeSignature | null,
): StructuredTimeSignature | null {
	if (!input) return null

	if (typeof input === 'object') {
		const sym = sanitizeTimeSignatureSymbol(input.symbol)
		if (sym === 'common' || sym === 'cut') {
			return buildStructuredTimeSignature(null, null, sym)
		}
		if (typeof input.numerator === 'number' && typeof input.denominator === 'number') {
			const built = buildStructuredTimeSignature(input.numerator, input.denominator, '', input.customLabel ?? '')
			if (built) return built
		}
		if (sym === 'free') {
			return buildStructuredTimeSignature(null, null, 'free', input.customLabel ?? '')
		}
		if (input.customLabel && input.customLabel.trim() !== '') {
			return parseTimeSignatureStructured(input.customLabel)
		}
		if ('name' in input && typeof input.name === 'string' && input.name.trim() !== '') {
			return parseTimeSignatureStructured(input.name)
		}
		return null
	}

	const trimmed = input.trim().replace(/\s+/g, ' ')
	if (!trimmed) return null
	const lower = trimmed.toLowerCase()

	if (lower === 'c' || lower === '𝄴' || lower === 'common' || lower === 'common time') {
		return { numerator: 4, denominator: 4, symbol: 'common', customLabel: '', canonicalName: 'C' }
	}
	if (lower === 'c|' || lower === 'c/' || lower === '¢' || lower === '𝄵' || lower === 'cut' || lower === 'cut time' || lower === 'alla breve' || lower === 'allabreve') {
		return { numerator: 2, denominator: 2, symbol: 'cut', customLabel: '', canonicalName: '¢' }
	}
	if (lower === 'free' || lower === 'free time' || lower === 'senza misura' || lower === 'ad lib' || lower === 'ad lib.' || lower === 'rubato' || lower === 'unmeasured' || lower === 'frei') {
		const custom = lower === 'free' || lower === 'free time' ? '' : trimmed
		return { numerator: null, denominator: null, symbol: 'free', customLabel: custom, canonicalName: custom || 'Free' }
	}

	// Combined / alternating meters like "3/2 + 2/2" or "3/4 + 6/8"
	if (trimmed.includes('+') && /\d\s*\/\s*\d/.test(trimmed)) {
		const rawTerms = trimmed.split(/\s*\+\s*/)
		if (rawTerms.length >= 2 && rawTerms.length <= 4) {
			const terms: Array<{ num: number, den: number, label: string }> = []
			let allValid = true
			for (const term of rawTerms) {
				const tm = /^(\d{1,2})\s*\/\s*(\d{1,2})$/.exec(term.trim())
				if (tm) {
					const tNum = Number.parseInt(tm[1], 10)
					const tDen = sanitizeDenominator(Number.parseInt(tm[2], 10))
					if (tNum >= 1 && tNum <= 32 && tDen !== null) {
						terms.push({ num: tNum, den: tDen, label: `${tNum}/${tDen}` })
						continue
					}
				}
				allValid = false
				break
			}
			if (allValid) {
				const canonical = terms.map((item) => item.label).join(' + ')
				const uniqueDens = new Set(terms.map((item) => item.den))
				const totalNum = uniqueDens.size === 1 ? terms.reduce((acc, item) => acc + item.num, 0) : null
				const sharedDen = uniqueDens.size === 1 ? terms[0].den : null
				return {
					numerator: totalNum !== null && totalNum <= 32 ? totalNum : null,
					denominator: totalNum !== null && totalNum <= 32 ? sharedDen : null,
					symbol: '',
					customLabel: canonical,
					canonicalName: canonical,
				}
			}
		}
	}

	const additiveMatch = /^(\d{1,2}(?:\s*\+\s*\d{1,2})+)\s*\/\s*(\d{1,2})$/.exec(trimmed)
	if (additiveMatch) {
		const parts = additiveMatch[1].split(/\s*\+\s*/).map((p) => Number.parseInt(p, 10))
		const sum = parts.reduce((acc, v) => acc + v, 0)
		const den = sanitizeDenominator(Number.parseInt(additiveMatch[2], 10))
		if (sum >= 1 && sum <= 32 && den !== null) {
			const canonical = `${parts.join('+')}/${den}`
			return { numerator: sum, denominator: den, symbol: '', customLabel: canonical, canonicalName: canonical }
		}
	}

	const fracMatch = /^(\d{1,2})\s*\/\s*(\d{1,2})$/.exec(trimmed)
	if (fracMatch) {
		const num = Number.parseInt(fracMatch[1], 10)
		const den = sanitizeDenominator(Number.parseInt(fracMatch[2], 10))
		if (num >= 1 && num <= 32 && den !== null) {
			return { numerator: num, denominator: den, symbol: '', customLabel: '', canonicalName: `${num}/${den}` }
		}
	}

	return { numerator: null, denominator: null, symbol: '', customLabel: trimmed, canonicalName: trimmed }
}

export function formatTimeSignature(
	input?: string | Partial<Signature> | StructuredTimeSignature | null,
): string {
	const parsed = parseTimeSignatureStructured(input)
	if (!parsed) return typeof input === 'string' ? input.trim() : (input && 'name' in input ? (input.name ?? '') : '')
	if (parsed.symbol === 'common') return 'C'
	if (parsed.symbol === 'cut') return '¢'
	if (parsed.symbol === 'free' && !parsed.customLabel) return t('sheetmusic', 'Free')
	return parsed.canonicalName
}

export type TimeSignatureDisplayGroup =
	| { kind: 'symbol', symbol: 'common' | 'cut' }
	| { kind: 'fraction', numeratorParts: string[], denominator: string }

/**
 * Breaks a structured time signature into engraved staff groups separated by `+`:
 *   - "6/8"       -> [{ kind: 'fraction', numeratorParts: ['6'], denominator: '8' }]
 *   - "3+2/8"     -> [{ kind: 'fraction', numeratorParts: ['3', '2'], denominator: '8' }]
 *   - "3/2 + 2/2" -> [{ kind: 'fraction', numeratorParts: ['3'], denominator: '2' }, { kind: 'fraction', numeratorParts: ['2'], denominator: '2' }]
 *   - "C" / "¢"   -> [{ kind: 'symbol', symbol: 'common' | 'cut' }]
 * Returns empty array for unmeasured / freeform text labels (e.g. "Free", "Senza misura").
 */
export function getTimeSignatureDisplayGroups(
	input?: string | Partial<Signature> | StructuredTimeSignature | null,
): TimeSignatureDisplayGroup[] {
	const parsed = parseTimeSignatureStructured(input)
	if (!parsed) return []
	if (parsed.symbol === 'common' || parsed.symbol === 'cut') {
		return [{ kind: 'symbol', symbol: parsed.symbol }]
	}
	if (parsed.symbol === 'free') return []

	const label = parsed.customLabel || parsed.canonicalName
	// Combined fractions like "3/2 + 2/2" or "3/4 + 6/8"
	if (label.includes('+') && /\d\s*\/\s*\d/.test(label)) {
		const rawTerms = label.split(/\s*\+\s*/)
		const groups: TimeSignatureDisplayGroup[] = []
		let valid = rawTerms.length >= 2
		for (const term of rawTerms) {
			const tm = /^(\d{1,2})\s*\/\s*(\d{1,2})$/.exec(term.trim())
			if (tm) {
				groups.push({ kind: 'fraction', numeratorParts: [tm[1]], denominator: tm[2] })
			} else {
				valid = false
				break
			}
		}
		if (valid) return groups
	}

	// Additive numerator like "3+2/8" or "3+2+2/8"
	const addMatch = /^(\d{1,2}(?:\s*\+\s*\d{1,2})+)\s*\/\s*(\d{1,2})$/.exec(label)
	if (addMatch) {
		const parts = addMatch[1].split(/\s*\+\s*/).map((p) => p.trim())
		return [{ kind: 'fraction', numeratorParts: parts, denominator: addMatch[2] }]
	}

	// Standard fraction
	if (parsed.numerator !== null && parsed.denominator !== null && !parsed.customLabel) {
		return [{ kind: 'fraction', numeratorParts: [String(parsed.numerator)], denominator: String(parsed.denominator) }]
	}

	return []
}

export function formatTimeSignatureBadge(
	input?: string | Partial<Signature> | StructuredTimeSignature | null,
): string {
	const parsed = parseTimeSignatureStructured(input)
	if (!parsed) return ''
	if (parsed.symbol === 'common') return t('sheetmusic', 'Common (4/4)')
	if (parsed.symbol === 'cut') return t('sheetmusic', 'Alla breve (2/2)')
	if (parsed.symbol === 'free') return t('sheetmusic', 'Free time')
	const groups = getTimeSignatureDisplayGroups(parsed)
	if (groups.length > 1) return t('sheetmusic', 'Combined')
	if (groups.length === 1 && groups[0].kind === 'fraction' && groups[0].numeratorParts.length > 1) {
		return t('sheetmusic', 'Additive')
	}
	if (parsed.numerator !== null && parsed.denominator !== null) {
		if (parsed.denominator === 8 && parsed.numerator >= 6 && parsed.numerator % 3 === 0) {
			return t('sheetmusic', 'Compound')
		}
		if (parsed.numerator === 5 || parsed.numerator === 7 || parsed.numerator === 11 || parsed.numerator === 13) {
			return t('sheetmusic', 'Odd meter')
		}
	}
	return ''
}

export function describeTimeSignature(
	input?: string | Partial<Signature> | StructuredTimeSignature | null,
): string {
	const parsed = parseTimeSignatureStructured(input)
	if (!parsed) return t('sheetmusic', 'Custom meter')
	if (parsed.symbol === 'common') return t('sheetmusic', 'Common time (4/4)')
	if (parsed.symbol === 'cut') return t('sheetmusic', 'Alla breve (2/2)')
	if (parsed.symbol === 'free') return t('sheetmusic', 'Unmeasured / free time')
	const groups = getTimeSignatureDisplayGroups(parsed)
	if (parsed.numerator === null || parsed.denominator === null) {
		return groups.length > 1 ? t('sheetmusic', 'Combined meter') : parsed.canonicalName
	}

	const unitLabel = (() => {
		switch (parsed.denominator) {
			case 1: return t('sheetmusic', 'whole')
			case 2: return t('sheetmusic', 'half')
			case 4: return t('sheetmusic', 'quarter')
			case 8: return t('sheetmusic', 'eighth')
			case 16: return t('sheetmusic', 'sixteenth')
			case 32: return t('sheetmusic', '32nd')
			default: return String(parsed.denominator)
		}
	})()
	const beatsDesc = parsed.numerator === 1
		? t('sheetmusic', '1 {unit} beat', { unit: unitLabel }, { escape: false })
		: t('sheetmusic', '{n} {unit} beats', { n: String(parsed.numerator), unit: unitLabel }, { escape: false })
	const badge = formatTimeSignatureBadge(parsed)
	return badge ? `${beatsDesc} · ${badge}` : beatsDesc
}

export function formatTimeSignatureWithBadge(
	input?: string | Partial<Signature> | StructuredTimeSignature | null,
): string {
	const label = formatTimeSignature(input)
	if (!label) return ''
	const badge = formatTimeSignatureBadge(input)
	return badge ? `${label} (${badge})` : label
}

function denominatorSortRank(den: number | null): number {
	switch (den) {
		case 4: return 0
		case 2: return 1
		case 8: return 2
		case 16: return 3
		case 32: return 4
		case 1: return 5
		default: return 100
	}
}

export function compareTimeSignatures(
	a: string | Partial<Signature> | StructuredTimeSignature | null | undefined,
	b: string | Partial<Signature> | StructuredTimeSignature | null | undefined,
): number {
	const pa = parseTimeSignatureStructured(a)
	const pb = parseTimeSignatureStructured(b)
	if (!pa && !pb) return 0
	if (!pa) return 1
	if (!pb) return -1

	const drA = denominatorSortRank(pa.denominator)
	const drB = denominatorSortRank(pb.denominator)
	if (drA !== drB) return drA - drB

	const nA = pa.numerator ?? 999
	const nB = pb.numerator ?? 999
	if (nA !== nB) return nA - nB

	const sA = pa.symbol === '' ? 0 : 1
	const sB = pb.symbol === '' ? 0 : 1
	if (sA !== sB) return sA - sB

	return pa.canonicalName.localeCompare(pb.canonicalName, undefined, { numeric: true, sensitivity: 'base' })
}

export function getTimeSignatureSearchTokens(
	input?: string | Partial<Signature> | StructuredTimeSignature | null,
): string[] {
	const parsed = parseTimeSignatureStructured(input)
	if (!parsed) return []
	const tokens = [parsed.canonicalName, formatTimeSignature(parsed)]
	const badge = formatTimeSignatureBadge(parsed)
	if (badge) tokens.push(badge)

	if (parsed.symbol === 'common') {
		tokens.push('4/4', 'common', 'common time', 'c')
	} else if (parsed.symbol === 'cut') {
		tokens.push('2/2', 'cut', 'cut time', 'alla breve', 'c|')
	} else if (parsed.symbol === 'free') {
		tokens.push('free', 'free time', 'senza misura', 'rubato', 'frei')
	} else {
		const groups = getTimeSignatureDisplayGroups(parsed)
		if (groups.length > 1) {
			tokens.push('combined', 'alternating', 'polymeter')
			for (const g of groups) {
				if (g.kind === 'fraction') tokens.push(`${g.numeratorParts.join('+')}/${g.denominator}`)
			}
		} else if (parsed.numerator !== null && parsed.denominator !== null) {
			tokens.push(`${parsed.numerator}/${parsed.denominator}`)
			if (parsed.numerator === 3 && parsed.denominator === 4) tokens.push('waltz', 'walzer')
			if (parsed.numerator === 4 && parsed.denominator === 4) tokens.push('common')
			if (parsed.numerator === 2 && parsed.denominator === 2) tokens.push('alla breve', 'cut')
		}
	}
	return tokens
}

export function timeSignatureIdentityString(
	input?: string | Partial<Signature> | StructuredTimeSignature | null,
): string {
	const parsed = parseTimeSignatureStructured(input)
	if (!parsed) return ''
	if (parsed.symbol === 'common' || parsed.symbol === 'cut') return `sym:${parsed.symbol}`
	if (parsed.customLabel) return `custom:${parsed.customLabel.toLowerCase()}`
	if (parsed.symbol === 'free') return 'sym:free'
	if (parsed.numerator !== null && parsed.denominator !== null) return `frac:${parsed.numerator}/${parsed.denominator}`
	return `name:${parsed.canonicalName.toLowerCase()}`
}
