import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import MusicalKeyPicker from '../../../src/components/song-editor/MusicalKeyPicker.vue'
import { setKeyNotation } from '../../../src/utils/musical-key'

vi.mock('@nextcloud/l10n', () => ({
	translate: (_app: string, text: string, vars?: Record<string, string>) =>
		vars ? text.replace(/\{(\w+)\}/g, (_m, k) => vars[k] ?? '') : text,
	getLanguage: () => 'en',
	isRTL: () => false,
}))

describe('MusicalKeyPicker.vue', () => {
	beforeEach(() => {
		setKeyNotation('english')
	})

	it('selects a main key by accidental count + church mode and switches notation live', async () => {
		const wrapper = mount(MusicalKeyPicker, {
			props: {
				modelValue: [],
				existingKeys: [{ id: 5, name: 'G Dorian', accidentals: -1, mode: 'dorian' }],
				label: 'Key',
			},
			global: { stubs: { teleport: true } },
		})

		await wrapper.find('[data-test="key-picker-trigger"]').trigger('click')
		expect(wrapper.find('[data-test="key-picker-popover"]').exists()).toBe(true)

		// Click 1 flat -> Major is F, Minor is Dm, Dorian is G Dorian
		await wrapper.find('[data-test="key-sig--1"]').trigger('click')
		expect(wrapper.find('[data-test="key-signature-desc"]').text()).toBe('1 flat')
		expect(wrapper.find('[data-test="key-mode-major"]').text()).toContain('F')
		expect(wrapper.find('[data-test="key-mode-minor"]').text()).toContain('Dm')
		expect(wrapper.find('[data-test="key-mode-dorian"]').text()).toBe('G Dorian')

		// Switch notation to German live inside popover
		await wrapper.find('[data-test="key-notation-german"]').trigger('click')
		expect(wrapper.find('[data-test="key-mode-dorian"]').text()).toBe('g-Dorisch')

		// Select Dorian -> emits structured key reusing existing id 5
		await wrapper.find('[data-test="key-mode-dorian"]').trigger('click')
		expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([[{
			id: 5,
			name: 'G Dorian',
			accidentals: -1,
			mode: 'dorian',
			customLabel: '',
		}]])
		expect(wrapper.find('[data-test="key-picker-popover"]').exists()).toBe(false)
	})

	it('supports optional secondary keys, quick-typing custom keys, and promoting/clearing', async () => {
		const mainKey = { id: 1, name: 'Dm', accidentals: -1, mode: 'minor' as const }
		const wrapper = mount(MusicalKeyPicker, {
			props: {
				modelValue: [mainKey],
				label: 'Key',
			},
			global: { stubs: { teleport: true } },
		})

		expect(wrapper.find('[data-test="main-key-display"]').text()).toBe('Dm')
		expect(wrapper.find('[data-test="main-key-accidentals"]').text()).toBe('1♭')

		// Click "+" to add a secondary key via quick input
		await wrapper.find('[data-test="add-secondary-key-btn"]').trigger('click')
		const quickInput = wrapper.find('[data-test="key-picker-quick-input"]')
		await quickInput.setValue('2# major')
		expect(wrapper.find('[data-test="key-picker-quick-apply"]').text()).toContain('D')
		await wrapper.find('[data-test="key-picker-quick-apply"]').trigger('click')

		const updated = wrapper.emitted('update:modelValue')?.at(-1)?.[0] as any[]
		expect(updated).toHaveLength(2)
		expect(updated[0].name).toBe('Dm')
		expect(updated[1]).toMatchObject({ name: 'D', accidentals: 2, mode: 'major' })

		// Reflect both keys and promote secondary key to main
		await wrapper.setProps({ modelValue: updated })
		expect(wrapper.find('[data-test="secondary-keys-list"]').text()).toContain('D')
		await wrapper.find('[data-test="secondary-key-chip-0"] button').trigger('click')
		const promoted = wrapper.emitted('update:modelValue')?.at(-1)?.[0] as any[]
		expect(promoted[0].name).toBe('D')
		expect(promoted[1].name).toBe('Dm')
	})
})
