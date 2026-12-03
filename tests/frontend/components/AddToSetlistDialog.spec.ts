import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import AddToSetlistDialog from '../../../src/components/setlists/AddToSetlistDialog.vue'

vi.mock('../../../src/api/setlists', () => ({
	fetchSetlists: vi.fn().mockResolvedValue([
		{ id: 2, name: 'Winter Concert' },
		{ id: 1, name: 'Autumn Rehearsal' },
	]),
	createSetlist: vi.fn().mockResolvedValue({ id: 3, name: 'Spring Gala' }),
	addSetlistItem: vi.fn().mockResolvedValue({ id: 99, songId: 42, bookmarkId: 7 }),
}))

describe('AddToSetlistDialog', () => {
	it('loads setlists sorted alphabetically and adds song + optional bookmark to selected setlist', async () => {
		const { addSetlistItem } = await import('../../../src/api/setlists')
		const wrapper = mount(AddToSetlistDialog, {
			props: {
				open: false,
				libraryId: 5,
				song: { id: 42, title: 'Symphony No. 5' } as any,
				bookmark: { id: 7, name: 'II. Andante', pageNum: 4 } as any,
			},
			global: {
				stubs: {
					NcDialog: {
						name: 'NcDialog',
						template: '<div><slot /><slot name="actions" /></div>',
					},
				},
			},
		})

		await wrapper.setProps({ open: true })
		await vi.waitFor(() => {
			expect(wrapper.findComponent({ name: 'NcSelect' }).exists()).toBe(true)
		})

		const select = wrapper.findComponent({ name: 'NcSelect' })
		const options = select.props('options') as Array<{ id: number; name: string }>
		expect(options.map((o) => o.name)).toEqual(['Autumn Rehearsal', 'Winter Concert'])

		await select.vm.$emit('update:modelValue', options[0])
		await wrapper.get('[data-test="setlist-picker-confirm"]').trigger('click')

		expect(addSetlistItem).toHaveBeenCalledWith(5, 1, 42, 7)
		expect(wrapper.emitted('close')).toHaveLength(1)
	})
})
