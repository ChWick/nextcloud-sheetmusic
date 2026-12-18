import { computed, onBeforeUnmount, ref } from 'vue'
import { uploadSongFile } from '../api/songFiles'
import type { LibraryData } from '../types/song'
import { getSharedAudioContext } from '../utils/audio-engine'
import {
	buildRehearsalTakeFilename,
	pickSupportedRecordingMimeType,
} from '../utils/audio-recorder'
import { fixWebmBlobDuration } from '../utils/webm-duration-fix'

export type AudioRecorderState = 'idle' | 'recording' | 'paused' | 'recorded'

export interface SaveRehearsalTakeOptions {
	libraryId: number
	songId: number
	songTitle: string
	label?: string
	voiceIds?: number[]
}

export function useAudioRecorder() {
	const state = ref<AudioRecorderState>('idle')
	const elapsedSeconds = ref(0)
	const inputLevel = ref(0) // 0..1 normalized live mic meter
	const error = ref<string | null>(null)
	const recordedBlob = ref<Blob | null>(null)
	const recordedMimeType = ref<string>('audio/webm')
	const previewUrl = ref<string | null>(null)
	const isSaving = ref(false)

	const isSupported = computed(() =>
		typeof navigator !== 'undefined'
		&& Boolean(navigator.mediaDevices?.getUserMedia)
		&& typeof MediaRecorder !== 'undefined',
	)

	let mediaStream: MediaStream | null = null
	let recorder: MediaRecorder | null = null
	let chunks: Blob[] = []
	let timerId: ReturnType<typeof setInterval> | null = null
	let lastTickMs = 0
	let analyserNode: AnalyserNode | null = null
	let micSourceNode: MediaStreamAudioSourceNode | null = null
	let analyserBuffer: Uint8Array<ArrayBuffer> | null = null
	let pendingDurationFix: Promise<void> | null = null

	function stopTimer() {
		if (timerId !== null) {
			clearInterval(timerId)
			timerId = null
		}
	}

	function teardownAnalyser() {
		try {
			micSourceNode?.disconnect()
			analyserNode?.disconnect()
		} catch {
			// Ignore disconnect errors
		}
		micSourceNode = null
		analyserNode = null
		analyserBuffer = null
		inputLevel.value = 0
	}

	function stopMediaStream() {
		teardownAnalyser()
		if (mediaStream) {
			for (const track of mediaStream.getTracks()) {
				try {
					track.stop()
				} catch {
					// Ignore track stop errors
				}
			}
			mediaStream = null
		}
	}

	function revokePreviewUrl() {
		if (previewUrl.value && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
			try {
				URL.revokeObjectURL(previewUrl.value)
			} catch {
				// Ignore
			}
		}
		previewUrl.value = null
	}

	function sampleInputLevel() {
		if (!analyserNode || !analyserBuffer) return
		analyserNode.getByteTimeDomainData(analyserBuffer)
		let peak = 0
		for (let i = 0; i < analyserBuffer.length; i++) {
			const dev = Math.abs(analyserBuffer[i] - 128) / 128
			if (dev > peak) peak = dev
		}
		inputLevel.value = Math.min(1, peak * 1.4)
	}

	function startTimer() {
		stopTimer()
		lastTickMs = Date.now()
		timerId = setInterval(() => {
			const now = Date.now()
			const dt = Math.max(0, (now - lastTickMs) / 1000)
			lastTickMs = now
			if (state.value === 'recording') {
				elapsedSeconds.value = Math.round((elapsedSeconds.value + dt) * 10) / 10
				sampleInputLevel()
			} else {
				inputLevel.value = 0
			}
		}, 100)
	}

	function setupAnalyser(stream: MediaStream) {
		const ctx = getSharedAudioContext()
		if (!ctx || typeof ctx.createMediaStreamSource !== 'function' || typeof ctx.createAnalyser !== 'function') {
			return
		}
		try {
			micSourceNode = ctx.createMediaStreamSource(stream)
			analyserNode = ctx.createAnalyser()
			analyserNode.fftSize = 256
			analyserBuffer = new Uint8Array(new ArrayBuffer(analyserNode.fftSize))
			micSourceNode.connect(analyserNode)
		} catch {
			teardownAnalyser()
		}
	}

	async function startRecording(): Promise<boolean> {
		error.value = null
		if (!isSupported.value) {
			error.value = 'Audio recording is not supported in this browser.'
			return false
		}

		discardRecording()

		try {
			mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true })
		} catch (err) {
			error.value = err instanceof Error && err.message
				? err.message
				: 'Microphone permission was denied.'
			return false
		}

		const mimeType = pickSupportedRecordingMimeType()
		recordedMimeType.value = mimeType || 'audio/webm'
		chunks = []

		try {
			recorder = mimeType
				? new MediaRecorder(mediaStream, { mimeType })
				: new MediaRecorder(mediaStream)
		} catch (err) {
			stopMediaStream()
			error.value = err instanceof Error && err.message
				? err.message
				: 'Could not initialize audio recorder.'
			return false
		}

		recorder.ondataavailable = (event: BlobEvent) => {
			if (event.data && event.data.size > 0) {
				chunks.push(event.data)
			}
		}

		recorder.onstop = () => {
			const recordedDurationMs = Math.max(0, Math.round(elapsedSeconds.value * 1000))
			stopTimer()
			stopMediaStream()
			const finalMime = recorder?.mimeType || recordedMimeType.value || 'audio/webm'
			recordedMimeType.value = finalMime
			const rawBlob = new Blob(chunks, { type: finalMime })
			recorder = null

			const finalizeBlob = (blob: Blob) => {
				recordedBlob.value = blob
				revokePreviewUrl()
				if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
					previewUrl.value = URL.createObjectURL(blob)
				}
				state.value = 'recorded'
			}

			if (finalMime.toLowerCase().includes('webm') && recordedDurationMs > 0) {
				// Synchronously set initial state so UI reacts immediately, then swap in patched WebM blob
				finalizeBlob(rawBlob)
				const fixPromise = fixWebmBlobDuration(rawBlob, recordedDurationMs)
					.then((patched) => {
						if (patched !== rawBlob && state.value === 'recorded' && pendingDurationFix === fixPromise) {
							finalizeBlob(patched)
						}
					})
					.finally(() => {
						if (pendingDurationFix === fixPromise) {
							pendingDurationFix = null
						}
					})
				pendingDurationFix = fixPromise
			} else {
				pendingDurationFix = null
				finalizeBlob(rawBlob)
			}
		}

		setupAnalyser(mediaStream)
		elapsedSeconds.value = 0
		state.value = 'recording'
		recorder.start(250)
		startTimer()
		return true
	}

	function pauseRecording(): void {
		if (state.value !== 'recording' || !recorder) return
		if (typeof recorder.pause === 'function') {
			recorder.pause()
		}
		state.value = 'paused'
		inputLevel.value = 0
	}

	function resumeRecording(): void {
		if (state.value !== 'paused' || !recorder) return
		if (typeof recorder.resume === 'function') {
			recorder.resume()
		}
		lastTickMs = Date.now()
		state.value = 'recording'
	}

	function stopRecording(): void {
		if ((state.value !== 'recording' && state.value !== 'paused') || !recorder) return
		stopTimer()
		try {
			if (recorder.state !== 'inactive') {
				recorder.stop()
			}
		} catch {
			stopMediaStream()
			state.value = 'idle'
		}
	}

	function discardRecording(): void {
		pendingDurationFix = null
		stopTimer()
		if (recorder && recorder.state !== 'inactive') {
			try {
				recorder.onstop = null
				recorder.stop()
			} catch {
				// Ignore
			}
		}
		recorder = null
		stopMediaStream()
		revokePreviewUrl()
		chunks = []
		recordedBlob.value = null
		elapsedSeconds.value = 0
		inputLevel.value = 0
		state.value = 'idle'
		error.value = null
	}

	async function saveTake(options: SaveRehearsalTakeOptions): Promise<LibraryData | null> {
		if (isSaving.value) return null
		if (pendingDurationFix) {
			await pendingDurationFix
		}
		if (!recordedBlob.value) return null
		isSaving.value = true
		error.value = null
		try {
			const filename = buildRehearsalTakeFilename(
				options.songTitle,
				recordedMimeType.value,
				new Date(),
				options.label,
			)
			const file = new File([recordedBlob.value], filename, { type: recordedMimeType.value })
			const response = await uploadSongFile(options.libraryId, options.songId, file, {
				category: 'audio',
				audioRole: 'practice',
				voiceIds: options.voiceIds && options.voiceIds.length > 0 ? options.voiceIds : undefined,
			})
			const data = (response?.data?.ocs?.data ?? response) as LibraryData
			discardRecording()
			return data
		} catch (err) {
			error.value = err instanceof Error && err.message
				? err.message
				: 'Failed to save rehearsal take.'
			return null
		} finally {
			isSaving.value = false
		}
	}

	onBeforeUnmount(() => {
		discardRecording()
	})

	return {
		isSupported,
		state,
		elapsedSeconds,
		inputLevel,
		error,
		recordedBlob,
		recordedMimeType,
		previewUrl,
		isSaving,
		startRecording,
		pauseRecording,
		resumeRecording,
		stopRecording,
		discardRecording,
		saveTake,
	}
}
