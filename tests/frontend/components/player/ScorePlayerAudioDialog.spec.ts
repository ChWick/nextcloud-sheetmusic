import { ref } from 'vue'
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import ScorePlayerAudioDialog from '../../../../src/components/player/ScorePlayerAudioDialog.vue'

describe('ScorePlayerAudioDialog.vue', () => {
	it('renders floating dialog when open and forwards close event', () => {
		const playback = {
			hasPlayback: ref(true),
			isLoading: ref(false),
			isPlaying: ref(false),
			currentTime: ref(0),
			duration: ref(120),
			playbackRate: ref(1),
			pitchSemitones: ref(0),
			bpm: ref(120),
			stereoBalance: ref(0),
			loopA: ref(null),
			loopB: ref(null),
			loopEnabled: ref(false),
			playAlongMuteMyVoice: ref(false),
			availableSources: ref([]),
			selectedSourceKey: ref(''),
			activeEngineKind: ref('none'),
			channels: ref([]),
			togglePlay: vi.fn(),
			stop: vi.fn(),
			seek: vi.fn(),
			setPlaybackRate: vi.fn(),
			setPitchSemitones: vi.fn(),
			setStereoBalance: vi.fn(),
			markLoopA: vi.fn(),
			markLoopB: vi.fn(),
			clearLoop: vi.fn(),
			toggleLoop: vi.fn(),
			selectSource: vi.fn(),
			setChannelVolume: vi.fn(),
			toggleChannelMute: vi.fn(),
			toggleChannelSolo: vi.fn(),
			togglePlayAlongMuteMyVoice: vi.fn(),
		} as any

		const wrapper = mount(ScorePlayerAudioDialog, {
			props: {
				open: true,
				playback,
				activeVoiceId: null,
				activeVoiceName: null,
				voices: [],
				canWrite: true,
			},
			global: {
				stubs: {
					teleport: true,
				},
			},
		})

		expect(wrapper.find('[data-test="performance-audio-player-dialog"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="audio-dialog-selected-source"]').exists()).toBe(false)
	})

	it('displays the currently selected audio source filename in the title bar and updates on switch', async () => {
		const availableSources = ref([
			{ key: '10', label: 'Take 1.webm', kind: 'audio' as const },
			{ key: '11', label: 'Take 2.mp3 [Alto]', kind: 'audio' as const },
		])
		const selectedSourceKey = ref('10')
		const playback = {
			hasPlayback: ref(true),
			isLoading: ref(false),
			isPlaying: ref(false),
			currentTime: ref(0),
			duration: ref(60),
			playbackRate: ref(1),
			pitchSemitones: ref(0),
			bpm: ref(null),
			stereoBalance: ref(0),
			loopA: ref(null),
			loopB: ref(null),
			loopEnabled: ref(false),
			playAlongMuteMyVoice: ref(false),
			availableSources,
			selectedSourceKey,
			activeEngineKind: ref('audio'),
			channels: ref([]),
			togglePlay: vi.fn(),
			stop: vi.fn(),
			seek: vi.fn(),
			setPlaybackRate: vi.fn(),
			setPitchSemitones: vi.fn(),
			setStereoBalance: vi.fn(),
			markLoopA: vi.fn(),
			markLoopB: vi.fn(),
			clearLoop: vi.fn(),
			toggleLoop: vi.fn(),
			selectSource: vi.fn(),
			setChannelVolume: vi.fn(),
			toggleChannelMute: vi.fn(),
			toggleChannelSolo: vi.fn(),
			togglePlayAlongMuteMyVoice: vi.fn(),
		} as any

		const wrapper = mount(ScorePlayerAudioDialog, {
			props: {
				open: true,
				playback,
				activeVoiceId: null,
				activeVoiceName: null,
				voices: [],
				canWrite: true,
			},
			global: {
				stubs: {
					teleport: true,
				},
			},
		})

		const badge = wrapper.find('[data-test="audio-dialog-selected-source"]')
		expect(badge.exists()).toBe(true)
		expect(badge.text()).toContain('Take 1.webm')
		expect(badge.attributes('title')).toBe('Take 1.webm')

		selectedSourceKey.value = '11'
		await wrapper.vm.$nextTick()
		expect(wrapper.find('[data-test="audio-dialog-selected-source"]').text()).toContain('Take 2.mp3 [Alto]')
	})
})
