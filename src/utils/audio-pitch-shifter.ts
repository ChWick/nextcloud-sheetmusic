/**
 * Pure Web Audio real-time granular / dual-delay pitch shifter (Junger/Jungle topology).
 *
 * Uses only native Web Audio nodes (`DelayNode`, `GainNode`, `AudioBufferSourceNode`)
 * so it works offline and under strict CSP policies (no AudioWorklet blob URLs needed).
 *
 * When `pitchSemitones === 0`, routes cleanly through the dry bypass path with zero latency.
 */

export const MIN_PITCH_SEMITONES = -12
export const MAX_PITCH_SEMITONES = 12
export const PITCH_PRESETS = [-5, -3, -2, -1, 0, 1, 2, 3, 5] as const

const WINDOW_SECONDS = 0.08 // 80ms grain window balances clarity and low latency
const BUFFER_SAMPLES = 2048

export function clampPitchSemitones(semitones: number): number {
	if (!Number.isFinite(semitones)) return 0
	return Math.max(MIN_PITCH_SEMITONES, Math.min(MAX_PITCH_SEMITONES, Math.round(semitones)))
}

export function semitonesToPitchRatio(semitones: number): number {
	return Math.pow(2, clampPitchSemitones(semitones) / 12)
}

export function formatPitchSemitonesLabel(semitones: number): string {
	const clamped = clampPitchSemitones(semitones)
	if (clamped === 0) return '0 st'
	return `${clamped > 0 ? '+' : ''}${clamped} st`
}

function createModulatorBuffer(ctx: AudioContext, phaseOffset: number, rampUp: boolean): AudioBuffer {
	const buffer = ctx.createBuffer(1, BUFFER_SAMPLES, ctx.sampleRate)
	const data = buffer.getChannelData(0)
	for (let i = 0; i < BUFFER_SAMPLES; i++) {
		const phase = ((i / BUFFER_SAMPLES) + phaseOffset) % 1
		// Linear ramp between 0 and WINDOW_SECONDS
		data[i] = (rampUp ? phase : (1 - phase)) * WINDOW_SECONDS
	}
	return buffer
}

function createFadeBuffer(ctx: AudioContext, phaseOffset: number): AudioBuffer {
	const buffer = ctx.createBuffer(1, BUFFER_SAMPLES, ctx.sampleRate)
	const data = buffer.getChannelData(0)
	for (let i = 0; i < BUFFER_SAMPLES; i++) {
		const phase = ((i / BUFFER_SAMPLES) + phaseOffset) % 1
		// sin^2(pi * phase): hits 0 at wraparound (phase = 0/1) and sums to 1 across 0.5-offset voices
		const s = Math.sin(Math.PI * phase)
		data[i] = s * s
	}
	return buffer
}

export class WebAudioPitchShifter {
	readonly input: GainNode
	readonly output: GainNode

	private ctx: AudioContext
	private dryGain: GainNode
	private wetGain: GainNode
	private delayA: DelayNode
	private delayB: DelayNode
	private fadeGainA: GainNode
	private fadeGainB: GainNode

	private modSourceA: AudioBufferSourceNode | null = null
	private modSourceB: AudioBufferSourceNode | null = null
	private fadeSourceA: AudioBufferSourceNode | null = null
	private fadeSourceB: AudioBufferSourceNode | null = null

	private pitchSemitones = 0
	private currentDirection: 'up' | 'down' | null = null
	private destroyed = false

	constructor(ctx: AudioContext) {
		this.ctx = ctx
		this.input = ctx.createGain()
		this.output = ctx.createGain()
		this.dryGain = ctx.createGain()
		this.wetGain = ctx.createGain()

		this.delayA = ctx.createDelay(WINDOW_SECONDS * 2)
		this.delayB = ctx.createDelay(WINDOW_SECONDS * 2)
		this.fadeGainA = ctx.createGain()
		this.fadeGainB = ctx.createGain()

		// Dry bypass path (default active at 0 semitones)
		this.dryGain.gain.value = 1
		this.wetGain.gain.value = 0

		this.input.connect(this.dryGain)
		this.dryGain.connect(this.output)

		// Wet pitch-shifted dual-delay path
		this.fadeGainA.gain.value = 0
		this.fadeGainB.gain.value = 0

		this.input.connect(this.delayA)
		this.input.connect(this.delayB)
		this.delayA.connect(this.fadeGainA)
		this.delayB.connect(this.fadeGainB)
		this.fadeGainA.connect(this.wetGain)
		this.fadeGainB.connect(this.wetGain)
		this.wetGain.connect(this.output)
	}

	getPitchSemitones(): number {
		return this.pitchSemitones
	}

	setPitchSemitones(semitones: number): void {
		if (this.destroyed) return
		const clamped = clampPitchSemitones(semitones)
		this.pitchSemitones = clamped

		const now = this.ctx.currentTime
		if (clamped === 0) {
			this.dryGain.gain.setTargetAtTime(1, now, 0.015)
			this.wetGain.gain.setTargetAtTime(0, now, 0.015)
			this.stopModulators()
			return
		}

		const ratio = semitonesToPitchRatio(clamped)
		// Frequency shift factor = 1 - d(delay)/dt = ratio => d(delay)/dt = 1 - ratio
		// Pitch UP (ratio > 1): delay decreases (rampUp = false); Pitch DOWN (ratio < 1): delay increases (rampUp = true)
		const direction: 'up' | 'down' = ratio > 1 ? 'up' : 'down'
		const rampUp = direction === 'down'
		const modFreqHz = Math.abs(1 - ratio) / WINDOW_SECONDS
		// Buffer duration at playbackRate 1.0 is BUFFER_SAMPLES / sampleRate seconds
		const baseBufferDuration = BUFFER_SAMPLES / this.ctx.sampleRate
		const rate = Math.max(0.0001, modFreqHz * baseBufferDuration)

		if (this.currentDirection !== direction || !this.modSourceA) {
			this.startModulators(rampUp, rate)
			this.currentDirection = direction
		} else {
			this.modSourceA.playbackRate.setTargetAtTime(rate, now, 0.015)
			this.modSourceB?.playbackRate.setTargetAtTime(rate, now, 0.015)
			this.fadeSourceA?.playbackRate.setTargetAtTime(rate, now, 0.015)
			this.fadeSourceB?.playbackRate.setTargetAtTime(rate, now, 0.015)
		}

		this.dryGain.gain.setTargetAtTime(0, now, 0.015)
		this.wetGain.gain.setTargetAtTime(1, now, 0.015)
	}

	destroy(): void {
		if (this.destroyed) return
		this.destroyed = true
		this.stopModulators()
		try {
			this.input.disconnect()
			this.dryGain.disconnect()
			this.wetGain.disconnect()
			this.delayA.disconnect()
			this.delayB.disconnect()
			this.fadeGainA.disconnect()
			this.fadeGainB.disconnect()
			this.output.disconnect()
		} catch {
			// Ignore cleanup errors
		}
	}

	private startModulators(rampUp: boolean, playbackRate: number): void {
		this.stopModulators()

		const now = this.ctx.currentTime
		const modBufA = createModulatorBuffer(this.ctx, 0, rampUp)
		const modBufB = createModulatorBuffer(this.ctx, 0.5, rampUp)
		const fadeBufA = createFadeBuffer(this.ctx, 0)
		const fadeBufB = createFadeBuffer(this.ctx, 0.5)

		const modA = this.ctx.createBufferSource()
		const modB = this.ctx.createBufferSource()
		const fadeA = this.ctx.createBufferSource()
		const fadeB = this.ctx.createBufferSource()

		modA.buffer = modBufA
		modB.buffer = modBufB
		fadeA.buffer = fadeBufA
		fadeB.buffer = fadeBufB

		for (const node of [modA, modB, fadeA, fadeB]) {
			node.loop = true
			node.playbackRate.setValueAtTime(playbackRate, now)
		}

		// Reset base params so modulated values map 1:1
		this.delayA.delayTime.setValueAtTime(0, now)
		this.delayB.delayTime.setValueAtTime(0, now)
		this.fadeGainA.gain.setValueAtTime(0, now)
		this.fadeGainB.gain.setValueAtTime(0, now)

		modA.connect(this.delayA.delayTime)
		modB.connect(this.delayB.delayTime)
		fadeA.connect(this.fadeGainA.gain)
		fadeB.connect(this.fadeGainB.gain)

		modA.start(now)
		modB.start(now)
		fadeA.start(now)
		fadeB.start(now)

		this.modSourceA = modA
		this.modSourceB = modB
		this.fadeSourceA = fadeA
		this.fadeSourceB = fadeB
	}

	private stopModulators(): void {
		const nodes = [this.modSourceA, this.modSourceB, this.fadeSourceA, this.fadeSourceB]
		for (const node of nodes) {
			if (!node) continue
			try {
				node.stop()
				node.disconnect()
			} catch {
				// Ignore if already stopped
			}
		}
		this.modSourceA = null
		this.modSourceB = null
		this.fadeSourceA = null
		this.fadeSourceB = null
		this.currentDirection = null
	}
}
