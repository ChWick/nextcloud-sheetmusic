import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AddToSetlistDialog from '../../../src/components/setlists/AddToSetlistDialog.vue'
import { addSetlistItem, fetchSetlists } from '../../../src/api/setlists'

vi.mock('@nextcloud/l10n', () => ({
	translate: (_app: string, text: string) => text,
	getLanguage: () => 'en',
	isRTL: () => false,
}))
vi.mock('@nextcloud/dialogs', () => ({
	showError: vi.fn(),
	showSuccess: vi.fn(),
}))
vi.mock('../../../src/api/setlists', () => ({
	fetchSetlists: vi.fn(),
	addSetlistItem: vi.fn(),
	createSetlist: vi.fn(),
}))

describe('AddToSetlistDialog.vue', () => {
	beforeEach(() => {
		vi.clearAllMocks()
	})

	it('loads setlists and adds a song to the selected setlist', async () => {
		vi.mocked(fetchSetlists).mockResolvedValue([
			{ id: 10, name: 'Concert Gig', itemCount: 2 },
			{ id: 20, name: 'Rehearsal', itemCount: 0 },
		])
		vi.mocked(addSetlistItem).mockResolvedValue({
			id: 1,
			setlistId: 10,
			songId: 42,
			songTitle: 'Test Sonata',
			position: 2,
		} as any)

		const wrapper = mount(AddToSetlistDialog, {
			props: {
				open: false,
				libraryId: 1,
				song: { id: 42, title: 'Test Sonata' } as any,
			},
			global: {
				stubs: {
					NcDialog: {
						template: '<div data-test="stub-dialog"><slot /><slot name="actions" /></div>',
					},
					NcButton: {
						props: ['disabled'],
						emits: ['click'],
						template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
					},
					NcSelect: {
						props: ['modelValue', 'options'],
						emits: ['update:modelValue'],
						template: '<button data-test="stub-select-first" @click="$emit(\'update:modelValue\', options?.[0])">{{ options?.map(o => o.name).join(",") }}</button>',
					},
					NcTextField: true,
					NcLoadingIcon: true,
				},
			},
		})

		await wrapper.setProps({ open: true })
		await flushPromises()
		expect(fetchSetlists).toHaveBeenCalledWith(1)
		expect(wrapper.text()).toContain('Concert Gig')
		expect(wrapper.text()).toContain('Rehearsal')

		await wrapper.find('[data-test="setlist-picker-select"]').trigger('click')
		await wrapper.vm.$nextTick()

		const addBtn = wrapper.findAll('button').find((b) => b.text().includes('Add to setlist'))
		expect(addBtn).toBeDefined()
		await addBtn!.trigger('click')
		await flushPromises()

		expect(addSetlistItem).toHaveBeenCalledWith(1, 10, 42, null)
		expect(wrapper.emitted('added')).toHaveLength(1)
		expect(wrapper.emitted('close')).toHaveLength(1)
	})
})
