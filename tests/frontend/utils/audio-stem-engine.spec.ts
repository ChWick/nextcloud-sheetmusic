import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AudioStemEngine } from '../../../src/utils/audio-stem-engine'

interface MockAudioElement {
	src: string
	crossOrigin: string
	preload: string
	currentTime: number
	duration: number
	playbackRate: number
	preservesPitch?: boolean
	mozPreservesPitch?: boolean
	webkitPreservesPitch?: boolean
	muted: boolean
	volume: number
	paused: boolean
	play: ReturnType<typeof vi.fn>
	pause: ReturnType<typeof vi.fn>
	load: ReturnType<typeof vi.fn>
	removeAttribute: ReturnType<typeof vi.fn>
	addEventListener: (event: string, cb: () => void) => void
	emit: (event: string) => void
}

let createdAudios: MockAudioElement[] = []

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
		state: 'running',
		currentTime: 0,
		sampleRate: 48000,
		destination: {},
		resume: vi.fn(),
		close: vi.fn(),
		createMediaElementSource: vi.fn(() => ({
			connect: vi.fn(),
			disconnect: vi.fn(),
		})),
		createChannelSplitter: vi.fn(() => ({
			connect: vi.fn(),
			disconnect: vi.fn(),
		})),
		createChannelMerger: vi.fn(() => ({
			connect: vi.fn(),
			disconnect: vi.fn(),
		})),
		createGain: vi.fn(() => makeGain()),
		createDelay: vi.fn(() => makeDelay()),
		createBuffer: vi.fn((channels: number, length: number) => {
			const data = new Float32Array(length)
			return { numberOfChannels: channels, length, getChannelData: () => data }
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

let mockCtxState = createMockAudioContext()

vi.mock('../../../src/utils/audio-engine', () => ({
	getSharedAudioContext: () => mockCtxState.ctx,
	ensureAudioContextRunning: vi.fn(),
}))

describe('AudioStemEngine (fake clock)', () => {
	beforeEach(() => {
		vi.useFakeTimers()
		createdAudios = []
		mockCtxState = createMockAudioContext()

		class FakeAudio implements MockAudioElement {
			src = ''
			crossOrigin = ''
			preload = ''
			currentTime = 0
			duration = 120
			playbackRate = 1
			preservesPitch = true
			mozPreservesPitch = true
			webkitPreservesPitch = true
			muted = false
			volume = 1
			paused = true
			private listeners = new Map<string, Array<() => void>>()
			play = vi.fn(async () => {
				this.paused = false
			})
			pause = vi.fn(() => {
				this.paused = true
			})
			load = vi.fn()
			removeAttribute = vi.fn()
			addEventListener(event: string, cb: () => void) {
				const list = this.listeners.get(event) ?? []
				list.push(cb)
				this.listeners.set(event, list)
			}
			removeEventListener(event: string, cb: () => void) {
				const list = this.listeners.get(event) ?? []
				this.listeners.set(event, list.filter((fn) => fn !== cb))
			}
			emit(event: string) {
				for (const cb of [...(this.listeners.get(event) ?? [])]) cb()
			}
			constructor() {
				createdAudios.push(this)
			}
		}

		vi.stubGlobal('Audio', FakeAudio)
	})

	afterEach(() => {
		vi.useRealTimers()
		vi.unstubAllGlobals()
	})

	it('enforces A-B loop and keeps multi-stem tracks phase-aligned on timer ticks', async () => {
		const snapshots: number[] = []
		const engine = new AudioStemEngine((snap) => snapshots.push(snap.currentTime))

		engine.loadTracks([
			{ id: 'stem-1', label: 'Soprano', url: '/soprano.mp3', voiceIds: [1] },
			{ id: 'stem-2', label: 'Alto', url: '/alto.mp3', voiceIds: [2] },
		])
		for (const a of createdAudios) a.emit('loadedmetadata')

		engine.setLoop(10, 20, true)
		await engine.play()

		// Advance leader to 15s and drift follower by 0.2s -> tick realigns follower
		createdAudios[0].currentTime = 15
		createdAudios[1].currentTime = 14.8
		vi.advanceTimersByTime(60)
		expect(createdAudios[1].currentTime).toBe(15)

		// Advance leader past loopB (20s) -> tick wraps both tracks back to loopA (10s)
		createdAudios[0].currentTime = 20.1
		vi.advanceTimersByTime(60)
		expect(createdAudios[0].currentTime).toBe(10)
		expect(createdAudios[1].currentTime).toBe(10)
		expect(snapshots[snapshots.length - 1]).toBe(10)

		engine.destroy()
	})

	it('adjusts tempo with pitch preservation independently of semitone pitch shifting', async () => {
		const engine = new AudioStemEngine()
		engine.loadTracks([
			{ id: 'stem-1', label: 'Backing', url: '/backing.mp3', voiceIds: [] },
		])
		createdAudios[0].emit('loadedmetadata')

		engine.setPlaybackRate(0.75)
		expect(createdAudios[0].playbackRate).toBe(0.75)
		expect(createdAudios[0].preservesPitch).toBe(true)
		expect(engine.getSnapshot().playbackRate).toBe(0.75)
		expect(engine.getSnapshot().pitchSemitones).toBe(0)

		// Shift pitch +3 semitones without altering playbackRate
		engine.setPitchSemitones(3)
		expect(engine.getSnapshot().pitchSemitones).toBe(3)
		expect(createdAudios[0].playbackRate).toBe(0.75)
		expect(mockCtxState.bufferSources.length).toBe(4)

		// Clamps out-of-range semitones and returns cleanly to 0 st bypass
		engine.setPitchSemitones(-24)
		expect(engine.getSnapshot().pitchSemitones).toBe(-12)
		engine.setPitchSemitones(0)
		expect(engine.getSnapshot().pitchSemitones).toBe(0)

		engine.destroy()
	})

	it('resolves Infinity duration on WebM tracks via seek-to-end probe and durationchange', () => {
		const engine = new AudioStemEngine()
		engine.loadTracks([
			{ id: 'stem-1', label: 'Take.webm', url: '/take.webm', voiceIds: [] },
		])
		createdAudios[0].duration = Number.POSITIVE_INFINITY
		createdAudios[0].emit('loadedmetadata')

		// Engine probes by seeking far forward
		expect(createdAudios[0].currentTime).toBe(1e7)

		// Browser resolves real duration and fires timeupdate
		createdAudios[0].duration = 12.5
		createdAudios[0].emit('timeupdate')
		expect(engine.getSnapshot().duration).toBe(12.5)
		expect(createdAudios[0].currentTime).toBe(0)

		engine.destroy()
	})
})
