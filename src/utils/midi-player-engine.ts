import { Midi } from '@tonejs/midi'
import type { Voice } from '../types/song'
import { ensureAudioContextRunning, getSharedAudioContext } from './audio-engine'
import { clampPitchSemitones } from './audio-pitch-shifter'

export interface MidiTrackChannelState {
	id: string
	trackIndex: number
	name: string
	instrumentName: string
	midiChannel: number
	isPercussion: boolean
	noteCount: number
	matchedVoiceId: number | null
	volume: number // 0..1.5
	muted: boolean
	solo: boolean
}

interface ScheduledNote {
	trackIndex: number
	midi: number
	time: number // base seconds at 1.0x
	duration: number // base seconds at 1.0x
	velocity: number
	isPercussion: boolean
	program: number
}

export interface MidiEngineSnapshot {
	isPlaying: boolean
	currentTime: number
	duration: number
	playbackRate: number
	pitchSemitones: number
	bpm: number
	loopA: number | null
	loopB: number | null
	loopEnabled: boolean
	channels: MidiTrackChannelState[]
}

function midiNoteToHz(midi: number): number {
	return 440 * Math.pow(2, (midi - 69) / 12)
}

function matchVoiceByName(trackName: string, voices: Voice[]): number | null {
	const cleanTrack = trackName.trim().toLowerCase()
	if (!cleanTrack || voices.length === 0) return null
	const sorted = [...voices].sort((a, b) => b.name.length - a.name.length)
	for (const v of sorted) {
		const needle = v.name.trim().toLowerCase()
		if (!needle) continue
		const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
		if (new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`, 'i').test(cleanTrack)) {
			return v.id
		}
	}
	return null
}

/**
 * Lightweight, dependency-free multi-track MIDI synthesizer & scheduler using `@tonejs/midi` + WebAudio.
 */
export class MidiPlayerEngine {
	private notes: ScheduledNote[] = []
	private channels: MidiTrackChannelState[] = []
	private duration = 0
	private baseBpm = 120
	private playbackRate = 1.0
	private pitchSemitones = 0
	private isPlaying = false
	private songPositionSec = 0
	private lastTickContextTime = 0
	private scheduledUpToSongSec = 0
	private timerId: ReturnType<typeof setInterval> | null = null
	private activeNodes = new Set<{ stop: () => void }>()
	private loopA: number | null = null
	private loopB: number | null = null
	private loopEnabled = false
	private onUpdate?: (snapshot: MidiEngineSnapshot) => void

	constructor(onUpdate?: (snapshot: MidiEngineSnapshot) => void) {
		this.onUpdate = onUpdate
	}

	loadMidiBytes(bytes: Uint8Array, voices: Voice[] = []): MidiEngineSnapshot {
		this.stop()
		const parsed = new Midi(bytes)
		this.baseBpm = Math.round(parsed.header.tempos[0]?.bpm ?? 120)

		const nextChannels: MidiTrackChannelState[] = []
		const nextNotes: ScheduledNote[] = []
		let maxEnd = 0

		parsed.tracks.forEach((track, idx) => {
			if (track.notes.length === 0) return
			const isPercussion = track.channel === 9 || Boolean(track.instrument?.percussion)
			const rawName = track.name?.trim() || track.instrument?.name?.trim() || `Track ${nextChannels.length + 1}`
			const matchedVoiceId = isPercussion ? null : matchVoiceByName(rawName, voices)
			const trackIdx = nextChannels.length

			nextChannels.push({
				id: `midi-track-${idx}`,
				trackIndex: trackIdx,
				name: rawName,
				instrumentName: track.instrument?.name || (isPercussion ? 'Percussion' : 'Instrument'),
				midiChannel: track.channel + 1,
				isPercussion,
				noteCount: track.notes.length,
				matchedVoiceId,
				volume: 1.0,
				muted: false,
				solo: false,
			})

			const program = track.instrument?.number ?? 0
			for (const n of track.notes) {
				const end = n.time + n.duration
				if (end > maxEnd) maxEnd = end
				nextNotes.push({
					trackIndex: trackIdx,
					midi: n.midi,
					time: n.time,
					duration: Math.max(0.04, n.duration),
					velocity: n.velocity,
					isPercussion,
					program,
				})
			}
		})

		nextNotes.sort((a, b) => a.time - b.time)
		this.channels = nextChannels
		this.notes = nextNotes
		this.duration = Math.max(0.1, maxEnd)
		this.songPositionSec = 0
		this.scheduledUpToSongSec = 0
		return this.getSnapshot()
	}

	getSnapshot(): MidiEngineSnapshot {
		return {
			isPlaying: this.isPlaying,
			currentTime: this.songPositionSec,
			duration: this.duration,
			playbackRate: this.playbackRate,
			pitchSemitones: this.pitchSemitones,
			bpm: Math.round(this.baseBpm * this.playbackRate),
			loopA: this.loopA,
			loopB: this.loopB,
			loopEnabled: this.loopEnabled,
			channels: this.channels.map((c) => ({ ...c })),
		}
	}

	play(): void {
		if (this.isPlaying || this.duration <= 0) return
		const ctx = getSharedAudioContext()
		ensureAudioContextRunning(ctx)
		if (this.songPositionSec >= this.duration - 0.02) {
			this.songPositionSec = this.loopEnabled && this.loopA !== null ? this.loopA : 0
		}
		this.isPlaying = true
		this.lastTickContextTime = ctx ? ctx.currentTime : performance.now() / 1000
		this.scheduledUpToSongSec = this.songPositionSec
		this.scheduleLookahead()
		this.timerId = setInterval(() => this.tick(), 25)
		this.emit()
	}

	pause(): void {
		if (!this.isPlaying) return
		this.isPlaying = false
		if (this.timerId !== null) {
			clearInterval(this.timerId)
			this.timerId = null
		}
		this.silenceActiveVoices()
		this.emit()
	}

	stop(): void {
		this.pause()
		this.songPositionSec = 0
		this.scheduledUpToSongSec = 0
		this.emit()
	}

	seek(seconds: number): void {
		const clamped = Math.max(0, Math.min(this.duration, seconds))
		this.songPositionSec = clamped
		this.scheduledUpToSongSec = clamped
		this.silenceActiveVoices()
		const ctx = getSharedAudioContext()
		this.lastTickContextTime = ctx ? ctx.currentTime : performance.now() / 1000
		if (this.isPlaying) {
			this.scheduleLookahead()
		}
		this.emit()
	}

	setPlaybackRate(rate: number): void {
		const clamped = Math.max(0.25, Math.min(2.0, Number.isFinite(rate) ? rate : 1.0))
		if (Math.abs(clamped - this.playbackRate) < 0.005) return
		this.playbackRate = clamped
		this.silenceActiveVoices()
		this.scheduledUpToSongSec = this.songPositionSec
		this.emit()
	}

	setPitchSemitones(semitones: number): void {
		const clamped = clampPitchSemitones(semitones)
		if (clamped === this.pitchSemitones) return
		this.pitchSemitones = clamped
		this.silenceActiveVoices()
		this.scheduledUpToSongSec = this.songPositionSec
		this.emit()
	}

	setLoop(loopA: number | null, loopB: number | null, enabled: boolean): void {
		this.loopA = loopA
		this.loopB = loopB
		this.loopEnabled = enabled
		this.emit()
	}

	setChannelVolume(id: string, volume: number): void {
		const ch = this.channels.find((c) => c.id === id)
		if (!ch) return
		ch.volume = Math.max(0, Math.min(1.5, volume))
		this.emit()
	}

	toggleChannelMute(id: string): void {
		const ch = this.channels.find((c) => c.id === id)
		if (!ch) return
		ch.muted = !ch.muted
		if (ch.muted) ch.solo = false
		this.silenceActiveVoices()
		this.scheduledUpToSongSec = this.songPositionSec
		this.emit()
	}

	toggleChannelSolo(id: string): void {
		const ch = this.channels.find((c) => c.id === id)
		if (!ch) return
		ch.solo = !ch.solo
		if (ch.solo) ch.muted = false
		this.silenceActiveVoices()
		this.scheduledUpToSongSec = this.songPositionSec
		this.emit()
	}

	applyPlayAlongMuteForVoice(voiceId: number | null, muteMyVoice: boolean): void {
		for (const ch of this.channels) {
			if (voiceId && ch.matchedVoiceId === voiceId) {
				ch.muted = muteMyVoice
			} else if (!muteMyVoice && ch.matchedVoiceId !== null) {
				ch.muted = false
			}
		}
		this.silenceActiveVoices()
		this.scheduledUpToSongSec = this.songPositionSec
		this.emit()
	}

	destroy(): void {
		this.stop()
		this.notes = []
		this.channels = []
	}

	private tick(): void {
		if (!this.isPlaying) return
		const ctx = getSharedAudioContext()
		const nowCtx = ctx ? ctx.currentTime : performance.now() / 1000
		const dtWall = Math.max(0, nowCtx - this.lastTickContextTime)
		this.lastTickContextTime = nowCtx
		this.songPositionSec += dtWall * this.playbackRate

		if (
			this.loopEnabled
			&& this.loopA !== null
			&& this.loopB !== null
			&& this.loopB > this.loopA + 0.1
			&& this.songPositionSec >= this.loopB
		) {
			this.songPositionSec = this.loopA
			this.scheduledUpToSongSec = this.loopA
			this.silenceActiveVoices()
		} else if (this.songPositionSec >= this.duration) {
			this.songPositionSec = this.duration
			this.pause()
			return
		}

		this.scheduleLookahead()
		this.emit()
	}

	private scheduleLookahead(): void {
		const ctx = getSharedAudioContext()
		if (!ctx) return
		const nowCtx = ctx.currentTime
		const lookaheadSongWindow = 0.14 * this.playbackRate
		const windowStart = this.scheduledUpToSongSec
		const windowEnd = Math.min(this.duration, this.songPositionSec + lookaheadSongWindow)
		if (windowEnd <= windowStart) return

		const anySolo = this.channels.some((c) => c.solo)

		for (const note of this.notes) {
			if (note.time < windowStart) continue
			if (note.time >= windowEnd) break

			const ch = this.channels[note.trackIndex]
			if (!ch) continue
			if (anySolo ? !ch.solo : ch.muted) continue
			if (ch.volume <= 0.001) continue

			const offsetWallSec = Math.max(0, (note.time - this.songPositionSec) / this.playbackRate)
			const startCtxTime = nowCtx + offsetWallSec
			const durWallSec = Math.max(0.035, note.duration / this.playbackRate)
			const gainScale = Math.min(1.5, ch.volume) * Math.max(0.08, note.velocity) * 0.22

			if (note.isPercussion) {
				this.triggerPercussion(ctx, startCtxTime, note.midi, gainScale)
			} else {
				const transposedMidi = Math.max(0, Math.min(127, note.midi + this.pitchSemitones))
				this.triggerPitchedNote(ctx, startCtxTime, durWallSec, transposedMidi, note.program, gainScale)
			}
		}

		this.scheduledUpToSongSec = windowEnd
	}

	private triggerPitchedNote(
		ctx: AudioContext,
		startTime: number,
		duration: number,
		midi: number,
		program: number,
		gainLevel: number,
	): void {
		const osc = ctx.createOscillator()
		const gain = ctx.createGain()
		const freq = midiNoteToHz(midi)

		// Choose waveform family from General MIDI program group
		if (program >= 40 && program <= 55) {
			osc.type = 'sawtooth' // strings / choir
		} else if (program >= 56 && program <= 79) {
			osc.type = 'triangle' // brass / woodwinds
		} else {
			osc.type = 'triangle' // piano / keyboards / guitar
		}
		osc.frequency.setValueAtTime(freq, startTime)

		const attack = Math.min(0.02, duration * 0.2)
		const release = Math.min(0.08, duration * 0.35)
		gain.gain.setValueAtTime(0.0001, startTime)
		gain.gain.linearRampToValueAtTime(Math.max(0.001, gainLevel), startTime + attack)
		gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration + release)

		if (osc.type === 'sawtooth' && typeof ctx.createBiquadFilter === 'function') {
			const filter = ctx.createBiquadFilter()
			filter.type = 'lowpass'
			filter.frequency.setValueAtTime(Math.min(4200, freq * 4), startTime)
			osc.connect(filter)
			filter.connect(gain)
		} else {
			osc.connect(gain)
		}
		gain.connect(ctx.destination)

		osc.start(startTime)
		osc.stop(startTime + duration + release + 0.02)

		const handle = {
			stop: () => {
				try {
					gain.gain.cancelScheduledValues(ctx.currentTime)
					gain.gain.setValueAtTime(0.0001, ctx.currentTime)
					osc.stop(ctx.currentTime + 0.01)
				} catch {
					// Ignore already stopped
				}
			},
		}
		this.activeNodes.add(handle)
		osc.onended = () => {
			this.activeNodes.delete(handle)
		}
	}

	private triggerPercussion(ctx: AudioContext, startTime: number, midi: number, gainLevel: number): void {
		const osc = ctx.createOscillator()
		const gain = ctx.createGain()
		const isKick = midi === 35 || midi === 36
		osc.type = isKick ? 'sine' : 'triangle'
		osc.frequency.setValueAtTime(isKick ? 130 : 280, startTime)
		if (isKick) {
			osc.frequency.exponentialRampToValueAtTime(45, startTime + 0.08)
		}
		gain.gain.setValueAtTime(Math.max(0.001, gainLevel), startTime)
		gain.gain.exponentialRampToValueAtTime(0.0001, startTime + (isKick ? 0.12 : 0.06))
		osc.connect(gain)
		gain.connect(ctx.destination)
		osc.start(startTime)
		osc.stop(startTime + 0.14)
	}

	private silenceActiveVoices(): void {
		for (const h of this.activeNodes) {
			h.stop()
		}
		this.activeNodes.clear()
	}

	private emit(): void {
		this.onUpdate?.(this.getSnapshot())
	}
}
