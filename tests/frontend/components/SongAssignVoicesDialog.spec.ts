import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import SongAssignVoicesDialog from '../../../src/components/song-viewer/SongAssignVoicesDialog.vue'

vi.mock('@nextcloud/l10n', () => ({
	translate: (_app: string, text: string) => text,
	getLanguage: () => 'en',
	isRTL: () => false,
}))

describe('SongAssignVoicesDialog.vue', () => {
	const file = {
		id: 10,
		path: '/Songs/Sonata/soprano.pdf',
		category: 'score' as const,
		voiceIds: [1],
	}
	const voices = [
		{ id: 1, name: 'Soprano' },
		{ id: 2, name: 'Alto' },
	]

	it('emits toggleVoice, clearVoices, and createAndAssignVoice without closing', async () => {
		const wrapper = mount(SongAssignVoicesDialog, {
			props: { file, voices },
			global: {
				stubs: {
					NcDialog: {
						template: '<div data-test="stub-dialog"><slot /><slot name="actions" /></div>',
					},
					NcCheckboxRadioSwitch: {
						props: ['modelValue', 'disabled'],
						emits: ['update:model-value'],
						template: '<label><input type="checkbox" :checked="modelValue" :disabled="disabled" @change="$emit(\'update:model-value\', !modelValue)" /><slot /></label>',
					},
					NcButton: {
						props: ['disabled'],
						emits: ['click'],
						template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
					},
				},
			},
		})

		await wrapper.find('[data-test="assign-voice-2"] input').trigger('change')
		expect(wrapper.emitted('toggleVoice')?.[0]).toEqual([file, 2])
		expect(wrapper.emitted('close')).toBeUndefined()

		await wrapper.find('[data-test="assign-voice-global"] input').trigger('change')
		expect(wrapper.emitted('clearVoices')?.[0]).toEqual([file])

		const input = wrapper.find('[data-test="assign-voice-new-input"]')
		await input.setValue('Tenor')
		await wrapper.find('[data-test="assign-voice-new-add"]').trigger('click')
		expect(wrapper.emitted('createAndAssignVoice')?.[0]).toEqual([file, 'Tenor'])
		expect((input.element as HTMLInputElement).value).toBe('')

		await wrapper.find('[data-test="assign-voice-done"]').trigger('click')
		expect(wrapper.emitted('close')).toHaveLength(1)
	})
})
