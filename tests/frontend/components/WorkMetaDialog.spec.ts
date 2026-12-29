import { mount } from '@vue/test-utils'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import { describe, expect, it, vi } from 'vitest'
import WorkMetaDialog from '../../../src/components/entities/WorkMetaDialog.vue'
import type { Composer, Work } from '../../../src/types/song'

vi.mock('@nextcloud/l10n', () => ({
	translate: (_app: string, text: string) => text,
	getLanguage: () => 'en',
	isRTL: () => false,
}))

describe('WorkMetaDialog.vue', () => {
	const composers: Composer[] = [
		{ id: 1, name: 'W. A. Mozart' },
		{ id: 2, name: 'Franz Schubert' },
	]
	const work: Work = {
		id: 10,
		name: 'Die Zauberflöte',
		workType: 'opera',
		opus: '',
		catalogNumber: 'K. 620',
		altTitles: 'The Magic Flute',
		composerIds: [1],
	}

	it('hydrates existing work metadata and emits updated payload on save', async () => {
		const wrapper = mount(WorkMetaDialog, {
			props: {
				open: true,
				work,
				composers,
				songCount: 3,
			},
			global: {
				stubs: { teleport: true },
			},
		})

		expect(wrapper.find('[data-test="work-meta-dialog"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="work-meta-sync-composers-checkbox"]').exists()).toBe(true)

		await wrapper.find('[data-test="work-meta-opus-input"]').setValue('Op. 99')
		await wrapper.find('[data-test="work-meta-save-btn"]').trigger('click')

		const emitted = wrapper.emitted('save')
		expect(emitted).toHaveLength(1)
		expect(emitted?.[0][0]).toEqual({
			workType: 'opera',
			opus: 'Op. 99',
			catalogNumber: 'K. 620',
			altTitles: 'The Magic Flute',
			composerIds: [1],
			syncSongComposers: false,
		})
	})

	it('hides syncSongComposers checkbox when work has no composers (multi-composer work)', () => {
		const wrapper = mount(WorkMetaDialog, {
			props: {
				open: true,
				work: { id: 20, name: 'Moulin Rouge!', workType: 'musical' },
				composers,
				songCount: 5,
			},
			global: {
				stubs: { teleport: true },
			},
		})

		expect(wrapper.find('[data-test="work-meta-sync-composers-checkbox"]').exists()).toBe(false)
	})

	it('allows creating new composer tags inline and emits newComposerNames on save', async () => {
		const wrapper = mount(WorkMetaDialog, {
			props: {
				open: true,
				work: { id: 15, name: 'Carmen', workType: 'opera' },
				composers,
				songCount: 2,
			},
			global: {
				stubs: { teleport: true },
			},
		})

		const composersSelect = wrapper.findAllComponents(NcSelect).find(
			(s) => s.props('inputLabel') === 'Composer(s)',
		)!
		expect(composersSelect.props('taggable')).toBe(true)
		const createOption = composersSelect.props('createOption') as (name: string) => unknown
		composersSelect.vm.$emit('update:modelValue', [composers[0], createOption('Georges Bizet')])
		await wrapper.vm.$nextTick()

		// Sync checkbox becomes visible as soon as a new composer is tagged
		expect(wrapper.find('[data-test="work-meta-sync-composers-checkbox"]').exists()).toBe(true)

		await wrapper.find('[data-test="work-meta-save-btn"]').trigger('click')
		expect(wrapper.emitted('save')?.[0][0]).toEqual({
			workType: 'opera',
			opus: '',
			catalogNumber: '',
			altTitles: '',
			composerIds: [1],
			newComposerNames: ['Georges Bizet'],
			syncSongComposers: false,
		})
	})

	it('emits renamed work name when title is edited inside WorkMetaDialog', async () => {
		const wrapper = mount(WorkMetaDialog, {
			props: { open: true, work, composers, songCount: 1 },
			global: { stubs: { teleport: true } },
		})

		await wrapper.find('[data-test="work-meta-name-input"]').setValue('Die Zauberflöte (Revised)')
		await wrapper.find('[data-test="work-meta-save-btn"]').trigger('click')
		expect(wrapper.emitted('save')?.[0][0]).toMatchObject({
			name: 'Die Zauberflöte (Revised)',
			catalogNumber: 'K. 620',
		})
	})

	it('prefills composers and offers moving opus/catalog when creating a new work from Song Editor', async () => {
		const wrapper = mount(WorkMetaDialog, {
			props: {
				open: true,
				work: { id: 0, name: 'Winterreise' },
				composers,
				suggestedComposers: [composers[1]],
				suggestedOpus: 'Op. 89',
				suggestedCatalogNumber: 'D. 911',
			},
			global: { stubs: { teleport: true } },
		})

		expect(wrapper.find('[data-test="work-meta-move-catalog-checkbox"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="work-meta-save-btn"]').text()).toContain('Create work')

		await wrapper.find('[data-test="work-meta-save-btn"]').trigger('click')
		expect(wrapper.emitted('save')?.[0][0]).toEqual({
			name: 'Winterreise',
			workType: '',
			opus: 'Op. 89',
			catalogNumber: 'D. 911',
			altTitles: '',
			composerIds: [2],
			syncSongComposers: false,
			clearSongOpus: true,
			clearSongCatalogNumber: true,
		})
	})
})
