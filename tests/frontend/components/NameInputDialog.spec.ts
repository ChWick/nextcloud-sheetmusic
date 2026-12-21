/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import NameInputDialog from '../../../src/components/NameInputDialog.vue'

describe('NameInputDialog.vue (real @nextcloud/vue mount)', () => {
	const mountOpts = {
		global: {
			stubs: { teleport: true },
		},
	}

	it('does not render when closed and renders real NcDialog + NcTextField when open', async () => {
		const wrapper = mount(NameInputDialog, {
			props: {
				open: false,
				title: 'New composer',
				prompt: 'Enter a name:',
				submitLabel: 'Create composer',
				placeholder: 'e.g. Bach',
				fieldLabel: 'Composer name',
				name: '',
				isSubmitting: false,
				error: '',
			},
			...mountOpts,
		})
		expect(wrapper.text()).toBe('')

		await wrapper.setProps({ open: true, name: 'Mozart' })
		expect(wrapper.text()).toContain('New composer')
		expect(wrapper.text()).toContain('Enter a name:')
		expect(wrapper.text()).toContain('Create composer')

		const input = wrapper.find('input')
		expect(input.exists()).toBe(true)
		expect(input.attributes('placeholder')).toBe('e.g. Bach')
		expect((input.element as HTMLInputElement).value).toBe('Mozart')

		await input.setValue('Haydn')
		expect(wrapper.emitted('update:name')?.[0]).toEqual(['Haydn'])
	})

	it('emits submit when valid and blocks submit when blank or submitting', async () => {
		const wrapper = mount(NameInputDialog, {
			props: {
				open: true,
				title: 'Rename setlist',
				prompt: 'Enter a new name:',
				submitLabel: 'Save',
				fieldLabel: 'Setlist name',
				name: '   ',
				isSubmitting: false,
				error: '',
			},
			...mountOpts,
		})

		const findSaveBtn = () => wrapper.findAll('button').find((b) => b.text().trim() === 'Save')!
		expect(findSaveBtn().attributes('disabled')).toBeDefined()

		await wrapper.setProps({ name: 'Updated Gig' })
		await findSaveBtn().trigger('click')
		expect(wrapper.emitted('submit')).toHaveLength(1)

		await wrapper.setProps({ isSubmitting: true })
		await findSaveBtn().trigger('click')
		expect(wrapper.emitted('submit')).toHaveLength(1)
	})

	it('renders error alert and emits close on Cancel button', async () => {
		const wrapper = mount(NameInputDialog, {
			props: {
				open: true,
				title: 'New setlist',
				prompt: 'Enter a name:',
				submitLabel: 'Create',
				fieldLabel: 'Setlist name',
				name: 'Test',
				isSubmitting: false,
				error: 'Name already exists',
			},
			...mountOpts,
		})

		expect(wrapper.find('[role="alert"]').text()).toBe('Name already exists')
		const cancelBtn = wrapper.findAll('button').find((b) => b.text().trim() === 'Cancel')!
		await cancelBtn.trigger('click')
		expect(wrapper.emitted('close')).toHaveLength(1)

		// Real @nextcloud/vue v9 NcDialog emits `closing` on Escape / close button
		const ncDialog = wrapper.findComponent({ name: 'NcDialog' })
		ncDialog.vm.$emit('closing')
		expect(wrapper.emitted('close')).toHaveLength(2)
	})
})
