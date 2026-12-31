import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import TimeSignaturePicker from '../../../src/components/song-editor/TimeSignaturePicker.vue'

enableAutoUnmount(afterEach)

describe('TimeSignaturePicker.vue', () => {
	it('selects presets, supports custom numerator/denominator builder, and quick-types additive meters', async () => {
		const wrapper = mount(TimeSignaturePicker, {
			attachTo: document.body,
			props: {
				modelValue: [],
				existingSignatures: [{ id: 9, name: '6/8', numerator: 6, denominator: 8 }],
			},
		})

		await wrapper.find('[data-test="time-sig-picker-trigger"]').trigger('click')
		const popover = document.body.querySelector('[data-test="time-sig-picker-popover"]') as HTMLElement | null
		expect(popover).not.toBeNull()

		// Select 6/8 preset -> reuses existing id 9 and closes popover
		popover!.querySelector<HTMLButtonElement>('[data-test="time-sig-preset-6/8"]')!.click()
		await wrapper.vm.$nextTick()
		expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([[{
			id: 9,
			name: '6/8',
			numerator: 6,
			denominator: 8,
			symbol: '',
			customLabel: '',
		}]])
		expect(document.body.querySelector('[data-test="time-sig-picker-popover"]')).toBeNull()

		// Reflect selection and add a secondary time signature via custom builder (5/8)
		await wrapper.setProps({ modelValue: wrapper.emitted('update:modelValue')!.at(-1)![0] as any[] })
		expect(wrapper.find('[data-test="main-time-sig-display"]').text()).toBe('6/8')
		expect(wrapper.find('[data-test="main-time-sig-badge"]').text()).toBe('Compound')

		await wrapper.find('[data-test="add-secondary-time-sig-btn"]').trigger('click')
		const addPopover = document.body.querySelector('[data-test="time-sig-picker-popover"]') as HTMLElement
		addPopover.querySelector<HTMLButtonElement>('[data-test="time-sig-num-inc"]')!.click() // 4 -> 5
		addPopover.querySelector<HTMLButtonElement>('[data-test="time-sig-den-8"]')!.click()
		await wrapper.vm.$nextTick()
		expect(addPopover.querySelector('[data-test="time-sig-num-value"]')?.textContent?.trim()).toBe('5')
		addPopover.querySelector<HTMLButtonElement>('[data-test="time-sig-custom-apply"]')!.click()
		await wrapper.vm.$nextTick()

		const withSecondary = wrapper.emitted('update:modelValue')?.at(-1)?.[0] as any[]
		expect(withSecondary).toHaveLength(2)
		expect(withSecondary[0].name).toBe('6/8')
		expect(withSecondary[1]).toMatchObject({ name: '5/8', numerator: 5, denominator: 8 })
	})

	it('opens Edit secondary time signature on chip click without swapping, edits in place, and promotes explicitly', async () => {
		const wrapper = mount(TimeSignaturePicker, {
			attachTo: document.body,
			props: {
				modelValue: [
					{ id: 1, name: '6/8', numerator: 6, denominator: 8 },
					{ id: 2, name: '¢', numerator: 2, denominator: 2, symbol: 'cut' as const },
				],
			},
		})

		await wrapper.find('[data-test="edit-secondary-time-sig-0"]').trigger('click')
		const editPopover = document.body.querySelector('[data-test="time-sig-picker-popover"]') as HTMLElement
		expect(editPopover).not.toBeNull()
		expect(editPopover.textContent).toContain('Edit secondary time signature')

		// Edit secondary chip in place to 3/4 (Main stays 6/8)
		editPopover.querySelector<HTMLButtonElement>('[data-test="time-sig-preset-3/4"]')!.click()
		await wrapper.vm.$nextTick()
		const edited = wrapper.emitted('update:modelValue')?.at(-1)?.[0] as any[]
		expect(edited[0].name).toBe('6/8')
		expect(edited[1]).toMatchObject({ name: '3/4', numerator: 3, denominator: 4 })

		// Re-open secondary chip and click "Make main time signature"
		await wrapper.setProps({ modelValue: edited })
		await wrapper.find('[data-test="edit-secondary-time-sig-0"]').trigger('click')
		const promotePopover = document.body.querySelector('[data-test="time-sig-picker-popover"]') as HTMLElement
		promotePopover.querySelector<HTMLButtonElement>('[data-test="time-sig-promote-main"]')!.click()
		await wrapper.vm.$nextTick()
		const promoted = wrapper.emitted('update:modelValue')?.at(-1)?.[0] as any[]
		expect(promoted[0].name).toBe('3/4')
		expect(promoted[1].name).toBe('6/8')
	})

	it('prefills custom additive and combined meters (3+2/8, 3/2 + 2/2) when reopening instead of showing a blank input', async () => {
		const wrapper = mount(TimeSignaturePicker, {
			attachTo: document.body,
			props: {
				modelValue: [
					{ id: 10, name: '3+2/8', numerator: 5, denominator: 8, customLabel: '3+2/8' },
					{ id: 11, name: '3/2 + 2/2', numerator: 5, denominator: 2, customLabel: '3/2 + 2/2' },
				],
			},
		})

		// Reopen main time signature (3+2/8)
		await wrapper.find('[data-test="time-sig-picker-trigger"]').trigger('click')
		const mainPopover = document.body.querySelector('[data-test="time-sig-picker-popover"]') as HTMLElement
		const mainInput = mainPopover.querySelector<HTMLInputElement>('[data-test="time-sig-quick-input"] input, input[data-test="time-sig-quick-input"]')!
		expect(mainInput.value).toBe('3+2/8')
		expect(mainPopover.querySelectorAll('[data-test="time-signature-glyph"]')).toHaveLength(4)
		expect(mainPopover.querySelectorAll('[data-test="time-signature-staff"] text')).toHaveLength(0)

		// Close and reopen secondary time signature (3/2 + 2/2)
		await wrapper.find('[data-test="time-sig-picker-trigger"]').trigger('click')
		await wrapper.find('[data-test="edit-secondary-time-sig-0"]').trigger('click')
		const secPopover = document.body.querySelector('[data-test="time-sig-picker-popover"]') as HTMLElement
		const secInput = secPopover.querySelector<HTMLInputElement>('[data-test="time-sig-quick-input"] input, input[data-test="time-sig-quick-input"]')!
		expect(secInput.value).toBe('3/2 + 2/2')
		expect(secPopover.querySelectorAll('[data-test="time-signature-glyph"]')).toHaveLength(5)
		expect(secPopover.querySelectorAll('[data-test="time-signature-staff"] text')).toHaveLength(0)
	})
})
