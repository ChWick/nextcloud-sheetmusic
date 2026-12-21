/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { useTuner } from '../../../src/composables/useTuner'
import * as audioEngine from '../../../src/utils/audio-engine'

describe('useTuner (fake timers)', () => {
	const originalMediaDevices = navigator.mediaDevices
	const originalRaf = globalThis.requestAnimationFrame
	const originalCaf = globalThis.cancelAnimationFrame

	beforeEach(() => {
		vi.useFakeTimers()
		vi.setSystemTime(new Date('2026-12-21T20:00:00Z'))
	})

	afterEach(() => {
		Object.defineProperty(navigator, 'mediaDevices', {
			value: originalMediaDevices,
			configurable: true,
		})
		globalThis.requestAnimationFrame = originalRaf
		globalThis.cancelAnimationFrame = originalCaf
		vi.restoreAllMocks()
		vi.useRealTimers()
	})

	it('reports an error when navigator.mediaDevices.getUserMedia is unavailable', async () => {
		Object.defineProperty(navigator, 'mediaDevices', {
			value: undefined,
			configurable: true,
		})

		const tuner = useTuner(ref(440))
		const ok = await tuner.start()

		expect(ok).toBe(false)
		expect(tuner.isListening.value).toBe(false)
		expect(tuner.error.value).toContain('Microphone access')
	})

	it('maps NotAllowedError and falls back from OverconstrainedError to { audio: true }', async () => {
		const getUserMedia = vi.fn().mockRejectedValueOnce(Object.assign(new Error('denied'), { name: 'NotAllowedError' }))
		Object.defineProperty(navigator, 'mediaDevices', {
			value: { getUserMedia },
			configurable: true,
		})
		vi.spyOn(audioEngine, 'getSharedAudioContext').mockReturnValue({
			state: 'running',
			sampleRate: 44100,
		} as unknown as AudioContext)
		vi.spyOn(audioEngine, 'ensureAudioContextRunning').mockImplementation(() => {})

		const tuner = useTuner(ref(440))
		expect(await tuner.start()).toBe(false)
		expect(tuner.error.value).toContain('permission was denied')

		// OverconstrainedError retries with simple { audio: true }
		const stopTrack = vi.fn()
		getUserMedia
			.mockRejectedValueOnce(Object.assign(new Error('constraints'), { name: 'OverconstrainedError' }))
			.mockResolvedValueOnce({ getTracks: () => [{ stop: stopTrack }] })

		const disconnectSource = vi.fn()
		const disconnectAnalyser = vi.fn()
		const disconnectGain = vi.fn()
		globalThis.requestAnimationFrame = vi.fn(() => 1)
		globalThis.cancelAnimationFrame = vi.fn()

		vi.spyOn(audioEngine, 'getSharedAudioContext').mockReturnValue({
			state: 'running',
			sampleRate: 44100,
			destination: {},
			createMediaStreamSource: () => ({ connect: vi.fn(), disconnect: disconnectSource }),
			createAnalyser: () => ({
				fftSize: 4096,
				connect: vi.fn(),
				disconnect: disconnectAnalyser,
				getFloatTimeDomainData: (buf: Float32Array) => buf.fill(0),
			}),
			createGain: () => ({ gain: { value: 1 }, connect: vi.fn(), disconnect: disconnectGain }),
		} as unknown as AudioContext)

		expect(await tuner.start()).toBe(true)
		expect(getUserMedia).toHaveBeenLastCalledWith({ audio: true })
		expect(tuner.isListening.value).toBe(true)

		await tuner.toggle()
		expect(tuner.isListening.value).toBe(false)
		expect(stopTrack).toHaveBeenCalledTimes(1)
		expect(disconnectSource).toHaveBeenCalledTimes(1)
		expect(disconnectAnalyser).toHaveBeenCalledTimes(1)
	})

	it('detects a 440 Hz A4 signal, holds pitch for 450ms on silence, and clears after hold expires', async () => {
		let currentHz = 440
		const sampleRate = 44100
		let rafCb: FrameRequestCallback | null = null

		globalThis.requestAnimationFrame = vi.fn((cb: FrameRequestCallback) => {
			rafCb = cb
			return 42
		})
		globalThis.cancelAnimationFrame = vi.fn()

		Object.defineProperty(navigator, 'mediaDevices', {
			value: {
				getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: vi.fn() }] }),
			},
			configurable: true,
		})

		vi.spyOn(audioEngine, 'getSharedAudioContext').mockReturnValue({
			state: 'running',
			sampleRate,
			destination: {},
			createMediaStreamSource: () => ({ connect: vi.fn(), disconnect: vi.fn() }),
			createAnalyser: () => ({
				fftSize: 4096,
				connect: vi.fn(),
				disconnect: vi.fn(),
				getFloatTimeDomainData: (buf: Float32Array) => {
					if (currentHz <= 0) {
						buf.fill(0)
						return
					}
					for (let i = 0; i < buf.length; i++) {
						buf[i] = 0.25 * Math.sin((2 * Math.PI * currentHz * i) / sampleRate)
					}
				},
			}),
			createGain: () => ({ gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() }),
		} as unknown as AudioContext)
		vi.spyOn(audioEngine, 'ensureAudioContextRunning').mockImplementation(() => {})

		const tuner = useTuner(ref(440))
		expect(await tuner.start()).toBe(true)

		expect(tuner.detected.value).not.toBeNull()
		expect(tuner.detected.value?.shortLabel).toBe('A')
		expect(tuner.detected.value?.noteLabel).toBe('A4')
		expect(tuner.detected.value?.octave).toBe(4)
		expect(Math.abs(tuner.detected.value?.cents ?? 99)).toBeLessThanOrEqual(2)
		expect(tuner.inputLevel.value).toBeGreaterThan(0.5)

		// Signal drops to silence: within 300ms (< 450ms HOLD_MS), last detected note is still held
		currentHz = 0
		vi.advanceTimersByTime(300)
		rafCb?.(300)
		expect(tuner.detected.value?.noteLabel).toBe('A4')
		expect(tuner.inputLevel.value).toBe(0)

		// Advance past 450ms total silence -> held pitch clears
		vi.advanceTimersByTime(200)
		rafCb?.(500)
		expect(tuner.detected.value).toBeNull()

		tuner.stop()
	})
})
