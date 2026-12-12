import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import SublibraryModal from '../../../../src/components/sublibraries/SublibraryModal.vue'

vi.mock('@nextcloud/l10n', async (importOriginal) => {
	const actual = await importOriginal<typeof import('@nextcloud/l10n')>()
	return {
		...actual,
		translate: vi.fn((_app: string, text: string) => text),
	}
})

const mountOptions = {
	global: {
		stubs: {
			teleport: true,
		},
	},
}

describe('SublibraryModal.vue', () => {
	const defaultProps = {
		isOpen: true,
		sublibrary: null,
		libraryFolderPath: '/SheetMusic',
		isSaving: false,
		formError: '',
		voices: [{ id: 1, name: 'Orgel' }, { id: 2, name: 'Klavier' }],
		composers: [{ id: 1, name: 'J.S. Bach' }],
		genres: [],
		collections: [],
		artists: [],
		books: [],
	}

	it('renders create modal and updates resulting path preview dynamically', async () => {
		const wrapper = mount(SublibraryModal, {
			...mountOptions,
			props: defaultProps,
		})

		const textFields = wrapper.findAllComponents(NcTextField)
		expect(textFields.length).toBeGreaterThanOrEqual(2)

		await textFields[0].find('input').setValue('Organ Works')
		expect(wrapper.text()).toContain('/SheetMusic/SubLibraries/organ-works')
	})

	it('validates required name and filter values on save', async () => {
		const wrapper = mount(SublibraryModal, {
			...mountOptions,
			props: defaultProps,
		})

		const saveBtn = wrapper.findAll('button').find(b => b.text().includes('Create Sub-Library'))
		expect(saveBtn).toBeDefined()
		await saveBtn!.trigger('click')

		expect(wrapper.text()).toContain('Sub-library name is required.')
		expect(wrapper.emitted('save')).toBeUndefined()
	})

	it('emits save with clean payload when form is valid', async () => {
		const wrapper = mount(SublibraryModal, {
			...mountOptions,
			props: defaultProps,
		})

		const textFields = wrapper.findAllComponents(NcTextField)
		await textFields[0].find('input').setValue('Organ Works')

		const selects = wrapper.findAllComponents(NcSelect)
		selects[1].vm.$emit('update:modelValue', ['Orgel'])
		await wrapper.vm.$nextTick()

		const saveBtn = wrapper.findAll('button').find(b => b.text().includes('Create Sub-Library'))
		await saveBtn!.trigger('click')

		expect(wrapper.emitted('save')?.[0]).toEqual([{
			name: 'Organ Works',
			slug: 'organ-works',
			filters: { voice: ['Orgel'] },
		}])
	})
})
