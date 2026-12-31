/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import EntityRowActions from '../../../src/components/entities/EntityRowActions.vue'

const popoverStub = {
	NcPopover: { template: '<div><slot /></div>' },
}

async function clickMenuAction(wrapper: ReturnType<typeof mount>, testId: string) {
	const action = wrapper.find(`[data-test="entity-actions-menu"] [data-test="${testId}"]`)
	expect(action.exists()).toBe(true)
	const btn = action.element.tagName === 'BUTTON' ? action : action.find('button')
	await btn.trigger('click')
}

describe('EntityRowActions.vue', () => {
	it('renders Edit details + NcActions ellipsis menu for books and emits all book actions', async () => {
		const wrapper = mount(EntityRowActions, {
			props: { entityKind: 'book', singular: 'book' },
			global: { stubs: popoverStub },
		})

		await wrapper.find('[data-test="edit-book-meta-btn"]').trigger('click')
		await clickMenuAction(wrapper, 'duplicate-book-version-btn')
		await clickMenuAction(wrapper, 'convert-book-to-work-btn')
		await clickMenuAction(wrapper, 'rename-entity-btn')
		await clickMenuAction(wrapper, 'merge-entity-btn')
		await clickMenuAction(wrapper, 'delete-entity-btn')

		expect(wrapper.find('[data-test="delete-entity-btn"]').classes()).toContain('sheetmusic-destructive-action')
		expect(wrapper.emitted('edit-meta')).toHaveLength(1)
		expect(wrapper.emitted('duplicate-book')).toHaveLength(1)
		expect(wrapper.emitted('convert')).toHaveLength(1)
		expect(wrapper.emitted('rename')).toHaveLength(1)
		expect(wrapper.emitted('merge')).toHaveLength(1)
		expect(wrapper.emitted('delete')).toHaveLength(1)
	})

	it('renders Edit details + NcActions ellipsis menu for works and voices', async () => {
		const workWrapper = mount(EntityRowActions, {
			props: { entityKind: 'work', singular: 'work' },
			global: { stubs: popoverStub },
		})
		await workWrapper.find('[data-test="edit-work-meta-btn"]').trigger('click')
		await clickMenuAction(workWrapper, 'add-song-to-work-btn')
		await clickMenuAction(workWrapper, 'convert-work-to-book-btn')
		expect(workWrapper.emitted('edit-meta')).toHaveLength(1)
		expect(workWrapper.emitted('add-song-to-work')).toHaveLength(1)
		expect(workWrapper.emitted('convert')).toHaveLength(1)

		const voiceWrapper = mount(EntityRowActions, {
			props: { entityKind: 'voice', singular: 'voice' },
			global: { stubs: popoverStub },
		})
		await voiceWrapper.find('[data-test="edit-voice-variant-btn"]').trigger('click')
		await clickMenuAction(voiceWrapper, 'rename-entity-btn')
		await clickMenuAction(voiceWrapper, 'merge-entity-btn')
		await clickMenuAction(voiceWrapper, 'delete-entity-btn')
		expect(voiceWrapper.find('[data-test="convert-book-to-work-btn"]').exists()).toBe(false)
		expect(voiceWrapper.emitted('edit-meta')).toHaveLength(1)
		expect(voiceWrapper.emitted('rename')).toHaveLength(1)
		expect(voiceWrapper.emitted('merge')).toHaveLength(1)
		expect(voiceWrapper.emitted('delete')).toHaveLength(1)
	})

	it('renders inline Rename, Merge, Delete buttons for simple entities and Save/Cancel when editing', async () => {
		const defaultWrapper = mount(EntityRowActions, {
			props: { entityKind: 'default', singular: 'composer' },
		})
		expect(defaultWrapper.find('[data-test="entity-actions-menu"]').exists()).toBe(false)
		await defaultWrapper.find('button[aria-label="Rename composer"]').trigger('click')
		await defaultWrapper.find('button[aria-label="Merge composer"]').trigger('click')
		await defaultWrapper.find('button[aria-label="Delete composer"]').trigger('click')
		expect(defaultWrapper.emitted('rename')).toHaveLength(1)
		expect(defaultWrapper.emitted('merge')).toHaveLength(1)
		expect(defaultWrapper.emitted('delete')).toHaveLength(1)

		const editWrapper = mount(EntityRowActions, {
			props: { entityKind: 'book', singular: 'book', isEditing: true, canSaveEdit: true },
		})
		await editWrapper.find('button[aria-label="Save book"]').trigger('click')
		await editWrapper.find('button[aria-label="Cancel"]').trigger('click')
		expect(editWrapper.emitted('save-edit')).toHaveLength(1)
		expect(editWrapper.emitted('cancel-edit')).toHaveLength(1)
	})
})
