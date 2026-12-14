import { ensureAudioContextRunning, getSharedAudioContext } from './audio-engine'
import { clampPitchSemitones, WebAudioPitchShifter } from './audio-pitch-shifter'

export interface AudioStemDescriptor {
	id: string
	label: string
	url: string
	voiceIds: number[]
}

export interface AudioStemChannelState {
	id: string
	label: string
	voiceIds: number[]
	volume: number // 0..1.5
	muted: boolean
	solo: boolean
}

export interface AudioStemEngineSnapshot {
	isPlaying: boolean
	isReady: boolean
	currentTime: number
	duration: number
	playbackRate: number
	pitchSemitones: number
	stereoBalance: number // -1 (Left only) .. 0 (Both) .. +1 (Right only)
	loopA: number | null
	loopB: number | null
	loopEnabled: boolean
	channels: AudioStemChannelState[]
}

interface InternalStemTrack {
	state: AudioStemChannelState
	audio: HTMLAudioElement
	sourceNode: MediaElementAudioSourceNode | null
	leftGain: GainNode | null
	rightGain: GainNode | null
	masterGain: GainNode | null
}

/**
 * Pitch-preserved HTML5 + WebAudio multi-stem & split-stereo karaoke playback engine.
 */
export class AudioStemEngine {
	private tracks: InternalStemTrack[] = []
	private isPlaying = false
	private isReady = false
	private duration = 0
	private playbackRate = 1.0
	private pitchSemitones = 0
	private stereoBalance = 0
	private loopA: number | null = null
	private loopB: number | null = null
	private loopEnabled = false
	private pitchShifter: WebAudioPitchShifter | null = null
	private syncTimerId: ReturnType<typeof setInterval> | null = null
	private onUpdate?: (snapshot: AudioStemEngineSnapshot) => void

	constructor(onUpdate?: (snapshot: AudioStemEngineSnapshot) => void) {
		this.onUpdate = onUpdate
	}

	loadTracks(descriptors: AudioStemDescriptor[]): AudioStemEngineSnapshot {
		this.destroyTracks()
		if (descriptors.length === 0 || typeof Audio === 'undefined') {
			return this.getSnapshot()
		}

		let loadedCount = 0
		this.tracks = descriptors.map((desc) => {
			const audio = new Audio()
			audio.crossOrigin = 'anonymous'
			audio.preload = 'metadata'
			audio.src = desc.url
			this.applyPreservesPitch(audio, this.playbackRate)

			const track: InternalStemTrack = {
				state: {
					id: desc.id,
					label: desc.label,
					voiceIds: [...desc.voiceIds],
					volume: 1.0,
					muted: false,
					solo: false,
				},
				audio,
				sourceNode: null,
				leftGain: null,
				rightGain: null,
				masterGain: null,
			}

			const updateDurationFromAudio = () => {
				if (Number.isFinite(audio.duration) && audio.duration > this.duration) {
					this.duration = audio.duration
				}
			}

			let probedInfinityDuration = false

			audio.addEventListener('loadedmetadata', () => {
				loadedCount++
				updateDurationFromAudio()
				// Chromium reports `Infinity` for WebM files without an EBML Duration header.
				// Seeking far past the end forces Chromium to resolve the true duration.
				if (!probedInfinityDuration && audio.duration === Number.POSITIVE_INFINITY) {
					probedInfinityDuration = true
					const onResolved = () => {
						audio.removeEventListener('timeupdate', onResolved)
						updateDurationFromAudio()
						try {
							audio.currentTime = 0
						} catch {
							// Ignore
						}
						this.emit()
					}
					audio.addEventListener('timeupdate', onResolved)
					try {
						audio.currentTime = 1e7
					} catch {
						audio.removeEventListener('timeupdate', onResolved)
					}
				}
				if (loadedCount >= descriptors.length) {
					this.isReady = true
				}
				this.emit()
			})

			audio.addEventListener('durationchange', () => {
				updateDurationFromAudio()
				this.emit()
			})

			audio.addEventListener('ended', () => {
				if (track === this.tracks[0]) {
					this.pause()
				}
			})

			return track
		})

		this.applyGainsAndMutes()
		return this.getSnapshot()
	}

	getSnapshot(): AudioStemEngineSnapshot {
		const leader = this.tracks[0]?.audio
		return {
			isPlaying: this.isPlaying,
			isReady: this.isReady,
			currentTime: leader ? leader.currentTime : 0,
			duration: this.duration,
			playbackRate: this.playbackRate,
			pitchSemitones: this.pitchSemitones,
			stereoBalance: this.stereoBalance,
			loopA: this.loopA,
			loopB: this.loopB,
			loopEnabled: this.loopEnabled,
			channels: this.tracks.map((t) => ({ ...t.state })),
		}
	}

	async play(): Promise<void> {
		if (this.isPlaying || this.tracks.length === 0) return
		this.ensureWebAudioRouting()
		const ctx = getSharedAudioContext()
		ensureAudioContextRunning(ctx)

		const leader = this.tracks[0].audio
		if (this.duration > 0 && leader.currentTime >= this.duration - 0.05) {
			this.seek(this.loopEnabled && this.loopA !== null ? this.loopA : 0)
		}

		this.isPlaying = true
		this.applyGainsAndMutes()
		await Promise.allSettled(this.tracks.map((t) => t.audio.play()))
		this.syncTimerId = setInterval(() => this.tick(), 60)
		this.emit()
	}

	pause(): void {
		if (!this.isPlaying) return
		this.isPlaying = false
		if (this.syncTimerId !== null) {
			clearInterval(this.syncTimerId)
			this.syncTimerId = null
		}
		for (const t of this.tracks) {
			try {
				t.audio.pause()
			} catch {
				// Ignore pause errors
			}
		}
		this.emit()
	}

	stop(): void {
		this.pause()
		this.seek(0)
	}

	seek(seconds: number): void {
		const target = Math.max(0, this.duration > 0 ? Math.min(this.duration, seconds) : seconds)
		for (const t of this.tracks) {
			try {
				t.audio.currentTime = target
			} catch {
				// Ignore seek before metadata ready
			}
		}
		this.emit()
	}

	setPlaybackRate(rate: number): void {
		const clamped = Math.max(0.5, Math.min(1.5, Number.isFinite(rate) ? rate : 1.0))
		this.playbackRate = clamped
		for (const t of this.tracks) {
			this.applyPreservesPitch(t.audio, clamped)
		}
		this.emit()
	}

	setPitchSemitones(semitones: number): void {
		const clamped = clampPitchSemitones(semitones)
		this.pitchSemitones = clamped
		if (clamped !== 0) {
			this.ensureWebAudioRouting()
		}
		this.pitchShifter?.setPitchSemitones(clamped)
		this.emit()
	}

	/**
	 * Set split-stereo L/R karaoke balance:
	 * -1 = Left channel only, 0 = Full stereo, +1 = Right channel only.
	 */
	setStereoBalance(balance: number): void {
		this.stereoBalance = Math.max(-1, Math.min(1, Number.isFinite(balance) ? balance : 0))
		if (Math.abs(this.stereoBalance) > 0.01) {
			this.ensureWebAudioRouting()
		}
		this.applyGainsAndMutes()
		this.emit()
	}

	setLoop(loopA: number | null, loopB: number | null, enabled: boolean): void {
		this.loopA = loopA
		this.loopB = loopB
		this.loopEnabled = enabled
		this.emit()
	}

	setChannelVolume(id: string, volume: number): void {
		const tr = this.tracks.find((t) => t.state.id === id)
		if (!tr) return
		tr.state.volume = Math.max(0, Math.min(1.5, volume))
		if (tr.state.volume > 1.0) {
			this.ensureWebAudioRouting()
		}
		this.applyGainsAndMutes()
		this.emit()
	}

	toggleChannelMute(id: string): void {
		const tr = this.tracks.find((t) => t.state.id === id)
		if (!tr) return
		tr.state.muted = !tr.state.muted
		if (tr.state.muted) tr.state.solo = false
		this.applyGainsAndMutes()
		this.emit()
	}

	toggleChannelSolo(id: string): void {
		const tr = this.tracks.find((t) => t.state.id === id)
		if (!tr) return
		tr.state.solo = !tr.state.solo
		if (tr.state.solo) tr.state.muted = false
		this.applyGainsAndMutes()
		this.emit()
	}

	applyPlayAlongMuteForVoice(voiceId: number | null, muteMyVoice: boolean): void {
		for (const tr of this.tracks) {
			if (voiceId && tr.state.voiceIds.includes(voiceId)) {
				tr.state.muted = muteMyVoice
			} else if (!muteMyVoice && tr.state.voiceIds.length > 0) {
				tr.state.muted = false
			}
		}
		this.applyGainsAndMutes()
		this.emit()
	}

	destroy(): void {
		this.destroyTracks()
		this.pitchShifter?.destroy()
		this.pitchShifter = null
	}

	private tick(): void {
		if (!this.isPlaying || this.tracks.length === 0) return
		const leader = this.tracks[0].audio
		const pos = leader.currentTime

		if (
			this.loopEnabled
			&& this.loopA !== null
			&& this.loopB !== null
			&& this.loopB > this.loopA + 0.1
			&& pos >= this.loopB
		) {
			this.seek(this.loopA)
			return
		}

		// Keep multi-stem tracks tightly phase-aligned with leader
		for (let i = 1; i < this.tracks.length; i++) {
			const follower = this.tracks[i].audio
			if (Math.abs(follower.currentTime - pos) > 0.04) {
				try {
					follower.currentTime = pos
				} catch {
					// Ignore
				}
			}
		}

		this.emit()
	}

	private applyPreservesPitch(audio: HTMLAudioElement, rate: number): void {
		audio.playbackRate = rate
		const extAudio = audio as HTMLAudioElement & {
			preservesPitch?: boolean
			mozPreservesPitch?: boolean
			webkitPreservesPitch?: boolean
		}
		extAudio.preservesPitch = true
		extAudio.mozPreservesPitch = true
		extAudio.webkitPreservesPitch = true
	}

	private ensureWebAudioRouting(): void {
		const ctx = getSharedAudioContext()
		if (!ctx || typeof ctx.createMediaElementSource !== 'function') return

		if (
			!this.pitchShifter
			&& typeof ctx.createDelay === 'function'
			&& typeof ctx.createBuffer === 'function'
			&& typeof ctx.createBufferSource === 'function'
		) {
			try {
				this.pitchShifter = new WebAudioPitchShifter(ctx)
				this.pitchShifter.output.connect(ctx.destination)
				this.pitchShifter.setPitchSemitones(this.pitchSemitones)
			} catch {
				this.pitchShifter = null
			}
		}

		const destinationNode: AudioNode = this.pitchShifter ? this.pitchShifter.input : ctx.destination

		for (const tr of this.tracks) {
			if (tr.sourceNode) continue
			try {
				const src = ctx.createMediaElementSource(tr.audio)
				const splitter = ctx.createChannelSplitter(2)
				const merger = ctx.createChannelMerger(2)
				const leftGain = ctx.createGain()
				const rightGain = ctx.createGain()
				const masterGain = ctx.createGain()

				src.connect(splitter)
				splitter.connect(leftGain, 0)
				splitter.connect(rightGain, 1)
				leftGain.connect(merger, 0, 0)
				rightGain.connect(merger, 0, 1)
				merger.connect(masterGain)
				masterGain.connect(destinationNode)

				tr.sourceNode = src
				tr.leftGain = leftGain
				tr.rightGain = rightGain
				tr.masterGain = masterGain
			} catch {
				// Ignore if MediaElementSource unsupported in test/mocked environment
			}
		}
	}

	private applyGainsAndMutes(): void {
		const anySolo = this.tracks.some((t) => t.state.solo)
		const leftWeight = this.stereoBalance > 0 ? Math.max(0, 1 - this.stereoBalance) : 1
		const rightWeight = this.stereoBalance < 0 ? Math.max(0, 1 + this.stereoBalance) : 1

		for (const tr of this.tracks) {
			const effectivelyMuted = anySolo ? !tr.state.solo : tr.state.muted
			if (tr.masterGain && tr.leftGain && tr.rightGain) {
				tr.audio.muted = false
				tr.audio.volume = 1
				tr.leftGain.gain.value = leftWeight
				tr.rightGain.gain.value = rightWeight
				tr.masterGain.gain.value = effectivelyMuted ? 0 : tr.state.volume
			} else {
				tr.audio.muted = effectivelyMuted
				tr.audio.volume = Math.max(0, Math.min(1, effectivelyMuted ? 0 : tr.state.volume))
			}
		}
	}

	private destroyTracks(): void {
		this.pause()
		for (const tr of this.tracks) {
			try {
				tr.audio.pause()
				tr.audio.removeAttribute('src')
				tr.audio.load()
				tr.sourceNode?.disconnect()
				tr.masterGain?.disconnect()
			} catch {
				// Ignore cleanup errors
			}
		}
		this.tracks = []
		this.duration = 0
		this.isReady = false
	}

	private emit(): void {
		this.onUpdate?.(this.getSnapshot())
	}
}
