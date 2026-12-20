import type { Page } from '@playwright/test'

/**
 * Installs a virtual microphone (`navigator.mediaDevices.getUserMedia`) and
 * `MediaRecorder` in the browser context before page scripts run, allowing E2E
 * tests to record and save rehearsal audio takes without physical audio hardware.
 */
export async function installVirtualAudioRecorder(page: Page): Promise<void> {
	await page.addInitScript(() => {
		class FakeMediaStreamTrack {
			kind = 'audio'
			readyState = 'live'
			stop() {
				this.readyState = 'ended'
			}
		}

		class FakeMediaStream {
			private tracks = [new FakeMediaStreamTrack()]
			getTracks() {
				return this.tracks
			}
			getAudioTracks() {
				return this.tracks
			}
		}

		class FakeMediaRecorder {
			static isTypeSupported(mime: string) {
				return mime.includes('webm') || mime.includes('ogg') || mime.includes('mp4')
			}

			state: 'inactive' | 'recording' | 'paused' = 'inactive'
			mimeType: string
			ondataavailable: ((event: { data: Blob }) => void) | null = null
			onstop: (() => void) | null = null

			constructor(_stream: unknown, options?: { mimeType?: string }) {
				this.mimeType = options?.mimeType || 'audio/webm;codecs=opus'
			}

			start() {
				this.state = 'recording'
			}

			pause() {
				this.state = 'paused'
			}

			resume() {
				this.state = 'recording'
			}

			stop() {
				if (this.state === 'inactive') return
				this.state = 'inactive'
				const payload = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x02, 0x03, 0x04])
				const blob = new Blob([payload], { type: this.mimeType })
				this.ondataavailable?.({ data: blob })
				this.onstop?.()
			}
		}

		if (!navigator.mediaDevices) {
			Object.defineProperty(navigator, 'mediaDevices', {
				configurable: true,
				value: {},
			})
		}

		Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
			configurable: true,
			writable: true,
			value: async () => new FakeMediaStream(),
		})

		Object.defineProperty(window, 'MediaRecorder', {
			configurable: true,
			writable: true,
			value: FakeMediaRecorder,
		})
	})
}
