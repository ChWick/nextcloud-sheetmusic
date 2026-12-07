import { describe, expect, it } from 'vitest'
import {
	formatPlaybackClock,
	formatStereoBalanceLabel,
	nextStereoBalance,
	PLAYBACK_SPEED_PRESETS,
} from '../../../src/utils/playback-format'

describe('playback-format utils', () => {
	it('formats playback clock for valid, zero, negative, and non-finite inputs', () => {
		expect(formatPlaybackClock(0)).toBe('0:00')
		expect(formatPlaybackClock(5)).toBe('0:05')
		expect(formatPlaybackClock(65)).toBe('1:05')
		expect(formatPlaybackClock(125.9)).toBe('2:05')
		expect(formatPlaybackClock(-3)).toBe('0:00')
		expect(formatPlaybackClock(Number.NaN)).toBe('0:00')
		expect(formatPlaybackClock(Number.POSITIVE_INFINITY)).toBe('0:00')
	})

	it('formats stereo balance labels and cycles L+R -> L -> R -> L+R', () => {
		expect(formatStereoBalanceLabel(0)).toBe('L+R')
		expect(formatStereoBalanceLabel(-1)).toBe('L')
		expect(formatStereoBalanceLabel(1)).toBe('R')

		expect(nextStereoBalance(0)).toBe(-1)
		expect(nextStereoBalance(-1)).toBe(1)
		expect(nextStereoBalance(1)).toBe(0)
	})

	it('includes 1.0x in PLAYBACK_SPEED_PRESETS', () => {
		expect(PLAYBACK_SPEED_PRESETS).toContain(1.0)
	})
})
