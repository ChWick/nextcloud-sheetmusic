import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ScorePlayerStageOverlays from '../../../../src/components/player/ScorePlayerStageOverlays.vue'

describe('ScorePlayerStageOverlays.vue', () => {
	const baseProps = {
		showMetronomePulse: false,
		metronomeBeatIndices: [0, 1, 2, 3],
		metronomeAccentFirstBeat: true,
		metronomeCurrentBeat: 0,
		isHudVisible: false,
		isConcertMode: false,
		autoScrollActive: false,
		autoScrollPaused: false,
		autoScrollRunning: false,
		autoScrollCountdown: 0,
		showSupplementalEdgeButton: false,
	}

	it('renders metronome visual pulse dots when enabled', () => {
		const wrapper = mount(ScorePlayerStageOverlays, {
			props: {
				...baseProps,
				showMetronomePulse: true,
			},
		})

		const pulse = wrapper.find('[data-test="performance-metronome-pulse"]')
		expect(pulse.exists()).toBe(true)
		expect(pulse.findAll('span')).toHaveLength(4)
	})

	it('renders auto-scroll pill when HUD is hidden and emits toggle-autoscroll on click', async () => {
		const wrapper = mount(ScorePlayerStageOverlays, {
			props: {
				...baseProps,
				autoScrollActive: true,
				autoScrollRunning: true,
				isHudVisible: false,
			},
		})

		const pill = wrapper.find('[data-test="performance-autoscroll-pill"]')
		expect(pill.exists()).toBe(true)
		expect(pill.text()).toContain('Auto-scrolling')

		await pill.trigger('click')
		expect(wrapper.emitted('toggle-autoscroll')).toHaveLength(1)
	})

	it('renders supplemental edge button when HUD is visible outside concert mode', async () => {
		const wrapper = mount(ScorePlayerStageOverlays, {
			props: {
				...baseProps,
				isHudVisible: true,
				isConcertMode: false,
				showSupplementalEdgeButton: true,
			},
		})

		const edgeBtn = wrapper.find('button[aria-label="Open setlist notes"]')
		expect(edgeBtn.exists()).toBe(true)

		await edgeBtn.trigger('mouseenter')
		await edgeBtn.trigger('click')
		await edgeBtn.trigger('mouseleave')

		expect(wrapper.emitted('pause-auto-hide')).toHaveLength(1)
		expect(wrapper.emitted('open-supplemental')).toHaveLength(1)
		expect(wrapper.emitted('resume-auto-hide')).toHaveLength(1)
	})
})
