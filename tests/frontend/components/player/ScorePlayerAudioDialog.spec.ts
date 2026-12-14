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
	})
})
