/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest'
import {
	createPitchSmoother,
	detectPitchFromBuffer,
	formatCentsOffset,
	frequencyToPitchInfo,
} from '../../../src/utils/pitch-detector'

function generateSineBuffer(freqHz: number, sampleRate = 44100, length = 2048, amplitude = 0.5): Float32Array {
	const buf = new Float32Array(length)
	for (let i = 0; i < length; i++) {
		buf[i] = amplitude * Math.sin((2 * Math.PI * freqHz * i) / sampleRate)
	}
	return buf
}

describe('pitch-detector utilities', () => {
	it('converts frequency to MIDI note, cents deviation, and inTune flag', () => {
		const a4 = frequencyToPitchInfo(440)
		expect(a4).not.toBeNull()
		expect(a4?.midi).toBe(69)
		expect(a4?.octave).toBe(4)
		expect(a4?.shortLabel).toBe('A')
		expect(a4?.cents).toBe(0)
		expect(a4?.inTune).toBe(true)

		// Slightly sharp A4 (~+20 cents)
		const sharp = frequencyToPitchInfo(440 * Math.pow(2, 20 / 1200))
		expect(sharp?.midi).toBe(69)
		expect(sharp?.cents).toBe(20)
		expect(sharp?.inTune).toBe(false)

		expect(frequencyToPitchInfo(0)).toBeNull()
		expect(frequencyToPitchInfo(-100)).toBeNull()
		expect(frequencyToPitchInfo(Number.NaN)).toBeNull()
	})

	it('formats signed cents offsets cleanly', () => {
		expect(formatCentsOffset(0)).toBe('0¢')
		expect(formatCentsOffset(0.2)).toBe('0¢')
		expect(formatCentsOffset(7.4)).toBe('+7¢')
		expect(formatCentsOffset(-12.6)).toBe('-13¢')
	})

	it('smooths minor jitter and snaps immediately on large pitch jumps', () => {
		const smoother = createPitchSmoother({ windowSize: 3, alpha: 0.25, jumpResetCents: 80 })
		expect(smoother.push(440)).toBeCloseTo(440, 2)
		expect(smoother.push(441)).toBeGreaterThan(440)
		// Single-frame octave spike should be rejected by median filter
		const afterSpike = smoother.push(880)
		expect(afterSpike).toBeLessThan(450)

		// Sustained jump to A5 (880 Hz) snaps EMA immediately
		smoother.push(880)
		const snapped = smoother.push(880)
		expect(snapped).toBeCloseTo(880, 1)

		smoother.reset()
		expect(smoother.push(261.63)).toBeCloseTo(261.63, 2)
	})

	it('detects pure sine wave fundamental frequency via YIN and gates silence', () => {
		const silence = new Float32Array(2048)
		expect(detectPitchFromBuffer(silence, 44100)).toBeNull()
		expect(detectPitchFromBuffer(new Float32Array(32), 44100)).toBeNull()

		const a4Buf = generateSineBuffer(440, 44100, 2048)
		const detectedA4 = detectPitchFromBuffer(a4Buf, 44100)
		expect(detectedA4).not.toBeNull()
		expect(detectedA4!.frequency).toBeCloseTo(440, 0)
		expect(detectedA4!.clarity).toBeGreaterThan(0.9)

		const c4Buf = generateSineBuffer(261.63, 44100, 2048)
		const detectedC4 = detectPitchFromBuffer(c4Buf, 44100)
		expect(detectedC4).not.toBeNull()
		expect(Math.abs(detectedC4!.frequency - 261.63)).toBeLessThan(1.5)
	})
})
