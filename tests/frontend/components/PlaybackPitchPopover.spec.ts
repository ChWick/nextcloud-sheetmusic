import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import PlaybackPitchPopover from '../../../src/components/player/PlaybackPitchPopover.vue'
import { setKeyNotation } from '../../../src/utils/musical-key'

enableAutoUnmount(afterEach)

describe('PlaybackPitchPopover.vue', () => {
	beforeEach(() => {
		setKeyNotation('english')
	})

	it('displays live transposed key in trigger and popover banner and respects notation changes', async () => {
		const wrapper = mount(PlaybackPitchPopover, {
			attachTo: document.body,
			props: {
				open: true,
				pitchSemitones: 2,
				songKey: { id: 1, name: 'Eb', accidentals: -3, mode: 'major' },
			},
		})

		// Trigger button shows semitones + transposed target key
		expect(wrapper.find('[data-test="playback-pitch-btn"]').text()).toBe('+2 st · F')

		// Teleported popover shows full transposed banner
		const banner = document.body.querySelector('[data-test="playback-transposed-key"]')
		expect(banner?.textContent?.trim()).toBe('Playing in F (from E♭)')

		// German notation updates both trigger and banner live
		setKeyNotation('german')
		await wrapper.vm.$nextTick()
		expect(wrapper.find('[data-test="playback-pitch-btn"]').text()).toBe('+2 st · F-Dur')
		expect(banner?.textContent?.trim()).toBe('Playing in F-Dur (from Es-Dur)')

		// Stepper & reset controls emit expected semitones
		document.body.querySelector<HTMLButtonElement>('[data-test="playback-pitch-up"]')!.click()
		document.body.querySelector<HTMLButtonElement>('[data-test="playback-pitch-down"]')!.click()
		document.body.querySelector<HTMLButtonElement>('[data-test="playback-pitch-reset"]')!.click()
		await wrapper.vm.$nextTick()

		expect(wrapper.emitted('update:pitchSemitones')).toEqual([[3], [1], [0]])
	})

	it('hides transposed key banner when pitch shift is 0 or song has no key', () => {
		const wrapper = mount(PlaybackPitchPopover, {
			attachTo: document.body,
			props: {
				open: true,
				pitchSemitones: 0,
				songKey: { id: 1, name: 'Eb', accidentals: -3, mode: 'major' },
			},
		})

		expect(wrapper.find('[data-test="playback-pitch-btn"]').text()).toBe('0 st')
		expect(document.body.querySelector('[data-test="playback-transposed-key"]')).toBeNull()
	})
})
