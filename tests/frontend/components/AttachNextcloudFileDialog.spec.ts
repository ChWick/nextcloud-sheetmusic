import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import AttachNextcloudFileDialog from '../../../src/components/song-editor/AttachNextcloudFileDialog.vue'

describe('AttachNextcloudFileDialog (real @nextcloud/vue mount)', () => {
	const mountOpts = {
		global: {
			stubs: { teleport: true },
		},
	}

	it('does not render dialog content when open is false', () => {
		const wrapper = mount(AttachNextcloudFileDialog, {
			props: {
				open: false,
				filename: 'Test.pdf',
				action: 'copy',
			},
			...mountOpts,
		})

		expect(wrapper.find('dialog, [role="dialog"]').exists()).toBe(false)
		expect(wrapper.text()).toBe('')
	})

	it('renders filename and real NcCheckboxRadioSwitch radio options when open is true', () => {
		const wrapper = mount(AttachNextcloudFileDialog, {
			props: {
				open: true,
				filename: 'Test.pdf',
				action: 'copy',
			},
			...mountOpts,
		})

		expect(wrapper.text()).toContain('Attach Test.pdf to this song?')
		const radios = wrapper.findAll('input[type="radio"]')
		expect(radios).toHaveLength(2)
		expect((radios[0].element as HTMLInputElement).checked).toBe(true)
	})

	it('emits update:action when switching NcCheckboxRadioSwitch radio option', async () => {
		const wrapper = mount(AttachNextcloudFileDialog, {
			props: {
				open: true,
				filename: 'Test.pdf',
				action: 'copy',
			},
			...mountOpts,
		})

		const radios = wrapper.findAll('input[type="radio"]')
		await radios[1].setValue(true)

		expect(wrapper.emitted('update:action')).toBeTruthy()
		expect(wrapper.emitted('update:action')![0]).toEqual(['move'])
	})

	it('emits confirm on primary button click and cancel/update:open on Cancel button click', async () => {
		const wrapper = mount(AttachNextcloudFileDialog, {
			props: {
				open: true,
				filename: 'Test.pdf',
				action: 'copy',
			},
			...mountOpts,
		})

		const confirmBtn = wrapper.findAll('button').find((btn) => btn.text().includes('Attach File'))
		expect(confirmBtn).toBeDefined()
		await confirmBtn!.trigger('click')
		expect(wrapper.emitted('confirm')).toHaveLength(1)

		const cancelBtn = wrapper.findAll('button').find((btn) => btn.text().includes('Cancel'))
		expect(cancelBtn).toBeDefined()
		await cancelBtn!.trigger('click')
		expect(wrapper.emitted('update:open')?.[0]).toEqual([false])
		expect(wrapper.emitted('cancel')).toHaveLength(1)
	})
})
