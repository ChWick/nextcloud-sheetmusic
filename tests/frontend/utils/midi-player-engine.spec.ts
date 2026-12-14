import { Midi } from '@tonejs/midi'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MidiPlayerEngine } from '../../../src/utils/midi-player-engine'

interface MockOscillator {
	type: OscillatorType
	frequency: {
		setValueAtTime: ReturnType<typeof vi.fn>
		exponentialRampToValueAtTime: ReturnType<typeof vi.fn>
	}
	connect: ReturnType<typeof vi.fn>
	start: ReturnType<typeof vi.fn>
	stop: ReturnType<typeof vi.fn>
	onended: (() => void) | null
}

let fakeCtxTime = 0
let oscillators: MockOscillator[] = []

function createMockAudioContext() {
	oscillators = []
	return {
		get currentTime() {
			return fakeCtxTime
		},
		destination: {},
		createOscillator: vi.fn(() => {
			const osc: MockOscillator = {
				type: 'triangle',
				frequency: {
					setValueAtTime: vi.fn(),
					exponentialRampToValueAtTime: vi.fn(),
				},
				connect: vi.fn(),
				start: vi.fn(),
				stop: vi.fn(),
				onended: null,
			}
			oscillators.push(osc)
			return osc
		}),
		createGain: vi.fn(() => ({
			gain: {
				setValueAtTime: vi.fn(),
				linearRampToValueAtTime: vi.fn(),
				exponentialRampToValueAtTime: vi.fn(),
				cancelScheduledValues: vi.fn(),
			},
			connect: vi.fn(),
		})),
		createBiquadFilter: vi.fn(() => ({
			type: 'lowpass',
			frequency: { setValueAtTime: vi.fn() },
			connect: vi.fn(),
		})),
	} as unknown as AudioContext
}

let mockCtx = createMockAudioContext()

vi.mock('../../../src/utils/audio-engine', () => ({
	getSharedAudioContext: () => mockCtx,
	ensureAudioContextRunning: vi.fn(),
}))

function buildSampleMidiBytes(): Uint8Array {
	const midi = new Midi()
	midi.header.setTempo(120)

	const melody = midi.addTrack()
	melody.name = 'Melody'
	melody.channel = 0
	melody.addNote({ midi: 69, time: 0.02, duration: 0.4, velocity: 0.8 }) // A4 = 440 Hz
	melody.addNote({ midi: 69, time: 1.5, duration: 0.5, velocity: 0.8 })

	const drums = midi.addTrack()
	drums.name = 'Drums'
	drums.channel = 9
	drums.addNote({ midi: 36, time: 0.02, duration: 0.1, velocity: 0.9 }) // Kick = 130 Hz

	return midi.toArray()
}

describe('MidiPlayerEngine (fake clock)', () => {
	beforeEach(() => {
		vi.useFakeTimers()
		fakeCtxTime = 0
		mockCtx = createMockAudioContext()
	})

	afterEach(() => {
		vi.useRealTimers()
	})

	it('transposes pitched notes by pitchSemitones while keeping percussion unchanged', () => {
		const engine = new MidiPlayerEngine()
		engine.loadMidiBytes(buildSampleMidiBytes())

		// Shift up +12 semitones (A4 440Hz -> A5 880Hz)
		engine.setPitchSemitones(12)
		expect(engine.getSnapshot().pitchSemitones).toBe(12)

		engine.play()

		// Melody oscillator scheduled at 880 Hz; percussion kick still at 130 Hz
		const scheduledFreqs = oscillators.map((o) => o.frequency.setValueAtTime.mock.calls[0]?.[0])
		expect(scheduledFreqs).toContain(880)
		expect(scheduledFreqs).toContain(130)

		engine.destroy()
	})

	it('advances time according to playbackRate and wraps A-B loop under fake timers', () => {
		const engine = new MidiPlayerEngine()
		engine.loadMidiBytes(buildSampleMidiBytes())
		engine.setPlaybackRate(1.5)
		expect(engine.getSnapshot().bpm).toBe(180)

		engine.setLoop(0.2, 0.8, true)
		engine.seek(0.2)
		engine.play()

		// Advance 0.2s wall clock at 1.5x -> +0.3s song time => 0.5s
		fakeCtxTime += 0.2
		vi.advanceTimersByTime(25)
		expect(engine.getSnapshot().currentTime).toBeCloseTo(0.5, 2)

		// Advance another 0.25s wall clock at 1.5x -> 0.875s >= loopB (0.8) => wraps to loopA (0.2)
		fakeCtxTime += 0.25
		vi.advanceTimersByTime(25)
		expect(engine.getSnapshot().currentTime).toBeCloseTo(0.2, 2)

		engine.destroy()
	})
})
