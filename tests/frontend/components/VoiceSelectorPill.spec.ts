import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import VoiceSelectorPill from '../../../src/components/setlists/VoiceSelectorPill.vue'

vi.mock('@nextcloud/l10n', () => ({
	translate: (_app: string, text: string) => text,
	getLanguage: () => 'en',
	isRTL: () => false,
}))

describe('VoiceSelectorPill.vue', () => {
	const voices = [
		{ id: 1, name: 'Soprano' },
		{ id: 2, name: 'Alto' },
	]

	it('hides when voices list is empty', () => {
		const wrapper = mount(VoiceSelectorPill, {
			props: { voices: [], modelValue: null },
		})
		expect(wrapper.find('[data-test="my-voice-selector"]').exists()).toBe(false)
	})

	it('emits selected voice ID or null when changed', async () => {
		const wrapper = mount(VoiceSelectorPill, {
			props: { voices, modelValue: null },
			global: {
				stubs: {
					NcActions: {
						props: ['menuName'],
						template: '<div data-test="my-voice-selector"><span>{{ menuName }}</span><slot /></div>',
					},
					NcActionButton: {
						emits: ['click'],
						template: '<button @click="$emit(\'click\')"><slot /></button>',
					},
				},
			},
		})
		expect(wrapper.text()).toContain('My Voice: All / Full Score')

		await wrapper.find('[data-test="my-voice-option-2"]').trigger('click')
		await flushPromises()
		expect(wrapper.emitted('update:modelValue')?.[0]).toEqual([2])

		await wrapper.find('[data-test="my-voice-option-all"]').trigger('click')
		await flushPromises()
		expect(wrapper.emitted('update:modelValue')?.[1]).toEqual([null])
	})
})
