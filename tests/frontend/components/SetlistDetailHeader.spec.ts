/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import SetlistDetailHeader from '../../../src/components/setlists/SetlistDetailHeader.vue'

describe('SetlistDetailHeader.vue', () => {
	it('renders item count, optional duration, and emits play and add-item', async () => {
		const wrapper = mount(SetlistDetailHeader, {
			props: {
				itemCount: 4,
				totalDurationFormatted: '18:30',
				canWrite: true,
			},
		})

		expect(wrapper.text()).toContain('4 items')
		expect(wrapper.text()).toContain('18:30')

		const playBtn = wrapper.find('button[aria-label="Play Setlist"]')
		const addBtn = wrapper.find('button[aria-label="Add Song / Bookmark"]')
		expect(playBtn.exists()).toBe(true)
		expect(addBtn.exists()).toBe(true)

		await playBtn.trigger('click')
		await addBtn.trigger('click')
		expect(wrapper.emitted('play')).toHaveLength(1)
		expect(wrapper.emitted('add-item')).toHaveLength(1)
	})

	it('hides Play button when itemCount is 0 and hides Add button when canWrite is false', () => {
		const wrapper = mount(SetlistDetailHeader, {
			props: {
				name: 'Empty Setlist',
				itemCount: 0,
				canWrite: false,
			},
		})

		expect(wrapper.find('button[aria-label="Play Setlist"]').exists()).toBe(false)
		expect(wrapper.find('button[aria-label="Add Song / Bookmark"]').exists()).toBe(false)
	})

	it('renders offline action in more-actions menu when offlineSupported is true and emits toggle-offline', async () => {
		const wrapper = mount(SetlistDetailHeader, {
			props: {
				itemCount: 2,
				offlineSupported: true,
				isOffline: false,
				isSyncingOffline: false,
			},
			global: {
				stubs: {
					NcPopover: {
						template: '<div><slot /></div>',
					},
				},
			},
		})

		const offlineAction = wrapper.find('[data-test="setlist-toggle-offline-btn"]')
		expect(offlineAction.exists()).toBe(true)
		const offlineBtn = offlineAction.element.tagName === 'BUTTON'
			? offlineAction
			: offlineAction.find('button')
		await offlineBtn.trigger('click')
		expect(wrapper.emitted('toggle-offline')).toHaveLength(1)
	})

	it('exposes all export options in the unified Export menu and emits corresponding events', async () => {
		const wrapper = mount(SetlistDetailHeader, {
			props: {
				itemCount: 3,
				canWrite: true,
			},
			global: {
				stubs: {
					NcPopover: {
						template: '<div><slot /></div>',
					},
				},
			},
		})

		expect(wrapper.find('[data-test="setlist-export-menu"]').exists()).toBe(true)

		const clickAction = async (testId: string) => {
			const el = wrapper.find(`[data-test="${testId}"]`)
			expect(el.exists()).toBe(true)
			const btn = el.element.tagName === 'BUTTON' ? el : el.find('button')
			await btn.trigger('click')
		}

		await clickAction('setlist-export-booklet-btn')
		await clickAction('setlist-export-pdf-btn')
		await clickAction('setlist-export-xlsx-btn')
		await clickAction('setlist-export-csv-btn')

		expect(wrapper.emitted('export-booklet')).toHaveLength(1)
		expect(wrapper.emitted('export-pdf')).toHaveLength(1)
		expect(wrapper.emitted('export-spreadsheet')).toEqual([['xlsx'], ['csv']])
	})

	it('emits toggle-draft and sync-offline-now from the More actions menu and hides Export when empty', async () => {
		const wrapper = mount(SetlistDetailHeader, {
			props: {
				itemCount: 0,
				canWrite: true,
				offlineSupported: true,
				isOffline: true,
			},
			global: {
				stubs: {
					NcPopover: {
						template: '<div><slot /></div>',
					},
				},
			},
		})

		expect(wrapper.find('[data-test="setlist-export-menu"]').exists()).toBe(false)

		const draftEl = wrapper.find('[data-test="setlist-toggle-draft-btn"]')
		await (draftEl.element.tagName === 'BUTTON' ? draftEl : draftEl.find('button')).trigger('click')
		expect(wrapper.emitted('toggle-draft')).toHaveLength(1)

		const syncEl = wrapper.find('[data-test="sync-offline-now-btn"]')
		await (syncEl.element.tagName === 'BUTTON' ? syncEl : syncEl.find('button')).trigger('click')
		expect(wrapper.emitted('sync-offline-now')).toHaveLength(1)
	})
})
