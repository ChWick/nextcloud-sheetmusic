import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import VoiceSelectorPill from '../../../src/components/setlists/VoiceSelectorPill.vue'

vi.mock('@nextcloud/l10n', () => ({
	translate: (_app: string, text: string) => text,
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
		})
		const select = wrapper.find('[data-test="my-voice-selector"]')
		expect(select.exists()).toBe(true)

		await select.setValue('2')
		expect(wrapper.emitted('update:modelValue')?.[0]).toEqual([2])

		await select.setValue('')
		expect(wrapper.emitted('update:modelValue')?.[1]).toEqual([null])
	})
})
