import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ViewHeader from '../../../src/components/ViewHeader.vue'

describe('ViewHeader.vue', () => {
	it('renders the public-domain search/import action in the + menu and emits import-public-domain', async () => {
		const wrapper = mount(ViewHeader, {
			props: {
				title: 'Songs',
				createLabel: 'New song',
				importLabel: 'Import',
				importNextcloudLabel: 'Import from Nextcloud',
				importPublicDomainLabel: 'Search IMSLP / Mutopia',
			},
			global: {
				stubs: {
					NcPopover: { template: '<div><slot name="trigger" /><slot /></div>' },
				},
			},
		})

		const btn = wrapper.find('[data-test="view-header-import-public-domain"] button')
		expect(btn.exists()).toBe(true)
		expect(wrapper.text()).toContain('Search IMSLP / Mutopia')

		await btn.trigger('click')
		expect(wrapper.emitted('import-public-domain')).toHaveLength(1)
	})

	it('hides the public-domain action when importPublicDomainLabel is unset', () => {
		const wrapper = mount(ViewHeader, {
			props: {
				title: 'Songs',
				createLabel: 'New song',
			},
			global: {
				stubs: {
					NcPopover: { template: '<div><slot name="trigger" /><slot /></div>' },
				},
			},
		})

		expect(wrapper.find('[data-test="view-header-import-public-domain"]').exists()).toBe(false)
	})
})
