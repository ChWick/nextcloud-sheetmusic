import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import MusicalKeyPicker from '../../../src/components/song-editor/MusicalKeyPicker.vue'
import { setKeyNotation } from '../../../src/utils/musical-key'

enableAutoUnmount(afterEach)

describe('MusicalKeyPicker.vue', () => {
	beforeEach(() => {
		setKeyNotation('english')
	})

	it('selects a main key by accidental count + church mode, renders staff SVG, and switches notation live', async () => {
		const wrapper = mount(MusicalKeyPicker, {
			attachTo: document.body,
			props: {
				modelValue: [],
				existingKeys: [{ id: 5, name: 'G Dorian', accidentals: -1, mode: 'dorian' }],
				label: 'Key',
			},
		})

		await wrapper.find('[data-test="key-picker-trigger"]').trigger('click')
		const popover = document.body.querySelector('[data-test="key-picker-popover"]') as HTMLElement | null
		expect(popover).not.toBeNull()

		// Click 1 flat -> staff shows vector clef + 1 flat glyph, Major is F, Minor is Dm, Dorian is G Dorian
		popover!.querySelector<HTMLButtonElement>('[data-test="key-sig--1"]')!.click()
		await wrapper.vm.$nextTick()
		expect(popover!.querySelector('[data-test="key-signature-desc"]')?.textContent?.trim()).toBe('1 flat')
		expect(popover!.querySelector('[data-test="key-signature-clef"]')).not.toBeNull()
		expect(popover!.querySelectorAll('[data-test="key-signature-accidental"]')).toHaveLength(1)
		expect(popover!.querySelector('[data-test="key-mode-major"]')?.textContent).toContain('F')
		expect(popover!.querySelector('[data-test="key-mode-minor"]')?.textContent).toContain('Dm')
		expect(popover!.querySelector('[data-test="key-mode-dorian"]')?.textContent?.trim()).toBe('G Dorian')

		// Switch notation to German live inside popover
		popover!.querySelector<HTMLButtonElement>('[data-test="key-notation-german"]')!.click()
		await wrapper.vm.$nextTick()
		expect(popover!.querySelector('[data-test="key-mode-dorian"]')?.textContent?.trim()).toBe('g-Dorisch')

		// Select Dorian -> emits structured key reusing existing id 5 and closes popover
		popover!.querySelector<HTMLButtonElement>('[data-test="key-mode-dorian"]')!.click()
		await wrapper.vm.$nextTick()
		expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([[{
			id: 5,
			name: 'G Dorian',
			accidentals: -1,
			mode: 'dorian',
			customLabel: '',
		}]])
		expect(document.body.querySelector('[data-test="key-picker-popover"]')).toBeNull()
	})

	it('supports optional secondary keys, quick-typing, promoting, removing, and clearing', async () => {
		const mainKey = { id: 1, name: 'Dm', accidentals: -1, mode: 'minor' as const }
		const wrapper = mount(MusicalKeyPicker, {
			attachTo: document.body,
			props: {
				modelValue: [mainKey],
				label: 'Key',
			},
		})

		expect(wrapper.find('[data-test="main-key-display"]').text()).toBe('Dm')
		expect(wrapper.find('[data-test="main-key-accidentals"]').text()).toBe('1♭')

		// Click "+" to add a secondary key via quick input
		await wrapper.find('[data-test="add-secondary-key-btn"]').trigger('click')
		const popover = document.body.querySelector('[data-test="key-picker-popover"]') as HTMLElement
		const quickInput = popover.querySelector<HTMLInputElement>('[data-test="key-picker-quick-input"] input, input[data-test="key-picker-quick-input"]')!
		quickInput.value = '2# major'
		quickInput.dispatchEvent(new Event('input', { bubbles: true }))
		await wrapper.vm.$nextTick()

		const applyBtn = popover.querySelector<HTMLButtonElement>('[data-test="key-picker-quick-apply"]')!
		expect(applyBtn.textContent).toContain('D')
		applyBtn.click()
		await wrapper.vm.$nextTick()

		const updated = wrapper.emitted('update:modelValue')?.at(-1)?.[0] as any[]
		expect(updated).toHaveLength(2)
		expect(updated[0].name).toBe('Dm')
		expect(updated[1]).toMatchObject({ name: 'D', accidentals: 2, mode: 'major' })

		// Reflect both keys; clicking secondary key opens the edit popover pre-populated on 2 sharps (does NOT swap with main)
		await wrapper.setProps({ modelValue: updated })
		expect(wrapper.find('[data-test="secondary-keys-list"]').text()).toContain('D')
		await wrapper.find('[data-test="edit-secondary-key-0"]').trigger('click')
		const editPopover = document.body.querySelector('[data-test="key-picker-popover"]') as HTMLElement
		expect(editPopover).not.toBeNull()
		expect(editPopover.querySelector('[data-test="key-signature-desc"]')?.textContent?.trim()).toBe('2 sharps')

		// Edit secondary key in place to 3 sharps -> A major (main key stays Dm)
		editPopover.querySelector<HTMLButtonElement>('[data-test="key-sig-3"]')!.click()
		await wrapper.vm.$nextTick()
		editPopover.querySelector<HTMLButtonElement>('[data-test="key-mode-major"]')!.click()
		await wrapper.vm.$nextTick()
		const edited = wrapper.emitted('update:modelValue')?.at(-1)?.[0] as any[]
		expect(edited[0].name).toBe('Dm')
		expect(edited[1]).toMatchObject({ name: 'A', accidentals: 3, mode: 'major' })

		// Re-open secondary key edit popover and promote to main explicitly via "Make main key"
		await wrapper.setProps({ modelValue: edited })
		await wrapper.find('[data-test="edit-secondary-key-0"]').trigger('click')
		const promotePopover = document.body.querySelector('[data-test="key-picker-popover"]') as HTMLElement
		promotePopover.querySelector<HTMLButtonElement>('[data-test="key-picker-promote-main"]')!.click()
		await wrapper.vm.$nextTick()
		const promoted = wrapper.emitted('update:modelValue')?.at(-1)?.[0] as any[]
		expect(promoted[0].name).toBe('A')
		expect(promoted[1].name).toBe('Dm')

		// Clearing main key promotes the remaining secondary key
		await wrapper.setProps({ modelValue: promoted })
		await wrapper.find('[data-test="key-picker-clear"]').trigger('click')
		const afterClear = wrapper.emitted('update:modelValue')?.at(-1)?.[0] as any[]
		expect(afterClear).toHaveLength(1)
		expect(afterClear[0].name).toBe('Dm')
	})

	it('accepts freeform custom keys like Atonal via quick input and closes on Escape', async () => {
		const wrapper = mount(MusicalKeyPicker, {
			attachTo: document.body,
			props: {
				modelValue: [],
				label: 'Key',
			},
		})

		await wrapper.find('[data-test="key-picker-trigger"]').trigger('click')
		expect(document.body.querySelector('[data-test="key-picker-popover"]')).not.toBeNull()

		// Escape closes popover via ViewportPopover
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
		await wrapper.vm.$nextTick()
		expect(document.body.querySelector('[data-test="key-picker-popover"]')).toBeNull()

		// Reopen, toggle (?) examples in Nextcloud NcPopover overlay, click Atonal example, and apply
		await wrapper.find('[data-test="key-picker-trigger"]').trigger('click')
		const popover = document.body.querySelector('[data-test="key-picker-popover"]') as HTMLElement
		popover.querySelector<HTMLButtonElement>('[data-test="key-picker-help-btn"]')!.click()
		await new Promise((resolve) => setTimeout(resolve, 50))
		await wrapper.vm.$nextTick()
		const examplesOverlay = document.body.querySelector('[data-test="key-picker-examples"]') as HTMLElement | null
		expect(examplesOverlay).not.toBeNull()

		examplesOverlay!.querySelector<HTMLButtonElement>('[data-test="key-picker-example-Atonal"]')!.click()
		await wrapper.vm.$nextTick()
		const quickInput = popover.querySelector<HTMLInputElement>('[data-test="key-picker-quick-input"] input, input[data-test="key-picker-quick-input"]')!
		expect(quickInput.value).toBe('Atonal')

		popover.querySelector<HTMLButtonElement>('[data-test="key-picker-quick-apply"]')!.click()
		await wrapper.vm.$nextTick()
		expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([[{
			name: 'Atonal',
			accidentals: null,
			mode: '',
			customLabel: 'Atonal',
		}]])
	})
})
