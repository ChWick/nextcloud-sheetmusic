import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ScorePlayerEmptyCard from '../../../../src/components/player/ScorePlayerEmptyCard.vue'

describe('ScorePlayerEmptyCard.vue', () => {
	it('renders song title, optional metadata pills, and empty hint', () => {
		const wrapper = mount(ScorePlayerEmptyCard, {
			props: {
				songTitle: 'Air on the G String',
				keyLabel: 'D Major',
				tempo: 72,
				signatureName: '4/4',
			},
		})

		expect(wrapper.find('[data-test="player-empty-score-card"]').exists()).toBe(true)
		expect(wrapper.text()).toContain('Air on the G String')
		expect(wrapper.text()).toContain('Key: D Major')
		expect(wrapper.text()).toContain('72 BPM')
		expect(wrapper.text()).toContain('4/4')
		expect(wrapper.text()).toContain('No visual score file attached to this song.')
	})

	it('omits optional metadata pills when null', () => {
		const wrapper = mount(ScorePlayerEmptyCard, {
			props: {
				songTitle: 'Untitled Piece',
			},
		})

		expect(wrapper.text()).toContain('Untitled Piece')
		expect(wrapper.text()).not.toContain('BPM')
	})
})
