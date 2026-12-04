import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import ScoreTacetPage from '../../../src/components/player/ScoreTacetPage.vue'
import { isVoiceTacetForSong } from '../../../src/composables/useActiveVoicePreference'

vi.mock('@nextcloud/l10n', () => ({
	translate: (_app: string, text: string, vars?: Record<string, any>) => {
		if (!vars) return text
		let res = text
		for (const [k, v] of Object.entries(vars)) {
			res = res.replace(`{${k}}`, String(v))
		}
		return res
	},
	getLanguage: () => 'en',
	isRTL: () => false,
}))

describe('isVoiceTacetForSong', () => {
	it('returns true when active voice is missing and song only has other voice-specific parts', () => {
		const song = {
			files: [
				{ id: 1, path: '/v1.pdf', category: 'score' as const, voiceIds: [1] },
				{ id: 2, path: '/cello.pdf', category: 'score' as const, voiceIds: [3] },
			],
		}
		expect(isVoiceTacetForSong(song, 2)).toBe(true) // Violin 2 is tacet
		expect(isVoiceTacetForSong(song, 1)).toBe(false) // Violin 1 plays
		expect(isVoiceTacetForSong(song, null)).toBe(false) // All / Full Score
	})

	it('returns false when song has a global (all-voices) score', () => {
		const song = {
			files: [
				{ id: 1, path: '/full.pdf', category: 'score' as const, voiceIds: [] },
				{ id: 2, path: '/v1.pdf', category: 'score' as const, voiceIds: [1] },
			],
		}
		expect(isVoiceTacetForSong(song, 2)).toBe(false)
	})
})

describe('ScoreTacetPage.vue', () => {
	it('renders TACET with voice name and emits showFallback on click', async () => {
		const wrapper = mount(ScoreTacetPage, {
			props: {
				songTitle: 'Symphony No. 5',
				voiceName: 'Violin 2',
				scoreColorMode: 'dark',
			},
			global: {
				stubs: {
					NcButton: {
						emits: ['click'],
						template: '<button @click="$emit(\'click\', $event)"><slot /></button>',
					},
				},
			},
		})

		expect(wrapper.text()).toContain('TACET')
		expect(wrapper.text()).toContain('Symphony No. 5')
		expect(wrapper.text()).toContain('Violin 2 is tacet in this piece.')

		await wrapper.find('[data-test="tacet-show-fallback-btn"]').trigger('click')
		expect(wrapper.emitted('showFallback')).toHaveLength(1)
	})
})
