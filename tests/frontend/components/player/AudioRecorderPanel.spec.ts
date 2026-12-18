import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const uploadSongFileMock = vi.fn()
const showSuccessMock = vi.fn()

vi.mock('../../../../src/api/songFiles', () => ({
	uploadSongFile: (...args: unknown[]) => uploadSongFileMock(...args),
}))

vi.mock('@nextcloud/dialogs', () => ({
	showSuccess: (...args: unknown[]) => showSuccessMock(...args),
}))

import AudioRecorderPanel from '../../../../src/components/player/AudioRecorderPanel.vue'

describe('AudioRecorderPanel.vue (fake clock)', () => {
	beforeEach(() => {
		vi.useFakeTimers()
		vi.setSystemTime(new Date(2026, 11, 14, 16, 40, 0))
		uploadSongFileMock.mockReset()
		showSuccessMock.mockReset()

		class FakeMediaRecorder {
			static isTypeSupported = vi.fn(() => true)
			state: 'inactive' | 'recording' | 'paused' = 'inactive'
			mimeType = 'audio/webm;codecs=opus'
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
				this.ondataavailable?.({ data: new Blob(['demo'], { type: this.mimeType }) })
				this.onstop?.()
			})
		}

		vi.stubGlobal('MediaRecorder', FakeMediaRecorder)
		Object.defineProperty(navigator, 'mediaDevices', {
			configurable: true,
			value: {
				getUserMedia: vi.fn(async () => ({
					getTracks: () => [{ stop: vi.fn() }],
				})),
			},
		})
		vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:take-preview')
		vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
	})

	afterEach(() => {
		vi.useRealTimers()
		vi.restoreAllMocks()
		vi.unstubAllGlobals()
	})

	it('records a rehearsal take, advances clock, previews, and saves to song', async () => {
		uploadSongFileMock.mockResolvedValue({
			data: { ocs: { data: { songs: [{ id: 9, title: 'Etude' }] } } },
		})

		const wrapper = mount(AudioRecorderPanel, {
			props: {
				libraryId: 2,
				songId: 9,
				songTitle: 'Etude',
				activeVoiceId: 4,
				activeVoiceName: 'Piano',
			},
		})

		await wrapper.get('[data-test="audio-recorder-start"]').trigger('click')
		await flushPromises()

		vi.advanceTimersByTime(2200)
		await wrapper.vm.$nextTick()
		expect(wrapper.get('[data-test="audio-recorder-clock"]').text()).toBe('0:02')

		await wrapper.get('[data-test="audio-recorder-stop"]').trigger('click')
		await flushPromises()

		expect(wrapper.find('[data-test="audio-recorder-review"]').exists()).toBe(true)
		expect(wrapper.get('[data-test="audio-recorder-preview"]').attributes('src')).toBe('blob:take-preview')

		await wrapper.get('[data-test="audio-recorder-save"]').trigger('click')
		await flushPromises()

		expect(uploadSongFileMock).toHaveBeenCalledWith(
			2,
			9,
			expect.any(File),
			{ category: 'audio', audioRole: 'practice', voiceIds: [4] },
		)
		expect(wrapper.emitted('saved')).toEqual([[{ songs: [{ id: 9, title: 'Etude' }] }]])
		expect(showSuccessMock).toHaveBeenCalledTimes(1)
	})

	it('supports pause, resume, and discard without saving', async () => {
		const wrapper = mount(AudioRecorderPanel, {
			props: {
				libraryId: 2,
				songId: 9,
				songTitle: 'Etude',
			},
		})

		await wrapper.get('[data-test="audio-recorder-start"]').trigger('click')
		await flushPromises()

		vi.advanceTimersByTime(1100)
		await wrapper.vm.$nextTick()
		expect(wrapper.get('[data-test="audio-recorder-clock"]').text()).toBe('0:01')

		await wrapper.get('[data-test="audio-recorder-pause"]').trigger('click')
		vi.advanceTimersByTime(3000)
		await wrapper.vm.$nextTick()
		expect(wrapper.get('[data-test="audio-recorder-clock"]').text()).toBe('0:01')

		await wrapper.get('[data-test="audio-recorder-resume"]').trigger('click')
		vi.advanceTimersByTime(1100)
		await wrapper.vm.$nextTick()
		expect(wrapper.get('[data-test="audio-recorder-clock"]').text()).toBe('0:02')

		await wrapper.get('[data-test="audio-recorder-stop"]').trigger('click')
		await flushPromises()
		await wrapper.get('[data-test="audio-recorder-discard"]').trigger('click')
		await flushPromises()

		expect(wrapper.find('[data-test="audio-recorder-start"]').exists()).toBe(true)
		expect(uploadSongFileMock).not.toHaveBeenCalled()
	})

	it('displays microphone permission error and unsupported browser states cleanly', async () => {
		Object.defineProperty(navigator, 'mediaDevices', {
			configurable: true,
			value: {
				getUserMedia: vi.fn(async () => {
					throw new Error('Microphone access blocked')
				}),
			},
		})

		const wrapper = mount(AudioRecorderPanel, {
			props: {
				libraryId: 2,
				songId: 9,
				songTitle: 'Etude',
			},
		})

		await wrapper.get('[data-test="audio-recorder-start"]').trigger('click')
		await flushPromises()
		expect(wrapper.get('[data-test="audio-recorder-error"]').text()).toContain('Microphone access blocked')
		wrapper.unmount()

		vi.stubGlobal('MediaRecorder', undefined)
		const unsupportedWrapper = mount(AudioRecorderPanel, {
			props: {
				libraryId: 2,
				songId: 9,
				songTitle: 'Etude',
			},
		})
		expect(unsupportedWrapper.find('[data-test="audio-recorder-unsupported"]').exists()).toBe(true)
		unsupportedWrapper.unmount()
	})
})
