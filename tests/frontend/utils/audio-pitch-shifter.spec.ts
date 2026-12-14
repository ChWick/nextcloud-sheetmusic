import { describe, expect, it, vi } from 'vitest'
import {
	clampPitchSemitones,
	formatPitchSemitonesLabel,
	semitonesToPitchRatio,
	WebAudioPitchShifter,
} from '../../../src/utils/audio-pitch-shifter'

function createMockAudioContext() {
	const makeParam = (initial = 0) => ({
		value: initial,
		setValueAtTime: vi.fn(),
		setTargetAtTime: vi.fn(),
	})

	const makeGain = () => ({
		gain: makeParam(1),
		connect: vi.fn(),
		disconnect: vi.fn(),
	})

	const makeDelay = () => ({
		delayTime: makeParam(0),
		connect: vi.fn(),
		disconnect: vi.fn(),
	})

	const bufferSources: Array<{
		buffer: any
		loop: boolean
		playbackRate: ReturnType<typeof makeParam>
		connect: ReturnType<typeof vi.fn>
		disconnect: ReturnType<typeof vi.fn>
		start: ReturnType<typeof vi.fn>
		stop: ReturnType<typeof vi.fn>
	}> = []

	const ctx = {
		currentTime: 0,
		sampleRate: 48000,
		createGain: vi.fn(() => makeGain()),
		createDelay: vi.fn(() => makeDelay()),
		createBuffer: vi.fn((channels: number, length: number) => {
			const data = new Float32Array(length)
			return {
				numberOfChannels: channels,
				length,
				getChannelData: () => data,
			}
		}),
		createBufferSource: vi.fn(() => {
			const src = {
				buffer: null,
				loop: false,
				playbackRate: makeParam(1),
				connect: vi.fn(),
				disconnect: vi.fn(),
				start: vi.fn(),
				stop: vi.fn(),
			}
			bufferSources.push(src)
			return src
		}),
	}

	return { ctx: ctx as unknown as AudioContext, bufferSources }
}

describe('audio-pitch-shifter', () => {
	it('clamps semitones to [-12, +12] and handles non-finite inputs', () => {
		expect(clampPitchSemitones(0)).toBe(0)
		expect(clampPitchSemitones(3.6)).toBe(4)
		expect(clampPitchSemitones(-20)).toBe(-12)
		expect(clampPitchSemitones(18)).toBe(12)
		expect(clampPitchSemitones(Number.NaN)).toBe(0)
	})

	it('computes equal-temperament pitch ratios and labels', () => {
		expect(semitonesToPitchRatio(0)).toBe(1)
		expect(semitonesToPitchRatio(12)).toBeCloseTo(2, 6)
		expect(semitonesToPitchRatio(-12)).toBeCloseTo(0.5, 6)
		expect(formatPitchSemitonesLabel(0)).toBe('0 st')
		expect(formatPitchSemitonesLabel(2)).toBe('+2 st')
		expect(formatPitchSemitonesLabel(-3)).toBe('-3 st')
	})

	it('starts modulators when shifting up/down and bypasses cleanly at 0 st', () => {
		const { ctx, bufferSources } = createMockAudioContext()
		const shifter = new WebAudioPitchShifter(ctx)

		expect(shifter.getPitchSemitones()).toBe(0)
		expect(bufferSources).toHaveLength(0)

		shifter.setPitchSemitones(3)
		expect(shifter.getPitchSemitones()).toBe(3)
		expect(bufferSources).toHaveLength(4)
		for (const src of bufferSources) {
			expect(src.loop).toBe(true)
			expect(src.start).toHaveBeenCalledTimes(1)
		}

		// Changing within same direction updates playbackRate without recreating modulators
		shifter.setPitchSemitones(5)
		expect(bufferSources).toHaveLength(4)
		expect(bufferSources[0].playbackRate.setTargetAtTime).toHaveBeenCalled()

		// Switching to pitch down stops old modulators and starts new ones
		shifter.setPitchSemitones(-2)
		expect(bufferSources).toHaveLength(8)
		expect(bufferSources[0].stop).toHaveBeenCalledTimes(1)

		// Returning to 0 stops modulators cleanly
		shifter.setPitchSemitones(0)
		expect(shifter.getPitchSemitones()).toBe(0)
		expect(bufferSources[4].stop).toHaveBeenCalledTimes(1)

		shifter.destroy()
	})
})
