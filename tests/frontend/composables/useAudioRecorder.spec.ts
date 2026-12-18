import { defineComponent } from 'vue'
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const uploadSongFileMock = vi.fn()

vi.mock('../../../src/api/songFiles', () => ({
	uploadSongFile: (...args: unknown[]) => uploadSongFileMock(...args),
}))

import { useAudioRecorder } from '../../../src/composables/useAudioRecorder'

interface FakeMediaRecorderInstance {
	state: 'inactive' | 'recording' | 'paused'
	mimeType: string
	ondataavailable: ((ev: { data: Blob }) => void) | null
	onstop: (() => void) | null
	start: ReturnType<typeof vi.fn>
	pause: ReturnType<typeof vi.fn>
	resume: ReturnType<typeof vi.fn>
	stop: ReturnType<typeof vi.fn>
}

let lastRecorder: FakeMediaRecorderInstance | null = null
let stopTrackMock: ReturnType<typeof vi.fn>
let getUserMediaMock: ReturnType<typeof vi.fn>

function installMediaRecorderMocks() {
	stopTrackMock = vi.fn()
	getUserMediaMock = vi.fn(async () => ({
		getTracks: () => [{ stop: stopTrackMock }],
	}))

	class FakeMediaRecorder implements FakeMediaRecorderInstance {
		static isTypeSupported = vi.fn((mime: string) => mime === 'audio/webm;codecs=opus')
		state: 'inactive' | 'recording' | 'paused' = 'inactive'
		mimeType: string
		ondataavailable: ((ev: { data: Blob }) => void) | null = null
		onstop: (() => void) | null = null
		start = vi.fn(() => {
			this.state = 'recording'
		})
		pause = vi.fn(() => {
			this.state = 'paused'
		})
		resume = vi.fn(() => {
			this.state = 'recording'
		})
		stop = vi.fn(() => {
			this.state = 'inactive'
			this.ondataavailable?.({ data: new Blob(['audio-bytes'], { type: this.mimeType }) })
			this.onstop?.()
		})

		constructor(_stream: MediaStream, opts?: { mimeType?: string }) {
			this.mimeType = opts?.mimeType || 'audio/webm'
			lastRecorder = this
		}
	}

	vi.stubGlobal('MediaRecorder', FakeMediaRecorder)
	Object.defineProperty(navigator, 'mediaDevices', {
		configurable: true,
		value: { getUserMedia: getUserMediaMock },
	})
	vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:rehearsal-take-1')
	vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
}

function mountComposable() {
	let api!: ReturnType<typeof useAudioRecorder>
	const Comp = defineComponent({
		setup() {
			api = useAudioRecorder()
			return () => null
		},
	})
	const wrapper = mount(Comp)
	return { api, wrapper }
}

describe('useAudioRecorder (fake clock)', () => {
	beforeEach(() => {
		vi.useFakeTimers()
		vi.setSystemTime(new Date(2026, 11, 14, 16, 30, 0))
		uploadSongFileMock.mockReset()
		lastRecorder = null
		installMediaRecorderMocks()
	})

	afterEach(() => {
		vi.useRealTimers()
		vi.restoreAllMocks()
		vi.unstubAllGlobals()
	})

	it('tracks elapsed time across record, pause, resume, stop, and uploads as practice audio', async () => {
		uploadSongFileMock.mockResolvedValue({
			data: { ocs: { data: { songs: [{ id: 12, title: 'Nocturne' }] } } },
		})

		const { api, wrapper } = mountComposable()
		expect(api.isSupported.value).toBe(true)
		expect(api.state.value).toBe('idle')

		const started = await api.startRecording()
		expect(started).toBe(true)
		expect(api.state.value).toBe('recording')
		expect(lastRecorder?.start).toHaveBeenCalledWith(250)

		// Advance 1.5s while recording
		vi.advanceTimersByTime(1500)
		expect(api.elapsedSeconds.value).toBeCloseTo(1.5, 1)

		// Pause for 2.0s -> elapsed time does NOT increase
		api.pauseRecording()
		expect(api.state.value).toBe('paused')
		vi.advanceTimersByTime(2000)
		expect(api.elapsedSeconds.value).toBeCloseTo(1.5, 1)

		// Resume for 1.0s -> elapsed time reaches 2.5s
		api.resumeRecording()
		expect(api.state.value).toBe('recording')
		vi.advanceTimersByTime(1000)
		expect(api.elapsedSeconds.value).toBeCloseTo(2.5, 1)

		// Stop -> creates preview URL and stops mic tracks
		api.stopRecording()
		expect(api.state.value).toBe('recorded')
		expect(api.previewUrl.value).toBe('blob:rehearsal-take-1')
		expect(api.recordedBlob.value).not.toBeNull()
		expect(stopTrackMock).toHaveBeenCalledTimes(1)

		// Save take -> uploads as audio/practice with voiceIds and resets to idle
		const saved = await api.saveTake({
			libraryId: 5,
			songId: 12,
			songTitle: 'Nocturne',
			label: 'Run-through',
			voiceIds: [3],
		})
		expect(saved).toEqual({ songs: [{ id: 12, title: 'Nocturne' }] })
		expect(uploadSongFileMock).toHaveBeenCalledWith(
			5,
			12,
			expect.any(File),
			{ category: 'audio', audioRole: 'practice', voiceIds: [3] },
		)
		const uploadedFile = uploadSongFileMock.mock.calls[0][2] as File
		expect(uploadedFile.name).toContain('Run-through')
		expect(uploadedFile.name.endsWith('.webm')).toBe(true)
		expect(api.state.value).toBe('idle')
		expect(api.previewUrl.value).toBeNull()

		wrapper.unmount()
	})

	it('reports microphone permission errors cleanly', async () => {
		getUserMediaMock.mockRejectedValueOnce(new Error('Permission denied'))
		const { api, wrapper } = mountComposable()

		const started = await api.startRecording()
		expect(started).toBe(false)
		expect(api.state.value).toBe('idle')
		expect(api.error.value).toBe('Permission denied')

		wrapper.unmount()
	})

	it('awaits WebM duration header injection before uploading in saveTake', async () => {
		// Minimal valid WebM header (EBML + unknown-size Segment + Info with TimecodeScale)
		const minimalWebm = new Uint8Array([
			0x1a, 0x45, 0xdf, 0xa3, 0x84, 0x42, 0x86, 0x81, 0x01,
			0x18, 0x53, 0x80, 0x67, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff,
			0x15, 0x49, 0xa9, 0x66, 0x87,
			0x2a, 0xd7, 0xb1, 0x83, 0x0f, 0x42, 0x40,
		])
		uploadSongFileMock.mockResolvedValue({ data: { ocs: { data: { songs: [] } } } })

		const { api, wrapper } = mountComposable()
		await api.startRecording()
		vi.advanceTimersByTime(3200)

		// Override stop to emit the real minimal WebM buffer
		if (lastRecorder) {
			lastRecorder.stop = vi.fn(() => {
				lastRecorder!.state = 'inactive'
				lastRecorder!.ondataavailable?.({ data: new Blob([minimalWebm], { type: 'audio/webm;codecs=opus' }) })
				lastRecorder!.onstop?.()
			})
		}

		api.stopRecording()
		// Immediately call saveTake without waiting for microtasks -> must await WebM duration patch!
		await api.saveTake({ libraryId: 1, songId: 2, songTitle: 'Test' })

		const uploadedFile = uploadSongFileMock.mock.calls[0][2] as File
		const uploadedBytes = new Uint8Array(await uploadedFile.arrayBuffer())
		// Patched WebM is 11 bytes longer and contains EBML Duration element [0x44, 0x89, 0x88]
		expect(uploadedBytes.length).toBe(minimalWebm.length + 11)
		const durIdx = uploadedBytes.findIndex((_, i) =>
			uploadedBytes[i] === 0x44 && uploadedBytes[i + 1] === 0x89 && uploadedBytes[i + 2] === 0x88,
		)
		expect(durIdx).toBeGreaterThan(0)
		const durationMs = new DataView(uploadedBytes.buffer, durIdx + 3, 8).getFloat64(0, false)
		expect(durationMs).toBeCloseTo(3200, 1)

		wrapper.unmount()
	})
})
