import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import TimeSignaturePicker from '../../../src/components/song-editor/TimeSignaturePicker.vue'

enableAutoUnmount(afterEach)

describe('TimeSignaturePicker.vue', () => {
	it('selects presets, toggles (?) examples help, and applies custom meters via the input field', async () => {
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

		// Reflect selection and add a secondary custom meter via (?) examples panel
		await wrapper.setProps({ modelValue: wrapper.emitted('update:modelValue')!.at(-1)![0] as any[] })
		expect(wrapper.find('[data-test="main-time-sig-display"]').text()).toBe('6/8')
		expect(wrapper.find('[data-test="main-time-sig-badge"]').text()).toBe('Compound')

		await wrapper.find('[data-test="add-secondary-time-sig-btn"]').trigger('click')
		const addPopover = document.body.querySelector('[data-test="time-sig-picker-popover"]') as HTMLElement

		// Click (?) button to reveal clickable meter examples in Nextcloud NcPopover overlay
		addPopover.querySelector<HTMLButtonElement>('[data-test="time-sig-help-btn"]')!.click()
		await new Promise((resolve) => setTimeout(resolve, 50))
		await wrapper.vm.$nextTick()
		const examplesOverlay = document.body.querySelector('[data-test="time-sig-examples"]') as HTMLElement | null
		expect(examplesOverlay).not.toBeNull()

		// Click 7/4 example -> prefills input and previews on staff -> Apply
		examplesOverlay!.querySelector<HTMLButtonElement>('[data-test="time-sig-example-7/4"]')!.click()
		await wrapper.vm.$nextTick()
		const input = addPopover.querySelector<HTMLInputElement>('[data-test="time-sig-quick-input"] input, input[data-test="time-sig-quick-input"]')!
		expect(input.value).toBe('7/4')
		addPopover.querySelector<HTMLButtonElement>('[data-test="time-sig-quick-apply"]')!.click()
		await wrapper.vm.$nextTick()

		const withSecondary = wrapper.emitted('update:modelValue')?.at(-1)?.[0] as any[]
		expect(withSecondary).toHaveLength(2)
		expect(withSecondary[0].name).toBe('6/8')
		expect(withSecondary[1]).toMatchObject({ name: '7/4', numerator: 7, denominator: 4 })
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

	it('prefills non-preset standard, additive, and combined meters (7/4, 3+2/8, 3/2 + 2/2) on reopen', async () => {
		const wrapper = mount(TimeSignaturePicker, {
			attachTo: document.body,
			props: {
				modelValue: [
					{ id: 10, name: '3+2/8', numerator: 5, denominator: 8, customLabel: '3+2/8' },
					{ id: 11, name: '3/2 + 2/2', numerator: 5, denominator: 2, customLabel: '3/2 + 2/2' },
					{ id: 12, name: '7/4', numerator: 7, denominator: 4 },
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

		// Close and reopen secondary combined meter (3/2 + 2/2)
		await wrapper.find('[data-test="time-sig-picker-trigger"]').trigger('click')
		await wrapper.find('[data-test="edit-secondary-time-sig-0"]').trigger('click')
		const secPopover = document.body.querySelector('[data-test="time-sig-picker-popover"]') as HTMLElement
		const secInput = secPopover.querySelector<HTMLInputElement>('[data-test="time-sig-quick-input"] input, input[data-test="time-sig-quick-input"]')!
		expect(secInput.value).toBe('3/2 + 2/2')
		expect(secPopover.querySelectorAll('[data-test="time-signature-glyph"]')).toHaveLength(5)
		expect(secPopover.querySelectorAll('[data-test="time-signature-staff"] text')).toHaveLength(0)

		// Reopen non-preset standard meter (7/4) -> also prefilled
		await wrapper.find('[data-test="edit-secondary-time-sig-1"]').trigger('click')
		const stdPopover = document.body.querySelector('[data-test="time-sig-picker-popover"]') as HTMLElement
		const stdInput = stdPopover.querySelector<HTMLInputElement>('[data-test="time-sig-quick-input"] input, input[data-test="time-sig-quick-input"]')!
		expect(stdInput.value).toBe('7/4')
	})
})
