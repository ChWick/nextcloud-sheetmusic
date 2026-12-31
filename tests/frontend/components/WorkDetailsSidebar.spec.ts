import { mount } from '@vue/test-utils'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import { describe, expect, it, vi } from 'vitest'
import WorkDetailsSidebar from '../../../src/components/entities/WorkDetailsSidebar.vue'
import type { Composer, Song, Work } from '../../../src/types/song'

vi.mock('@nextcloud/l10n', () => ({
	translate: (_app: string, text: string, vars?: Record<string, string>) =>
		vars ? text.replace(/\{(\w+)\}/g, (_m, k) => vars[k] ?? '') : text,
	getLanguage: () => 'en',
	isRTL: () => false,
}))

const sidebarStub = {
	NcAppSidebar: {
		name: 'NcAppSidebar',
		props: ['name', 'subname'],
		emits: ['close'],
		template: '<aside class="nc-app-sidebar-stub"><h2>{{ name }}</h2><slot name="header" /><slot /></aside>',
	},
}

describe('WorkDetailsSidebar.vue', () => {
	const mozart: Composer = { id: 1, name: 'W. A. Mozart' }
	const opera: Work = {
		id: 20,
		name: 'Die Zauberflöte',
		workType: 'opera',
		catalogNumber: 'K. 620',
		altTitles: 'The Magic Flute',
		composerIds: [1],
	}

	const allSongs: Song[] = [
		{ id: 10, title: 'Der Hölle Rache', works: [{ id: 20, name: 'Die Zauberflöte', partNumber: 'No. 14' }], files: [] },
		{ id: 11, title: 'Der Vogelfänger bin ich ja', works: [{ id: 20, name: 'Die Zauberflöte', partNumber: 'No. 2' }], files: [] },
		{ id: 12, title: 'Other Piece', works: [{ id: 99, name: 'Other', partNumber: 'No. 1' }], files: [] },
	]

	it('renders editable work fields in NcAppSidebar, lists songs naturally sorted by partNumber, and emits save', async () => {
		const wrapper = mount(WorkDetailsSidebar, {
			props: {
				open: true,
				work: opera,
				composers: [mozart],
				allSongs,
				currentSongId: 11,
				docked: true,
			},
			global: { stubs: sidebarStub },
		})

		expect(wrapper.find('[data-test="work-details-sidebar"]').exists()).toBe(true)
		expect(wrapper.text()).toContain('Die Zauberflöte')

		// Songs list shows only songs linked to work 20, naturally sorted (No. 2 before No. 14)
		const items = wrapper.findAll('[data-test="work-sidebar-songs-list"] li')
		expect(items).toHaveLength(2)
		expect(items[0].text()).toContain('No. 2')
		expect(items[0].text()).toContain('Der Vogelfänger bin ich ja')
		expect(items[0].text()).toContain('Current')
		expect(items[1].text()).toContain('No. 14')
		expect(items[1].text()).toContain('Der Hölle Rache')

		// Edit catalog, check syncSongComposers, and submit
		await wrapper.find('[data-test="work-sidebar-catalog-input"]').setValue('KV 620')
		await wrapper.find('[data-test="work-sidebar-sync-checkbox"]').setValue(true)
		await wrapper.find('form').trigger('submit.prevent')

		expect(wrapper.emitted('save')?.[0]).toEqual([{
			workType: 'opera',
			opus: '',
			catalogNumber: 'KV 620',
			altTitles: 'The Magic Flute',
			composerIds: [1],
			syncSongComposers: true,
		}])
	})

	it('prefills suggested composers/opus/catalog and supports new typed composer names when creating a work', async () => {
		const wrapper = mount(WorkDetailsSidebar, {
			props: {
				open: true,
				work: { id: 0, name: 'Winterreise' },
				composers: [mozart],
				suggestedComposers: [mozart],
				suggestedOpus: 'Op. 89',
				suggestedCatalogNumber: 'D. 911',
				docked: false,
			},
			global: { stubs: sidebarStub },
		})

		expect((wrapper.find('[data-test="work-sidebar-opus-input"]').element as HTMLInputElement).value).toBe('Op. 89')
		expect((wrapper.find('[data-test="work-sidebar-catalog-input"]').element as HTMLInputElement).value).toBe('D. 911')
		expect(wrapper.find('[data-test="work-sidebar-move-catalog-checkbox"]').exists()).toBe(true)

		// Add a brand-new composer tag via composers NcSelect
		const selects = wrapper.findAllComponents(NcSelect)
		const composersSelect = selects.find((s) => s.props('inputLabel') === 'Composer(s)')!
		composersSelect.vm.$emit('update:modelValue', [{ name: 'Franz Schubert' }])
		await wrapper.vm.$nextTick()

		await wrapper.find('form').trigger('submit.prevent')
		expect(wrapper.emitted('save')?.[0]).toEqual([{
			name: 'Winterreise',
			workType: '',
			opus: 'Op. 89',
			catalogNumber: 'D. 911',
			altTitles: '',
			composerIds: [],
			newComposerNames: ['Franz Schubert'],
			syncSongComposers: false,
			clearSongOpus: true,
			clearSongCatalogNumber: true,
		}])

		// Cancel emits close
		await wrapper.find('[data-test="work-sidebar-cancel-btn"]').trigger('click')
		expect(wrapper.emitted('close')).toHaveLength(1)

		// Convert button is hidden in create mode even when canConvert is true
		const createWithConvert = mount(WorkDetailsSidebar, {
			props: {
				open: true,
				work: { id: 0, name: 'Winterreise' },
				composers: [mozart],
				canConvert: true,
			},
			global: { stubs: sidebarStub },
		})
		expect(createWithConvert.find('[data-test="work-sidebar-convert-btn"]').exists()).toBe(false)
	})

	it('renders Convert to book action for existing works when canConvert is enabled', async () => {
		const wrapper = mount(WorkDetailsSidebar, {
			props: {
				open: true,
				work: opera,
				composers: [mozart],
				allSongs,
				canConvert: true,
			},
			global: { stubs: sidebarStub },
		})

		const convertBtn = wrapper.find('[data-test="work-sidebar-convert-btn"]')
		expect(convertBtn.exists()).toBe(true)
		expect(convertBtn.attributes('disabled')).toBeUndefined()
		await convertBtn.trigger('click')
		expect(wrapper.emitted('convert')).toHaveLength(1)
	})
})
