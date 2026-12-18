import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import PlaybackPageSyncPopover from '../../../../src/components/player/PlaybackPageSyncPopover.vue'

describe('PlaybackPageSyncPopover.vue', () => {
	it('hides write actions when canWrite is false while keeping toggle and cue seek usable', async () => {
		const wrapper = mount(PlaybackPageSyncPopover, {
			props: {
				open: true,
				enabled: true,
				recording: false,
				cues: [{ time: 18, page: 2 }],
				currentPage: 1,
				currentTime: 5,
				canWrite: false,
			},
			attachTo: document.body,
		})

		expect(wrapper.get('[data-test="playback-page-sync-btn"]').text()).toContain('Sync (1)')

		const popover = document.body.querySelector('[data-test="playback-page-sync-popover"]') as HTMLElement
		expect(popover.querySelector('[data-test="playback-page-sync-toggle"]')).not.toBeNull()
		expect(popover.querySelector('[data-test="playback-page-sync-record"]')).toBeNull()
		expect(popover.querySelector('[data-test="playback-page-sync-mark"]')).toBeNull()
		expect(popover.querySelector('[data-test="playback-page-sync-remove-0"]')).toBeNull()
		expect(popover.querySelector('[data-test="playback-page-sync-clear"]')).toBeNull()

		;(popover.querySelector('[data-test="playback-page-sync-cue-0"]') as HTMLButtonElement).click()
		await wrapper.vm.$nextTick()
		expect(wrapper.emitted('seek')).toEqual([[18]])

		wrapper.unmount()
	})

	it('shows recording indicator and empty-state hint when no cues exist', () => {
		const wrapper = mount(PlaybackPageSyncPopover, {
			props: {
				open: true,
				enabled: true,
				recording: true,
				cues: [],
				currentPage: 1,
				currentTime: 0,
				canWrite: true,
			},
			attachTo: document.body,
		})

		expect(wrapper.get('[data-test="playback-page-sync-btn"]').text()).toContain('Rec')
		const popover = document.body.querySelector('[data-test="playback-page-sync-popover"]') as HTMLElement
		expect(popover.querySelector('[data-test="playback-page-sync-cue-list"]')).toBeNull()
		expect(popover.textContent).toContain('No page-turn cues yet')

		wrapper.unmount()
	})
})
