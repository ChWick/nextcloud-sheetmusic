import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import CustomStampDialog from '../../../src/components/song-viewer/CustomStampDialog.vue'
import { resetCustomStampsCacheForTests, useCustomStamps } from '../../../src/composables/useCustomStamps'

const mockOcsGet = vi.fn()
const mockOcsPut = vi.fn()

vi.mock('../../../src/api/ocs', () => ({
	ocsGet: (...args: unknown[]) => mockOcsGet(...args),
	ocsPut: (...args: unknown[]) => mockOcsPut(...args),
}))

describe('CustomStampDialog', () => {
	beforeEach(() => {
		window.localStorage.clear()
		resetCustomStampsCacheForTests()
		mockOcsGet.mockReset()
		mockOcsPut.mockReset()
		mockOcsGet.mockResolvedValue({ stamps: [] })
		mockOcsPut.mockImplementation(async (_url: string, body: { stamps: unknown[] }) => ({
			stamps: body.stamps,
		}))
	})

	it('creates a custom SVG stamp, saves and selects it, and organizes saved stamps', async () => {
		const wrapper = mount(CustomStampDialog, {
			props: { open: true, activeColor: '#1565c0' },
			global: { stubs: { teleport: true } },
		})

		expect(wrapper.find('[data-test="custom-stamp-dialog"]').exists()).toBe(true)
		// Starts on Create tab when library is empty
		expect(wrapper.find('[data-test="custom-stamp-creator"]').exists()).toBe(true)

		// Switch to SVG code mode and enter a custom stamp
		await wrapper.find('[data-test="custom-stamp-mode-svg"]').trigger('click')
		await wrapper.find('[data-test="custom-stamp-name-input"]').setValue('Breath Mark')
		await wrapper.find('[data-test="custom-stamp-category-input"]').setValue('Choir')
		await wrapper.find('[data-test="custom-stamp-svg-input"]').setValue(
			'<svg viewBox="0 0 24 24"><path d="M12 4 L12 20" stroke="currentColor"/></svg>',
		)
		expect(wrapper.find('[data-test="custom-stamp-preview-img"]').exists()).toBe(true)

		// Save to library
		await wrapper.find('[data-test="custom-stamp-save-btn"]').trigger('click')
		await flushPromises()

		const store = useCustomStamps()
		expect(store.stamps.value).toHaveLength(1)
		expect(store.stamps.value[0]).toMatchObject({
			name: 'Breath Mark',
			category: 'Choir',
			kind: 'svg',
			tintable: true,
		})

		// Automatically switches to Saved Stamps library tab
		expect(wrapper.find('[data-test="custom-stamp-library"]').exists()).toBe(true)
		const stampId = store.stamps.value[0].id
		expect(wrapper.find(`[data-test="custom-stamp-row-${stampId}"]`).exists()).toBe(true)

		// Clicking thumbnail emits select and close
		await wrapper.find(`[data-test="custom-stamp-use-${stampId}"]`).trigger('click')
		expect(wrapper.emitted('select')?.[0]?.[0]).toMatchObject({ id: stampId, name: 'Breath Mark' })
		expect(wrapper.emitted('close')).toBeTruthy()
	})

	it('deletes saved stamps from the library tab', async () => {
		const store = useCustomStamps()
		const saved = await store.saveStamp({
			name: 'Star',
			category: 'General',
			kind: 'svg',
			content: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/></svg>',
			aspectRatio: 1,
			tintable: true,
		})

		const wrapper = mount(CustomStampDialog, {
			props: { open: true },
			global: { stubs: { teleport: true } },
		})

		// Starts on library tab when stamps exist
		expect(wrapper.find(`[data-test="custom-stamp-row-${saved.id}"]`).exists()).toBe(true)
		await wrapper.find(`[data-test="custom-stamp-delete-${saved.id}"]`).trigger('click')
		await flushPromises()

		expect(store.stamps.value).toHaveLength(0)
		expect(wrapper.find('[data-test="custom-stamp-empty"]').exists()).toBe(true)
	})

	it('creates a text badge stamp and pre-populates from an initial drawing draft', async () => {
		const wrapper = mount(CustomStampDialog, {
			props: { open: true, activeColor: '#e53935' },
			global: { stubs: { teleport: true } },
		})

		await wrapper.find('[data-test="custom-stamp-mode-badge"]').trigger('click')
		await wrapper.find('[data-test="badge-preset-SOLO"]').trigger('click')
		await wrapper.find('[data-test="badge-frame-circle"]').trigger('click')
		expect(wrapper.find('[data-test="custom-stamp-preview-img"]').exists()).toBe(true)

		await wrapper.find('[data-test="custom-stamp-save-use-btn"]').trigger('click')
		await flushPromises()

		const store = useCustomStamps()
		expect(store.stamps.value).toHaveLength(1)
		expect(store.stamps.value[0].name).toBe('SOLO')
		expect(store.stamps.value[0].content).toContain('<circle ')
		expect(wrapper.emitted('select')?.[0]?.[0]).toMatchObject({ name: 'SOLO' })

		// Opening with initialDraft jumps straight to Create tab with SVG pre-filled
		const draftWrapper = mount(CustomStampDialog, {
			props: {
				open: true,
				initialDraft: {
					svg: '<svg viewBox="0 0 20 20"><path d="M2 2 L18 18" stroke="currentColor"/></svg>',
					aspectRatio: 1,
					name: 'Captured Bowing',
				},
			},
			global: { stubs: { teleport: true } },
		})
		expect(draftWrapper.find('[data-test="custom-stamp-creator"]').exists()).toBe(true)
		expect(draftWrapper.find('[data-test="custom-stamp-preview-img"]').exists()).toBe(true)
		await draftWrapper.find('[data-test="custom-stamp-save-btn"]').trigger('click')
		await flushPromises()
		expect(store.stamps.value.some((s) => s.name === 'Captured Bowing')).toBe(true)
	})
})
