import { describe, expect, it } from 'vitest'
import {
	formatClefLabel,
	formatVoiceRoleLabel,
	formatVoiceVariantBadge,
} from '../../../src/utils/voice-variant'

describe('voice-variant helpers', () => {
	it('formats all supported voice roles including vocal_score and lead_sheet', () => {
		expect(formatVoiceRoleLabel('full_score')).toBe('Full Score')
		expect(formatVoiceRoleLabel('condensed_score')).toBe('Condensed Score')
		expect(formatVoiceRoleLabel('vocal_score')).toBe('Vocal / Piano Score')
		expect(formatVoiceRoleLabel('lead_sheet')).toBe('Lead Sheet')
		expect(formatVoiceRoleLabel('part')).toBe('Part')
		expect(formatVoiceRoleLabel('')).toBe('')
	})

	it('formats clef labels and combined voice badges', () => {
		expect(formatClefLabel('G')).toBe('Treble')
		expect(formatClefLabel('F')).toBe('Bass')
		expect(formatClefLabel('C')).toBe('Alto/Tenor')

		expect(formatVoiceVariantBadge({ role: 'vocal_score', clef: 'G' })).toBe('Vocal / Piano Score · Treble')
		expect(formatVoiceVariantBadge({ role: 'lead_sheet', transposition: 'Bb' })).toBe('Lead Sheet · Bb')
		expect(formatVoiceVariantBadge({ role: 'part', transposition: 'Eb', clef: 'G' })).toBe('Eb · Treble')
	})
})
