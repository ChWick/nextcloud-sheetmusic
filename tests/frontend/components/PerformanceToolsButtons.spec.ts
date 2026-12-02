import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import PerformanceToolsButtons from '../../../src/components/setlists/PerformanceToolsButtons.vue'

describe('PerformanceToolsButtons', () => {
	const baseProps = {
		bpm: 120,
		timeSignature: { beats: 4, unit: 4, label: '4/4' },
		isMetronomeRunning: true,
		currentBeat: 0,
		accentFirstBeat: true,
		soundEnabled: true,
		visualFlashEnabled: true,
		activePitchClass: 9,
		activeNoteLabel: 'A4',
		activeFrequency: 440,
		octave: 4 as const,
		a4Hz: 440,
		waveform: 'triangle' as const,
	}

	it('displays active BPM badge, opens Pitch Pipe and Tuner floating dialogs simultaneously, and closes via closeOpenPopover', async () => {
		vi.useFakeTimers()
		const wrapper = mount(PerformanceToolsButtons, {
			props: baseProps,
			attachTo: document.body,
		})

		const metBtn = wrapper.get('[data-test="performance-metronome-button"]')
		expect(metBtn.text()).toContain('120')

		await metBtn.trigger('click')
		expect(document.body.querySelector('[data-test="metronome-panel"]')).not.toBeNull()
		expect(wrapper.emitted('update:anyOpen')?.at(-1)).toEqual([true])

		// Open both Pitch Pipe and Tuner floating dialogs simultaneously
		wrapper.vm.openPitchPipe()
		wrapper.vm.openTuner()
		vi.runAllTimers()
		await wrapper.vm.$nextTick()

		expect(document.body.querySelector('[data-test="performance-pitch-pipe-popover"]')).not.toBeNull()
		expect(document.body.querySelector('[data-test="performance-tuner-popover"]')).not.toBeNull()

		// closeOpenPopover closes all open popovers/dialogs and returns true
		expect(wrapper.vm.closeOpenPopover()).toBe(true)
		await wrapper.vm.$nextTick()
		expect(document.body.querySelector('[data-test="performance-pitch-pipe-popover"]')).toBeNull()
		expect(document.body.querySelector('[data-test="performance-tuner-popover"]')).toBeNull()
		expect(document.body.querySelector('[data-test="metronome-panel"]')).toBeNull()
		expect(wrapper.vm.closeOpenPopover()).toBe(false)

		wrapper.unmount()
		vi.useRealTimers()
	})
})
