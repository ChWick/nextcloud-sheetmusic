import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import PlaybackPitchPopover from '../../../../src/components/player/PlaybackPitchPopover.vue'

describe('PlaybackPitchPopover.vue', () => {
	it('displays formatted semitone label and emits updates from stepper, presets, reset, and slider', async () => {
		const wrapper = mount(PlaybackPitchPopover, {
			props: { open: true, pitchSemitones: 2 },
			attachTo: document.body,
		})

		expect(wrapper.get('[data-test="playback-pitch-btn"]').text()).toBe('+2 st')

		const popover = document.body.querySelector('[data-test="playback-pitch-popover"]') as HTMLElement
		expect(popover).not.toBeNull()

		;(popover.querySelector('[data-test="playback-pitch-down"]') as HTMLButtonElement).click()
		;(popover.querySelector('[data-test="playback-pitch-up"]') as HTMLButtonElement).click()
		;(popover.querySelector('[data-test="playback-pitch-reset"]') as HTMLButtonElement).click()
		;(popover.querySelector('[data-test="playback-pitch-preset--3"]') as HTMLButtonElement).click()

		const slider = popover.querySelector('[data-test="playback-pitch-slider"]') as HTMLInputElement
		slider.value = '5'
		slider.dispatchEvent(new Event('input'))
		await wrapper.vm.$nextTick()

		expect(wrapper.emitted('update:pitchSemitones')).toEqual([
			[1],
			[3],
			[0],
			[-3],
			[5],
		])

		wrapper.unmount()
	})

	it('disables step buttons at -12 and +12 semitone limits', async () => {
		const wrapper = mount(PlaybackPitchPopover, {
			props: { open: true, pitchSemitones: -12 },
			attachTo: document.body,
		})

		const popover = document.body.querySelector('[data-test="playback-pitch-popover"]') as HTMLElement
		expect((popover.querySelector('[data-test="playback-pitch-down"]') as HTMLButtonElement).disabled).toBe(true)
		expect((popover.querySelector('[data-test="playback-pitch-up"]') as HTMLButtonElement).disabled).toBe(false)

		await wrapper.setProps({ pitchSemitones: 12 })
		expect((popover.querySelector('[data-test="playback-pitch-down"]') as HTMLButtonElement).disabled).toBe(false)
		expect((popover.querySelector('[data-test="playback-pitch-up"]') as HTMLButtonElement).disabled).toBe(true)

		wrapper.unmount()
	})
})
